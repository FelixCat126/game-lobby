import { getMap } from './maps.js?v=715ba55b1574';

export const GROUPS = {
  brown: { name: '东南亚', color: '#9b6a4b', size: 2 },
  lightblue: { name: '中东', color: '#79d7ee', size: 3 },
  pink: { name: '欧洲', color: '#e68ac2', size: 3 },
  orange: { name: '非洲', color: '#f2a35f', size: 3 },
  red: { name: '北美', color: '#ef6d72', size: 3 },
  yellow: { name: '南美', color: '#e9cf62', size: 3 },
  green: { name: '大洋洲', color: '#62c48b', size: 3 },
  blue: { name: '东亚', color: '#669bee', size: 2 },
  station: { name: '枢纽港', color: '#a8b2c4', size: 4 },
  utility: { name: '公用事业', color: '#b7a4dc', size: 2 },
  teal: { name: '亚太新港', color: '#45c4b0', size: 4 },
  violet: { name: '文创都会', color: '#a990e8', size: 4 },
  coral: { name: '中央商务', color: '#f08a7c', size: 4 },
  lime: { name: '生态新区', color: '#a4d66d', size: 4 },
  steel: { name: '科创走廊', color: '#7ea6c9', size: 4 },
  gold: { name: '金融高地', color: '#e3b85a', size: 4 }
};

function street(id, name, group, price, rents, houseCost) {
  return { id, name, type: 'street', group, price, rents, houseCost };
}

function station(id, name) {
  return { id, name, type: 'station', group: 'station', price: 200, rents: [25, 50, 100, 200, 300] };
}

function utility(id, name) {
  return { id, name, type: 'utility', group: 'utility', price: 150, rents: [4, 10] };
}

export const BOARD = [
  { id: 'go', name: '起点', type: 'go', icon: '↗' },
  street('wutong', '曼谷', 'brown', 60, [2, 10, 30, 90, 160, 250], 50),
  { id: 'community1', name: '社区基金', type: 'community', icon: '▣' },
  street('songbai', '吉隆坡', 'brown', 60, [4, 20, 60, 180, 320, 450], 50),
  { id: 'income-tax', name: '所得税', type: 'tax', amount: 200, icon: '¥' },
  station('east-station', '新加坡港'),
  street('qingyun', '迪拜', 'lightblue', 100, [6, 30, 90, 270, 400, 550], 50),
  { id: 'chance1', name: '机会', type: 'chance', icon: '？' },
  street('xingqiao', '多哈', 'lightblue', 100, [6, 30, 90, 270, 400, 550], 50),
  street('yuehu', '利雅得', 'lightblue', 120, [8, 40, 100, 300, 450, 600], 50),
  { id: 'jail', name: '监狱 / 探监', type: 'jail', icon: '▦' },
  street('qiangwei', '巴黎', 'pink', 140, [10, 50, 150, 450, 625, 750], 100),
  utility('electric', '环球电网'),
  street('central', '罗马', 'pink', 140, [10, 50, 150, 450, 625, 750], 100),
  street('theatre', '米兰', 'pink', 160, [12, 60, 180, 500, 700, 900], 100),
  station('south-station', '伦敦港'),
  street('campus', '开罗', 'orange', 180, [14, 70, 200, 550, 750, 950], 100),
  { id: 'community2', name: '社区基金', type: 'community', icon: '▣' },
  street('tech', '内罗毕', 'orange', 180, [14, 70, 200, 550, 750, 950], 100),
  street('finance', '开普敦', 'orange', 200, [16, 80, 220, 600, 800, 1000], 100),
  { id: 'parking', name: '医院', type: 'parking', icon: '✚' },
  street('seaside', '纽约', 'red', 220, [18, 90, 250, 700, 875, 1050], 150),
  { id: 'chance2', name: '机会', type: 'chance', icon: '？' },
  street('yunding', '洛杉矶', 'red', 220, [18, 90, 250, 700, 875, 1050], 150),
  street('xinghai', '芝加哥', 'red', 240, [20, 100, 300, 750, 925, 1100], 150),
  station('north-station', '温哥华港'),
  street('harbour', '里约', 'yellow', 260, [22, 110, 330, 800, 975, 1150], 150),
  street('jincheng', '圣保罗', 'yellow', 260, [22, 110, 330, 800, 975, 1150], 150),
  utility('water', '远洋水务'),
  street('goldcoast', '利马', 'yellow', 280, [24, 120, 360, 850, 1025, 1200], 150),
  { id: 'go-jail', name: '前往监狱', type: 'go-jail', icon: '⛓' },
  street('emerald-valley', '悉尼', 'green', 300, [26, 130, 390, 900, 1100, 1275], 200),
  street('emerald-lake', '奥克兰', 'green', 300, [26, 130, 390, 900, 1100, 1275], 200),
  { id: 'community3', name: '社区基金', type: 'community', icon: '▣' },
  street('emerald-hill', '斐济', 'green', 320, [28, 150, 450, 1000, 1200, 1400], 200),
  station('west-station', '夏威夷港'),
  { id: 'chance3', name: '机会', type: 'chance', icon: '？' },
  street('tianxi', '东京', 'blue', 350, [35, 175, 500, 1100, 1300, 1500], 200),
  { id: 'luxury-tax', name: '奢侈税', type: 'tax', amount: 100, icon: '◇' },
  street('royal-bay', '上海', 'blue', 400, [50, 200, 600, 1400, 1700, 2000], 200)
];

