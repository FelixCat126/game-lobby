// 大富翁地图几何构建：从 Natural Earth（公共领域，world-atlas TopoJSON）
// 抓取真实国家/世界轮廓，投影到棋盘 0-100 坐标系，输出 src/monopoly/maps-geo.js。
// 数据授权：Natural Earth 公共领域（public domain），无版权问题。
// 用法：node scripts/build-monopoly-maps.mjs
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';

const SOURCES = {
  world: 'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json',
  detail: 'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json'
};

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
function geometryRings(arcs, geometry) {
  const rings = [];
  const pushArcSet = (arcIndexes) => {
    // 一个 ring 可能由多条共享弧拼成
    const pts = [];
    for (const idx of arcIndexes) {
      const part = arcAt(arcs, idx);
      pts.push(...part);
    }
    rings.push(pts);
  };
  if (geometry.type === 'Polygon') geometry.arcs.forEach(pushArcSet);
  if (geometry.type === 'MultiPolygon') geometry.arcs.forEach((poly) => poly.forEach(pushArcSet));
  return rings;
}

// ---- 投影：经纬度 → 棋盘 0-100 ----
function makeProjector(rings, { fit = [4, 4, 96, 92], padX = 0, padY = 0, clipLat = null } = {}) {
  let lon0 = Infinity, lon1 = -Infinity, lat0 = Infinity, lat1 = -Infinity;
  for (const ring of rings) {
    for (const [lon, lat] of ring) {
      if (clipLat !== null && Math.abs(lat) > clipLat) continue;
      lon0 = Math.min(lon0, lon); lon1 = Math.max(lon1, lon);
      lat0 = Math.min(lat0, lat); lat1 = Math.max(lat1, lat);
    }
  }
  const [fx0, fy0, fx1, fy1] = fit;
  const w = lon1 - lon0;
  const h = lat1 - lat0;
  const k = Math.min((fx1 - fx0 - 2 * padX) / w, (fy1 - fy0 - 2 * padY) / h);
  const ox = fx0 + padX + ((fx1 - fx0 - 2 * padX) - w * k) / 2;
  const oy = fy0 + padY + ((fy1 - fy0 - 2 * padY) - h * k) / 2;
  return ([lon, lat]) => [ox + (lon - lon0) * k, oy + (lat1 - lat) * k];
}

