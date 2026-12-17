// 大富翁地图几何构建：从 Natural Earth（公共领域，world-atlas TopoJSON）
// 抓取真实国家/世界轮廓，投影到棋盘 0-100 坐标系，输出 src/monopoly/maps-geo.js。
// 数据授权：Natural Earth 公共领域（public domain），无版权问题。
// 用法：node scripts/build-monopoly-maps.mjs
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';

const SOURCES = {
  world: 'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json',
  detail: 'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json'
};

// Natural Earth 矢量（公共领域）：河流、湖泊、自然地理分区（山脉 / 高原 / 沙漠 / 平原……）
const VECTOR_SOURCES = {
  rivers: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_rivers_lake_centerlines.geojson',
  lakes: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_lakes.geojson',
  regions: 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_geography_regions_polys.geojson'
};

const REGION_KINDS = {
  'Range/mtn': 'range',
  Plateau: 'plateau',
  Desert: 'desert',
  Plain: 'plain',
  Basin: 'basin',
  Tundra: 'tundra',
  Wetlands: 'wetland',
  Valley: 'lowland',
  Foothills: 'lowland',
  Lowland: 'lowland',
  Delta: 'lowland'
};

async function fetchVector(key, url) {
  mkdirSync('tmp/geo-cache', { recursive: true });
  const file = `tmp/geo-cache/${url.split('/').pop()}`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`fetch ${url} -> ${res.status}`);
  const json = await res.json();
  writeFileSync(file, JSON.stringify(json));
  return json;
}

const featureLines = (geometry) => (geometry.type === 'LineString' ? [geometry.coordinates] : geometry.type === 'MultiLineString' ? geometry.coordinates : []);
const featureRings = (geometry) => (geometry.type === 'Polygon' ? [geometry.coordinates[0]] : geometry.type === 'MultiPolygon' ? geometry.coordinates.map((poly) => poly[0]) : []);

/** 经纬度包围盒是否与取景范围相交（留 6% 余量，接上棋盘边缘） */
function inView(geometry, bounds) {
  let lon0 = Infinity, lon1 = -Infinity, lat0 = Infinity, lat1 = -Infinity;
  const walk = (co) => {
    if (typeof co[0] === 'number') {
      lon0 = Math.min(lon0, co[0]); lon1 = Math.max(lon1, co[0]);
      lat0 = Math.min(lat0, co[1]); lat1 = Math.max(lat1, co[1]);
    } else co.forEach(walk);
  };
  walk(geometry.coordinates);
  const mx = (bounds.lon1 - bounds.lon0) * 0.06;
  const my = (bounds.lat1 - bounds.lat0) * 0.06;
  return lon0 < bounds.lon1 + mx && lon1 > bounds.lon0 - mx && lat0 < bounds.lat1 + my && lat1 > bounds.lat0 - my;
}

function polylineToPath(line, project, aspect, eps = 0.18) {
  const pts = line.map(project);
  if (pts.length < 2) return null;
  const kept = [pts[0]];
  for (let i = 1; i < pts.length - 1; i += 1) {
    const [lx, ly] = kept[kept.length - 1];
    if (Math.hypot(pts[i][0] - lx, (pts[i][1] - ly) * aspect) > eps) kept.push(pts[i]);
  }
  kept.push(pts[pts.length - 1]);
  const round = (v) => Math.round(v * 10) / 10;
  return `M${kept.map(([x, y]) => `${round(x)},${round(y)}`).join(' L')}`;
}

async function fetchTopo(url) {
  // 磁盘缓存：公共资源不重复下载
  mkdirSync('tmp/topo-cache', { recursive: true });
  const file = `tmp/topo-cache/${url.split('/').pop()}`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`fetch ${url} -> ${res.status}`);
  const json = await res.json();
  writeFileSync(file, JSON.stringify(json));
  return json;
}

// ---- 极简 TopoJSON 解码（delta 弧 + 反向共享弧） ----
function decodeArcs(topo) {
  const { scale, translate } = topo.transform;
  return topo.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => {
      x += dx;
      y += dy;
      return [x * scale[0] + translate[0], y * scale[1] + translate[1]];
    });
  });
}
function arcAt(arcs, index) {
  return index >= 0 ? arcs[index] : arcs[~index].slice().reverse();
}
function splitAtAntimeridian(ring) {
  // 跨越 180° 经线的环（日界线上的岛屿）在经纬度里会「跳」回另一侧，拆成两段各自闭合才不会画出一条横贯棋盘的细线
  const parts = [];
  let current = [ring[0]];
  for (let i = 1; i < ring.length; i += 1) {
    if (Math.abs(ring[i][0] - ring[i - 1][0]) > 180) {
      parts.push(current);
      current = [];
    }
    current.push(ring[i]);
  }
  parts.push(current);
  return parts.filter((part) => part.length >= 4);
}

function geometryRings(arcs, geometry) {
  const rings = [];
  const pushArcSet = (arcIndexes) => {
    // 一个 ring 可能由多条共享弧拼成
    const pts = [];
    for (const idx of arcIndexes) {
      const part = arcAt(arcs, idx);
      pts.push(...part);
    }
    for (const piece of splitAtAntimeridian(pts)) rings.push(piece);
  };
  if (geometry.type === 'Polygon') geometry.arcs.forEach(pushArcSet);
  if (geometry.type === 'MultiPolygon') geometry.arcs.forEach((poly) => poly.forEach(pushArcSet));
  return rings;
}

const meanLat = (ring) => ring.reduce((sum, [, lat]) => sum + lat, 0) / ring.length;

