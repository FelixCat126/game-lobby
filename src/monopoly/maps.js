// 地图包：同一套 40 格规则骨架（价格/租金/类型/分组不变），
// 每张地图提供自己的地名、坐标布局、大陆轮廓、主题色与区域名。
// 大陆轮廓与城市坐标来自 Natural Earth 公共领域数据（见 maps-geo.js，由 scripts/build-monopoly-maps.mjs 生成）。

import { MAP_GEO } from './maps-geo.js?v=20261021-bigmap7';


// ---- 坐标装配：城市按真实经纬度落位；机会/社区/税/角落格自动落在航线中点 ----
const SPECIAL_OFFSETS = { 0: [0, 0], 10: [0, 0], 20: [0, 0], 30: [0, 0] };
function assembleCoords(pack) {
  const geo = MAP_GEO[pack.id];
  const coords = new Array(40);
  for (let i = 0; i < 40; i += 1) {
    const name = pack.tiles[TILE_IDS[i]];
    if (name && geo.cities[name]) {
      const [cx, cy] = geo.cities[name];
      // 边界钳制：边缘城市留出标签空间
      coords[i] = [Math.min(96.5, Math.max(3.5, cx)), Math.min(92, Math.max(4, cy))];
    }
  }
  for (let i = 0; i < 40; i += 1) {
    if (coords[i]) continue;
    const prev = coords[(i + 39) % 40];
    const next = coords[(i + 1) % 40];
    const [px, py] = prev ?? [50, 50];
    const [nx, ny] = next ?? [50, 50];
    // 中点 + 垂直微偏移，避免压线
    const mx = (px + nx) / 2;
    const my = (py + ny) / 2;
    const dx = nx - px;
    const dy = ny - py;
    const len = Math.hypot(dx, dy) || 1;
    const side = i % 2 === 0 ? 1 : -1;
    coords[i] = [
      Math.round((mx + (-dy / len) * 2.6 * side) * 10) / 10,
      Math.round((my + (dx / len) * 2.6 * side) * 10) / 10
    ];
  }
  // 最小间距分离：过近的标记沿二者连线推开（真实城市里巴黎/罗马/东京圈会挤）
  for (let pass = 0; pass < 6; pass += 1) {
    for (let i = 0; i < 40; i += 1) {
      for (let j = i + 1; j < 40; j += 1) {
        const [x1, y1] = coords[i];
        const [x2, y2] = coords[j];
        const dx = x2 - x1;
        const dy = y2 - y1;
        const dist = Math.hypot(dx, dy);
        const minDist = 4.4;
        if (dist < minDist && dist > 0.01) {
          const push = (minDist - dist) / 2;
          const ux = dx / dist;
          const uy = dy / dist;
          coords[i] = [x1 - ux * push, y1 - uy * push];
          coords[j] = [x2 + ux * push, y2 + uy * push];
        }
      }
    }
  }
  // 推开后重新钳制
  for (let i = 0; i < 40; i += 1) {
    coords[i] = [Math.min(96.5, Math.max(3.5, coords[i][0])), Math.min(93, Math.max(4, coords[i][1]))];
  }
  // 标签朝向：邻居在正下方近处时才上翻
  const labelAbove = new Array(40).fill(false);
  for (let i = 0; i < 40; i += 1) {
    const [x, y] = coords[i];
    for (let j = 0; j < 40; j += 1) {
      if (i === j) continue;
      const [ox, oy] = coords[j];
      if (Math.abs(ox - x) < 4.5 && oy - y > 0.8 && oy - y < 3.4) {
        labelAbove[i] = true;
        break;
      }
    }
  }
  return { coords, labelAbove };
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
    desc: '五大洲 40 城环球航线',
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
      cartouche: [3, 88], compass: [91, 4],
      subtitle: '五大洲四十城 · 环球航线图'
    }
  },
  {
    id: 'china',
    name: '神州大地',
    icon: '🇨🇳',
    desc: '高铁串联 40 座中国城市',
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
      cartouche: [3, 4], compass: [91, 88],
      subtitle: '高铁纵横 · 神州四十城'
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
      cartouche: [3, 88], compass: [91, 4],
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
      cartouche: [62, 88], compass: [91, 4],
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
      cartouche: [3, 4], compass: [91, 88],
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
    ring: true,

    landmarks: [['🏰', 40, 38], ['🗼', 30, 46], ['🎡', 30, 30], ['⛪', 56, 56], ['🏛️', 62, 62]],
    theme: {
      paperA: '#e6dec2', paperB: '#cbbe96',
      landA: '#c9c39a', landB: '#a39a6e', rim: 'rgba(59, 47, 35, 0.85)',
      cartouche: [50, 31], compass: [88, 88],
      subtitle: '环形铁路 · 欧罗巴名城'
    }
  }
];

export function getMap(id) {
  const pack = MAPS.find((map) => map.id === id) ?? MAPS[0];
  if (!pack.coords) {
    const assembled = assembleCoords(pack);
    pack.coords = assembled.coords;
    pack.labelAbove = assembled.labelAbove;
    pack.land = MAP_GEO[pack.id].land;
    pack.context = MAP_GEO[pack.id].context;
  }
  return pack;
}

export function tileIds() {
  return TILE_IDS;
}
