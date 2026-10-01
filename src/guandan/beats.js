/**
 * 掼蛋压牌比较（beats.js）— 江苏规则
 *
 * canBeat(challenger, current, levelRank)：
 * - 同牌型比 key（key 已含级牌加成）
 * - 普通牌型可被任意炸弹/同花顺/天王炸压
 * - 炸弹层级：4 炸 < 5 炸 < 同花顺 < 6 炸 < 7 炸 < 8 炸 < 天王炸
 *   即同花顺压 4-5 炸；6-8 炸压同花顺
 * - 天王炸压一切
 */

const BOMB_LEVEL = {
  bomb4: 4,
  bomb5: 5,
  flush: 6,
  bomb6: 7,
  bomb7: 8,
  bomb8: 9,
  superBomb: 10
};

function bombLevelOf(combo) {
  if (combo.type === 'superBomb') return BOMB_LEVEL.superBomb;
  if (combo.type === 'flush') return BOMB_LEVEL.flush;
  if (combo.type === 'bomb') {
    if (combo.count === 4) return BOMB_LEVEL.bomb4;
    if (combo.count === 5) return BOMB_LEVEL.bomb5;
    if (combo.count === 6) return BOMB_LEVEL.bomb6;
    if (combo.count === 7) return BOMB_LEVEL.bomb7;
    if (combo.count === 8) return BOMB_LEVEL.bomb8;
  }
  return 0;
}

export function canBeat(challenger, current, levelRank) {
  if (!challenger || !current) return false;

  // 天王炸压一切
  if (challenger.type === 'superBomb') {
    return current.type !== 'superBomb';
  }
  if (current.type === 'superBomb') {
    return false;
  }

  // 双方都非天王炸时，炸弹层级比较
  const challengerBombLevel = bombLevelOf(challenger);
  const currentBombLevel = bombLevelOf(current);
  const challengerIsBomb = challengerBombLevel > 0;
  const currentIsBomb = currentBombLevel > 0;

  if (challengerIsBomb && !currentIsBomb) {
    return true;
  }
  if (!challengerIsBomb && currentIsBomb) {
    return false;
  }
  if (challengerIsBomb && currentIsBomb) {
    if (challengerBombLevel !== currentBombLevel) {
      return challengerBombLevel > currentBombLevel;
    }
    // 同层级炸弹：比张数（4 炸之间比点数）或同花顺比顶张
    if (challenger.type === 'flush' && current.type === 'flush') {
      return challenger.key > current.key;
    }
    if (challenger.type === 'bomb' && current.type === 'bomb') {
      if (challenger.count !== current.count) {
        return challenger.count > current.count;
      }
      return challenger.rank > current.rank;
    }
    return false;
  }

  // 普通牌型：同牌型 + 同张数 + key 更大
  if (challenger.type !== current.type) {
    return false;
  }
  if (challenger.count !== current.count) {
    return false;
  }
  return challenger.key > current.key;
}