// ---- 投影：经纬度 → 棋盘 0-100 ----
// 棋盘在屏幕上不是正方形（高 = 宽 × aspect），所以投影必须按「棋盘宽度的 1%」这个各向同性的单位来做：
// 先量出陆地的自然长宽比（纬度跨度 / 经度跨度），夹到 [ASPECT_MIN, ASPECT_MAX] 作为棋盘比例，
// 再等距铺进棋盘。这样陆地不变形，棋盘形状跟着国家走。
const ASPECT_MIN = 0.5;
const ASPECT_MAX = 0.8;
const MARGIN_X = 3;
const MARGIN_Y = 2.5;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function measureBounds(rings, filter = null) {
  let lon0 = Infinity, lon1 = -Infinity, lat0 = Infinity, lat1 = -Infinity;
  for (const ring of rings) {
    for (const [lon, lat] of ring) {
      if (filter && !filter(lon, lat)) continue;
      lon0 = Math.min(lon0, lon); lon1 = Math.max(lon1, lon);
      lat0 = Math.min(lat0, lat); lat1 = Math.max(lat1, lat);
    }
  }
  if (!Number.isFinite(lon0)) throw new Error('measureBounds: 没有可用边界');
  return { lon0, lon1, lat0, lat1 };
}

function makeProjector(bounds, aspect) {
  const k = Math.min((100 - 2 * MARGIN_X) / (bounds.lon1 - bounds.lon0), (100 * aspect - 2 * MARGIN_Y) / (bounds.lat1 - bounds.lat0));
  const lonC = (bounds.lon0 + bounds.lon1) / 2;
  const latC = (bounds.lat0 + bounds.lat1) / 2;
  return ([lon, lat]) => [50 + (lon - lonC) * k, (50 * aspect - (lat - latC) * k) / aspect];
}

function polygonArea(pts) {
  let area = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    area += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
  }
  return Math.abs(area / 2);
}

function ringToPath(ring, project, { minSpan = 0.5, minPts = 6, eps = 0.25, aspect = 1 } = {}) {
  const pts = ring.map(project);
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  for (const [x, y] of pts) {
    minx = Math.min(minx, x); maxx = Math.max(maxx, x);
    miny = Math.min(miny, y); maxy = Math.max(maxy, y);
  }
  // 完全落在棋盘外的环直接丢弃（邻国超出棋盘的部分由 SVG 裁掉）
  if (maxx < -4 || minx > 104 || maxy * aspect < -4 || miny * aspect > 104 * aspect) return null;
  // 丢小环/碎点与退化成一条线的环
  if ((maxx - minx < minSpan && (maxy - miny) * aspect < minSpan) || pts.length < minPts) return null;
  if (polygonArea(pts.map(([x, y]) => [x, y * aspect])) < 0.12) return null;
  // 稀化：距上一个保留点不足 eps 的点丢弃（海岸线细节在棋盘尺度下不可见）
  const kept = [pts[0]];
  for (let i = 1; i < pts.length - 1; i += 1) {
    const [lx, ly] = kept[kept.length - 1];
    const [x, y] = pts[i];
    if (Math.hypot(x - lx, (y - ly) * aspect) > eps) kept.push(pts[i]);
  }
  kept.push(pts[pts.length - 1]);
  const round = (v) => Math.round(v * 10) / 10;
  return `M${kept.map(([x, y]) => `${round(x)},${round(y)}`).join(' L')} Z`;
}

// ---- 地图定义：目标国家 + 邻衬国 + 城市真实经纬度 ----

