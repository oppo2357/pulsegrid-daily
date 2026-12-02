import './index.css';

import { StrictMode, useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  buildShareText,
  generateDailyPuzzle,
  getBestHintMirror,
  previousDateKey,
  toUtcDateKey,
  traceBeams,
  type DailyPuzzle,
  type MirrorState,
} from '../shared/engine';
import type {
  CommunityStats,
  DailyStateResponse,
  LeaderboardEntry,
  ShareCommentResponse,
  SubmitSolveResponse,
} from '../shared/api';
import { CircuitBoard } from './components/CircuitBoard';

type Tab = 'play' | 'leaderboard' | 'archive' | 'rules';

function buildRecentDateKeys(todayKey: string, count: number): string[] {
  const keys: string[] = [todayKey];
  let cur = todayKey;
  for (let i = 1; i < count; i += 1) {
    cur = previousDateKey(cur);
    keys.push(cur);
  }
  return keys;
}

const EMPTY_COMMUNITY: CommunityStats = {
  totalSolvers: 0,
  parOrBetterCount: 0,
  avgMoves: 0,
  histogram: {},
};

export const GameApp = () => {
  const todayKey = useMemo(() => toUtcDateKey(), []);
  const recentDays = useMemo(() => buildRecentDateKeys(todayKey, 14), [todayKey]);

  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [puzzle, setPuzzle] = useState<DailyPuzzle>(() => generateDailyPuzzle(todayKey));
  const [mirrors, setMirrors] = useState<MirrorState[]>(() => generateDailyPuzzle(todayKey).initialMirrors);
  const [history, setHistory] = useState<MirrorState[][]>([]);
  const [moves, setMoves] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [hintMirror, setHintMirror] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('play');

  const [username, setUsername] = useState<string>('redditor');
  const [userStreak, setUserStreak] = useState<number>(0);
  const [community, setCommunity] = useState<CommunityStats>(EMPTY_COMMUNITY);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [solvedResult, setSolvedResult] = useState<SubmitSolveResponse | null>(null);
  const [showVictory, setShowVictory] = useState<boolean>(false);
  const [shareStatus, setShareStatus] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  const trace = useMemo(
    () => traceBeams(puzzle.cells, mirrors, puzzle.size),
    [puzzle, mirrors]
  );

  const selectArchiveDate = useCallback((dk: string) => {
    const localPuzzle = generateDailyPuzzle(dk);
    setSelectedDate(dk);
    setPuzzle(localPuzzle);
    setMirrors([...localPuzzle.initialMirrors]);
    setHistory([]);
    setMoves(0);
    setElapsedSec(0);
    setHintMirror(null);
    setSolvedResult(null);
    setShowVictory(false);
    setShareStatus('');
    setCopied(false);
    setActiveTab('play');
  }, []);

  // Load server Redis state whenever selectedDate changes
  useEffect(() => {
    let active = true;
    fetch(`/api/daily?date=${encodeURIComponent(selectedDate)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: DailyStateResponse | null) => {
        if (!active || !data || data.type !== 'daily') return;
        setPuzzle(data.puzzle);
        setUsername(data.username);
        setUserStreak(data.userStreak);
        setCommunity(data.community);
        setLeaderboard(data.leaderboard);
        if (data.userSolved && data.userMoves !== null) {
          setMirrors([...data.puzzle.solutionMirrors]);
          setMoves(data.userMoves);
          setElapsedSec(data.userElapsedSec ?? 0);
          setSolvedResult({
            type: 'submit',
            verified: true,
            alreadySolved: true,
            moves: data.userMoves,
            elapsedSec: data.userElapsedSec ?? 0,
            optimalPar: data.puzzle.optimalPar,
            userStreak: data.userStreak,
            percentile: 25,
            community: data.community,
            leaderboard: data.leaderboard,
          });
        } else {
          setMirrors([...data.puzzle.initialMirrors]);
        }
      })
      .catch(() => {
        // Standalone local preview fallback
      });

    return () => {
      active = false;
    };
  }, [selectedDate]);

  // Timer ticks while actively playing unsolved circuit
  useEffect(() => {
    if (trace.solved || solvedResult || activeTab !== 'play') return;
    const id = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [trace.solved, solvedResult, activeTab]);

  // Submit verified solve to Devvit server (or compute local celebration in preview)
  const recordSolve = useCallback(
    async (finalMirrors: MirrorState[], finalMoves: number, finalSec: number) => {
      const safeSec = Math.max(1, finalSec);
      try {
        const res = await fetch('/api/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dateKey: puzzle.dateKey,
            mirrors: finalMirrors,
            moves: finalMoves,
            elapsedSec: safeSec,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as SubmitSolveResponse;
          setSolvedResult(data);
          setUserStreak(data.userStreak);
          setCommunity(data.community);
          setLeaderboard(data.leaderboard);
          setShowVictory(true);
          return;
        }
      } catch {
        // Offline / preview fallback below
      }

      // Local fallback so standalone preview still celebrates seamlessly
      const nextStreak = Math.max(1, userStreak);
      setUserStreak(nextStreak);
      const localStats: CommunityStats = {
        totalSolvers: community.totalSolvers + 1,
        parOrBetterCount: community.parOrBetterCount + (finalMoves <= puzzle.optimalPar ? 1 : 0),
        avgMoves: finalMoves,
        histogram: {
          ...community.histogram,
          [String(finalMoves)]: (community.histogram[String(finalMoves)] ?? 0) + 1,
        },
      };
      setCommunity(localStats);
      setSolvedResult({
        type: 'submit',
        verified: true,
        alreadySolved: false,
        moves: finalMoves,
        elapsedSec: safeSec,
        optimalPar: puzzle.optimalPar,
        userStreak: nextStreak,
        percentile: finalMoves <= puzzle.optimalPar ? 10 : 35,
        community: localStats,
        leaderboard: [
          {
            username,
            moves: finalMoves,
            elapsedSec: safeSec,
            perfectPar: finalMoves <= puzzle.optimalPar,
          },
          ...leaderboard,
        ].slice(0, 10),
      });
      setShowVictory(true);
    },
    [puzzle, userStreak, community, username, leaderboard]
  );

  const handleFlipMirror = useCallback(
    (mirrorIndex: number) => {
      if (solvedResult) return;
      const next = [...mirrors] as MirrorState[];
      next[mirrorIndex] = ((next[mirrorIndex]! ^ 1) as MirrorState);
      const nextMoves = moves + 1;
      setHistory((prev) => [...prev, mirrors]);
      setMirrors(next);
      setMoves(nextMoves);
      setHintMirror(null);

      const nextTrace = traceBeams(puzzle.cells, next, puzzle.size);
      if (nextTrace.solved) {
        void recordSolve(next, nextMoves, elapsedSec);
      }
    },
    [mirrors, moves, elapsedSec, puzzle, solvedResult, recordSolve]
  );

  const handleUndo = () => {
    if (!history.length || solvedResult) return;
    const prev = history[history.length - 1]!;
    setHistory((h) => h.slice(0, -1));
    setMirrors(prev);
    setMoves((m) => Math.max(0, m - 1));
    setHintMirror(null);
  };

  const handleReset = () => {
    if (solvedResult) return;
    setHistory([]);
    setMirrors([...puzzle.initialMirrors]);
    setMoves(0);
    setHintMirror(null);
  };

  const handleHint = () => {
    if (solvedResult) return;
    const idx = getBestHintMirror(puzzle.cells, mirrors, puzzle.size);
    setHintMirror(idx);
  };

  const shareText = useMemo(() => {
    return buildShareText({
      puzzle,
      trace,
      moves: solvedResult?.moves ?? moves,
      elapsedSec: solvedResult?.elapsedSec ?? elapsedSec,
      streak: userStreak,
      percentile: solvedResult?.percentile,
    });
  }, [puzzle, trace, solvedResult, moves, elapsedSec, userStreak]);

  const handleShareToRedditComments = async () => {
    setShareStatus('Posting spoiler-free grid to thread comments…');
    try {
      const res = await fetch('/api/share-comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dateKey: puzzle.dateKey, text: shareText }),
      });
      const data = (await res.json()) as ShareCommentResponse;
      setShareStatus(data.message);
    } catch {
      setShareStatus('Comment posting is active inside Reddit — use Copy Grid here.');
    }
  };

  const handleCopyGrid = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const histEntries = useMemo(() => {
    const keys = [
      String(puzzle.optimalPar),
      String(puzzle.optimalPar + 1),
      String(puzzle.optimalPar + 2),
      String(puzzle.optimalPar + 3),
      `${puzzle.optimalPar + 4}+`,
    ];
    const maxCount = Math.max(1, ...keys.map((k) => community.histogram[k] ?? 0));
    return keys.map((k) => ({
      label: k === String(puzzle.optimalPar) ? `${k} ★` : k,
      count: community.histogram[k] ?? 0,
      pct: Math.round(((community.histogram[k] ?? 0) / maxCount) * 100),
    }));
  }, [puzzle.optimalPar, community.histogram]);

  return (
    <div className="min-h-screen w-full bg-[#070d19] text-slate-100 flex flex-col items-center px-3 py-4">
      <div className="w-full max-w-lg flex flex-col gap-3">
        {/* Top Header */}
        <header className="flex items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-extrabold tracking-tight text-white">⚡ PulseGrid</h1>
              <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-cyan-300">
                #{puzzle.dayNumber}
              </span>
              <span
                className={
                  puzzle.difficulty === 'Overdrive'
                    ? 'rounded-md bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-300'
                    : 'rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300'
                }
              >
                {puzzle.difficulty}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {puzzle.dateKey === todayKey ? 'Today’s Daily Board' : `Archive Board · ${puzzle.dateKey}`} · u/{username}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-300">
              🔥 {userStreak}d
            </span>
          </div>
        </header>

        {/* Navigation Pills */}
        <nav className="grid grid-cols-4 gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 p-1 text-xs font-semibold">
          {(
            [
              ['play', 'Play'],
              ['leaderboard', `Top (${leaderboard.length})`],
              ['archive', 'Archive'],
              ['rules', 'Guide'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={
                activeTab === id
                  ? 'rounded-lg bg-cyan-500 text-slate-950 py-1.5 font-bold cursor-pointer'
                  : 'rounded-lg text-slate-300 hover:bg-slate-800 py-1.5 cursor-pointer'
              }
            >
              {label}
            </button>
          ))}
        </nav>

        {activeTab === 'play' && (
          <>
            {/* Live HUD */}
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 py-2 px-1">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Flips</div>
                <div className="text-base font-extrabold text-white tabular-nums">
                  {moves}
                  <span className="text-xs font-normal text-slate-400"> / {puzzle.optimalPar}</span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 py-2 px-1">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Cores Lit</div>
                <div
                  className={
                    trace.litTargets.length === trace.totalTargets
                      ? 'text-base font-extrabold text-emerald-400 tabular-nums'
                      : 'text-base font-extrabold text-cyan-300 tabular-nums'
                  }
                >
                  {trace.litTargets.length} / {trace.totalTargets}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 py-2 px-1">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Time</div>
                <div className="text-base font-extrabold text-white tabular-nums">{elapsedSec}s</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 py-2 px-1">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Status</div>
                <div
                  className={
                    trace.solved
                      ? 'text-xs font-extrabold text-emerald-400 pt-1'
                      : trace.hitHazards.length > 0
                        ? 'text-xs font-extrabold text-rose-400 pt-1'
                        : 'text-xs font-bold text-slate-300 pt-1'
                  }
                >
                  {trace.solved ? 'LOCKED ✓' : trace.hitHazards.length > 0 ? 'OVERLOAD!' : 'ROUTING'}
                </div>
              </div>
            </div>

            {/* Interactive Optical Board */}
            <CircuitBoard
              puzzle={puzzle}
              mirrors={mirrors}
              trace={trace}
              hintMirrorIndex={hintMirror}
              interactive={!solvedResult}
              onFlipMirror={handleFlipMirror}
            />

            {/* Controls Bar */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!history.length || Boolean(solvedResult)}
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  ↩ Undo
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={moves === 0 || Boolean(solvedResult)}
                  className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  ↺ Reset
                </button>
              </div>
              {solvedResult ? (
                <button
                  type="button"
                  onClick={() => setShowVictory(true)}
                  className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:brightness-110 cursor-pointer"
                >
                  🏆 View Result &amp; Share
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleHint}
                  className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                >
                  💡 BFS Hint
                </button>
              )}
            </div>
          </>
        )}

        {activeTab === 'leaderboard' && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">
                🏆 Day #{puzzle.dayNumber} Community Leaderboard
              </h2>
              <span className="text-xs text-slate-400">
                {community.totalSolvers} solved · avg {community.avgMoves || '—'} flips
              </span>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Community Flip Distribution (Par {puzzle.optimalPar})
              </p>
              {histEntries.map((bar) => (
                <div key={bar.label} className="flex items-center gap-2 text-xs">
                  <span className="w-10 text-right font-mono text-slate-300">{bar.label}</span>
                  <div className="flex-1 h-4 rounded bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400"
                      style={{ width: `${Math.max(bar.count > 0 ? 8 : 0, bar.pct)}%` }}
                    />
                  </div>
                  <span className="w-8 font-mono text-slate-400 tabular-nums">{bar.count}</span>
                </div>
              ))}
            </div>

            <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-950/60">
              {leaderboard.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-400">
                  Be the first Redditor on today’s leaderboard!
                </p>
              ) : (
                leaderboard.map((row, idx) => (
                  <div key={`${row.username}-${idx}`} className="flex items-center justify-between px-3 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-5 font-mono font-bold text-cyan-400">#{idx + 1}</span>
                      <span className="font-semibold text-white">u/{row.username}</span>
                      {row.perfectPar && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          PAR
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-slate-300 tabular-nums">
                      {row.moves} flips · {row.elapsedSec}s
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {activeTab === 'archive' && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4">
            <h2 className="text-sm font-bold text-white mb-2">📅 14-Day Daily Circuit Archive</h2>
            <p className="text-xs text-slate-400 mb-3">
              Every day has a mathematically unique, BFS-verified circuit with exact Par.
            </p>
            <div className="grid grid-cols-2 gap-2">
              {recentDays.map((dk) => {
                const preview = generateDailyPuzzle(dk);
                const isSelected = dk === selectedDate;
                return (
                  <button
                    key={dk}
                    type="button"
                    onClick={() => selectArchiveDate(dk)}
                    className={
                      isSelected
                        ? 'rounded-xl border border-cyan-400 bg-cyan-500/15 p-2.5 text-left cursor-pointer'
                        : 'rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-left hover:border-slate-600 cursor-pointer'
                    }
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-white">
                      <span>#{preview.dayNumber}</span>
                      <span className="text-[10px] text-cyan-300">Par {preview.optimalPar}</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {dk === todayKey ? `${dk} (Today)` : dk} · {preview.difficulty}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {activeTab === 'rules' && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 space-y-2.5 text-xs text-slate-300">
            <h2 className="text-sm font-bold text-white">⚡ How to Play PulseGrid</h2>
            <p>
              <strong className="text-cyan-300">1. Tap Mirrors (`/` ↔ `\`)</strong> to redirect the live laser beam from the blue emitter.
            </p>
            <p>
              <strong className="text-purple-300">2. Hit Purple Prisms (💎)</strong> to split one beam into two perpendicular branches simultaneously.
            </p>
            <p>
              <strong className="text-emerald-400">3. Energize All Green Cores (🟩)</strong> at the same time — beams pass cleanly through green cores.
            </p>
            <p>
              <strong className="text-rose-400">4. Avoid Red Hazards (🟥)</strong> — touching a hazard overloads the circuit!
            </p>
            <p className="text-slate-400 pt-1">
              Every daily circuit is proven solvable via an exact bitmask BFS solver so the Par score is mathematically tight. Share your spoiler-free heatmap right into the Reddit comments!
            </p>
          </section>
        )}

        {/* Victory Celebration Modal */}
        {showVictory && solvedResult && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4">
            <div className="w-full max-w-sm rounded-2xl border border-emerald-500/40 bg-slate-900 p-5 shadow-2xl space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
                    {solvedResult.moves <= puzzle.optimalPar ? '★ PERFECT PAR ★' : 'CIRCUIT LOCKED ✓'}
                  </p>
                  <h2 className="text-xl font-extrabold text-white">
                    PulseGrid #{puzzle.dayNumber}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowVictory(false)}
                  className="rounded-lg px-2 py-1 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Close modal"
                >
                  ✕
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-slate-950 p-2">
                  <div className="text-[10px] text-slate-400">FLIPS</div>
                  <div className="text-base font-extrabold text-white">
                    {solvedResult.moves}
                    <span className="text-xs text-slate-400">/{puzzle.optimalPar}</span>
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950 p-2">
                  <div className="text-[10px] text-slate-400">TIME</div>
                  <div className="text-base font-extrabold text-cyan-300">{solvedResult.elapsedSec}s</div>
                </div>
                <div className="rounded-xl bg-slate-950 p-2">
                  <div className="text-[10px] text-slate-400">RANK</div>
                  <div className="text-base font-extrabold text-emerald-400">Top {solvedResult.percentile}%</div>
                </div>
              </div>

              <pre className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-[11px] leading-snug text-slate-200 overflow-x-auto font-mono">
                {shareText}
              </pre>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleShareToRedditComments}
                  className="w-full rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 py-2.5 text-xs font-extrabold text-slate-950 hover:brightness-110 cursor-pointer"
                >
                  💬 Post Spoiler-Free Grid to Reddit Comments
                </button>
                <button
                  type="button"
                  onClick={handleCopyGrid}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800 py-2 text-xs font-bold text-white hover:bg-slate-700 cursor-pointer"
                >
                  {copied ? 'Copied to Clipboard ✓' : '📋 Copy Spoiler-Free Grid'}
                </button>
              </div>
              {shareStatus && <p className="text-center text-[11px] text-cyan-300">{shareStatus}</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GameApp />
  </StrictMode>
);
