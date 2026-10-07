// 三国杀标准版 104 张牌堆定义（构成冻结见 docs/sanguosha-design.md 第二节）

export const SUITS = { SPADE: '♠', CLUB: '♣', HEART: '♥', DIAMOND: '♦' };

const RANK_LABEL = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };

export function rankLabel(rank) {
  return RANK_LABEL[rank] || String(rank);
}

// 牌名 → 类型
export const CARD_TYPES = {
  sha: 'basic', shan: 'basic', tao: 'basic',
  wuzhong: 'trick', chai: 'trick', shunshou: 'trick', juedou: 'trick',
  jiedao: 'trick', wuxie: 'trick', nanman: 'trick', wanjian: 'trick', taoyuan: 'trick', wugu: 'trick',
  lebusishu: 'delay', shandian: 'delay',
  gongnu: 'equip', cixiong: 'equip', qinggang: 'equip', qinglong: 'equip',
  zhangba: 'equip', guanshi: 'equip', fangtian: 'equip', qilin: 'equip',
  bagua: 'equip', horsePlus: 'equip', horseMinus: 'equip',
  jiu: 'basic',
  huogong: 'trick', tiesuo: 'trick', bingliang: 'delay',
  hanbing: 'equip', zhuque: 'equip', guding: 'equip', tengjia: 'equip', baiyin: 'equip'
};

export const CARD_NAMES = {
  sha: '杀', shan: '闪', tao: '桃',
  wuzhong: '无中生有', chai: '过河拆桥', shunshou: '顺手牵羊', juedou: '决斗',
  jiedao: '借刀杀人', wuxie: '无懈可击', nanman: '南蛮入侵', wanjian: '万箭齐发',
  taoyuan: '桃园结义', wugu: '五谷丰登', lebusishu: '乐不思蜀', shandian: '闪电',
  gongnu: '诸葛连弩', cixiong: '雌雄双股剑', qinggang: '青釭剑', qinglong: '青龙偃月刀',
  zhangba: '丈八蛇矛', guanshi: '贯石斧', fangtian: '方天画戟', qilin: '麒麟弓',
  bagua: '八卦阵', horsePlus: '+1马', horseMinus: '-1马',
  jiu: '酒', huogong: '火攻', tiesuo: '铁索连环', bingliang: '兵粮寸断',
  hanbing: '寒冰剑', zhuque: '朱雀羽扇', guding: '古锭刀', tengjia: '藤甲', baiyin: '白银狮子'
};

// 武器攻击范围
export const WEAPON_RANGE = {
  gongnu: 1, cixiong: 2, qinggang: 2, qinglong: 3,
  zhangba: 3, guanshi: 3, fangtian: 4, qilin: 5,
  hanbing: 2, zhuque: 4, guding: 2
};

// 武器名称（展示用）
export const EQUIP_NAMES = {
  gongnu: '诸葛连弩', cixiong: '雌雄双股剑', qinggang: '青釭剑', qinglong: '青龙偃月刀',
  zhangba: '丈八蛇矛', guanshi: '贯石斧', fangtian: '方天画戟', qilin: '麒麟弓',
  bagua: '八卦阵', hanbing: '寒冰剑', zhuque: '朱雀羽扇', guding: '古锭刀',
  tengjia: '藤甲', baiyin: '白银狮子'
};

export const HORSE_NAMES = {
  horseMinus: ['赤兔', '大宛', '紫骍'],
  horsePlus: ['的卢', '绝影', '爪黄飞电']
};

// [花色, 点数] 枚举（计数对齐标准版）
const SHA_SPEC = [
  ['♠', 7], ['♠', 8], ['♠', 8], ['♠', 9], ['♠', 9], ['♠', 10], ['♠', 10],
  ['♣', 2], ['♣', 3], ['♣', 3], ['♣', 4], ['♣', 4], ['♣', 5], ['♣', 5],
  ['♣', 6], ['♣', 6], ['♣', 7], ['♣', 8], ['♣', 9], ['♣', 10], ['♣', 11],
  ['♥', 10], ['♥', 10], ['♥', 11],
  ['♦', 2], ['♦', 2], ['♦', 3], ['♦', 3], ['♦', 4], ['♦', 5]
];

// 军争属性杀（官方军争篇：火杀×5、雷杀×9）
const FIRE_SHA_SPEC = [['♥', 4], ['♥', 7], ['♥', 10], ['♦', 4], ['♦', 5]];
const THUNDER_SHA_SPEC = [['♠', 5], ['♠', 6], ['♠', 8], ['♠', 9], ['♣', 6], ['♣', 7], ['♣', 8], ['♣', 9], ['♣', 10]];

const SHAN_SPEC = [
  ['♦', 2], ['♦', 2], ['♦', 3], ['♦', 3], ['♦', 4], ['♦', 4], ['♦', 5],
  ['♦', 5], ['♦', 6], ['♦', 6], ['♦', 7], ['♦', 8], ['♦', 9], ['♦', 10], ['♦', 13]
];

const TAO_SPEC = [['♥', 3], ['♥', 4], ['♥', 5], ['♥', 6], ['♥', 7], ['♥', 8], ['♥', 9], ['♥', 12]];