const CITY = {
  // 世界巡回
  曼谷: [100.5, 13.75], 吉隆坡: [101.7, 3.14], 新加坡港: [103.85, 1.29],
  迪拜: [55.27, 25.2], 多哈: [51.53, 25.29], 利雅得: [46.68, 24.63],
  巴黎: [2.35, 48.86], 罗马: [12.48, 41.89], 米兰: [9.19, 45.46], 伦敦港: [-0.1, 51.5],
  开罗: [31.23, 30.04], 内罗毕: [36.82, -1.29], 开普敦: [18.42, -33.92],
  纽约: [-74.01, 40.71], 洛杉矶: [-118.24, 34.05], 芝加哥: [-87.63, 41.88], 温哥华港: [-123.12, 49.29],
  里约: [-43.21, -22.91], 圣保罗: [-46.63, -23.55], 利马: [-77.04, -12.05],
  悉尼: [151.21, -33.87], 奥克兰: [174.76, -36.85], 斐济: [178.44, -18.14], 夏威夷港: [-157.86, 21.31],
  东京: [139.69, 35.69], 上海: [121.47, 31.23],
  环球电网: [-35, 25], 远洋水务: [-150, -20], // 大洋之上
  // 神州大地
  成都: [104.07, 30.57], 重庆: [106.55, 29.56], 北京西站: [116.32, 39.86],
  杭州: [120.16, 30.29], 苏州: [120.62, 31.3], 南京: [118.8, 32.06],
  西安: [108.94, 34.34], 郑州: [113.62, 34.75], 洛阳: [112.45, 34.62], 上海虹桥站: [121.32, 31.19],
  武汉: [114.3, 30.59], 长沙: [112.94, 28.23], 南昌: [115.86, 28.68],
  广州: [113.26, 23.13], 深圳: [114.06, 22.54], 厦门: [118.09, 24.48], 广州南站: [113.27, 22.99],
  昆明: [102.83, 24.88], 贵阳: [106.63, 26.65], 拉萨: [91.11, 29.66],
  哈尔滨: [126.53, 45.8], 长春: [125.32, 43.9], 沈阳: [123.43, 41.8], 西安北站: [108.96, 34.42],
  北京: [116.4, 39.9],
  国家电网: [100.5, 34.5], 长江水务: [112.3, 30.5],
  // 美利坚
  休斯顿: [-95.36, 29.76], 达拉斯: [-96.8, 32.78], 波士顿南站: [-71.05, 42.35],
  迈阿密: [-80.19, 25.76], 奥兰多: [-81.38, 28.54], 亚特兰大: [-84.39, 33.75],
  芝加哥: [-87.63, 41.88], 底特律: [-83.05, 42.33], 圣路易斯: [-90.2, 38.63], 芝加哥联合站: [-87.64, 41.78],
  丹佛: [-104.99, 39.74], 菲尼克斯: [-112.07, 33.45], 盐湖城: [-111.89, 40.76],
  洛杉矶: [-118.24, 34.05], 旧金山: [-122.42, 37.77], 西雅图: [-122.33, 47.61], 洛杉矶联合站: [-118.24, 34.15],
  波士顿: [-71.06, 42.36], 费城: [-75.17, 39.95], 华盛顿: [-77.04, 38.9],
  拉斯维加斯: [-115.14, 36.17], 新奥尔良: [-90.07, 29.95], 檀香山: [-157.86, 21.31], 纽约中央站: [-73.98, 40.75],
  硅谷: [-122.03, 37.37],
  太平洋电网: [-124.5, 41], 密西西比水务: [-90.5, 36.5],
  // 日本列岛
  福冈: [130.4, 33.59], 鹿儿岛: [130.56, 31.6], 博多站: [130.42, 33.64],
  广岛: [132.45, 34.4], 松山: [132.77, 33.84], 冈山: [133.92, 34.66],
  大阪: [135.5, 34.69], 京都: [135.77, 35.01], 神户: [135.2, 34.69], 新大阪站: [135.52, 34.73],
  名古屋: [136.91, 35.17], 金泽: [136.66, 36.56], 静冈: [138.38, 34.97],
  横滨: [139.64, 35.44], 埼玉: [139.65, 35.86], 千叶: [140.12, 35.61], 东京站: [139.77, 35.68],
  长野: [138.18, 36.65], 新潟: [139.04, 37.92], 仙台: [140.87, 38.27],
  札幌: [141.35, 43.06], 函馆: [140.73, 41.77], 旭川: [142.37, 43.77], 札幌站: [141.35, 43.11],
  银座: [139.77, 35.67],
  东京电力: [140.2, 36.5], 关西水道: [134.8, 34.3],
  // 印度次大陆
  金奈: [80.27, 13.08], 班加罗尔: [77.59, 12.97], 孟买总站: [72.84, 18.94],
  孟买: [72.88, 19.08], 浦那: [73.86, 18.52], 果阿: [73.83, 15.5],
  斋浦尔: [75.79, 26.91], 阿格拉: [78.01, 27.18], 勒克瑙: [80.95, 26.85], 德里枢纽站: [77.22, 28.64],
  瓦拉纳西: [82.97, 25.32], 巴特那: [85.14, 25.59], 加尔各答: [88.36, 22.57],
  布巴内什瓦尔: [85.82, 20.3], 古瓦哈提: [91.74, 26.14], 西里古里: [88.43, 26.73], 加尔各答站: [88.38, 22.6],
  海得拉巴: [78.49, 17.38], 那格浦尔: [79.09, 21.15], 印多尔: [75.86, 22.72],
  科钦: [76.27, 9.93], 特里凡得琅: [76.94, 8.52], 马杜赖: [78.12, 9.92], 金奈中央站: [80.27, 13.08],
  新德里: [77.21, 28.61], 孟买海滨大道: [72.82, 18.94],
  国家电力: [78.5, 23.5], 恒河水务: [83.5, 25.6],
  // 欧罗巴环线
  华沙: [21.01, 52.23], 布达佩斯: [19.04, 47.5], 巴黎北站: [2.36, 48.9],
  马德里: [-3.7, 40.42], 巴塞罗那: [2.17, 41.39], 里斯本: [-9.14, 38.72],
  罗马: [12.48, 41.89], 米兰: [9.19, 45.46], 威尼斯: [12.32, 45.44], 米兰中央站: [9.2, 45.49],
  维也纳: [16.37, 48.21], 布拉格: [14.42, 50.09], 慕尼黑: [11.58, 48.14],
  布鲁塞尔: [4.35, 50.85], 阿姆斯特丹: [4.9, 52.37], 法兰克福站: [8.68, 50.11],
  斯德哥尔摩: [18.07, 59.33], 哥本哈根: [12.57, 55.68], 奥斯陆: [10.75, 59.91],
  都柏林: [-6.26, 53.35], 爱丁堡: [-3.19, 55.95], 雷克雅未克: [-21.9, 64.15], 伦敦国王十字站: [-0.12, 51.53],
  苏黎世: [8.54, 47.37], 伦敦: [-0.1, 51.5],
  欧洲电网: [9.5, 47.5], 莱茵水务: [7.1, 50.3]
};

// 都会扩展区新增城市：真实经纬度只决定相对方位，静态构建时再展开为外圈街区。
Object.assign(CITY, {
  雅加达: [106.85, -6.21], 伊斯坦布尔: [28.98, 41.01], 柏林: [13.4, 52.52], 约翰内斯堡: [28.05, -26.2],
  多伦多: [-79.38, 43.65], 布宜诺斯艾利斯: [-58.38, -34.6], 墨尔本: [144.96, -37.81], 首尔: [126.98, 37.57],
  绵阳: [104.68, 31.47], 合肥: [117.28, 31.86], 太原: [112.55, 37.87], 桂林: [110.29, 25.27],
  福州: [119.3, 26.08], 大理: [100.23, 25.59], 大连: [121.61, 38.91], 天津: [117.2, 39.13],
  圣安东尼奥: [-98.49, 29.42], 坦帕: [-82.46, 27.95], 明尼阿波利斯: [-93.27, 44.98], 堪萨斯城: [-94.58, 39.1],
  波特兰: [-122.68, 45.52], 巴尔的摩: [-76.61, 39.29], 圣地亚哥: [-117.16, 32.72], 奥斯汀: [-97.74, 30.27],
  长崎: [129.88, 32.75], 高松: [134.05, 34.34], 奈良: [135.8, 34.68], 岐阜: [136.76, 35.42],
  宇都宫: [139.88, 36.56], 秋田: [140.1, 39.72], 带广: [143.2, 42.92], 川崎: [139.7, 35.53],
  哥印拜陀: [76.96, 11.02], 苏拉特: [72.83, 21.17], 坎普尔: [80.33, 26.45], 阿拉哈巴德: [81.85, 25.44],
  兰契: [85.33, 23.34], 奥兰加巴德: [75.34, 19.88], 科泽科德: [75.78, 11.26], 新孟买: [73.03, 19.03],
  克拉科夫: [19.94, 50.06], 塞维利亚: [-5.98, 37.39], 佛罗伦萨: [11.25, 43.77], 萨尔茨堡: [13.05, 47.81],
  里昂: [4.83, 45.76], 赫尔辛基: [24.94, 60.17], 马耳他: [14.51, 35.9], 日内瓦: [6.14, 46.2]
});