export const CHARACTERS = [
  {
    id: 'banker',
    name: '钱广进',
    title: '银行家',
    icon: '💼',
    skill: '抵押所得 +10%，赎回免利息（按半价赎回）',
    blurb: '现金为王。钱广进的融资渠道全城最通畅，抵押几乎等于无成本过桥。'
  },
  {
    id: 'architect',
    name: '林巧手',
    title: '建筑师',
    icon: '🏗️',
    skill: '建房成本 -20%',
    blurb: '同样的预算多盖一层楼。成套之后，林巧手的租金曲线最先起飞。'
  },
  {
    id: 'landlady',
    name: '王金花',
    title: '包租婆',
    icon: '🏠',
    skill: '收取的租金 +15%',
    blurb: '王金花收的每一分钱租金都会多出一点点，积少成多就是胜负。'
  },
  {
    id: 'traveler',
    name: '郑远方',
    title: '旅行家',
    icon: '✈️',
    skill: '经过或到达起点额外 +$80',
    blurb: '跑得快就是赚得多。郑远方把每一圈都当成一次加薪。'
  },
  {
    id: 'lawyer',
    name: '苏文远',
    title: '大律师',
    icon: '⚖️',
    skill: '出狱罚金仅 $25，税格缴纳 -50%',
    blurb: '罚单和牢房都困不住苏文远，省下的支出就是利润。'
  },
  {
    id: 'insurer',
    name: '安如山',
    title: '保险经纪',
    icon: '🛡️',
    skill: '免疫维修类卡费；每局 2 次可重抽有害的机会/社区卡',
    blurb: '安如山把风险都保了出去，坏运气轮到他头上总要打个折。'
  },
  {
    id: 'chain',
    name: '白通商',
    title: '连锁掌柜',
    icon: '🛒',
    skill: '购买无主物业 -15%，但建房 +10%',
    blurb: '低价拿铺、快速扩张是白通商的信条，精装不是他的强项。'
  },
  {
    id: 'charity',
    name: '陈乐施',
    title: '慈善家',
    icon: '🎗️',
    skill: '社区基金收入 ×2、支出减半',
    blurb: '善有善报。陈乐施走进社区，奖金翻倍、账单减半。'
  }
];

export const EVENTS = [
  { id: 'boom', name: '经济繁荣', icon: '📈', text: '全场租金 +20%', duration: 2, mods: { rent: 1.2 } },
  { id: 'recession', name: '市场萧条', icon: '📉', text: '全场租金 -20%', duration: 2, mods: { rent: 0.8 } },
  { id: 'build-boom', name: '基建热潮', icon: '🏗️', text: '建房成本 -30%', duration: 2, mods: { houseCost: 0.7 } },
  { id: 'rate-hike', name: '加息周期', icon: '🏦', text: '抵押所得 -20%，赎回利息升至 25%', duration: 3, mods: { mortgage: 0.8, redeemRate: 0.25 } },
  { id: 'tourism', name: '旅游旺季', icon: '🚄', text: '车站租金 ×2', duration: 2, mods: { stationRent: 2 } },
  { id: 'tax-up', name: '物业税上调', icon: '🧾', text: '税格金额 ×2', duration: 2, mods: { tax: 2 } },
  { id: 'stimulus', name: '消费刺激', icon: '💵', text: '过起点薪水升至 $300', duration: 3, mods: { salary: 300 } },
  { id: 'land-rush', name: '地价飙升', icon: '🌆', text: '购买无主物业 +15%', duration: 2, mods: { purchase: 1.15 } }
];