const TRICK_SPEC = [
  ['wuzhong', [['♥', 7], ['♥', 8], ['♥', 9], ['♥', 11]]],
  ['chai', [['♠', 3], ['♠', 4], ['♠', 12], ['♣', 3], ['♣', 4], ['♣', 5]]],
  ['shunshou', [['♠', 4], ['♦', 3], ['♦', 4], ['♦', 12], ['♣', 4]]],
  ['juedou', [['♠', 1], ['♣', 1], ['♦', 1]]],
  ['jiedao', [['♣', 12], ['♣', 13]]],
  ['wuxie', [['♠', 11], ['♣', 10], ['♦', 12], ['♦', 13]]],
  ['nanman', [['♠', 7], ['♠', 13], ['♣', 7]]],
  ['wanjian', [['♥', 1]]],
  ['taoyuan', [['♥', 1]]],
  ['wugu', [['♥', 3], ['♥', 4]]],
  ['lebusishu', [['♠', 6], ['♣', 6], ['♦', 6]]],
  ['shandian', [['♠', 4], ['♥', 12]]],
  ['huogong', [['♥', 2], ['♥', 3], ['♦', 12]]],
  ['tiesuo', [['♠', 11], ['♠', 12], ['♣', 10], ['♣', 11], ['♣', 12], ['♣', 13]]],
  ['bingliang', [['♠', 10], ['♣', 3], ['♣', 4]]]
];

const EQUIP_SPEC = [
  ['gongnu', 'weapon', [['♣', 1], ['♦', 1]]],
  ['cixiong', 'weapon', [['♠', 2]]],
  ['qinggang', 'weapon', [['♠', 6]]],
  ['qinglong', 'weapon', [['♠', 5]]],
  ['zhangba', 'weapon', [['♠', 12]]],
  ['guanshi', 'weapon', [['♦', 5]]],
  ['fangtian', 'weapon', [['♦', 12]]],
  ['qilin', 'weapon', [['♥', 5]]],
  ['bagua', 'armor', [['♠', 2], ['♣', 2]]],
  ['hanbing', 'weapon', [['♠', 2]]],
  ['zhuque', 'weapon', [['♦', 1]]],
  ['guding', 'weapon', [['♠', 1]]],
  ['tengjia', 'armor', [['♣', 2], ['♠', 2]]],
  ['baiyin', 'armor', [['♣', 1]]],
  ['horseMinus', 'horse-', [['♥', 5], ['♠', 13], ['♦', 13]]],
  ['horsePlus', 'horse+', [['♣', 5], ['♠', 5], ['♥', 13]]]
];

let uid = 0;
const horseCounter = { horseMinus: 0, horsePlus: 0 };

function makeCard(sub, suit, rank, opts = {}) {
  const type = CARD_TYPES[sub];
  const card = {
    id: `c${++uid}`,
    sub,
    name: opts.name || CARD_NAMES[sub],
    suit,
    rank,
    type,
    ...(opts.nature ? { nature: opts.nature } : {})
  };
  if (type === 'equip') {
    if (sub === 'horseMinus' || sub === 'horsePlus') {
      card.equipType = sub;
      card.horseName = HORSE_NAMES[sub][horseCounter[sub]++ % 3];
    } else {
      card.equipType = ['bagua', 'tengjia', 'baiyin'].includes(sub) ? 'armor' : 'weapon';
      if (card.equipType === 'weapon') card.range = WEAPON_RANGE[sub];
    }
  }
  return card;
}

export function isRed(card) {
  return card.suit === '♥' || card.suit === '♦';
}

export function isBlack(card) {
  return card.suit === '♠' || card.suit === '♣';
}

export function cardLabel(card) {
  return `${card.name}${card.suit}${rankLabel(card.rank)}`;
}

// 构建 104 张的完整牌堆
const JIU_SPEC = [['♠', 3], ['♠', 9], ['♣', 3], ['♣', 9], ['♦', 9]];

export function buildDeck() {
  const deck = [];
  JIU_SPEC.forEach(([s, r]) => deck.push(makeCard('jiu', s, r)));
  SHA_SPEC.forEach(([s, r]) => deck.push(makeCard('sha', s, r)));
  FIRE_SHA_SPEC.forEach(([s, r]) => deck.push(makeCard('sha', s, r, { name: '火杀', nature: 'fire' })));
  THUNDER_SHA_SPEC.forEach(([s, r]) => deck.push(makeCard('sha', s, r, { name: '雷杀', nature: 'thunder' })));
  SHAN_SPEC.forEach(([s, r]) => deck.push(makeCard('shan', s, r)));
  TAO_SPEC.forEach(([s, r]) => deck.push(makeCard('tao', s, r)));
  TRICK_SPEC.forEach(([sub, list]) => list.forEach(([s, r]) => deck.push(makeCard(sub, s, r))));
  EQUIP_SPEC.forEach(([sub, , list]) => list.forEach(([s, r]) => deck.push(makeCard(sub, s, r))));
  return deck;
}

// Fisher-Yates 洗牌（rng 可注入以便测试）
export function shuffle(arr, rng = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