const EXPANSION_CITIES = {
  world: ['雅加达', '伊斯坦布尔', '柏林', '约翰内斯堡', '多伦多', '布宜诺斯艾利斯', '墨尔本', '首尔'],
  china: ['绵阳', '合肥', '太原', '桂林', '福州', '大理', '大连', '天津'],
  usa: ['圣安东尼奥', '坦帕', '明尼阿波利斯', '堪萨斯城', '波特兰', '巴尔的摩', '圣地亚哥', '奥斯汀'],
  japan: ['长崎', '高松', '奈良', '岐阜', '宇都宫', '秋田', '带广', '川崎'],
  india: ['哥印拜陀', '苏拉特', '坎普尔', '阿拉哈巴德', '兰契', '奥兰加巴德', '科泽科德', '新孟买'],
  europe: ['克拉科夫', '塞维利亚', '佛罗伦萨', '萨尔茨堡', '里昂', '赫尔辛基', '马耳他', '日内瓦']
};

Object.assign(CITY, {
  香港: [114.17, 22.32], 釜山: [129.08, 35.18], 新加坡: [103.82, 1.35], 墨西哥城: [-99.13, 19.43],
  惠灵顿: [174.78, -41.29], 珀斯: [115.86, -31.95], 布里斯班: [153.03, -27.47], 阿德莱德: [138.6, -34.93],
  卢森堡: [6.13, 49.61], 法兰克福: [8.68, 50.11],
  珠海: [113.58, 22.27], 澳门: [113.54, 22.19], 泉州: [118.68, 24.93],
  扬州: [119.41, 32.39], 绍兴: [120.58, 30.03], 景德镇: [117.18, 29.27], 曲阜: [116.99, 35.58],
  芜湖: [118.38, 31.33], 徐州: [117.19, 34.27], 襄阳: [112.12, 32.01], 宜昌: [111.29, 30.69],
  丽江: [100.23, 26.86], 张家界: [110.48, 29.12], 九寨沟: [103.92, 33.26], 黄山: [118.17, 30.13],
  东莞: [113.75, 23.02], 佛山: [113.12, 23.03], 无锡: [120.3, 31.57], 中山: [113.39, 22.52],
  济南: [117.12, 36.65], 青岛: [120.38, 36.07], 宁波: [121.55, 29.87], 温州: [120.7, 28],
  安克雷奇: [-149.9, 61.22], 圣何塞: [-121.89, 37.34], 长滩: [-118.19, 33.77], '奥克兰（美国）': [-122.27, 37.8],
  纳什维尔: [-86.78, 36.16], 孟菲斯: [-90.05, 35.15], 查尔斯顿: [-79.93, 32.78], 圣菲: [-105.94, 35.69],
  夏洛特: [-80.84, 35.23], 杰克逊维尔: [-81.66, 30.33], 里士满: [-77.44, 37.54], 罗利: [-78.64, 35.78],
  博尔德: [-105.27, 40.02], 太浩湖: [-119.94, 39.1], 阿什维尔: [-82.55, 35.6], 博伊西: [-116.2, 43.62],
  普莱诺: [-96.7, 33.02], 尔湾: [-117.83, 33.68], 雷德蒙德: [-122.12, 47.67], 安娜堡: [-83.74, 42.28],
  克利夫兰: [-81.69, 41.5], 匹兹堡: [-80, 40.44], 辛辛那提: [-84.51, 39.1], 密尔沃基: [-87.91, 43.04],
  那霸: [127.68, 26.21], 石垣: [124.16, 24.34], 宫古: [125.28, 24.8], 小仓: [130.88, 33.88],
  镰仓: [139.55, 35.32], 高山: [137.25, 36.14], 日光: [139.6, 36.75], 仓敷: [133.77, 34.59],
  滨松: [137.73, 34.71], 冈崎: [137.17, 34.95], 丰田: [137.16, 35.08], 姬路: [134.69, 34.82],
  轻井泽: [138.63, 36.35], 箱根: [139.02, 35.23], 白川乡: [136.9, 36.27], 屋久岛: [130.53, 30.36],
  筑波: [140.12, 36.08], 刈谷: [136.99, 34.99], 北九州: [130.88, 33.89], 藤泽: [139.49, 35.34],
  丸之内: [139.76, 35.68], 梅田: [135.5, 34.7], 荣: [136.91, 35.17], 天神: [130.4, 33.59],
  维沙卡帕特南: [83.22, 17.69], 布莱尔港: [92.73, 11.62], 芒格洛尔: [74.86, 12.87], 本地治里: [79.83, 11.93],
  乌代布尔: [73.71, 24.58], 焦特布尔: [73.02, 26.24], 迈索尔: [76.64, 12.3], 克久拉霍: [79.92, 24.85],
  艾哈迈达巴德: [72.57, 23.02], 卢迪亚纳: [75.85, 30.9], 贾姆谢德布尔: [86.2, 22.8], 博帕尔: [77.41, 23.26],
  西姆拉: [77.17, 31.1], 大吉岭: [88.26, 27.04], 乌提: [76.69, 11.41], 斯利那加: [74.8, 34.08],
  诺伊达: [77.39, 28.54], 古尔冈: [77.03, 28.46], 莫哈利: [76.72, 30.7], 皮拉尼: [75.58, 28.37],
  巴罗达: [73.18, 22.31], 赖布尔: [81.63, 21.25], 瓜廖尔: [78.18, 26.22], 贾巴尔普尔: [79.95, 23.18],
  鹿特丹: [4.48, 51.92], 安特卫普: [4.4, 51.22], 格但斯克: [18.65, 54.35], 哥德堡: [11.97, 57.71],
  布鲁日: [3.22, 51.21], 维罗纳: [10.99, 45.44], 托莱多: [-4.03, 39.86], 锡耶纳: [11.33, 43.32],
  汉堡: [9.99, 53.55], 杜塞尔多夫: [6.77, 51.23], 斯图加特: [9.18, 48.78], 马赛: [5.37, 43.3],
  因斯布鲁克: [11.39, 47.27], 卢塞恩: [8.31, 47.05], 卑尔根: [5.32, 60.39], 湖区: [-2.95, 54.46],
  埃因霍温: [5.47, 51.44], 剑桥: [0.12, 52.2], 图卢兹: [1.44, 43.6], 格勒诺布尔: [5.72, 45.19],
  摩纳哥: [7.42, 43.74], 列支敦士登: [9.52, 47.14], 安道尔: [1.52, 42.51], 圣马力诺: [12.45, 43.94]
});

