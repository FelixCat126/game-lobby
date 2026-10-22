import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPuzzle } from '../src/killerSudokuGame.js';

const DIFFICULTIES = [
  { key: 'easy', label: '入门', cageCount: 18, peekCount: 2 },
  { key: 'normal', label: '进阶', cageCount: 28, peekCount: 1 },
  { key: 'hard', label: '大师', cageCount: 38, peekCount: 0 },
];

test('杀手数独：笼生成覆盖全部 81 格且无孤儿格（回归：visited 提前标记导致 cageMap 空洞）', () => {
  for (const diff of DIFFICULTIES) {
    for (let run = 0; run < 60; run += 1) {
      const { cages, cageMap, solution } = buildPuzzle(diff);
      // 每格都属于一个真实存在的笼
      for (let r = 0; r < 9; r += 1) {
        for (let c = 0; c < 9; c += 1) {
          const idx = cageMap[r][c];
          assert.ok(Number.isInteger(idx), `${diff.key}#${run}: (${r},${c}) 无笼`);
          assert.ok(cages[idx], `${diff.key}#${run}: (${r},${c}) 笼索引 ${idx} 悬空`);
        }
      }
      // 笼大小合法、数字不重复、和正确
      for (const cage of cages) {
        assert.ok(cage.cells.length >= 1 && cage.cells.length <= 4, `笼大小越界: ${cage.cells.length}`);
        const values = cage.cells.map(([r, c]) => solution[r][c]);
        assert.equal(new Set(values).size, values.length, `笼内数字重复: ${values}`);
        assert.equal(cage.sum, values.reduce((a, b) => a + b, 0), '笼和与解不一致');
      }
      // cageMap 与 cages 双向一致
      cages.forEach((cage, i) => {
        for (const [r, c] of cage.cells) {
          assert.equal(cageMap[r][c], i, 'cageMap 与笼格不对应');
        }
      });
    }
  }
});

test('杀手数独：解盘本身是合法数独', () => {
  for (let run = 0; run < 20; run += 1) {
    const { solution } = buildPuzzle(DIFFICULTIES[1]);
    const isUnit = (arr) => new Set(arr).size === 9 && arr.every((v) => v >= 1 && v <= 9);
    for (let i = 0; i < 9; i += 1) {
      assert.ok(isUnit(solution[i]), `第 ${i} 行非法`);
      assert.ok(isUnit(solution.map((row) => row[i])), `第 ${i} 列非法`);
    }
    for (let br = 0; br < 9; br += 3) {
      for (let bc = 0; bc < 9; bc += 3) {
        const box = [];
        for (let r = br; r < br + 3; r += 1) {
          for (let c = bc; c < bc + 3; c += 1) box.push(solution[r][c]);
        }
        assert.ok(isUnit(box), `宫 (${br},${bc}) 非法`);
      }
    }
  }
});

test('杀手数独：提示格数量符合难度配置', () => {
  for (const diff of DIFFICULTIES) {
    const { puzzle, solution } = buildPuzzle(diff);
    let peeks = 0;
    for (let r = 0; r < 9; r += 1) {
      for (let c = 0; c < 9; c += 1) {
        if (puzzle[r][c] !== 0) {
          peeks += 1;
          assert.equal(puzzle[r][c], solution[r][c], '提示格必须与解一致');
        }
      }
    }
    assert.ok(peeks <= diff.peekCount, `${diff.key} 提示格 ${peeks} 超过配置 ${diff.peekCount}`);
  }
});
