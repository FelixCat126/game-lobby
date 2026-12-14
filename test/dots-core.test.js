import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEdge, givesAwayBox, chooseAiEdge, other } from '../src/dotsGame.js';

function fresh(current = 'two') {
  return {
    hEdges: Array.from({ length: 6 }, () => Array(5).fill(null)),
    vEdges: Array.from({ length: 5 }, () => Array(6).fill(null)),
    boxes: Array.from({ length: 5 }, () => Array(5).fill(null)),
    current
  };
}

test('点格棋补格后继续，未补格才换人', () => {
  const state = fresh();
  applyEdge(state, { type: 'h', x: 0, y: 0 }, 'two');
  assert.equal(state.current, 'one');
  state.current = 'two';
  applyEdge(state, { type: 'h', x: 0, y: 1 }, 'two');
  applyEdge(state, { type: 'v', x: 0, y: 0 }, 'two');
  assert.equal(state.current, 'one');
  state.current = 'two';
  const claimed = applyEdge(state, { type: 'v', x: 1, y: 0 }, 'two');
  assert.equal(claimed.length, 1);
  assert.equal(state.boxes[0][0], 'two');
  assert.equal(state.current, 'two');
});

test('点格棋区分自己补格与给对手送格', () => {
  const state = fresh();
  applyEdge(state, { type: 'h', x: 0, y: 0 }, 'one');
  state.current = 'two';
  assert.equal(givesAwayBox(state, { type: 'h', x: 0, y: 1 }, 'two'), false);
  applyEdge(state, { type: 'h', x: 0, y: 1 }, 'one');
  state.current = 'two';
  assert.equal(givesAwayBox(state, { type: 'v', x: 0, y: 0 }, 'two'), true, '第三条边会送第四条边');
  applyEdge(state, { type: 'v', x: 0, y: 0 }, 'one');
  state.current = 'two';
  assert.equal(givesAwayBox(state, { type: 'v', x: 1, y: 0 }, 'two'), false, '第四条边是自己得分');
});

test('点格棋 AI 返回合法边且不修改原状态', () => {
  const state = fresh();
  const before = JSON.stringify(state);
  for (const level of [1, 2, 3]) {
    const edge = chooseAiEdge(state, level, () => 0);
    assert.ok(edge);
    const target = edge.type === 'h' ? state.hEdges[edge.y][edge.x] : state.vEdges[edge.y][edge.x];
    assert.equal(target, null);
  }
  assert.equal(JSON.stringify(state), before);
  assert.equal(other('one'), 'two');
  assert.equal(other('two'), 'one');
});

test('点格棋被迫送格时会计算连锁而不报未定义函数', () => {
  const state = fresh();
  // 构造第一格已有三边，AI 只剩会给对手补格的边时也必须正常返回
  state.hEdges[0][0] = 'one';
  state.hEdges[1][0] = 'one';
  state.vEdges[0][0] = 'one';
  for (let y = 0; y < 6; y += 1) for (let x = 0; x < 5; x += 1) if (!(y <= 1 && x === 0)) state.hEdges[y][x] = 'one';
  for (let y = 0; y < 5; y += 1) for (let x = 0; x < 6; x += 1) if (!(y === 0 && x <= 1)) state.vEdges[y][x] = 'one';
  const edge = chooseAiEdge(state, 3, () => 0);
  assert.ok(edge);
});

import { DOTS_DIAGNOSTICS } from '../src/dotsGame.js';

test('点格棋大师优先补格并保持额外回合', () => {
  const state = fresh();
  state.hEdges[0][0] = 'one';
  state.hEdges[1][0] = 'one';
  state.vEdges[0][0] = 'one';
  const edge = chooseAiEdge(state, 3, () => 0);
  assert.deepEqual(edge, { type: 'v', x: 1, y: 0 });
});

test('点格棋小残局可完成精确搜索', () => {
  const state = fresh();
  // 只留最后一格的四条边，其余边全部占用
  for (let y = 0; y < 6; y += 1) for (let x = 0; x < 5; x += 1) state.hEdges[y][x] = 'one';
  for (let y = 0; y < 5; y += 1) for (let x = 0; x < 6; x += 1) state.vEdges[y][x] = 'one';
  state.hEdges[0][0] = null; state.hEdges[1][0] = null; state.vEdges[0][0] = null; state.vEdges[0][1] = null;
  const edge = chooseAiEdge(state, 3, () => 0);
  assert.ok(edge);
  assert.equal(DOTS_DIAGNOSTICS.exact, true);
});