const METROPOLIS_CITIES = {
  world: ['香港', '釜山', '大阪', '新加坡', '维也纳', '布拉格', '佛罗伦萨', '阿姆斯特丹', '旧金山', '波士顿', '休斯顿', '墨西哥城', '惠灵顿', '珀斯', '布里斯班', '阿德莱德', '西雅图', '奥斯汀', '班加罗尔', '深圳', '伦敦', '苏黎世', '法兰克福', '卢森堡'],
  china: ['香港', '珠海', '澳门', '泉州', '扬州', '绍兴', '景德镇', '曲阜', '芜湖', '徐州', '襄阳', '宜昌', '丽江', '张家界', '九寨沟', '黄山', '东莞', '佛山', '无锡', '中山', '济南', '青岛', '宁波', '温州'],
  usa: ['安克雷奇', '圣何塞', '长滩', '奥克兰（美国）', '纳什维尔', '孟菲斯', '查尔斯顿', '圣菲', '夏洛特', '杰克逊维尔', '里士满', '罗利', '博尔德', '太浩湖', '阿什维尔', '博伊西', '普莱诺', '尔湾', '雷德蒙德', '安娜堡', '克利夫兰', '匹兹堡', '辛辛那提', '密尔沃基'],
  japan: ['那霸', '石垣', '宫古', '小仓', '镰仓', '高山', '日光', '仓敷', '滨松', '冈崎', '丰田', '姬路', '轻井泽', '箱根', '白川乡', '屋久岛', '筑波', '刈谷', '北九州', '藤泽', '丸之内', '梅田', '荣', '天神'],
  india: ['维沙卡帕特南', '布莱尔港', '芒格洛尔', '本地治里', '乌代布尔', '焦特布尔', '迈索尔', '克久拉霍', '艾哈迈达巴德', '卢迪亚纳', '贾姆谢德布尔', '博帕尔', '西姆拉', '大吉岭', '乌提', '斯利那加', '诺伊达', '古尔冈', '莫哈利', '皮拉尼', '巴罗达', '赖布尔', '瓜廖尔', '贾巴尔普尔'],
  europe: ['鹿特丹', '安特卫普', '格但斯克', '哥德堡', '布鲁日', '维罗纳', '托莱多', '锡耶纳', '汉堡', '杜塞尔多夫', '斯图加特', '马赛', '因斯布鲁克', '卢塞恩', '卑尔根', '湖区', '埃因霍温', '剑桥', '图卢兹', '格勒诺布尔', '摩纳哥', '列支敦士登', '安道尔', '圣马力诺']
};

