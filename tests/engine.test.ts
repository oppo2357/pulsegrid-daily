import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildShareText,
  generateDailyPuzzle,
  getBestHintMirror,
  previousDateKey,
  solveExactPar,
  traceBeams,
  type MirrorState,
} from '../src/shared/engine.ts';

test('Daily generator produces unique, guaranteed-solvable puzzles for 100 consecutive days', () => {
  const signatures = new Set<string>();
  const baseTs = Date.UTC(2026, 10, 1);
  for (let d = 0; d < 100; d += 1) {
    const dateKey = new Date(baseTs + d * 86400000).toISOString().slice(0, 10);
    const p = generateDailyPuzzle(dateKey);
    assert.equal(p.dateKey, dateKey);
    assert.ok(p.optimalPar >= 3 && p.optimalPar <= 6, `Par out of range on ${dateKey}: ${p.optimalPar}`);

    const startTrace = traceBeams(p.cells, p.initialMirrors, p.size);
    assert.equal(startTrace.solved, false, `Start state already solved on ${dateKey}`);

    const winTrace = traceBeams(p.cells, p.solutionMirrors, p.size);
    assert.equal(winTrace.solved, true, `Solution failed on ${dateKey}`);
    assert.equal(winTrace.litTargets.length, p.targetCount);
    assert.equal(winTrace.hitHazards.length, 0);

    const bfs = solveExactPar(p.cells, p.initialMirrors, p.size);
    assert.ok(bfs);
    assert.equal(bfs!.optimalPar, p.optimalPar);

    const again = generateDailyPuzzle(dateKey);
    assert.deepEqual(again.initialMirrors, p.initialMirrors);
    assert.equal(again.optimalPar, p.optimalPar);

    signatures.add(JSON.stringify(p.cells) + JSON.stringify(p.initialMirrors));
  }
  assert.equal(signatures.size, 100, 'All 100 days should be unique circuits');
});

test('Hint solver strictly reduces remaining flips to 0', () => {
  const p = generateDailyPuzzle('2026-12-08');
  const mirrors: MirrorState[] = [...p.initialMirrors];
  for (let step = 0; step < p.optimalPar; step += 1) {
    const hint = getBestHintMirror(p.cells, mirrors, p.size);
    assert.notEqual(hint, null);
    mirrors[hint!] = ((mirrors[hint!]! ^ 1) as MirrorState);
  }
  assert.equal(traceBeams(p.cells, mirrors, p.size).solved, true);
  assert.equal(getBestHintMirror(p.cells, mirrors, p.size), null);
});

test('Share text formats spoiler-free emoji circuit heatmap cleanly', () => {
  const p = generateDailyPuzzle('2026-12-02');
  const winTrace = traceBeams(p.cells, p.solutionMirrors, p.size);
  const txt = buildShareText({
    puzzle: p,
    trace: winTrace,
    moves: p.optimalPar,
    elapsedSec: 19,
    streak: 4,
    percentile: 12,
  });
  assert.match(txt, /PulseGrid #336/);
  assert.match(txt, /PERFECT PAR/);
  assert.match(txt, /Top 12%/);
  assert.ok(txt.includes('⚡'));
  assert.ok(txt.includes('🟩'));
  assert.equal(previousDateKey('2026-12-01'), '2026-11-30');
});
