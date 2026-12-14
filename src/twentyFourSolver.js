/** 24 点完整表达式求解器：任意数字排列、运算顺序与括号结构 */

const OPERATORS = ['+', '-', '*', '/'];
const EPS = 1e-8;

function combine(a, b, op) {
  if (op === '+') return a + b;
  if (op === '-') return a - b;
  if (op === '*') return a * b;
  if (op === '/') return Math.abs(b) < EPS ? null : a / b;
  return null;
}

/** 返回一个把全部数字各用一次、结果恰为 24 的算式；无解返回 null */
export function solve24(numbers) {
  if (!Array.isArray(numbers) || numbers.length === 0) return null;
  const initial = numbers.map((value) => ({ value: Number(value), expr: String(value) }));
  if (initial.some((item) => !Number.isFinite(item.value))) return null;

  function dfs(items) {
    if (items.length === 1) return Math.abs(items[0].value - 24) < EPS ? items[0].expr : null;
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const a = items[i];
        const b = items[j];
        const rest = items.filter((_, index) => index !== i && index !== j);
        const candidates = [
          ['+', a, b], ['*', a, b],
          ['-', a, b], ['-', b, a],
          ['/', a, b], ['/', b, a]
        ];
        for (const [op, left, right] of candidates) {
          const value = combine(left.value, right.value, op);
          if (value === null || !Number.isFinite(value)) continue;
          const next = { value, expr: `(${left.expr}${op}${right.expr})` };
          const result = dfs([...rest, next]);
          if (result) return result;
        }
      }
    }
    return null;
  }

  return dfs(initial);
}

export function isSolvable24(numbers) {
  return solve24(numbers) !== null;
}
