import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  generateDailyPuzzle,
  toUtcDateKey,
  traceBeams,
} from '../shared/engine';
import type { DailyStateResponse } from '../shared/api';
import { CircuitBoard } from './components/CircuitBoard';

export const Splash = () => {
  const todayKey = useMemo(() => toUtcDateKey(), []);
  const fallbackPuzzle = useMemo(() => generateDailyPuzzle(todayKey), [todayKey]);
  const [state, setState] = useState<DailyStateResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/daily')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: DailyStateResponse | null) => {
        if (active && data && data.type === 'daily') {
          setState(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const puzzle = state?.puzzle ?? fallbackPuzzle;
  const previewTrace = useMemo(
    () => traceBeams(puzzle.cells, puzzle.initialMirrors, puzzle.size),
    [puzzle]
  );

  let devvitUser: string | undefined;
  try {
    devvitUser = (context as { username?: string } | undefined)?.username;
  } catch {
    devvitUser = undefined;
  }
  const username = state?.username ?? devvitUser ?? 'player';

  return (
    <div className="min-h-screen w-full bg-[#070d19] text-slate-100 flex flex-col items-center justify-center px-4 py-5">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-cyan-400">
              Daily Optical Circuit · #{puzzle.dayNumber}
            </p>
            <h1 className="text-xl font-extrabold tracking-tight text-white">
              ⚡ PulseGrid
            </h1>
          </div>
          <span
            className={
              puzzle.difficulty === 'Overdrive'
                ? 'rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-xs font-bold text-amber-300'
                : 'rounded-full bg-cyan-500/15 border border-cyan-400/35 px-2.5 py-0.5 text-xs font-bold text-cyan-300'
            }
          >
            {puzzle.difficulty} · Par {puzzle.optimalPar}
          </span>
        </div>

        <div className="my-3 flex justify-center">
          <CircuitBoard
            puzzle={puzzle}
            mirrors={puzzle.initialMirrors}
            trace={previewTrace}
            hintMirrorIndex={null}
            interactive={false}
            compact
          />
        </div>

        <p className="text-center text-xs text-slate-300 mb-4">
          Flip mirrors to split &amp; route the laser into all{' '}
          <span className="text-emerald-400 font-semibold">{puzzle.targetCount} green cores</span>{' '}
          without hitting red hazards. Same board for all of Reddit today!
        </p>

        <div className="grid grid-cols-3 gap-2 mb-4 text-center">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 py-2 px-1">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Solved Today</div>
            <div className="text-base font-bold text-white tabular-nums">
              {state ? state.community.totalSolvers : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 py-2 px-1">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Your Streak</div>
            <div className="text-base font-bold text-amber-400 tabular-nums">
              {state && state.userStreak > 0 ? `🔥 ${state.userStreak}d` : '0d'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 py-2 px-1">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Status</div>
            <div className="text-base font-bold text-emerald-400">
              {state?.userSolved ? `${state.userMoves} flips` : 'Ready'}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
          className="w-full rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 py-3 px-4 text-sm font-extrabold text-slate-950 shadow-lg shadow-cyan-500/20 hover:brightness-110 active:scale-[0.99] transition cursor-pointer"
        >
          {state?.userSolved
            ? `View Today’s Board & Leaderboard (${username}) →`
            : `Play PulseGrid #${puzzle.dayNumber} →`}
        </button>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
