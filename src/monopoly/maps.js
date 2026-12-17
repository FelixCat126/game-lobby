// 地图包：同一套 40 格规则骨架（价格/租金/类型/分组不变），
// 每张地图提供自己的地名、坐标布局、大陆轮廓、主题色与区域名。
// 大陆轮廓与城市坐标来自 Natural Earth 公共领域数据（见 maps-geo.js，由 scripts/build-monopoly-maps.mjs 生成）。

import { ASSET_HASHES } from '../manifest.js';
import { MAP_STATIC } from './maps-static.js';

const mapGeoPromises = new Map();

function loadMapGeo(id) {
  if (!mapGeoPromises.has(id)) {
    const hash = ASSET_HASHES['monopoly/maps-geo.js'] || 'geo';
    mapGeoPromises.set(id, import(`./maps-geo.js?v=ad4423e48f31`).then((module) => module.MAP_GEO[id]));
  }
  return mapGeoPromises.get(id);
}

const TILE_IDS = [
  'go', 'wutong', 'community1', 'songbai', 'income-tax', 'east-station', 'qingyun', 'chance1',
  'xingqiao', 'yuehu', 'jail', 'qiangwei', 'electric', 'central', 'theatre', 'south-station',
  'campus', 'community2', 'tech', 'finance', 'parking', 'seaside', 'chance2', 'yunding',
  'xinghai', 'north-station', 'harbour', 'jincheng', 'water', 'goldcoast', 'go-jail',
  'emerald-valley', 'emerald-lake', 'community3', 'emerald-hill', 'west-station', 'chance3',
  'tianxi', 'luxury-tax', 'royal-bay'
];

// ---- 坐标生成器 ----

function lanes(rowCount, perRow, ys, { rightFirst = true, marginA = 11, marginB = 91, jitter = 3 } = {}) {
  const points = [];
  for (let row = 0; row < rowCount; row += 1) {
    const leftToRight = rightFirst ? row % 2 === 1 : row % 2 === 0;
    for (let col = 0; col < perRow; col += 1) {
      const t = col / (perRow - 1);
      const x = leftToRight ? marginA + t * (marginB - marginA) : marginB - t * (marginB - marginA);
      const i = points.length;
      points.push([
        Math.round((x + Math.sin(i * 1.7) * jitter) * 10) / 10,
        Math.round((ys[row] + Math.cos(i * 2.3) * jitter * 0.7) * 10) / 10
      ]);
    }
  }
  return points;
}

function columns(colCount, perCol, xs, { marginA = 12, marginB = 84, jitter = 2 } = {}) {
  const points = [];
  for (let col = 0; col < colCount; col += 1) {
    const topDown = col % 2 === 0;
    for (let row = 0; row < perCol; row += 1) {
      const t = row / (perCol - 1);
      const y = topDown ? marginA + t * (marginB - marginA) : marginB - t * (marginB - marginA);
      const i = points.length;
      points.push([
        Math.round((xs[col] + Math.sin(i * 1.9) * jitter) * 10) / 10,
        Math.round((y + Math.cos(i * 1.3) * jitter) * 10) / 10
      ]);
    }
  }
  return points;
}

function pyramid(rowYs, margins) {
  const points = [];
  rowYs.forEach((y, row) => {
    const [left, right] = margins[row];
    const leftToRight = row % 2 === 0;
    const count = 10;
    for (let col = 0; col < count; col += 1) {
      const t = col / (count - 1);
      const x = leftToRight ? left + t * (right - left) : right - t * (right - left);
      const i = points.length;
      points.push([
        Math.round((x + Math.sin(i * 1.6) * 2) * 10) / 10,
        Math.round((y + Math.cos(i * 2.1) * 2) * 10) / 10
      ]);
    }
  });
  return points;
}

