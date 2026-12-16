import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseCategory, chooseHold, playAiRound } from '../src/yahtzeeAi.js';
import { CATEGORIES, isYahtzee, jokerScore, scoreCategory, scoreWithJoker, totalScore } from '../src/yahtzeeCore.js';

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

test('额外快艇：首次 50 分后，每个后续快艇额外 +100 且可用 Joker', () => {
  const scores = { yahtzee: 50 };
  const dice = [6, 6, 6, 6, 6];
  assert.equal(isYahtzee(dice), true);
  assert.equal(jokerScore(dice, 'full-house', scores), 25);
  assert.equal(jokerScore(dice, 'small-straight', scores), 30);
  assert.equal(jokerScore(dice, 'large-straight', scores), 40);
  const result = scoreWithJoker(dice, 'full-house', scores);
  assert.deepEqual(result, { score: 25, extraBonus: 100 });
  assert.equal(totalScore({ ...scores, 'full-house': result.score, extraYahtzee: result.extraBonus }), 175);
});

test('非额外快艇不触发 +100；首次快艇本身只计 50', () => {
  const dice = [4, 4, 4, 4, 4];
  assert.deepEqual(scoreWithJoker(dice, 'yahtzee', {}), { score: 50, extraBonus: 0 });
  assert.deepEqual(scoreWithJoker(dice, 'chance', { yahtzee: 0 }), { score: 20, extraBonus: 0 });
});