function ringToPath(ring, project, minSpan = 0.4, minPts = 6, precision = 1) {
  const pts = ring.map(project);
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  for (const [x, y] of pts) {
    minx = Math.min(minx, x); maxx = Math.max(maxx, x);
    miny = Math.min(miny, y); maxy = Math.max(maxy, y);
  }
  if ((maxx - minx < minSpan && maxy - miny < minSpan) || pts.length < minPts) return null; // 丢小环/碎点
  // 稀化：距上一个保留点不足 eps 的点丢弃（海岸线细节在棋盘尺度下不可见）
  const eps = 0.42;
  const kept = [pts[0]];
  for (let i = 1; i < pts.length - 1; i += 1) {
    const [lx, ly] = kept[kept.length - 1];
    const [x, y] = pts[i];
    if (Math.abs(x - lx) + Math.abs(y - ly) > eps) kept.push(pts[i]);
  }
  kept.push(pts[pts.length - 1]);
  const round = (v) => Math.round(v * precision) / precision;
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

// 每图：目标国（主渲染）+ 邻衬国（淡渲染）+ 投影参数
const MAP_DEFS = {
  world: {
    source: 'world', all: true, clipLat: 83, fit: [2, 4, 98, 94],
    cities: ['曼谷', '吉隆坡', '新加坡港', '迪拜', '多哈', '利雅得', '巴黎', '罗马', '米兰', '伦敦港', '开罗', '内罗毕', '开普敦', '纽约', '洛杉矶', '芝加哥', '温哥华港', '里约', '圣保罗', '利马', '悉尼', '奥克兰', '斐济', '夏威夷港', '东京', '上海', '环球电网', '远洋水务']
  },
  china: {
    source: 'detail', main: ['China'],
    context: ['Mongolia', 'Russia', 'Kazakhstan', 'Kyrgyzstan', 'Tajikistan', 'Afghanistan', 'Pakistan', 'India', 'Nepal', 'Bhutan', 'Myanmar', 'Laos', 'Vietnam', 'North Korea', 'South Korea'],
    fit: [6, 6, 94, 96],
    cities: ['成都', '重庆', '北京西站', '杭州', '苏州', '南京', '西安', '郑州', '洛阳', '上海虹桥站', '武汉', '长沙', '南昌', '广州', '深圳', '厦门', '广州南站', '昆明', '贵阳', '拉萨', '哈尔滨', '长春', '沈阳', '西安北站', '北京', '上海', '国家电网', '长江水务']
  },
  usa: {
    source: 'detail', main: ['United States of America'],
    context: ['Canada', 'Mexico', 'Cuba'],
    fit: [6, 14, 94, 90],
    cities: ['休斯顿', '达拉斯', '波士顿南站', '迈阿密', '奥兰多', '亚特兰大', '芝加哥', '底特律', '圣路易斯', '芝加哥联合站', '丹佛', '菲尼克斯', '盐湖城', '洛杉矶', '旧金山', '西雅图', '洛杉矶联合站', '波士顿', '费城', '华盛顿', '拉斯维加斯', '新奥尔良', '檀香山', '纽约中央站', '硅谷', '纽约', '太平洋电网', '密西西比水务']
  },
  japan: {
    source: 'detail', main: ['Japan'],
    context: ['South Korea', 'North Korea', 'Russia'],
    fit: [16, 4, 86, 98],
    cities: ['福冈', '鹿儿岛', '博多站', '广岛', '松山', '冈山', '大阪', '京都', '神户', '新大阪站', '名古屋', '金泽', '静冈', '横滨', '埼玉', '千叶', '东京站', '长野', '新潟', '仙台', '札幌', '函馆', '旭川', '札幌站', '东京', '银座', '东京电力', '关西水道']
  },
  india: {
    source: 'detail', main: ['India'],
    context: ['Pakistan', 'Nepal', 'Bangladesh', 'Sri Lanka', 'Myanmar', 'Bhutan'],
    fit: [16, 4, 84, 98],
    cities: ['金奈', '班加罗尔', '孟买总站', '孟买', '浦那', '果阿', '斋浦尔', '阿格拉', '勒克瑙', '德里枢纽站', '瓦拉纳西', '巴特那', '加尔各答', '布巴内什瓦尔', '古瓦哈提', '西里古里', '加尔各答站', '海得拉巴', '那格浦尔', '印多尔', '科钦', '特里凡得琅', '马杜赖', '金奈中央站', '新德里', '孟买海滨大道', '国家电力', '恒河水务']
  },
  europe: {
    source: 'detail',
    main: ['France', 'Germany', 'Italy', 'Spain', 'Portugal', 'United Kingdom', 'Ireland', 'Poland', 'Sweden', 'Norway', 'Greece', 'Czechia', 'Austria', 'Belgium', 'Netherlands', 'Switzerland', 'Hungary', 'Denmark', 'Finland', 'Iceland', 'Slovakia', 'Croatia', 'Slovenia', 'Romania', 'Bulgaria', 'Serbia', 'Bosnia and Herzegovina', 'Albania', 'North Macedonia', 'Lithuania', 'Latvia', 'Estonia'],
    context: ['Ukraine', 'Belarus', 'Russia', 'Turkey', 'Moldova'],
    fit: [4, 4, 96, 96],
    cities: ['华沙', '布达佩斯', '巴黎北站', '马德里', '巴塞罗那', '里斯本', '罗马', '米兰', '威尼斯', '米兰中央站', '维也纳', '布拉格', '慕尼黑', '巴黎', '布鲁塞尔', '阿姆斯特丹', '法兰克福站', '斯德哥尔摩', '哥本哈根', '奥斯陆', '都柏林', '爱丁堡', '雷克雅未克', '伦敦国王十字站', '苏黎世', '伦敦', '欧洲电网', '莱茵水务']
  }
};

async function main() {
  const cache = {};
  for (const [key, url] of Object.entries(SOURCES)) {
    process.stderr.write(`fetch ${key}...\n`);
    cache[key] = await fetchTopo(url);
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
      mainRings = geoms.flatMap((g) => geometryRings(arcs, g));
      if (def.clipLat !== null && def.clipLat !== undefined) {
        mainRings = mainRings.map((ring) => ring.filter(([, lat]) => Math.abs(lat) <= def.clipLat)).filter((r) => r.length > 2);
      }
    } else {
      mainRings = pickRings(def.main);
      contextRings = pickRings(def.context ?? []);
    }
    // 投影只按目标国家计算边界；邻衬国用同一变换投影，超出棋盘处自然裁边
    const project = makeProjector(mainRings, { fit: def.fit, clipLat: def.clipLat ?? null });
    const isWorld = !!def.all;
    const land = mainRings.map((ring) => ringToPath(ring, project, isWorld ? 1.6 : 0.35, isWorld ? 8 : 5, 1)).filter(Boolean);
    const context = contextRings.map((ring) => ringToPath(ring, project, 1.2, 7, 1)).filter(Boolean);
    const cities = {};
    for (const name of def.cities) {
      const ll = CITY[name];
      if (!ll) throw new Error(`缺城市坐标：${name}（${mapId}）`);
      const [x, y] = project(ll);
      cities[name] = [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    }
    out[mapId] = { land, context, cities };
    process.stderr.write(`${mapId}: land ${land.length} rings, context ${context.length}, cities ${Object.keys(cities).length}\n`);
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
