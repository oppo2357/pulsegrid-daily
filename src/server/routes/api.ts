import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import {
  generateDailyPuzzle,
  previousDateKey,
  toUtcDateKey,
  traceBeams,
  type MirrorState,
} from '../../shared/engine';
import type {
  CommunityStats,
  DailyStateResponse,
  LeaderboardEntry,
  ShareCommentRequest,
  ShareCommentResponse,
  SubmitSolveRequest,
  SubmitSolveResponse,
} from '../../shared/api';

type ErrorResponse = {
  status: 'error';
  message: string;
};

export const api = new Hono();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeDateKey(raw: string | undefined): string {
  if (raw && DATE_RE.test(raw)) return raw;
  return toUtcDateKey();
}

async function readCommunityAndLeaderboard(
  dateKey: string,
  optimalPar: number
): Promise<{ community: CommunityStats; leaderboard: LeaderboardEntry[] }> {
  const [histRaw, totalStr, sumMovesStr, parCountStr, topRaw] = await Promise.all([
    redis.hGetAll(`pg:hist:${dateKey}`),
    redis.get(`pg:solvers:${dateKey}`),
    redis.get(`pg:sumMoves:${dateKey}`),
    redis.get(`pg:parCount:${dateKey}`),
    redis.zRange(`pg:lb:${dateKey}`, 0, 9, { by: 'rank' }),
  ]);

  const totalSolvers = Number(totalStr || 0);
  const sumMoves = Number(sumMovesStr || 0);
  const parOrBetterCount = Number(parCountStr || 0);
  const histogram: Record<string, number> = {};
  for (const [k, v] of Object.entries(histRaw || {})) {
    histogram[k] = Number(v || 0);
  }

  const leaderboard: LeaderboardEntry[] = (topRaw || []).map((entry) => {
    const score = Number(entry.score || 0);
    const moves = Math.floor(score / 10000);
    const elapsedSec = Math.round(score % 10000);
    return {
      username: entry.member,
      moves,
      elapsedSec,
      perfectPar: moves <= optimalPar,
    };
  });

  return {
    community: {
      totalSolvers,
      parOrBetterCount,
      avgMoves: totalSolvers > 0 ? Math.round((sumMoves / totalSolvers) * 10) / 10 : 0,
      histogram,
    },
    leaderboard,
  };
}

api.get('/daily', async (c) => {
  const { postId } = context;
  const todayKey = toUtcDateKey();
  const dateKey = sanitizeDateKey(c.req.query('date'));
  const puzzle = generateDailyPuzzle(dateKey);

  try {
    const username = (await reddit.getCurrentUsername()) ?? 'redditor';
    const [solvedRaw, streakRaw, statsPack] = await Promise.all([
      redis.hGetAll(`pg:solved:${dateKey}:${username}`),
      redis.hGetAll(`pg:streak:${username}`),
      readCommunityAndLeaderboard(dateKey, puzzle.optimalPar),
    ]);

    const userSolved = Boolean(solvedRaw && solvedRaw.moves);
    const userStreak = Number(streakRaw?.count || 0);

    return c.json<DailyStateResponse>({
      type: 'daily',
      postId: postId ?? 'local',
      username,
      todayKey,
      puzzle,
      userSolved,
      userMoves: userSolved ? Number(solvedRaw.moves) : null,
      userElapsedSec: userSolved ? Number(solvedRaw.elapsedSec || 0) : null,
      userStreak,
      community: statsPack.community,
      leaderboard: statsPack.leaderboard,
    });
  } catch (error) {
    console.error('GET /api/daily error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: error instanceof Error ? error.message : 'Failed to load daily state' },
      500
    );
  }
});

