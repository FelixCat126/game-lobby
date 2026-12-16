import test from 'node:test';
import assert from 'node:assert/strict';
import { canDealSpiderRow, spiderScore } from '../src/spiderGame.js';

test('蜘蛛纸牌：所有列非空才能发下一轮，空列或牌堆为空都禁止', () => {
  const full = Array.from({ length: 10 }, () => [{ rank: 'K' }]);
  assert.equal(canDealSpiderRow(full, 3), true);
  const withEmpty = full.map((column, index) => index === 4 ? [] : column);
  assert.equal(canDealSpiderRow(withEmpty, 3), false);
  assert.equal(canDealSpiderRow(full, 0), false);
});

test('蜘蛛纸牌经典计分：500 起步，移动扣分，成套加分', () => {
  assert.equal(spiderScore(0, 0), 500);
  assert.equal(spiderScore(12, 0), 488);
  assert.equal(spiderScore(12, 1), 588);
  assert.equal(spiderScore(80, 8), 1220);
});
