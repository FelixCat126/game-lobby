import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RANGES,
  MODES,
  randomTarget,
  optimalGuessCount,
  attemptBudget,
  scaleTicks,
  applyGuess,
  heatFor,
  coachReport,
  stepAdvice,
  stepEfficiency
} from '../src/guessEngine.js';

test('理论保证次数与限次预算', () => {
  assert.equal(optimalGuessCount(50), 6);
  assert.equal(optimalGuessCount(100), 7);
  assert.equal(optimalGuessCount(500), 9);
  assert.equal(optimalGuessCount(1000), 10);
  for (const max of [50, 100, 500, 1000]) {
    assert.equal(attemptBudget(max), optimalGuessCount(max) + 2);
  }
});

test('区间与模式定义齐全', () => {
  assert.deepEqual(RANGES.map((item) => item.max), [50, 100, 500, 1000]);
  assert.deepEqual(MODES.map((item) => item.key), ['classic', 'limited']);
});

test('randomTarget 落在 1..max 内', () => {
  for (let i = 0; i < 500; i += 1) {
    const value = randomTarget(100);
    assert.ok(value >= 1 && value <= 100);
  }
});

test('applyGuess 正确收缩区间', () => {
  assert.deepEqual(applyGuess({ low: 1, high: 100, target: 60 }, 40), { low: 41, high: 100, dir: 'low' });
  assert.deepEqual(applyGuess({ low: 41, high: 100, target: 60 }, 80), { low: 41, high: 79, dir: 'high' });
  assert.deepEqual(applyGuess({ low: 55, high: 65, target: 60 }, 60), { low: 55, high: 65, dir: 'hit' });
  // 越界猜测不会把区间撑大
  assert.deepEqual(applyGuess({ low: 55, high: 65, target: 60 }, 30), { low: 55, high: 65, dir: 'low' });
});

test('冷热分档按距离比例', () => {
  // max=100，距离比例 = 距离/99
  assert.equal(heatFor(50, 50, 100), 'hit');
  assert.equal(heatFor(49, 50, 100), 'blazing');
  assert.equal(heatFor(52, 50, 100), 'hot'); // 2/99 略超 2%
  assert.equal(heatFor(54, 50, 100), 'hot');
  assert.equal(heatFor(65, 50, 100), 'warm');
  assert.equal(heatFor(90, 50, 100), 'cold');
});

test('区间刻度均分', () => {
  assert.deepEqual(scaleTicks(100), [1, 25, 50, 75, 100]);
  assert.deepEqual(scaleTicks(50), [1, 13, 25, 37, 50]);
  assert.deepEqual(scaleTicks(1000), [1, 250, 500, 750, 1000]);
});

test('单步效率计算', () => {
  assert.equal(stepEfficiency(100, 50, true), 0.5);
  assert.equal(stepEfficiency(100, 50, false), 0); // 范围外不贡献
  assert.equal(stepEfficiency(30, 30, true), 0);
});

test('教练定级与效率', () => {
  const steps = [
    { before: 100, after: 50, inside: true },
    { before: 50, after: 25, inside: true },
    { before: 25, after: 13, inside: true }
  ];
  assert.equal(coachReport(7, 100, steps).grade, 'perfect');
  assert.equal(coachReport(8, 100, steps).grade, 'great');
  assert.equal(coachReport(10, 100, steps).grade, 'good');
  assert.equal(coachReport(12, 100, steps).grade, 'keep');
  // 每步排除率：50% / 50% / 48%，平均约 49.3%
  assert.ok(Math.abs(coachReport(7, 100, steps).efficiency - (0.5 + 0.5 + 0.48) / 3) < 1e-12);
  const wasteful = coachReport(7, 100, [...steps, { before: 13, after: 13, inside: false }]);
  assert.ok(Math.abs(wasteful.efficiency - (0.5 + 0.5 + 0.48 + 0) / 4) < 1e-12);
});

test('单步点评文案', () => {
  assert.match(stepAdvice({ before: 100, after: 50, inside: true }), /50%/);
  assert.match(stepAdvice({ before: 100, after: 100, inside: false }), /范围之外/);
});