api.post('/submit', async (c) => {
  try {
    const body = await c.req.json<SubmitSolveRequest>();
    const dateKey = sanitizeDateKey(body.dateKey);
    const puzzle = generateDailyPuzzle(dateKey);
    const mirrors = Array.isArray(body.mirrors) ? (body.mirrors as MirrorState[]) : [];
    const moves = Math.max(1, Math.min(999, Math.floor(Number(body.moves) || 1)));
    const elapsedSec = Math.max(1, Math.min(9999, Math.floor(Number(body.elapsedSec) || 1)));

    // Strict server-side circuit verification (prevents forged leaderboard submissions!)
    if (mirrors.length !== puzzle.mirrorCount) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Invalid mirror configuration length' }, 400);
    }
    const trace = traceBeams(puzzle.cells, mirrors, puzzle.size);
    if (!trace.solved) {
      return c.json<ErrorResponse>({ status: 'error', message: 'Circuit is not solved' }, 400);
    }

    const username = (await reddit.getCurrentUsername()) ?? 'redditor';
    const solvedKey = `pg:solved:${dateKey}:${username}`;
    const existing = await redis.hGetAll(solvedKey);
    const alreadySolved = Boolean(existing && existing.moves);

    let userStreak = Number((await redis.hGet(`pg:streak:${username}`, 'count')) || 0);

    if (!alreadySolved) {
      const compositeScore = moves * 10000 + elapsedSec;
      const bucket = moves >= puzzle.optimalPar + 4 ? `${puzzle.optimalPar + 4}+` : String(moves);

      await Promise.all([
        redis.hSet(solvedKey, {
          moves: String(moves),
          elapsedSec: String(elapsedSec),
          solvedAt: new Date().toISOString(),
        }),
        redis.incrBy(`pg:solvers:${dateKey}`, 1),
        redis.incrBy(`pg:sumMoves:${dateKey}`, moves),
        moves <= puzzle.optimalPar ? redis.incrBy(`pg:parCount:${dateKey}`, 1) : Promise.resolve(0),
        redis.hIncrBy(`pg:hist:${dateKey}`, bucket, 1),
        redis.zAdd(`pg:lb:${dateKey}`, { member: username, score: compositeScore }),
      ]);

      // Update daily streak when solving today's challenge
      const todayKey = toUtcDateKey();
      if (dateKey === todayKey) {
        const lastDate = await redis.hGet(`pg:streak:${username}`, 'lastDate');
        const yesterday = previousDateKey(todayKey);
        if (lastDate === yesterday) {
          userStreak += 1;
        } else if (lastDate !== todayKey) {
          userStreak = 1;
        }
        await redis.hSet(`pg:streak:${username}`, {
          count: String(userStreak),
          lastDate: todayKey,
        });
      }
    }

    const statsPack = await readCommunityAndLeaderboard(dateKey, puzzle.optimalPar);

    // Compute exact percentile from histogram
    let worseOrEqual = 0;
    const total = Math.max(1, statsPack.community.totalSolvers);
    for (const [k, cnt] of Object.entries(statsPack.community.histogram)) {
      const numeric = parseInt(k, 10);
      if (!Number.isNaN(numeric) && numeric >= moves) {
        worseOrEqual += cnt;
      }
    }
    const percentile = Math.max(1, Math.min(100, Math.round(((total - worseOrEqual + 1) / total) * 100)));

    return c.json<SubmitSolveResponse>({
      type: 'submit',
      verified: true,
      alreadySolved,
      moves: alreadySolved ? Number(existing.moves) : moves,
      elapsedSec: alreadySolved ? Number(existing.elapsedSec || elapsedSec) : elapsedSec,
      optimalPar: puzzle.optimalPar,
      userStreak,
      percentile,
      community: statsPack.community,
      leaderboard: statsPack.leaderboard,
    });
  } catch (error) {
    console.error('POST /api/submit error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: error instanceof Error ? error.message : 'Submit failed' },
      500
    );
  }
});

api.post('/share-comment', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ShareCommentResponse>({
      type: 'share',
      ok: false,
      message: 'Post context unavailable outside Reddit.',
    });
  }
  try {
    const body = await c.req.json<ShareCommentRequest>();
    const dateKey = sanitizeDateKey(body.dateKey);
    const username = (await reddit.getCurrentUsername()) ?? 'redditor';
    const shareGuardKey = `pg:shared:${dateKey}:${username}`;
    const alreadyShared = await redis.get(shareGuardKey);
    if (alreadyShared) {
      return c.json<ShareCommentResponse>({
        type: 'share',
        ok: true,
        message: 'You already posted your spoiler-free grid for this puzzle!',
      });
    }

    const text = String(body.text || '').slice(0, 600);
    if (!text.includes('PulseGrid')) {
      return c.json<ShareCommentResponse>({
        type: 'share',
        ok: false,
        message: 'Invalid share payload.',
      });
    }

    const comment = await reddit.submitComment({
      id: postId,
      text,
    });
    await redis.set(shareGuardKey, comment.id);
    return c.json<ShareCommentResponse>({
      type: 'share',
      ok: true,
      commentId: comment.id,
      message: 'Posted your spoiler-free circuit grid to the thread comments!',
    });
  } catch (error) {
    console.error('POST /api/share-comment error:', error);
    return c.json<ShareCommentResponse>({
      type: 'share',
      ok: false,
      message: 'Could not post comment right now — use Copy Grid instead.',
    });
  }
});
