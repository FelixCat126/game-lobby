import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPuzzle, solveKiller } from '../src/killerSudokuGame.js';

const DIFFICULTIES = [
  { key: 'easy', label: '入门', minSize: 1, maxSize: 3, givens: 8, attempts: 1 },
  { key: 'normal', label: '进阶', minSize: 2, maxSize: 3, givens: 3, attempts: 3 },
  { key: 'hard', label: '大师', minSize: 2, maxSize: 5, givens: 0, attempts: 8 },
];
const RUNS = 6;

test('杀手数独：笼生成覆盖全部 81 格且无孤儿格（回归：visited 提前标记导致 cageMap 空洞）', () => {
  for (const diff of DIFFICULTIES) {
    for (let run = 0; run < RUNS; run += 1) {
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
        assert.ok(cage.cells.length >= 1 && cage.cells.length <= diff.maxSize, `笼大小越界: ${cage.cells.length}`);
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
  for (let run = 0; run < RUNS; run += 1) {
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

test('杀手数独：已知数不少于难度配置，且与解一致', () => {
  for (const diff of DIFFICULTIES) {
    const { puzzle, solution } = buildPuzzle(diff);
    let givens = 0;
    for (let r = 0; r < 9; r += 1) {
      for (let c = 0; c < 9; c += 1) {
        if (puzzle[r][c] !== 0) {
          givens += 1;
          assert.equal(puzzle[r][c], solution[r][c], '已知数必须与解一致');
        }
      }
    }
    assert.ok(givens >= diff.givens, `${diff.key} 已知数 ${givens} 少于配置 ${diff.givens}`);
  }
});

test('杀手数独：生成的题目有且只有一个解', () => {
  for (const diff of DIFFICULTIES) {
    for (let run = 0; run < RUNS; run += 1) {
      const { puzzle, cages, cageMap, solution } = buildPuzzle(diff);
      const found = solveKiller(puzzle, cages, cageMap, 2, 2000000);
      assert.ok(!found.aborted, `${diff.key}#${run} 验证求解超时`);
      assert.equal(found.length, 1, `${diff.key}#${run} 应恰好一个解，实际 ${found.length}`);
      assert.deepEqual(found[0], solution, `${diff.key}#${run} 唯一解应与生成解一致`);
    }
  }
});
