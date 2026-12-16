export const CATEGORIES = [
  { key: 'ones', label: '1 点', group: 'upper', hint: '所有 1 的总和', face: 1 },
  { key: 'twos', label: '2 点', group: 'upper', hint: '所有 2 的总和', face: 2 },
  { key: 'threes', label: '3 点', group: 'upper', hint: '所有 3 的总和', face: 3 },
  { key: 'fours', label: '4 点', group: 'upper', hint: '所有 4 的总和', face: 4 },
  { key: 'fives', label: '5 点', group: 'upper', hint: '所有 5 的总和', face: 5 },
  { key: 'sixes', label: '6 点', group: 'upper', hint: '所有 6 的总和', face: 6 },
  { key: 'three-kind', label: '三条', group: 'lower', hint: '同一骰面至少 3 颗，计全部点数' },
  { key: 'four-kind', label: '四条', group: 'lower', hint: '同一骰面至少 4 颗，计全部点数' },
  { key: 'full-house', label: '葫芦', group: 'lower', hint: '三张 + 一对，固定 25 分' },
  { key: 'small-straight', label: '小顺', group: 'lower', hint: '四个连续骰面，固定 30 分' },
  { key: 'large-straight', label: '大顺', group: 'lower', hint: '五个连续骰面，固定 40 分' },
  { key: 'yahtzee', label: '快艇', group: 'lower', hint: '五颗相同，固定 50 分' },
  { key: 'chance', label: '杂点', group: 'lower', hint: '任意组合，计全部点数' }
];

export function scoreCategory(dice, key) {
  const counts = new Map();
  dice.forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
  const countList = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const total = dice.reduce((sum, v) => sum + v, 0);
  const faces = new Set(dice);
  const upperSum = (face) => dice.filter((v) => v === face).reduce((sum, v) => sum + v, 0);
  switch (key) {
    case 'ones': return upperSum(1);
    case 'twos': return upperSum(2);
    case 'threes': return upperSum(3);
    case 'fours': return upperSum(4);
    case 'fives': return upperSum(5);
    case 'sixes': return upperSum(6);
    case 'three-kind': return countList[0][1] >= 3 ? total : 0;
    case 'four-kind': return countList[0][1] >= 4 ? total : 0;
    case 'full-house': return countList[0][1] === 3 && countList[1]?.[1] === 2 ? 25 : 0;
    case 'small-straight': return [[1,2,3,4],[2,3,4,5],[3,4,5,6]].some((run) => run.every((f) => faces.has(f))) ? 30 : 0;
    case 'large-straight': return [[1,2,3,4,5],[2,3,4,5,6]].some((run) => run.every((f) => faces.has(f))) ? 40 : 0;
    case 'yahtzee': return countList[0][1] === 5 ? 50 : 0;
    case 'chance': return total;
    default: return 0;
  }
}

export function isYahtzee(dice) {
  return dice.length === 5 && dice.every((value) => value === dice[0]);
}

/** Joker：首次快艇已用后，后续快艇可在葫芦/小顺/大顺按固定分计；其他格按普通规则 */
export function jokerScore(dice, key, scores = {}) {
  if (scores.yahtzee !== undefined && isYahtzee(dice)) {
    if (key === 'full-house') return 25;
    if (key === 'small-straight') return 30;
    if (key === 'large-straight') return 40;
  }
  return scoreCategory(dice, key);
}

/** 每次额外快艇（首次 50 分快艇之后）都加 100，不限计分格 */
export function scoreWithJoker(dice, key, scores = {}) {
  const score = jokerScore(dice, key, scores);
  const extraBonus = scores.yahtzee === 50 && isYahtzee(dice) ? 100 : 0;
  return { score, extraBonus };
}

export function upperSubtotal(scores) {
  return CATEGORIES.filter((c) => c.group === 'upper').reduce((sum, c) => sum + (scores[c.key] ?? 0), 0);
}

export function totalScore(scores) {
  return CATEGORIES.reduce((sum, c) => sum + (scores[c.key] ?? 0), 0)
    + (upperSubtotal(scores) >= 63 ? 35 : 0)
    + (scores.extraYahtzee ?? 0);
}
