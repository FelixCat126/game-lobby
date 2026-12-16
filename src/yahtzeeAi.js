import { CATEGORIES, scoreCategory, scoreWithJoker, upperSubtotal, totalScore } from './yahtzeeCore.js?v=cea356fde805';

const SACRIFICE_COST = { yahtzee: 30, 'large-straight': 22, 'small-straight': 10, 'full-house': 16, 'four-kind': 9, 'three-kind': 5 };

function categoryUtility(dice, scores, key, remainingRounds = 13) {
  const { score, extraBonus } = scoreWithJoker(dice, key, scores);
  const category = CATEGORIES.find((item) => item.key === key);
  const urgency = 1 / Math.max(1, remainingRounds);
  let utility = (score + extraBonus) * (1 + urgency * 0.45);
  if (category?.group === 'upper') {
    const before = upperSubtotal(scores);
    const target = category.face * 3;
    utility += Math.min(score, target) * (0.45 - urgency * 0.2);
    if (before < 63 && before + score >= 63) utility += 35;
    if (score >= target) utility += 5;
  }
  if (score === 0) utility -= (SACRIFICE_COST[key] ?? 0) * (1 - urgency * 0.5);
  return utility;
}

export function chooseCategory(dice, scores, level = 2, rng = Math.random) {
  const available = CATEGORIES.filter((category) => scores[category.key] === undefined);
  if (!available.length) return null;
  if (level === 1) {
    const positive = available.filter((category) => scoreCategory(dice, category.key) > 0);
    const pool = positive.length ? positive : available;
    return pool[Math.floor(rng() * pool.length)].key;
  }
  return available.map((category) => ({
    key: category.key,
    value: categoryUtility(dice, scores, category.key)
  })).sort((a, b) => b.value - a.value)[0].key;
}

function heuristicHold(dice) {
  const counts = new Map();
  dice.forEach((value) => counts.set(value, (counts.get(value) || 0) + 1));
  const bestFace = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
  const faces = [...counts.keys()].sort((a, b) => a - b);
  const straightRuns = [[1,2,3,4,5],[2,3,4,5,6],[1,2,3,4],[2,3,4,5],[3,4,5,6]];
  const bestRun = straightRuns.find((run) => run.filter((face) => faces.includes(face)).length >= 4);
  if (counts.get(bestFace) < 2 && bestRun) {
    const used = new Set();
    return dice.map((value) => {
      if (!bestRun.includes(value) || used.has(value)) return false;
      used.add(value);
      return true;
    });
  }
  return dice.map((value) => value === bestFace);
}

function bestOutcomeValue(dice, scores) {
  const remainingRounds = Math.max(1, CATEGORIES.filter((category) => scores[category.key] === undefined).length);
  let best = -Infinity;
  for (const category of CATEGORIES) {
    if (scores[category.key] !== undefined) continue;
    best = Math.max(best, categoryUtility(dice, scores, category.key, remainingRounds));
  }
  return best;
}

/** 精确枚举未锁骰子的所有下一掷结果，返回锁骰后的期望最大计分效用 */
export function expectedHoldValue(dice, held, scores) {
  const indices = held.map((keep, index) => keep ? -1 : index).filter((index) => index >= 0);
  if (!indices.length) return bestOutcomeValue(dice, scores);
  let total = 0;
  let outcomes = 0;
  const next = [...dice];
  function dfs(position) {
    if (position === indices.length) {
      total += bestOutcomeValue(next, scores);
      outcomes += 1;
      return;
    }
    const index = indices[position];
    for (let face = 1; face <= 6; face += 1) {
      next[index] = face;
      dfs(position + 1);
    }
  }
  dfs(0);
  return total / outcomes;
}

export function chooseHold(dice, scores, level = 2) {
  if (level === 1) return heuristicHold(dice);
  if (level === 2) {
    // 进阶比较启发式与“全部重掷”的一步期望，避免明显死守差组合
    const heuristic = heuristicHold(dice);
    const candidates = [heuristic, [false, false, false, false, false], [true, true, true, true, true]];
    let best = heuristic;
    let bestValue = -Infinity;
    for (const held of candidates) {
      const value = expectedHoldValue(dice, held, scores);
      if (value > bestValue) { bestValue = value; best = held; }
    }
    return best;
  }
  let best = heuristicHold(dice);
  let bestValue = -Infinity;
  for (let mask = 0; mask < 32; mask += 1) {
    const held = dice.map((_, index) => Boolean(mask & (1 << index)));
    const value = expectedHoldValue(dice, held, scores);
    if (value > bestValue) { bestValue = value; best = held; }
  }
  return best;
}

/** 电脑独立完成一轮三掷；返回计分选择与过程摘要 */
export function playAiRound(scores, level = 2, rng = Math.random) {
  let dice = Array.from({ length: 5 }, () => 1 + Math.floor(rng() * 6));
  let held = [false, false, false, false, false];
  const steps = [];
  for (let roll = 0; roll < 2; roll += 1) {
    held = chooseHold(dice, scores, level);
    steps.push({ dice: [...dice], held: [...held] });
    dice = dice.map((value, index) => held[index] ? value : 1 + Math.floor(rng() * 6));
  }
  const key = chooseCategory(dice, scores, level, rng);
  const { score, extraBonus } = scoreWithJoker(dice, key, scores);
  const nextScores = { ...scores, [key]: score };
  if (extraBonus) nextScores.extraYahtzee = (nextScores.extraYahtzee ?? 0) + extraBonus;
  return { key, score, extraBonus, dice, steps, total: totalScore(nextScores) };
}
