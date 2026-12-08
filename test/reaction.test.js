import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MODES,
  comboMultiplier,
  hitPoints,
  targetScale,
  decoyCount,
  isBullseye,
  reactionGrade,
  pickPositions
} from '../src/reactionGame.js';

test('连击倍率每 5 连击升一档，封顶 ×5', () => {
  assert.equal(comboMultiplier(0), 1);
  assert.equal(comboMultiplier(1), 1);
  assert.equal(comboMultiplier(4), 1);
  assert.equal(comboMultiplier(5), 2);
  assert.equal(comboMultiplier(10), 3);
  assert.equal(comboMultiplier(15), 4);
  assert.equal(comboMultiplier(20), 5);
  assert.equal(comboMultiplier(24), 5);
  assert.equal(comboMultiplier(100), 5);
});

test('得分 =（基础分 + 靶心加成）× 倍率', () => {
  assert.equal(hitPoints(0, false), 10);
  assert.equal(hitPoints(0, true), 15);
  assert.equal(hitPoints(4, true), 15); // 4 连击仍 ×1
  assert.equal(hitPoints(5, false), 20); // 10×2
  assert.equal(hitPoints(5, true), 30); // (10+5)×2
  assert.equal(hitPoints(19, false), 40); // 19 连击 ×4
  assert.equal(hitPoints(20, false), 50); // 20 连击起 ×5
});

test('靶子随进度缩小并钳制', () => {
  assert.equal(targetScale(0), 1);
  assert.equal(Math.abs(targetScale(1) - 0.78) < 1e-9, true);
  assert.equal(targetScale(-1), 1);
  assert.equal(targetScale(2), 0.78);
});

test('排雷模式炸弹数随进度增加，经典模式没有炸弹', () => {
  for (const progress of [0, 0.2, 0.5, 0.9]) {
    assert.equal(decoyCount('classic', progress), 0);
  }
  assert.equal(decoyCount('sweep', 0.2), 1);
  assert.equal(decoyCount('sweep', 0.5), 2);
  assert.equal(decoyCount('sweep', 0.9), 3);
});

test('正中靶心按半径 34% 判定', () => {
  assert.equal(isBullseye(0, 0, 36), true);
  assert.equal(isBullseye(12, 0, 36), true); // 阈值 12.24
  assert.equal(isBullseye(13, 0, 36), false);
  assert.equal(isBullseye(10, 10, 36), false); // 约 14.1
});

test('反应速度分级', () => {
  assert.equal(reactionGrade(0), '—');
  assert.equal(reactionGrade(300), '闪电');
  assert.equal(reactionGrade(400), '敏捷');
  assert.equal(reactionGrade(600), '稳健');
  assert.equal(reactionGrade(900), '从容');
});

test('布点互不重叠且留在场地内', () => {
  const spots = pickPositions(400, 300, 72, 3, [], Math.random);
  assert.equal(spots.length, 3);
  for (const spot of spots) {
    assert.ok(spot.x >= 18 && spot.x <= 400 - 72 - 18);
    assert.ok(spot.y >= 18 && spot.y <= 300 - 72 - 18);
  }
  for (let i = 0; i < spots.length; i += 1) {
    for (let j = i + 1; j < spots.length; j += 1) {
      const dx = spots[i].x + 36 - (spots[j].x + 36);
      const dy = spots[i].y + 36 - (spots[j].y + 36);
      assert.ok(Math.hypot(dx, dy) >= 72 + 14, '两个靶子中心距必须足够');
    }
  }
});

test('场地太小放不下时安全返回部分结果', () => {
  const spots = pickPositions(60, 60, 72, 5, [], Math.random);
  assert.ok(Array.isArray(spots));
  assert.ok(spots.length < 5);
});

test('避开已占用位置', () => {
  const occupied = [{ x: 100, y: 100, size: 72 }];
  const spots = pickPositions(600, 600, 72, 1, occupied, Math.random);
  for (const spot of spots) {
    const dx = spot.x + 36 - (occupied[0].x + 36);
    const dy = spot.y + 36 - (occupied[0].y + 36);
    assert.ok(Math.hypot(dx, dy) >= 72 + 14);
  }
});

test('模式定义', () => {
  assert.deepEqual(MODES.map((item) => item.key), ['classic', 'sweep']);
});
