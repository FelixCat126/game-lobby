/**
 * 俄罗斯方块计分与 T-spin 判定（纯逻辑）
 * 采用 Guideline 常见规则：普通消行、Tetris 四消、T-spin、Back-to-Back、连击。
 */

export const LINE_SCORE = [0, 100, 300, 500, 800];
export const TSPIN_SCORE = [400, 800, 1200, 1600];
export const TSPIN_MINI_SCORE = [100, 200, 400, 400];

/** 四消或完整 T-spin 消行属于 B2B 计分项 */
export function isDifficultClear(cleared, tSpin) {
  return cleared === 4 || (cleared > 0 && tSpin === 'full');
}

/**
 * 计算一次锁定得分。
 * combo 是本次之前的连续消行数（-1 表示尚未连击），返回新的 combo 与 b2b。
 */
export function scoreLock({ cleared, level = 1, combo = -1, b2b = false, tSpin = null }) {
  const safeLevel = Math.max(1, level);
  const difficult = isDifficultClear(cleared, tSpin);
  let base = 0;

  if (tSpin === 'full') {
    base = (TSPIN_SCORE[cleared] ?? TSPIN_SCORE.at(-1)) * safeLevel;
  } else if (tSpin === 'mini') {
    base = (TSPIN_MINI_SCORE[cleared] ?? TSPIN_MINI_SCORE.at(-1)) * safeLevel;
  } else {
    base = (LINE_SCORE[cleared] ?? 0) * safeLevel;
  }

  const b2bApplied = difficult && b2b;
  const b2bBonus = b2bApplied ? Math.floor(base * 0.5) : 0;
  const nextCombo = cleared > 0 ? combo + 1 : -1;
  const comboBonus = cleared > 0 && nextCombo > 0 ? 50 * nextCombo * safeLevel : 0;

  const labels = [];
  if (tSpin === 'full') labels.push('T-spin');
  if (tSpin === 'mini') labels.push('T-spin Mini');
  if (cleared === 4) labels.push('四消');
  else if (cleared > 0 && !tSpin) labels.push(`消 ${cleared} 行`);
  if (b2bApplied) labels.push('B2B');
  if (nextCombo > 0) labels.push(`${nextCombo + 1} 连击`);

  return {
    score: base + b2bBonus + comboBonus,
    combo: nextCombo,
    b2b: cleared > 0 ? difficult : b2b,
    b2bApplied,
    difficult,
    label: labels.join(' · ')
  };
}

/** T 方块中心在 SRS 四个朝向中恒为相对坐标 (1,1) */
export function tCenter(piece) {
  return { x: piece.x + 1, y: piece.y + 1 };
}

/**
 * T-spin 判定：最后一次有效操作是旋转，且中心四个对角至少三个被占。
 * 前方两个角都占为完整 T-spin，只占一个为 Mini；墙外视为占用。
 * front 由 rot 决定：0 上、1 右、2 下、3 左。
 */
export function detectTSpin(board, piece, lastAction, rows = board.length, cols = board[0]?.length ?? 10) {
  if (piece.type !== 'T' || lastAction !== 'rotate') return null;
  const center = tCenter(piece);
  const occupied = (x, y) => x < 0 || x >= cols || y < 0 || y >= rows || board[y][x] !== 0;
  const corners = {
    tl: occupied(center.x - 1, center.y - 1),
    tr: occupied(center.x + 1, center.y - 1),
    bl: occupied(center.x - 1, center.y + 1),
    br: occupied(center.x + 1, center.y + 1)
  };
  const total = Object.values(corners).filter(Boolean).length;
  if (total < 3) return null;

  const frontByRotation = [
    ['tl', 'tr'],
    ['tr', 'br'],
    ['bl', 'br'],
    ['tl', 'bl']
  ];
  const front = frontByRotation[piece.rot] ?? frontByRotation[0];
  const frontCount = front.filter((key) => corners[key]).length;
  return frontCount === 2 ? 'full' : 'mini';
}
