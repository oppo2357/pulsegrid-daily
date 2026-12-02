import React from 'react';
import {
  cellKey,
  type Cell,
  type DailyPuzzle,
  type MirrorState,
  type TraceResult,
} from '../../shared/engine';

type CircuitBoardProps = {
  puzzle: DailyPuzzle;
  mirrors: MirrorState[];
  trace: TraceResult;
  hintMirrorIndex: number | null;
  interactive?: boolean;
  compact?: boolean;
  onFlipMirror?: (mirrorIndex: number) => void;
};

export const CircuitBoard: React.FC<CircuitBoardProps> = ({
  puzzle,
  mirrors,
  trace,
  hintMirrorIndex,
  interactive = true,
  compact = false,
  onFlipMirror,
}) => {
  const size = puzzle.size;
  const cellPx = compact ? 42 : 68;
  const pad = compact ? 8 : 14;
  const boardPx = size * cellPx + pad * 2;

  const cellMap = new Map<string, Cell>();
  for (const cell of puzzle.cells) {
    cellMap.set(cellKey(cell.r, cell.c), cell);
  }
  const litTargets = new Set(trace.litTargets);
  const hitHazards = new Set(trace.hitHazards);
  const hitPrisms = new Set(trace.hitPrisms);
  const hasOverload = trace.hitHazards.length > 0;

  const cx = (colFloat: number) => pad + colFloat * cellPx;
  const cy = (rowFloat: number) => pad + rowFloat * cellPx;

  return (
    <div className="relative flex items-center justify-center select-none">
      <svg
        viewBox={`0 0 ${boardPx} ${boardPx}`}
        className={
          compact
            ? 'w-full max-w-[260px] rounded-2xl border border-slate-700/80 bg-[#0b1220] shadow-xl'
            : 'w-full max-w-[440px] rounded-2xl border border-slate-700/90 bg-[#0b1220] shadow-2xl'
        }
        role="img"
        aria-label={`PulseGrid ${size} by ${size} optical circuit board`}
      >
        <defs>
          <filter id="pg-glow-cyan" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="pg-glow-green" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="pg-glow-red" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Tactile hardware grid tiles */}
        {Array.from({ length: size }, (_, r) =>
          Array.from({ length: size }, (_, c) => {
            const cell = cellMap.get(cellKey(r, c));
            const isMirror = cell?.kind === 'mirror';
            const isHint = isMirror && cell.mirrorIndex === hintMirrorIndex;
            const x = pad + c * cellPx + 3;
            const y = pad + r * cellPx + 3;
            const w = cellPx - 6;

            return (
              <rect
                key={`bg-${r}-${c}`}
                x={x}
                y={y}
                width={w}
                height={w}
                rx={compact ? 6 : 10}
                fill={
                  cell?.kind === 'wall'
                    ? '#1e293b'
                    : isMirror
                      ? '#152238'
                      : '#0f172a'
                }
                stroke={
                  isHint
                    ? '#f59e0b'
                    : isMirror
                      ? '#334155'
                      : '#1e293b'
                }
                strokeWidth={isHint ? 2.6 : 1.2}
              />
            );
          })
        )}

        {/* Ray-traced optical laser beams */}
        {trace.segments.map((seg, idx) => {
          const stroke = trace.solved
            ? '#34d399'
            : seg.overload || hasOverload
              ? '#f43f5e'
              : '#22d3ee';
          const filter = trace.solved
            ? 'url(#pg-glow-green)'
            : seg.overload || hasOverload
              ? 'url(#pg-glow-red)'
              : 'url(#pg-glow-cyan)';
          return (
            <g key={`seg-${idx}`}>
              <line
                x1={cx(seg.c1)}
                y1={cy(seg.r1)}
                x2={cx(seg.c2)}
                y2={cy(seg.r2)}
                stroke={stroke}
                strokeWidth={compact ? 3.5 : 5}
                strokeLinecap="round"
                opacity={0.85}
                filter={filter}
              />
              <line
                x1={cx(seg.c1)}
                y1={cy(seg.r1)}
                x2={cx(seg.c2)}
                y2={cy(seg.r2)}
                stroke="#ffffff"
                strokeWidth={compact ? 1.2 : 1.8}
                strokeLinecap="round"
                opacity={0.9}
              />
            </g>
          );
        })}

        {/* Optical components */}
        {puzzle.cells.map((cell) => {
          const centerX = cx(cell.c + 0.5);
          const centerY = cy(cell.r + 0.5);
          const k = cellKey(cell.r, cell.c);

          if (cell.kind === 'emitter') {
            const rot = ((cell.emitterDir ?? 1) * 90) - 90;
            return (
              <g key={`el-${k}`} transform={`translate(${centerX}, ${centerY}) rotate(${rot})`}>
                <circle
                  r={compact ? 12 : 19}
                  fill="#0284c7"
                  stroke="#38bdf8"
                  strokeWidth={2}
                  filter="url(#pg-glow-cyan)"
                />
                <polygon
                  points={compact ? '-4,-6 8,0 -4,6' : '-6,-9 12,0 -6,9'}
                  fill="#ffffff"
                />
              </g>
            );
          }

          if (cell.kind === 'target') {
            const isLit = litTargets.has(k);
            return (
              <g key={`el-${k}`} transform={`translate(${centerX}, ${centerY})`}>
                <circle
                  r={compact ? 12 : 20}
                  fill={isLit ? '#065f46' : '#0f172a'}
                  stroke={isLit ? '#34d399' : '#475569'}
                  strokeWidth={isLit ? 2.6 : 2}
                  filter={isLit ? 'url(#pg-glow-green)' : undefined}
                />
                <circle
                  r={compact ? 5.5 : 9}
                  fill={isLit ? '#6ee7b7' : '#334155'}
                />
              </g>
            );
          }

          if (cell.kind === 'hazard') {
            const isHit = hitHazards.has(k);
            const r = compact ? 10 : 16;
            return (
              <g key={`el-${k}`} transform={`translate(${centerX}, ${centerY})`}>
                <polygon
                  points={`0,${-r} ${r},0 0,${r} ${-r},0`}
                  fill={isHit ? '#9f1239' : '#2a121b'}
                  stroke={isHit ? '#fb7185' : '#e11d48'}
                  strokeWidth={isHit ? 2.6 : 1.8}
                  filter={isHit ? 'url(#pg-glow-red)' : undefined}
                />
                <line x1={-r * 0.35} y1={-r * 0.35} x2={r * 0.35} y2={r * 0.35} stroke="#fda4af" strokeWidth={2} />
                <line x1={r * 0.35} y1={-r * 0.35} x2={-r * 0.35} y2={r * 0.35} stroke="#fda4af" strokeWidth={2} />
              </g>
            );
          }

          if (cell.kind === 'prism') {
            const active = hitPrisms.has(k);
            const r = compact ? 11 : 17;
            return (
              <g key={`el-${k}`} transform={`translate(${centerX}, ${centerY})`}>
                <polygon
                  points={`0,${-r} ${r},0 0,${r} ${-r},0`}
                  fill={active ? '#581c87' : '#1e1b4b'}
                  stroke={active ? '#e879f9' : '#a855f7'}
                  strokeWidth={2.2}
                />
                <circle r={compact ? 3 : 4.5} fill={active ? '#f5d0fe' : '#c084fc'} />
              </g>
            );
          }

          if (cell.kind === 'wall') {
            const s = compact ? 11 : 17;
            return (
              <g key={`el-${k}`} transform={`translate(${centerX}, ${centerY})`}>
                <rect x={-s} y={-s} width={s * 2} height={s * 2} rx={4} fill="#334155" stroke="#475569" strokeWidth={1.5} />
                <line x1={-s + 5} y1={0} x2={s - 5} y2={0} stroke="#64748b" strokeWidth={2} />
              </g>
            );
          }

          if (cell.kind === 'mirror' && cell.mirrorIndex !== undefined) {
            const idx = cell.mirrorIndex;
            const mState = mirrors[idx] ?? 0;
            const isHint = hintMirrorIndex === idx;
            const angle = mState === 0 ? -45 : 45;
            const halfLen = compact ? 13 : 22;

            return (
              <g
                key={`el-${k}`}
                transform={`translate(${centerX}, ${centerY})`}
                onClick={interactive && onFlipMirror ? () => onFlipMirror(idx) : undefined}
                style={{ cursor: interactive ? 'pointer' : 'default' }}
                role={interactive ? 'button' : undefined}
                aria-label={interactive ? `Flip mirror ${idx + 1} at row ${cell.r + 1} col ${cell.c + 1}` : undefined}
              >
                {/* Invisible generous tap target */}
                <rect
                  x={-cellPx / 2 + 2}
                  y={-cellPx / 2 + 2}
                  width={cellPx - 4}
                  height={cellPx - 4}
                  rx={8}
                  fill="transparent"
                />
                <g
                  style={{
                    transform: `rotate(${angle}deg)`,
                    transition: 'transform 140ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                >
                  <rect
                    x={-halfLen}
                    y={compact ? -3.5 : -4.5}
                    width={halfLen * 2}
                    height={compact ? 7 : 9}
                    rx={4}
                    fill={isHint ? '#fbbf24' : '#e2e8f0'}
                    stroke={isHint ? '#f59e0b' : '#38bdf8'}
                    strokeWidth={1.6}
                  />
                  <line
                    x1={-halfLen + 4}
                    y1={0}
                    x2={halfLen - 4}
                    y2={0}
                    stroke="#ffffff"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                  />
                </g>
                <circle r={compact ? 2.5 : 3.5} fill={isHint ? '#f59e0b' : '#38bdf8'} />
              </g>
            );
          }

          return null;
        })}
      </svg>
    </div>
  );
};