export const LOAN_AMOUNT = 300;
export const LOAN_INSTALLMENTS = 5;
export const LOAN_INSTALLMENT = 70;

// ---- 股票（大富翁4 式） ----

export const STOCKS = [
  { id: 'tech', name: '星链科技', icon: '🛰️', anchor: 100, vol: 0.1 },
  { id: 'estate', name: '恒信置业', icon: '🏢', anchor: 80, vol: 0.06 },
  { id: 'utilities', name: '联合公用', icon: '💡', anchor: 60, vol: 0.04 }
];

// ---- 道具卡（利己 + 坑对手） ----

export const ITEM_CAP = 5;

export const ITEMS = [
  { id: 'remoteDice', name: '遥控骰子', icon: '🎛️', desc: '下次掷骰自选 1–6 步（狱中不可用）', target: 'none' },
  { id: 'rentShield', name: '免租券', icon: '📜', desc: '免疫下一次应付的租金', target: 'none' },
  { id: 'fortune', name: '财神卡', icon: '💰', desc: '之后 2 个回合内你的租金 ×1.5', target: 'none' },
  { id: 'equalize', name: '均富卡', icon: '⚖️', desc: '所有在场玩家的现金平均分配', target: 'none' },
  { id: 'heal', name: '急救卡', icon: '💉', desc: '住院时立即出院', target: 'none' },
  { id: 'angel', name: '天使卡', icon: '👼', desc: '自己一个成套街区的房屋各升一级', target: 'group' },
  { id: 'demon', name: '恶魔卡', icon: '😈', desc: '拆除对手一条街道上的全部房屋', target: 'demon' },
  { id: 'roadblock', name: '路障', icon: '🚧', desc: '放在任意非角落格：下个经过者被迫停在那里', target: 'tile' },
  { id: 'mine', name: '地雷', icon: '💣', desc: '埋在任意非角落格：踩中的对手住院 2 回合', target: 'tile' },
  { id: 'missile', name: '飞弹', icon: '🚀', desc: '指定一名对手住院 2 回合', target: 'player' },
  { id: 'taxAudit', name: '查税卡', icon: '🧾', desc: '指定对手缴纳其现金的 10%', target: 'player' },
  { id: 'rob', name: '抢夺卡', icon: '🃏', desc: '随机抢走对手一张道具卡', target: 'player' },
  { id: 'stockPump', name: '利好内幕', icon: '📈', desc: '指定股票立即上涨 15%', target: 'stock' },
  { id: 'stockDump', name: '利空传闻', icon: '📉', desc: '指定股票立即下跌 15%', target: 'stock' }
];

export const CHANCE_CARDS = [
  { id: 'chance-dividend', text: '银行股息：获得 $150', effect: 'money', amount: 150 },
  { id: 'chance-go', text: '直达起点：领取薪水', effect: 'advanceTo', index: 0 },
  { id: 'chance-east', text: '前往东侧枢纽港，经过起点可领薪', effect: 'advanceTo', index: 5 },
  { id: 'chance-station', text: '前往最近的枢纽港', effect: 'advanceNearest', targetType: 'station' },
  { id: 'chance-utility', text: '前往最近的公用事业', effect: 'advanceNearest', targetType: 'utility' },
  { id: 'chance-back', text: '后退 3 格', effect: 'back', steps: 3 },
  { id: 'chance-jail', text: '直接前往监狱', effect: 'jail' },
  { id: 'chance-repairs', text: '物业维修：每间房 $25，每座酒店 $100', effect: 'repairs', house: 25, hotel: 100 },
  { id: 'chance-fine', text: '交通罚单：支付 $50', effect: 'money', amount: -50 },
  { id: 'chance-jail-card', text: '获得一张免狱卡', effect: 'jailCard' },
  { id: 'chance-item', text: '黑市交易：获得一张随机道具卡', effect: 'item' },
  { id: 'chance-hospital', text: '突发意外：住院 2 天', effect: 'hospital' },
  { id: 'chance-royal', text: '直飞地王物业', effect: 'advanceTo', index: 39 },
  { id: 'chance-grant', text: '创业补贴：获得 $100', effect: 'money', amount: 100 },
  {
    id: 'chance-venture',
    text: '风险投资找上门：搏一把，还是落袋为安？',
    effect: 'choice',
    options: [
      { label: '付 $100 投资（50% 概率得 $300）', effect: 'venture', cost: 100, win: 300 },
      { label: '稳妥收下 $20 咨询费', effect: 'money', amount: 20 }
    ]
  },
  {
    id: 'chance-express',
    text: '搭上顺风车：选择前进冲刺还是绕道收租？',
    effect: 'choice',
    options: [
      { label: '前进 5 格', effect: 'move', steps: 5 },
      { label: '后退 2 格并领 $50 补贴', effect: 'moveMoney', steps: -2, amount: 50 }
    ]
  }
];