// 超椭圆环（power 越大越方），从右下开始逆时针
function ring({ cx = 50, cy = 50, rx = 40, ry = 34, power = 2.6, start = 33, jitter = 2 } = {}) {
  const points = [];
  for (let i = 0; i < 40; i += 1) {
    const theta = ((start + (i / 40) * 360) * Math.PI) / 180;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const x = cx + rx * Math.sign(cosT) * Math.abs(cosT) ** (2 / power);
    const y = cy + ry * Math.sign(sinT) * Math.abs(sinT) ** (2 / power);
    points.push([
      Math.round((x + Math.sin(i * 1.7) * jitter) * 10) / 10,
      Math.round((y + Math.cos(i * 2.3) * jitter) * 10) / 10
    ]);
  }
  return points;
}

function nameMap(names) {
  const out = {};
  for (const [id, name] of Object.entries(names)) out[id] = name;
  return out;
}

// ---- 地图定义 ----

export const MAPS = [
  {
    id: 'world',
    name: '世界巡回',
    icon: '🌏',
    desc: '五大洲 100 地点环球都会',
    groups: {
      brown: '东南亚', lightblue: '中东', pink: '欧洲', orange: '非洲',
      red: '北美', yellow: '南美', green: '大洋洲', blue: '东亚',
      station: '枢纽港', utility: '公用事业'
    },
    tiles: nameMap({
      wutong: '曼谷', songbai: '吉隆坡', 'east-station': '新加坡港',
      qingyun: '迪拜', xingqiao: '多哈', yuehu: '利雅得',
      qiangwei: '巴黎', electric: '环球电网', central: '罗马', theatre: '米兰', 'south-station': '伦敦港',
      campus: '开罗', tech: '内罗毕', finance: '开普敦',
      seaside: '纽约', yunding: '洛杉矶', xinghai: '芝加哥', 'north-station': '温哥华港',
      harbour: '里约', jincheng: '圣保罗', water: '远洋水务', goldcoast: '利马',
      'emerald-valley': '悉尼', 'emerald-lake': '奥克兰', 'emerald-hill': '斐济', 'west-station': '夏威夷港',
      tianxi: '东京', 'royal-bay': '上海'
    }),
    close: ' Z',

    landmarks: [['🗼', 87, 12], ['🐨', 88, 76], ['🗽', 88, 33], ['🕌', 42, 78], ['🏰', 78, 56], ['🌴', 26, 36]],
    theme: {
      paperA: '#eadcbd', paperB: '#d3c096',
      landA: '#d9c49a', landB: '#b39a68', rim: 'rgba(59, 47, 35, 0.85)',
      cartouche: [2, 96], compass: [96, 4],
      subtitle: '五大洲六十地点 · 环球都会图'
    }
  },
  {
    id: 'china',
    name: '神州大地',
    icon: '🇨🇳',
    desc: '百点城市与机构组成神州都会网',
    groups: {
      brown: '成渝', lightblue: '江南', pink: '中原', orange: '湖广',
      red: '岭南', yellow: '西南', green: '东北', blue: '京沪',
      station: '高铁站', utility: '公用事业'
    },
    tiles: nameMap({
      wutong: '成都', songbai: '重庆', 'east-station': '北京西站',
      qingyun: '杭州', xingqiao: '苏州', yuehu: '南京',
      qiangwei: '西安', electric: '国家电网', central: '郑州', theatre: '洛阳', 'south-station': '上海虹桥站',
      campus: '武汉', tech: '长沙', finance: '南昌',
      seaside: '广州', yunding: '深圳', xinghai: '厦门', 'north-station': '广州南站',
      harbour: '昆明', jincheng: '贵阳', water: '长江水务', goldcoast: '拉萨',
      'emerald-valley': '哈尔滨', 'emerald-lake': '长春', 'emerald-hill': '沈阳', 'west-station': '西安北站',
      tianxi: '北京', 'royal-bay': '上海'
    }),
    close: ' Z',

    landmarks: [['🐼', 38, 40], ['🏮', 60, 26], ['🐉', 50, 60], ['🍵', 70, 46]],
    theme: {
      paperA: '#eedab6', paperB: '#d7ba8b',
      landA: '#d4a378', landB: '#a97a52', rim: 'rgba(59, 47, 35, 0.85)',
      cartouche: [2, 4], compass: [96, 96],
      subtitle: '高铁纵横 · 神州六十地点'
    }
  },
  {
    id: 'usa',
    name: '美利坚',
    icon: '🇺🇸',
    desc: '从西海岸到大苹果城',
    groups: {
      brown: '南部', lightblue: '阳光带', pink: '中西部', orange: '大平原',
      red: '西海岸', yellow: '东海岸', green: '度假胜地', blue: '金三角',
      station: '火车站', utility: '公用事业'
    },
    tiles: nameMap({
      wutong: '休斯顿', songbai: '达拉斯', 'east-station': '波士顿南站',
      qingyun: '迈阿密', xingqiao: '奥兰多', yuehu: '亚特兰大',
      qiangwei: '芝加哥', electric: '太平洋电网', central: '底特律', theatre: '圣路易斯', 'south-station': '芝加哥联合站',
      campus: '丹佛', tech: '菲尼克斯', finance: '盐湖城',
      seaside: '洛杉矶', yunding: '旧金山', xinghai: '西雅图', 'north-station': '洛杉矶联合站',
      harbour: '波士顿', jincheng: '费城', water: '密西西比水务', goldcoast: '华盛顿',
      'emerald-valley': '拉斯维加斯', 'emerald-lake': '新奥尔良', 'emerald-hill': '檀香山', 'west-station': '纽约中央站',
      tianxi: '硅谷', 'royal-bay': '纽约'
    }),
    close: ' Z',

    landmarks: [['🗽', 86, 30], ['🌉', 16, 40], ['🎰', 40, 62], ['🎸', 60, 55]],
    theme: {
      paperA: '#e7e1cf', paperB: '#c8bfa2',
      landA: '#c8bfae', landB: '#9d9277', rim: 'rgba(59, 47, 35, 0.85)',
      cartouche: [2, 96], compass: [96, 4],
      subtitle: '海岸到海岸 · 铁路商路图'
    }
  },
  {
    id: 'japan',
    name: '日本列岛',
    icon: '🇯🇵',
    desc: '新干线纵贯南北群岛',
    groups: {
      brown: '九州', lightblue: '中国·四国', pink: '关西', orange: '中部',
      red: '关东', yellow: '北陆·东北', green: '北海道', blue: '东京圈',
      station: '新干线', utility: '电力水道'
    },
    tiles: nameMap({
      wutong: '福冈', songbai: '鹿儿岛', 'east-station': '博多站',
      qingyun: '广岛', xingqiao: '松山', yuehu: '冈山',
      qiangwei: '大阪', electric: '东京电力', central: '京都', theatre: '神户', 'south-station': '新大阪站',
      campus: '名古屋', tech: '金泽', finance: '静冈',
      seaside: '横滨', yunding: '埼玉', xinghai: '千叶', 'north-station': '东京站',
      harbour: '长野', jincheng: '新潟', water: '关西水道', goldcoast: '仙台',
      'emerald-valley': '札幌', 'emerald-lake': '函馆', 'emerald-hill': '旭川', 'west-station': '札幌站',
      tianxi: '东京', 'royal-bay': '银座'
    }),
    close: ' Z',

    landmarks: [['🗻', 52, 40], ['🌸', 70, 26], ['⛩️', 40, 56], ['🍜', 26, 82]],
    theme: {
      paperA: '#f0e1d6', paperB: '#dbc3b4',
      landA: '#d9b8b0', landB: '#b08a82', rim: 'rgba(59, 47, 35, 0.85)',
      cartouche: [2, 96], compass: [96, 4],
      subtitle: '新干线纵贯 · 列岛南北'
    }
  },
  {
    id: 'india',
    name: '印度次大陆',
    icon: '🇮🇳',
    desc: '金字塔航线纵贯南北',
    groups: {
      brown: '南印', lightblue: '西海岸', pink: '北印', orange: '恒河谷',
      red: '东印', yellow: '德干', green: '喀拉拉', blue: '双子城',
      station: '铁路枢纽', utility: '公共服务'
    },
    tiles: nameMap({
      wutong: '金奈', songbai: '班加罗尔', 'east-station': '孟买总站',
      qingyun: '孟买', xingqiao: '浦那', yuehu: '果阿',
      qiangwei: '斋浦尔', electric: '国家电力', central: '阿格拉', theatre: '勒克瑙', 'south-station': '德里枢纽站',
      campus: '瓦拉纳西', tech: '巴特那', finance: '加尔各答',
      seaside: '布巴内什瓦尔', yunding: '古瓦哈提', xinghai: '西里古里', 'north-station': '加尔各答站',
      harbour: '海得拉巴', jincheng: '那格浦尔', water: '恒河水务', goldcoast: '印多尔',
      'emerald-valley': '科钦', 'emerald-lake': '特里凡得琅', 'emerald-hill': '马杜赖', 'west-station': '金奈中央站',
      tianxi: '新德里', 'royal-bay': '孟买海滨大道'
    }),
    close: ' Z',

    landmarks: [['🐘', 44, 44], ['🕌', 56, 30], ['🪔', 48, 62], ['🛕', 60, 52]],
    theme: {
      paperA: '#f0dcbb', paperB: '#d9c28e',
      landA: '#e0be85', landB: '#b58f52', rim: 'rgba(59, 47, 35, 0.85)',
      cartouche: [2, 4], compass: [96, 96],
      subtitle: '次大陆纵深 · 南北商路'
    }
  },
  {
    id: 'europe',
    name: '欧罗巴环线',
    icon: '🇪🇺',
    desc: '环形铁路环游欧洲名城',
    groups: {
      brown: '东欧', lightblue: '伊比利亚', pink: '意大利', orange: '中欧',
      red: '西欧', yellow: '北欧', green: '海岛', blue: '金三角',
      station: '火车站', utility: '公用事业'
    },
    tiles: nameMap({
      wutong: '华沙', songbai: '布达佩斯', 'east-station': '巴黎北站',
      qingyun: '马德里', xingqiao: '巴塞罗那', yuehu: '里斯本',
      qiangwei: '罗马', electric: '欧洲电网', central: '米兰', theatre: '威尼斯', 'south-station': '米兰中央站',
      campus: '维也纳', tech: '布拉格', finance: '慕尼黑',
      seaside: '巴黎', yunding: '布鲁塞尔', xinghai: '阿姆斯特丹', 'north-station': '法兰克福站',
      harbour: '斯德哥尔摩', jincheng: '哥本哈根', water: '莱茵水务', goldcoast: '奥斯陆',
      'emerald-valley': '都柏林', 'emerald-lake': '爱丁堡', 'emerald-hill': '雷克雅未克', 'west-station': '伦敦国王十字站',
      tianxi: '苏黎世', 'royal-bay': '伦敦'
    }),
    close: ' Z',

    landmarks: [['🏰', 40, 38], ['🗼', 30, 46], ['🎡', 30, 30], ['⛪', 56, 56], ['🏛️', 62, 62]],
    theme: {
      paperA: '#e6dec2', paperB: '#cbbe96',
      landA: '#c9c39a', landB: '#a39a6e', rim: 'rgba(59, 47, 35, 0.85)',
      cartouche: [2, 96], compass: [96, 4],
      subtitle: '环形铁路 · 欧罗巴名城'
    }
  }
];

