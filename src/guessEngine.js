/**
 * 猜数字引擎（guessEngine.js）— 纯逻辑，不碰 DOM
 *
 * 区间收缩、冷热提示、限次预算与教练点评。
 *
 * 为什么没有「与 AI 对决」：双方轮流猜同一个数、提示公开时，动态规划可证
 * 行动方胜率 V(S) = max_i [1/S + (L/S)(1 − V(L)) + (R/S)(1 − V(R))] 在 S 为偶数时
 * 恒等于 1/2，且每个位置都是最优解——怎么猜都是硬币，没有决策空间，所以不做。
 */

export const RANGES = [
  { key: '50', label: '入门', max: 50 },
  { key: '100', label: '经典', max: 100 },
  { key: '500', label: '进阶', max: 500 },
  { key: '1000', label: '大师', max: 1000 }
];

export const MODES = [
  { key: 'classic', label: '经典' },
  { key: 'limited', label: '限次挑战' }
];

export const HEAT_LEVELS = {
  hit: { icon: '🎯', text: '正中' },
  blazing: { icon: '🌋', text: '近在咫尺' },
  hot: { icon: '🔥', text: '很热' },
  warm: { icon: '🌡️', text: '温热' },
  cold: { icon: '🧊', text: '很冷' }
};

export const GRADES = {
  perfect: { icon: '🏆', text: '完美推理' },
  great: { icon: '👏', text: '干净利落' },
  good: { icon: '👍', text: '稳步逼近' },
  keep: { icon: '💪', text: '再接再厉' }
};

/** 在 1..max 内随机取一个隐藏数 */
export function randomTarget(max, rng = Math.random) {
  return Math.floor(rng() * max) + 1;
}

/** 二分法在 1..max 内保证命中最多次数 */
export function optimalGuessCount(max) {
  let count = 0;
  let covered = 1;
  while (covered < max) {
    covered *= 2;
    count += 1;
  }
  return count;
}

/** 限次挑战的猜测预算：比理论保证次数多留 2 次容错 */
export function attemptBudget(max) {
  return optimalGuessCount(max) + 2;
}

export function rangeFor(max) {
  return RANGES.find((item) => item.max === max) || RANGES[1];
}

/** 区间刻度：均分 5 档的实际数字（如 1-100 → 1 / 25 / 50 / 75 / 100） */
export function scaleTicks(max, segments = 4) {
  return Array.from({ length: segments + 1 }, (_, index) => 1 + Math.floor(((max - 1) * index) / segments));
}

/** 处理一次猜测，返回新的区间与方向 */
export function applyGuess({ low, high, target }, value) {
  if (value === target) {
    return { low, high, dir: 'hit' };
  }
  if (value < target) {
    return { low: Math.max(low, value + 1), high, dir: 'low' };
  }
  return { low, high: Math.min(high, value - 1), dir: 'high' };
}

/** 冷热：按与答案的距离占整个区间的比例分档 */
export function heatFor(value, target, max) {
  const distance = Math.abs(value - target);
  if (distance === 0) {
    return 'hit';
  }
  const ratio = distance / Math.max(1, max - 1);
  if (ratio <= 0.02) {
    return 'blazing';
  }
  if (ratio <= 0.08) {
    return 'hot';
  }
  if (ratio <= 0.2) {
    return 'warm';
  }
  return 'cold';
}

/**
 * 单步效率：这次猜测排除了多少候选数（0–1）。
 * 区间外的猜测什么都排除不了。
 */
export function stepEfficiency(before, after, inside) {
  if (!inside || before <= 0) {
    return 0;
  }
  return Math.max(0, 1 - after / before);
}

/**
 * 教练点评：按理论保证次数定级，并计算每次猜测平均排除了多少可能性。
 * steps: [{ before, after, inside }]
 */
export function coachReport(tries, max, steps = []) {
  const bound = optimalGuessCount(max);
  const diff = tries - bound;
  const grade = diff <= 0 ? 'perfect' : diff <= 1 ? 'great' : diff <= 3 ? 'good' : 'keep';
  const efficiency = steps.length
    ? steps.reduce((sum, step) => sum + stepEfficiency(step.before, step.after, step.inside), 0) / steps.length
    : 0;
  return { grade, bound, efficiency };
}

/** 单步教练话术 */
export function stepAdvice(step) {
  const efficiency = stepEfficiency(step.before, step.after, step.inside);
  const percent = Math.round(efficiency * 100);
  if (!step.inside) {
    return '这一步落在已知范围之外，什么都没排除——先看区间再出手。';
  }
  if (percent >= 49) {
    return `这一步排除了 ${percent}% 的可能性，正中要害。`;
  }
  if (percent >= 35) {
    return `这一步排除了 ${percent}% 的可能性，接近最优的 50%。`;
  }
  return `这一步只排除了 ${percent}%，猜区间中点能稳定排除一半。`;
}