export const COMMUNITY_CARDS = [
  { id: 'community-birthday', text: '生日礼金：获得 $100', effect: 'money', amount: 100 },
  { id: 'community-doctor', text: '医疗费用：支付 $100', effect: 'money', amount: -100 },
  { id: 'community-refund', text: '退税：获得 $50', effect: 'money', amount: 50 },
  { id: 'community-jail-card', text: '获得一张免狱卡', effect: 'jailCard' },
  { id: 'community-jail', text: '直接前往监狱', effect: 'jail' },
  { id: 'community-repairs', text: '社区改造：每间房 $40，每座酒店 $115', effect: 'repairs', house: 40, hotel: 115 },
  { id: 'community-tuition', text: '进修学费：支付 $150', effect: 'money', amount: -150 },
  { id: 'community-insurance', text: '保险到期：获得 $200', effect: 'money', amount: 200 },
  { id: 'community-go', text: '直达起点：领取薪水', effect: 'advanceTo', index: 0 },
  { id: 'community-inheritance', text: '继承遗产：获得 $120', effect: 'money', amount: 120 },
  { id: 'community-repairs-small', text: '房屋保养：支付 $60', effect: 'money', amount: -60 },
  { id: 'community-award', text: '设计获奖：获得 $80', effect: 'money', amount: 80 },
  { id: 'community-item', text: '邻里馈赠：获得一张随机道具卡', effect: 'item' },
  {
    id: 'community-trust',
    text: '邻里信托发售免狱保障，要不要认购一份？',
    effect: 'choice',
    options: [
      { label: '付 $90 换一张免狱卡', effect: 'buyJailCard', cost: 90 },
      { label: '婉拒，领取 $10 茶点费', effect: 'money', amount: 10 }
    ]
  }
];

function institution(id, name, kind, icon) {
  return { id, name, type: 'institution', institution: kind, icon };
}

// 都会扩展区：接在原 40 格之后，保留全部经典索引与卡牌目的地。
export const EXPANSION_BOARD = [
  street('exp-brown', '雅加达', 'brown', 80, [5, 15, 45, 135, 240, 360], 50),
  institution('exp-airport', '国际机场', 'airport', '✈'),
  street('exp-lightblue', '伊斯坦布尔', 'lightblue', 130, [8, 45, 120, 340, 480, 680], 75),
  institution('exp-bank', '世界银行', 'bank', '🏦'),
  station('exp-station', '环球北站'),
  street('exp-pink', '柏林', 'pink', 170, [12, 65, 190, 520, 720, 950], 100),
  institution('exp-stock', '证券交易所', 'stock', '📈'),
  street('exp-orange', '约翰内斯堡', 'orange', 210, [16, 85, 240, 620, 840, 1080], 100),
  institution('exp-university', '国立大学', 'university', '🎓'),
  { id: 'exp-community', name: '社区基金', type: 'community', icon: '▣' },
  street('exp-red', '多伦多', 'red', 250, [20, 105, 320, 760, 980, 1250], 150),
  institution('exp-cityhall', '市政厅', 'cityhall', '🏛️'),
  street('exp-yellow', '布宜诺斯艾利斯', 'yellow', 290, [24, 125, 370, 880, 1100, 1400], 150),
  institution('exp-construction', '建设局', 'construction', '🏗️'),
  street('exp-green', '墨尔本', 'green', 330, [28, 140, 420, 980, 1200, 1500], 200),
  institution('exp-clinic', '区域医院', 'clinic', '✚'),
  street('exp-blue', '首尔', 'blue', 375, [40, 190, 550, 1200, 1450, 1800], 200),
  institution('exp-court', '高等法院', 'court', '⚖️'),
  { id: 'exp-chance', name: '机会', type: 'chance', icon: '？' },
  institution('exp-park', '中央公园', 'park', '🌳')
];

