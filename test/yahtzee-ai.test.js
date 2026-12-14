import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseCategory, chooseHold, playAiRound } from '../src/yahtzeeAi.js';
import { CATEGORIES, scoreCategory } from '../src/yahtzeeCore.js';

test('快艇骰子 AI 会识别明显高分计分格', () => {
  assert.equal(chooseCategory([6,6,6,6,6], {}, 3), 'yahtzee');
  assert.equal(chooseCategory([1,2,3,4,5], {}, 3), 'large-straight');
});

test('四颗同点时大师保留同点骰', () => {
  const held = chooseHold([6,6,6,6,2], {}, 3);
  assert.deepEqual(held, [true,true,true,true,false]);
});

test('电脑独立一轮不会修改传入计分卡', () => {
  const scores = { ones: 3 };
  const before = JSON.stringify(scores);
  const result = playAiRound(scores, 3, () => 0.99);
  assert.ok(CATEGORIES.some((c) => c.key === result.key));
  assert.equal(result.score, scoreCategory(result.dice, result.key));
  assert.equal(JSON.stringify(scores), before);
});

test('电脑能完成 13 轮独立比分', () => {
  const scores = {};
  for (let round = 0; round < 13; round += 1) {
    const result = playAiRound(scores, 2, () => 0.42);
    assert.equal(scores[result.key], undefined);
    scores[result.key] = result.score;
  }
  assert.equal(Object.keys(scores).length, 13);
});
