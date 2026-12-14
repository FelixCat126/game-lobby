import test from 'node:test';
import assert from 'node:assert/strict';
import { solve24, isSolvable24 } from '../src/twentyFourSolver.js';

const evaluate = (expr) => Function(`"use strict";return (${expr})`)();

test('24 点求解使用全部数字且结果正确', () => {
  for (const nums of [[1, 2, 3, 4], [3, 3, 8, 8], [5, 5, 5, 1], [2, 3, 4, 6]]) {
    const expr = solve24(nums);
    assert.ok(expr, `${nums} 应有解`);
    assert.ok(Math.abs(evaluate(expr) - 24) < 1e-8, `${expr} 应等于 24`);
    const used = (expr.match(/\d+/g) || []).map(Number).sort((a, b) => a - b);
    assert.deepEqual(used, [...nums].sort((a, b) => a - b));
  }
});

test('24 点覆盖非左结合与分数括号', () => {
  assert.equal(solve24([1, 1, 1, 1]), null);
  assert.equal(isSolvable24([1, 1, 1, 1]), false);
  assert.match(solve24([3, 3, 8, 8]), /\//);
  assert.match(solve24([5, 5, 5, 1]), /\//);
});

test('掼蛋同种子发牌完全一致', async () => {
  const { createMatch, deal } = await import('../src/guandan/match.js');
  const a = createMatch(); const b = createMatch();
  deal(a, 123456); deal(b, 123456);
  assert.deepEqual(a.table.hands, b.table.hands);
  deal(a, 123457);
  assert.notDeepEqual(a.table.hands, b.table.hands);
});