function megaStreet(id, name, group, price, rent, houseCost) {
  return street(id, name, group, price, [rent, rent * 5, rent * 14, rent * 36, rent * 54, rent * 72], houseCost);
}

// 超级都会外环：六个四城市街区 + 十二个机构，编号 60–99。
export const METROPOLIS_BOARD = [
  megaStreet('mega-teal-1', '香港', 'teal', 120, 8, 75),
  institution('mega-port', '国际港口', 'port', '⚓'),
  megaStreet('mega-teal-2', '釜山', 'teal', 140, 9, 75),
  institution('mega-library', '中央图书馆', 'library', '📚'),
  megaStreet('mega-teal-3', '大阪', 'teal', 160, 10, 75),
  { id: 'mega-chance1', name: '机会', type: 'chance', icon: '？' },
  megaStreet('mega-teal-4', '新加坡', 'teal', 180, 12, 75),
  institution('mega-customs', '海关总署', 'customs', '🛃'),
  megaStreet('mega-violet-1', '维也纳', 'violet', 180, 12, 100),
  institution('mega-museum', '国家博物馆', 'museum', '🏛️'),
  megaStreet('mega-violet-2', '布拉格', 'violet', 200, 14, 100),
  institution('mega-tv', '国际电视台', 'tv', '📡'),
  megaStreet('mega-violet-3', '佛罗伦萨', 'violet', 220, 15, 100),
  { id: 'mega-community1', name: '社区基金', type: 'community', icon: '▣' },
  megaStreet('mega-violet-4', '阿姆斯特丹', 'violet', 240, 16, 100),
  institution('mega-sports', '体育中心', 'sports', '🏟️'),
  megaStreet('mega-coral-1', '旧金山', 'coral', 220, 16, 125),
  institution('mega-expo', '国际会展中心', 'expo', '🌐'),
  megaStreet('mega-coral-2', '波士顿', 'coral', 240, 18, 125),
  institution('mega-lab', '科技实验室', 'lab', '🧪'),
  megaStreet('mega-coral-3', '休斯顿', 'coral', 260, 19, 125),
  { id: 'mega-chance2', name: '机会', type: 'chance', icon: '？' },
  megaStreet('mega-coral-4', '墨西哥城', 'coral', 280, 20, 125),
  institution('mega-charity', '慈善中心', 'charity', '💗'),
  megaStreet('mega-lime-1', '惠灵顿', 'lime', 260, 18, 150),
  institution('mega-trade', '商贸中心', 'tradeCenter', '🏙️'),
  megaStreet('mega-lime-2', '珀斯', 'lime', 280, 20, 150),
  institution('mega-tax', '税务总署', 'taxBureau', '🧾'),
  megaStreet('mega-lime-3', '布里斯班', 'lime', 300, 22, 150),
  { id: 'mega-community2', name: '社区基金', type: 'community', icon: '▣' },
  megaStreet('mega-lime-4', '阿德莱德', 'lime', 320, 24, 150),
  institution('mega-mint', '国家铸币局', 'mint', '🪙'),
  megaStreet('mega-steel-1', '西雅图', 'steel', 300, 22, 175),
  megaStreet('mega-steel-2', '奥斯汀', 'steel', 320, 24, 175),
  megaStreet('mega-steel-3', '班加罗尔', 'steel', 340, 26, 175),
  megaStreet('mega-steel-4', '深圳', 'steel', 360, 28, 175),
  megaStreet('mega-gold-1', '伦敦', 'gold', 350, 32, 200),
  megaStreet('mega-gold-2', '苏黎世', 'gold', 375, 34, 200),
  megaStreet('mega-gold-3', '法兰克福', 'gold', 400, 38, 200),
  megaStreet('mega-gold-4', '卢森堡', 'gold', 450, 44, 200)
];

export function createBoard(mapId = 'world', boardSize = 100) {
  const pack = getMap(mapId);
  const source = boardSize === 40
    ? BOARD
    : boardSize === 60
      ? [...BOARD, ...EXPANSION_BOARD]
      : [...BOARD, ...EXPANSION_BOARD, ...METROPOLIS_BOARD];
  return source.map((tile) => ({
    ...tile,
    name: pack.tiles[tile.id] ?? tile.name,
    rents: tile.rents ? [...tile.rents] : undefined,
    owner: null,
    houses: 0,
    mortgaged: false
  }));
}
