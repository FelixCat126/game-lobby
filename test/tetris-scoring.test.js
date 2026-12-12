import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreLock, detectTSpin, isDifficultClear } from '../src/tetrisScoring.js';

function board(rows = 22, cols = 10) {
  return Array.from({ length: rows }, () => Array(cols).fill(0));
}

test('普通消行与等级倍率', () => {
  assert.equal(scoreLock({ cleared: 1, level: 1 }).score, 100);
  assert.equal(scoreLock({ cleared: 2, level: 1 }).score, 300);
  assert.equal(scoreLock({ cleared: 3, level: 2 }).score, 1000);
  assert.equal(scoreLock({ cleared: 4, level: 2 }).score, 1600);
  assert.equal(scoreLock({ cleared: 0, level: 3 }).score, 0);
});

test('连击：首次消行不加分，第二次起每次 +50×等级', () => {
  const first = scoreLock({ cleared: 1, level: 1, combo: -1 });
  assert.equal(first.combo, 0);
  assert.equal(first.score, 100);
  const second = scoreLock({ cleared: 1, level: 1, combo: first.combo });
  assert.equal(second.combo, 1);
  assert.equal(second.score, 150);
  assert.match(second.label, /2 连击/);
  const broken = scoreLock({ cleared: 0, level: 1, combo: second.combo });
  assert.equal(broken.combo, -1);
});

test('B2B：连续四消第二次 1.5 倍，普通消行会断掉', () => {
  const first = scoreLock({ cleared: 4, level: 1 });
  assert.equal(first.score, 800);
  assert.equal(first.b2b, true);
  const second = scoreLock({ cleared: 4, level: 1, b2b: first.b2b, combo: first.combo });
  assert.equal(second.score, 1250); // 800×1.5 + 连击 50
  assert.equal(second.b2bApplied, true);
  const normal = scoreLock({ cleared: 1, level: 1, b2b: second.b2b, combo: second.combo });
  assert.equal(normal.b2b, false);
});

test('T-spin 计分与 B2B', () => {
  const full = scoreLock({ cleared: 1, level: 1, tSpin: 'full' });
  assert.equal(full.score, 800);
  assert.equal(full.b2b, true);
  const chained = scoreLock({ cleared: 1, level: 1, tSpin: 'full', b2b: true, combo: 0 });
  assert.equal(chained.score, 1250);
  const mini = scoreLock({ cleared: 1, level: 1, tSpin: 'mini' });
  assert.equal(mini.score, 200);
  assert.equal(mini.b2b, false);
  const noClear = scoreLock({ cleared: 0, level: 1, tSpin: 'full', b2b: true });
  assert.equal(noClear.score, 400);
  assert.equal(noClear.b2b, true, '未消行不打断 B2B');
  assert.equal(isDifficultClear(4, null), true);
  assert.equal(isDifficultClear(2, 'full'), true);
  assert.equal(isDifficultClear(4, 'mini'), true, '四消本身即困难消行');
});

test('T-spin：前方两角占满为完整 T-spin', () => {
  const b = board();
  b[4][4] = 'J';
  b[4][6] = 'J';
  b[6][4] = 'J';
  const piece = { type: 'T', rot: 0, x: 4, y: 4 };
  assert.equal(detectTSpin(b, piece, 'rotate'), 'full');
  assert.equal(detectTSpin(b, piece, 'move'), null);
});

test('T-spin Mini：前方只占一角、后方两角占满', () => {
  const b = board();
  b[4][4] = 'J'; // 前左
  b[6][4] = 'J'; // 后左
  b[6][6] = 'J'; // 后右
  const piece = { type: 'T', rot: 0, x: 4, y: 4 };
  assert.equal(detectTSpin(b, piece, 'rotate'), 'mini');
});

test('T-spin：墙外算占用，非 T 或非旋转不算', () => {
  const b = board();
  const piece = { type: 'T', rot: 1, x: -1, y: 4 }; // 中心在边界，两个角在墙外
  b[4][1] = 'J';
  b[6][1] = 'J';
  assert.equal(detectTSpin(b, piece, 'rotate'), 'full');
  assert.equal(detectTSpin(b, { ...piece, type: 'I' }, 'rotate'), null);
  assert.equal(detectTSpin(b, piece, 'drop'), null);
});