const EXPANSION_NAMES = {
  world: {
    'exp-brown': '雅加达', 'exp-lightblue': '伊斯坦布尔', 'exp-pink': '柏林', 'exp-orange': '约翰内斯堡',
    'exp-red': '多伦多', 'exp-yellow': '布宜诺斯艾利斯', 'exp-green': '墨尔本', 'exp-blue': '首尔',
    'exp-airport': '国际机场', 'exp-bank': '世界银行', 'exp-station': '环球北站', 'exp-stock': '环球证交所',
    'exp-university': '国立大学', 'exp-cityhall': '市政厅', 'exp-construction': '建设局', 'exp-clinic': '区域医院',
    'exp-court': '高等法院', 'exp-park': '中央公园'
  },
  china: {
    'exp-brown': '绵阳', 'exp-lightblue': '合肥', 'exp-pink': '太原', 'exp-orange': '桂林',
    'exp-red': '福州', 'exp-yellow': '大理', 'exp-green': '大连', 'exp-blue': '天津',
    'exp-airport': '国际空港', 'exp-bank': '国家开发银行', 'exp-station': '国家中央站', 'exp-stock': '神州证交所',
    'exp-university': '京华大学', 'exp-cityhall': '市政务中心', 'exp-construction': '住建大厦', 'exp-clinic': '区域医疗中心',
    'exp-court': '仲裁法院', 'exp-park': '中央公园'
  },
  usa: {
    'exp-brown': '圣安东尼奥', 'exp-lightblue': '坦帕', 'exp-pink': '明尼阿波利斯', 'exp-orange': '堪萨斯城',
    'exp-red': '波特兰', 'exp-yellow': '巴尔的摩', 'exp-green': '圣地亚哥', 'exp-blue': '奥斯汀',
    'exp-airport': '国际机场', 'exp-bank': '联邦银行', 'exp-station': '联合总站', 'exp-stock': '证券交易所',
    'exp-university': '国立大学', 'exp-cityhall': '市政厅', 'exp-construction': '建设局', 'exp-clinic': '区域医院',
    'exp-court': '高等法院', 'exp-park': '中央公园'
  },
  japan: {
    'exp-brown': '长崎', 'exp-lightblue': '高松', 'exp-pink': '奈良', 'exp-orange': '岐阜',
    'exp-red': '宇都宫', 'exp-yellow': '秋田', 'exp-green': '带广', 'exp-blue': '川崎',
    'exp-airport': '国际空港', 'exp-bank': '中央银行', 'exp-station': '新宿站', 'exp-stock': '东京证交所',
    'exp-university': '国立大学', 'exp-cityhall': '都厅', 'exp-construction': '建设局', 'exp-clinic': '区域医院',
    'exp-court': '高等法院', 'exp-park': '中央公园'
  },
  india: {
    'exp-brown': '哥印拜陀', 'exp-lightblue': '苏拉特', 'exp-pink': '坎普尔', 'exp-orange': '阿拉哈巴德',
    'exp-red': '兰契', 'exp-yellow': '奥兰加巴德', 'exp-green': '科泽科德', 'exp-blue': '新孟买',
    'exp-airport': '国际机场', 'exp-bank': '国家银行', 'exp-station': '国家中央站', 'exp-stock': '证券交易所',
    'exp-university': '国立大学', 'exp-cityhall': '市政厅', 'exp-construction': '建设局', 'exp-clinic': '区域医院',
    'exp-court': '高等法院', 'exp-park': '中央公园'
  },
  europe: {
    'exp-brown': '克拉科夫', 'exp-lightblue': '塞维利亚', 'exp-pink': '佛罗伦萨', 'exp-orange': '萨尔茨堡',
    'exp-red': '里昂', 'exp-yellow': '赫尔辛基', 'exp-green': '马耳他', 'exp-blue': '日内瓦',
    'exp-airport': '欧洲航空港', 'exp-bank': '欧洲银行', 'exp-station': '欧洲中央站', 'exp-stock': '欧洲证交所',
    'exp-university': '国立大学', 'exp-cityhall': '市政厅', 'exp-construction': '建设局', 'exp-clinic': '区域医院',
    'exp-court': '高等法院', 'exp-park': '中央公园'
  }
};