// 每图：目标国（主渲染）+ 邻衬国（淡渲染）+ 取景过滤 + 地标真实经纬度
const MAP_DEFS = {
  world: {
    source: 'world', all: true, clipLat: 83, dropLatBelow: -60, path: { minSpan: 1.2, minPts: 8, eps: 0.3 },
    landmarks: [
      ['pyramids', '🔺', 31.13, 29.98], ['machu-picchu', '⛰️', -72.5, -13.16], ['moai', '🗿', -109.4, -27.1], ['uluru', '🪨', -131.0, -25.3],
      ['kilimanjaro', '🏔️', 37.35, -3.07], ['victoria-falls', '🌊', 25.85, -17.9], ['petra', '🏜️', 35.4, 30.3], ['angkor', '🛕', 103.9, 13.4],
      ['borobudur', '🛕', 110.2, -7.6], ['nazca', '🐦', -75.1, -14.7], ['aurora', '🌌', 18.9, 69.6], ['everest', '🏔️', 86.9, 27.99],
      ['sahara', '🐪', 5.5, 23.5], ['amazon', '🌳', -62, -3.5], ['liberty', '🗽', -74.04, 40.69], ['opera', '🎭', 151.2, -33.86],
      ['burj', '🏙️', 55.27, 25.2], ['christ', '⛪', -43.2, -22.95], ['fuji', '🗻', 138.7, 35.4], ['taj-mahal', '🕌', 78.0, 27.2], ['great-wall', '🏯', 116.0, 40.35]
    ],
    cities: ['曼谷', '吉隆坡', '新加坡港', '迪拜', '多哈', '利雅得', '巴黎', '罗马', '米兰', '伦敦港', '开罗', '内罗毕', '开普敦', '纽约', '洛杉矶', '芝加哥', '温哥华港', '里约', '圣保罗', '利马', '悉尼', '奥克兰', '斐济', '夏威夷港', '东京', '上海', '环球电网', '远洋水务']
  },
  china: {
    source: 'detail', main: ['China'],
    context: ['Mongolia', 'Russia', 'Kazakhstan', 'Kyrgyzstan', 'Tajikistan', 'Afghanistan', 'Pakistan', 'India', 'Nepal', 'Bhutan', 'Myanmar', 'Laos', 'Vietnam', 'North Korea', 'South Korea'],
    landmarks: [
      ['great-wall', '🏯', 116.0, 40.35], ['mogao', '🏜️', 94.8, 40.0], ['everest', '🏔️', 86.9, 27.99], ['leshan-buddha', '🧘', 103.78, 29.55],
      ['flaming-mountain', '🔥', 89.5, 42.9], ['kanas-lake', '🌲', 87.0, 48.7], ['changbai', '❄️', 128.1, 42.0], ['hukou', '🌊', 110.45, 36.15],
      ['erhai', '⛵', 100.2, 25.8], ['gulangyu', '🏝️', 118.07, 24.45]
    ],
    cities: ['成都', '重庆', '北京西站', '杭州', '苏州', '南京', '西安', '郑州', '洛阳', '上海虹桥站', '武汉', '长沙', '南昌', '广州', '深圳', '厦门', '广州南站', '昆明', '贵阳', '拉萨', '哈尔滨', '长春', '沈阳', '西安北站', '北京', '上海', '国家电网', '长江水务']
  },
  usa: {
    source: 'detail', main: ['United States of America'],
    context: ['Canada', 'Mexico', 'Cuba'],
    // 阿拉斯加的阿留申群岛跨过 180° 经线，会把包围盒撑到整个地球宽度；量边界时只算西经一侧
    bboxFilter: (lon) => lon < -60,
    landmarks: [
      ['grand-canyon', '🏜️', -112.1, 36.1], ['rushmore', '🗿', -103.5, 43.9], ['arches', '🪨', -113.6, 38.7], ['monument-valley', '🌵', -110.1, 36.9],
      ['yosemite', '🏞️', -119.5, 37.7], ['yellowstone', '♨️', -110.5, 44.6], ['niagara', '🌊', -79.1, 43.1], ['space-needle', '🗼', -122.35, 47.62], ['volcano', '🌋', -155.3, 19.4]
    ],
    cities: ['休斯顿', '达拉斯', '波士顿南站', '迈阿密', '奥兰多', '亚特兰大', '芝加哥', '底特律', '圣路易斯', '芝加哥联合站', '丹佛', '菲尼克斯', '盐湖城', '洛杉矶', '旧金山', '西雅图', '洛杉矶联合站', '波士顿', '费城', '华盛顿', '拉斯维加斯', '新奥尔良', '檀香山', '纽约中央站', '硅谷', '纽约', '太平洋电网', '密西西比水务']
  },
  japan: {
    source: 'detail', main: ['Japan'],
    context: ['South Korea', 'North Korea', 'Russia'],
    // 取景含西南诸岛（那霸、石垣、宫古都是地块），只排除太平洋上的小笠原与南鸟岛
    bboxFilter: (lon, lat) => lon > 122.5 && lon < 146.5 && lat > 23.5 && !(lon > 140 && lat < 28),
    landmarks: [
      ['fuji', '🗻', 138.73, 35.36], ['torii', '⛩️', 132.32, 34.3], ['snow-wall', '❄️', 137.6, 36.57], ['tottori-dunes', '🏜️', 134.26, 35.53],
      ['aso', '🌋', 131.1, 32.9], ['matsushima', '🌲', 141.0, 38.4], ['himeji', '🏯', 134.69, 34.84], ['kamakura-buddha', '🧘', 139.53, 35.32], ['shuri', '🏯', 127.72, 26.22]
    ],
    // 50m 的自然地理数据里没有日本本土的山脉与河流，这里按大致走向手工补上主要的几条
    extraRegions: [
      { kind: 'range', name: 'JAPANESE ALPS', ring: [[136.6, 35.3], [137.0, 35.6], [137.6, 36.2], [138.2, 36.8], [138.9, 37.3], [139.3, 37.6], [139.5, 37.2], [138.9, 36.6], [138.3, 36.0], [137.6, 35.5], [137.1, 35.1]] },
      { kind: 'range', name: 'CHUGOKU MTS.', ring: [[131.6, 34.3], [132.6, 34.8], [133.8, 35.1], [134.6, 35.1], [134.5, 34.7], [133.6, 34.5], [132.6, 34.2], [131.7, 34.0]] },
      { kind: 'range', name: 'KYUSHU MTS.', ring: [[130.6, 31.4], [131.0, 32.2], [131.5, 33.0], [131.3, 33.2], [130.8, 32.4], [130.4, 31.6]] },
      { kind: 'range', name: 'HIDAKA MTS.', ring: [[142.3, 42.6], [142.9, 43.3], [143.4, 43.8], [143.9, 44.0], [143.6, 43.3], [143.0, 42.7], [142.6, 42.3]] },
      { kind: 'plateau', name: 'CHUBU HIGHLANDS', ring: [[138.3, 36.2], [138.8, 36.6], [139.3, 36.8], [139.4, 36.4], [138.9, 36.0], [138.4, 35.8]] }
    ],
    extraRivers: [
      { rank: 3, line: [[138.7, 36.1], [138.2, 36.5], [137.9, 36.8], [138.0, 37.1], [138.6, 37.4], [139.0, 37.9], [139.2, 38.3]] },
      { rank: 3, line: [[139.0, 36.9], [139.4, 36.6], [139.8, 36.4], [140.2, 36.2], [140.8, 35.9], [140.9, 35.7]] },
      { rank: 4, line: [[135.8, 34.9], [135.9, 34.8], [135.7, 34.7], [135.4, 34.6]] },
      { rank: 3, line: [[142.9, 43.7], [142.6, 43.5], [142.4, 43.3], [142.0, 43.2], [141.7, 43.2]] },
      { rank: 4, line: [[141.2, 39.6], [141.3, 39.2], [141.2, 38.8], [141.1, 38.4]] },
      { rank: 4, line: [[133.5, 33.8], [133.9, 34.0], [134.2, 34.1], [134.6, 34.1]] },
      { rank: 4, line: [[140.3, 37.9], [140.1, 38.4], [139.8, 38.8]] },
      { rank: 5, line: [[131.1, 33.1], [130.8, 33.4], [130.5, 33.5]] },
      { rank: 5, line: [[133.2, 33.4], [133.0, 33.2], [132.8, 33.0]] }
    ],
    extraLakes: [
      [[135.9, 35.0], [136.1, 35.2], [136.2, 35.4], [136.1, 35.5], [135.9, 35.4], [135.8, 35.2]],
      [[140.3, 35.9], [140.5, 36.1], [140.6, 36.2], [140.4, 36.2], [140.2, 36.0]],
      [[140.0, 37.4], [140.2, 37.5], [140.2, 37.6], [140.0, 37.5]],
      [[144.2, 43.5], [144.5, 43.6], [144.5, 43.7], [144.2, 43.7]],
      [[143.9, 44.1], [144.3, 44.2], [144.3, 44.0], [144.0, 43.9]],
      [[132.9, 35.4], [133.1, 35.5], [133.1, 35.4], [132.9, 35.3]],
      [[137.5, 34.7], [137.7, 34.8], [137.7, 34.7], [137.6, 34.6]]
    ],
    cities: ['福冈', '鹿儿岛', '博多站', '广岛', '松山', '冈山', '大阪', '京都', '神户', '新大阪站', '名古屋', '金泽', '静冈', '横滨', '埼玉', '千叶', '东京站', '长野', '新潟', '仙台', '札幌', '函馆', '旭川', '札幌站', '东京', '银座', '东京电力', '关西水道']
  },
  india: {
    source: 'detail', main: ['India'],
    context: ['Pakistan', 'Nepal', 'Bangladesh', 'Sri Lanka', 'Myanmar', 'Bhutan'],
    landmarks: [
      ['taj-mahal', '🕌', 78.04, 27.18], ['charminar', '🕌', 78.47, 17.36], ['hampi', '🛕', 76.46, 15.33], ['konark', '🛕', 86.09, 19.89],
      ['ajanta', '⛰️', 75.7, 20.55], ['golden-temple', '🪔', 74.87, 31.62], ['sanchi', '☸️', 77.74, 23.48], ['backwaters', '🛶', 76.3, 9.9]
    ],
    cities: ['金奈', '班加罗尔', '孟买总站', '孟买', '浦那', '果阿', '斋浦尔', '阿格拉', '勒克瑙', '德里枢纽站', '瓦拉纳西', '巴特那', '加尔各答', '布巴内什瓦尔', '古瓦哈提', '西里古里', '加尔各答站', '海得拉巴', '那格浦尔', '印多尔', '科钦', '特里凡得琅', '马杜赖', '金奈中央站', '新德里', '孟买海滨大道', '国家电力', '恒河水务']
  },
  europe: {
    source: 'detail',
    main: ['France', 'Germany', 'Italy', 'Spain', 'Portugal', 'United Kingdom', 'Ireland', 'Poland', 'Sweden', 'Norway', 'Greece', 'Czechia', 'Austria', 'Belgium', 'Netherlands', 'Switzerland', 'Hungary', 'Denmark', 'Finland', 'Iceland', 'Slovakia', 'Croatia', 'Slovenia', 'Romania', 'Bulgaria', 'Serbia', 'Bosnia and Herzegovina', 'Albania', 'North Macedonia', 'Lithuania', 'Latvia', 'Estonia'],
    context: ['Ukraine', 'Belarus', 'Russia', 'Turkey', 'Moldova'],
    // 法国的海外省、挪威的斯瓦尔巴与布韦岛、荷兰与英国的海外属地会把包围盒撑到半个地球，取景只算欧洲本土
    bboxFilter: (lon, lat) => lon > -25 && lon < 30 && lat > 34 && lat < 72,
    landmarks: [
      ['eiffel', '🗼', 2.29, 48.86], ['colosseum', '🏛️', 12.49, 41.89], ['big-ben', '🕰️', -0.12, 51.5], ['parthenon', '🏛️', 23.73, 37.97],
      ['neuschwanstein', '🏰', 10.75, 47.56], ['stonehenge', '🪨', -1.83, 51.18], ['santorini', '🏝️', 25.4, 36.4], ['hallstatt', '🏔️', 13.65, 47.56],
      ['alhambra', '🏰', -3.59, 37.18], ['mont-saint-michel', '🏰', -1.51, 48.64]
    ],
    cities: ['华沙', '布达佩斯', '巴黎北站', '马德里', '巴塞罗那', '里斯本', '罗马', '米兰', '威尼斯', '米兰中央站', '维也纳', '布拉格', '慕尼黑', '巴黎', '布鲁塞尔', '阿姆斯特丹', '法兰克福站', '斯德哥尔摩', '哥本哈根', '奥斯陆', '都柏林', '爱丁堡', '雷克雅未克', '伦敦国王十字站', '苏黎世', '伦敦', '欧洲电网', '莱茵水务']
  }
};