const METROPOLIS_GROUPS = {
  world: { teal: '亚太新港', violet: '欧洲文艺', coral: '美洲都市', lime: '生态花园', steel: '科创走廊', gold: '金融高地' },
  china: { teal: '湾区联动', violet: '江南文脉', coral: '中部商务', lime: '生态休闲', steel: '科创走廊', gold: '金融高地' },
  usa: { teal: '太平洋门户', violet: '历史名城', coral: '阳光商务', lime: '生态休闲', steel: '科创走廊', gold: '金融高地' },
  japan: { teal: '离岛港湾', violet: '历史町并', coral: '工业都市', lime: '自然度假', steel: '科创走廊', gold: '金融商圈' },
  india: { teal: '海岸门户', violet: '文化古城', coral: '工业都会', lime: '山城生态', steel: '科创走廊', gold: '金融高地' },
  europe: { teal: '北海港口', violet: '文艺古城', coral: '工业都会', lime: '山湖生态', steel: '科创走廊', gold: '金融高地' }
};

const METROPOLIS_NAMES = {
  world: {
    'mega-teal-1': '香港', 'mega-teal-2': '釜山', 'mega-teal-3': '大阪', 'mega-teal-4': '新加坡',
    'mega-violet-1': '维也纳', 'mega-violet-2': '布拉格', 'mega-violet-3': '佛罗伦萨', 'mega-violet-4': '阿姆斯特丹',
    'mega-coral-1': '旧金山', 'mega-coral-2': '波士顿', 'mega-coral-3': '休斯顿', 'mega-coral-4': '墨西哥城',
    'mega-lime-1': '惠灵顿', 'mega-lime-2': '珀斯', 'mega-lime-3': '布里斯班', 'mega-lime-4': '阿德莱德',
    'mega-steel-1': '西雅图', 'mega-steel-2': '奥斯汀', 'mega-steel-3': '班加罗尔', 'mega-steel-4': '深圳',
    'mega-gold-1': '伦敦', 'mega-gold-2': '苏黎世', 'mega-gold-3': '法兰克福', 'mega-gold-4': '卢森堡'
  },
  china: {
    'mega-teal-1': '香港', 'mega-teal-2': '珠海', 'mega-teal-3': '澳门', 'mega-teal-4': '泉州',
    'mega-violet-1': '扬州', 'mega-violet-2': '绍兴', 'mega-violet-3': '景德镇', 'mega-violet-4': '曲阜',
    'mega-coral-1': '芜湖', 'mega-coral-2': '徐州', 'mega-coral-3': '襄阳', 'mega-coral-4': '宜昌',
    'mega-lime-1': '丽江', 'mega-lime-2': '张家界', 'mega-lime-3': '九寨沟', 'mega-lime-4': '黄山',
    'mega-steel-1': '东莞', 'mega-steel-2': '佛山', 'mega-steel-3': '无锡', 'mega-steel-4': '中山',
    'mega-gold-1': '济南', 'mega-gold-2': '青岛', 'mega-gold-3': '宁波', 'mega-gold-4': '温州'
  },
  usa: {
    'mega-teal-1': '安克雷奇', 'mega-teal-2': '圣何塞', 'mega-teal-3': '长滩', 'mega-teal-4': '奥克兰（美国）',
    'mega-violet-1': '纳什维尔', 'mega-violet-2': '孟菲斯', 'mega-violet-3': '查尔斯顿', 'mega-violet-4': '圣菲',
    'mega-coral-1': '夏洛特', 'mega-coral-2': '杰克逊维尔', 'mega-coral-3': '里士满', 'mega-coral-4': '罗利',
    'mega-lime-1': '博尔德', 'mega-lime-2': '太浩湖', 'mega-lime-3': '阿什维尔', 'mega-lime-4': '博伊西',
    'mega-steel-1': '普莱诺', 'mega-steel-2': '尔湾', 'mega-steel-3': '雷德蒙德', 'mega-steel-4': '安娜堡',
    'mega-gold-1': '克利夫兰', 'mega-gold-2': '匹兹堡', 'mega-gold-3': '辛辛那提', 'mega-gold-4': '密尔沃基'
  },
  japan: {
    'mega-teal-1': '那霸', 'mega-teal-2': '石垣', 'mega-teal-3': '宫古', 'mega-teal-4': '小仓',
    'mega-violet-1': '镰仓', 'mega-violet-2': '高山', 'mega-violet-3': '日光', 'mega-violet-4': '仓敷',
    'mega-coral-1': '滨松', 'mega-coral-2': '冈崎', 'mega-coral-3': '丰田', 'mega-coral-4': '姬路',
    'mega-lime-1': '轻井泽', 'mega-lime-2': '箱根', 'mega-lime-3': '白川乡', 'mega-lime-4': '屋久岛',
    'mega-steel-1': '筑波', 'mega-steel-2': '刈谷', 'mega-steel-3': '北九州', 'mega-steel-4': '藤泽',
    'mega-gold-1': '丸之内', 'mega-gold-2': '梅田', 'mega-gold-3': '荣', 'mega-gold-4': '天神'
  },
  india: {
    'mega-teal-1': '维沙卡帕特南', 'mega-teal-2': '布莱尔港', 'mega-teal-3': '芒格洛尔', 'mega-teal-4': '本地治里',
    'mega-violet-1': '乌代布尔', 'mega-violet-2': '焦特布尔', 'mega-violet-3': '迈索尔', 'mega-violet-4': '克久拉霍',
    'mega-coral-1': '艾哈迈达巴德', 'mega-coral-2': '卢迪亚纳', 'mega-coral-3': '贾姆谢德布尔', 'mega-coral-4': '博帕尔',
    'mega-lime-1': '西姆拉', 'mega-lime-2': '大吉岭', 'mega-lime-3': '乌提', 'mega-lime-4': '斯利那加',
    'mega-steel-1': '诺伊达', 'mega-steel-2': '古尔冈', 'mega-steel-3': '莫哈利', 'mega-steel-4': '皮拉尼',
    'mega-gold-1': '巴罗达', 'mega-gold-2': '赖布尔', 'mega-gold-3': '瓜廖尔', 'mega-gold-4': '贾巴尔普尔'
  },
  europe: {
    'mega-teal-1': '鹿特丹', 'mega-teal-2': '安特卫普', 'mega-teal-3': '格但斯克', 'mega-teal-4': '哥德堡',
    'mega-violet-1': '布鲁日', 'mega-violet-2': '维罗纳', 'mega-violet-3': '托莱多', 'mega-violet-4': '锡耶纳',
    'mega-coral-1': '汉堡', 'mega-coral-2': '杜塞尔多夫', 'mega-coral-3': '斯图加特', 'mega-coral-4': '马赛',
    'mega-lime-1': '因斯布鲁克', 'mega-lime-2': '卢塞恩', 'mega-lime-3': '卑尔根', 'mega-lime-4': '湖区',
    'mega-steel-1': '埃因霍温', 'mega-steel-2': '剑桥', 'mega-steel-3': '图卢兹', 'mega-steel-4': '格勒诺布尔',
    'mega-gold-1': '摩纳哥', 'mega-gold-2': '列支敦士登', 'mega-gold-3': '安道尔', 'mega-gold-4': '圣马力诺'
  }
};

for (const pack of MAPS) {
  Object.assign(pack.groups, METROPOLIS_GROUPS[pack.id]);
  Object.assign(pack.tiles, EXPANSION_NAMES[pack.id], METROPOLIS_NAMES[pack.id]);
}

export function getMap(id) {
  const pack = MAPS.find((map) => map.id === id) ?? MAPS[0];
  if (!pack.coords) {
    const staticMap = MAP_STATIC[pack.id] ?? MAP_STATIC.world;
    pack.coords = staticMap.coords;
    pack.aspect = staticMap.aspect ?? 0.625;
    pack.width = staticMap.width ?? 100;
    pack.tileSize = staticMap.tileSize ?? 3;
  }
  return pack;
}

export function hydrateMap(id) {
  const pack = getMap(id);
  if (pack.land && pack.context) return Promise.resolve(pack);
  return loadMapGeo(pack.id).then((geo) => {
    pack.land = geo.land;
    pack.context = geo.context;
    if (geo.landmarks?.length) pack.landmarks = geo.landmarks;
    pack.rivers = geo.rivers ?? [];
    pack.lakes = geo.lakes ?? [];
    pack.regions = geo.regions ?? [];
    return pack;
  });
}

export function tileIds() {
  return TILE_IDS;
}