async function main() {
  const cache = {};
  for (const [key, url] of Object.entries(SOURCES)) {
    process.stderr.write(`fetch ${key}...\n`);
    cache[key] = await fetchTopo(url);
  }
  const vectors = {};
  for (const [key, url] of Object.entries(VECTOR_SOURCES)) {
    process.stderr.write(`fetch ${key}...\n`);
    vectors[key] = await fetchVector(key, url);
  }

  const out = {};
  for (const [mapId, def] of Object.entries(MAP_DEFS)) {
    const topo = cache[def.source];
    const arcs = decodeArcs(topo);
    const geoms = topo.objects.countries.geometries;
    const pickRings = (names) => geoms
      .filter((g) => names.includes(g.properties?.name))
      .flatMap((g) => geometryRings(arcs, g));
    let mainRings;
    let contextRings = [];
    if (def.all) {
      mainRings = geoms.flatMap((g) => geometryRings(arcs, g)).filter((ring) => meanLat(ring) >= (def.dropLatBelow ?? -90));
      if (def.clipLat !== null && def.clipLat !== undefined) {
        mainRings = mainRings.map((ring) => ring.filter(([, lat]) => lat <= def.clipLat)).filter((r) => r.length > 2);
      }
    } else {
      mainRings = pickRings(def.main);
      contextRings = pickRings(def.context ?? []);
    }
    // 边界只按目标国家（可按 bboxFilter 排除远海岛屿）计算；邻衬国用同一变换投影，超出棋盘处自然裁边
    const bounds = measureBounds(mainRings, def.bboxFilter ?? null);
    const natural = (bounds.lat1 - bounds.lat0) / (bounds.lon1 - bounds.lon0);
    const span = `lon ${bounds.lon0.toFixed(1)}..${bounds.lon1.toFixed(1)}, lat ${bounds.lat0.toFixed(1)}..${bounds.lat1.toFixed(1)}`;
    const aspect = Math.round(clamp(natural, ASPECT_MIN, ASPECT_MAX) * 100) / 100;
    const project = makeProjector(bounds, aspect);
    const land = mainRings.map((ring) => ringToPath(ring, project, { ...(def.path ?? {}), aspect })).filter(Boolean);
    const context = contextRings.map((ring) => ringToPath(ring, project, { minSpan: 1.2, minPts: 7, aspect })).filter(Boolean);
    const cities = {};
    for (const name of [...def.cities, ...EXPANSION_CITIES[mapId], ...METROPOLIS_CITIES[mapId]]) {
      const ll = CITY[name];
      if (!ll) throw new Error(`缺城市坐标：${name}（${mapId}）`);
      const [x, y] = project(ll);
      cities[name] = [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    }
    const landmarks = (def.landmarks ?? []).map(([model, emoji, lon, lat]) => {
      const [x, y] = project([lon, lat]);
      return [model, emoji, Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    });

    // 河流：只留干流和重要支流（scalerank 越小越重要），湖泊按面积过滤，自然地理分区按类型保留
    const maxRiverRank = def.all ? 4 : 5;
    const rivers = [];
    for (const feature of vectors.rivers.features) {
      const props = feature.properties;
      if (props.featurecla !== 'River' || props.scalerank > maxRiverRank || !inView(feature.geometry, bounds)) continue;
      for (const line of featureLines(feature.geometry)) {
        const d = polylineToPath(line, project, aspect);
        if (d) rivers.push({ d, rank: props.scalerank });
      }
    }
    const lakes = vectors.lakes.features
      .filter((feature) => inView(feature.geometry, bounds))
      .flatMap((feature) => featureRings(feature.geometry).map((ring) => ringToPath(ring, project, { minSpan: 0.5, minPts: 5, eps: 0.2, aspect })))
      .filter(Boolean);
    for (const ring of def.extraLakes ?? []) {
      const d = ringToPath([...ring, ring[0]], project, { minSpan: 0.05, minPts: 4, eps: 0.05, aspect });
      if (d) lakes.push(d);
    }
    for (const river of def.extraRivers ?? []) {
      const d = polylineToPath(river.line, project, aspect, 0.08);
      if (d) rivers.push({ d, rank: river.rank });
    }
    const regions = [];
    for (const feature of vectors.regions.features) {
      const props = feature.properties;
      const kind = REGION_KINDS[props.FEATURECLA];
      if (!kind || !inView(feature.geometry, bounds)) continue;
      const d = featureRings(feature.geometry)
        .map((ring) => ringToPath(ring, project, { minSpan: 1.2, minPts: 6, eps: 0.28, aspect }))
        .filter(Boolean)
        .join(' ');
      if (d) regions.push({ d, kind, name: props.NAME });
    }
    for (const region of def.extraRegions ?? []) {
      const d = ringToPath([...region.ring, region.ring[0]], project, { minSpan: 0.05, minPts: 4, eps: 0.1, aspect });
      if (d) regions.push({ d, kind: region.kind, name: region.name });
    }
    out[mapId] = { aspect, land, context, cities, landmarks, rivers, lakes, regions };
    process.stderr.write(`${mapId}: aspect ${aspect} (natural ${natural.toFixed(3)}; ${span}), land ${land.length} rings, context ${context.length}, cities ${Object.keys(cities).length}, rivers ${rivers.length}, lakes ${lakes.length}, regions ${regions.length}\n`);
  }

  const banner = `// 本文件由 scripts/build-monopoly-maps.mjs 生成，请勿手改。
// 轮廓数据：Natural Earth（公共领域）经 world-atlas TopoJSON 投影生成。
`;
  writeFileSync('src/monopoly/maps-geo.js', banner + `export const MAP_GEO = ${JSON.stringify(out, null, 1)};\n`);
  process.stderr.write('written src/monopoly/maps-geo.js\n');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
