// 大富翁地图几何构建：从 Natural Earth（公共领域，world-atlas TopoJSON）
// 抓取真实国家/世界轮廓，投影到棋盘 0-100 坐标系，输出 src/monopoly/maps-geo/<地图>.js。
// 数据授权：Natural Earth 公共领域（public domain），无版权问题。
// 用法：node scripts/build-monopoly-maps.mjs
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { GEO_ROUTES } from '../src/monopoly/geo-routes.js';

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

// ---- 地图定义：目标国家 + 邻衬国；城市名与经纬度见 src/monopoly/geo-routes.js ----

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

  },
  china: {
    source: 'detail', main: ['China'],
    context: ['Mongolia', 'Russia', 'Kazakhstan', 'Kyrgyzstan', 'Tajikistan', 'Afghanistan', 'Pakistan', 'India', 'Nepal', 'Bhutan', 'Myanmar', 'Laos', 'Vietnam', 'North Korea', 'South Korea'],
    landmarks: [
      ['great-wall', '🏯', 116.0, 40.35], ['mogao', '🏜️', 94.8, 40.0], ['everest', '🏔️', 86.9, 27.99], ['leshan-buddha', '🧘', 103.78, 29.55],
      ['flaming-mountain', '🔥', 89.5, 42.9], ['kanas-lake', '🌲', 87.0, 48.7], ['changbai', '❄️', 128.1, 42.0], ['hukou', '🌊', 110.45, 36.15],
      ['erhai', '⛵', 100.2, 25.8], ['gulangyu', '🏝️', 118.07, 24.45]
    ],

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

  },
  india: {
    source: 'detail', main: ['India'],
    context: ['Pakistan', 'Nepal', 'Bangladesh', 'Sri Lanka', 'Myanmar', 'Bhutan'],
    landmarks: [
      ['taj-mahal', '🕌', 78.04, 27.18], ['charminar', '🕌', 78.47, 17.36], ['hampi', '🛕', 76.46, 15.33], ['konark', '🛕', 86.09, 19.89],
      ['ajanta', '⛰️', 75.7, 20.55], ['golden-temple', '🪔', 74.87, 31.62], ['sanchi', '☸️', 77.74, 23.48], ['backwaters', '🛶', 76.3, 9.9]
    ],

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
    const spots = [...Object.values(GEO_ROUTES[mapId].tiles), ...Object.values(GEO_ROUTES[mapId].anchors)];
    for (const [name, lon, lat] of spots) {
      const ll = [lon, lat];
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
  // 每张地图单独一个文件：开局只加载当前地图（整包 600KB+，单张 60–140KB）。
  // maps-geo.js 只做汇总，供构建脚本与测试使用；运行时按地图名动态 import 对应分片。
  mkdirSync('src/monopoly/maps-geo', { recursive: true });
  for (const [mapId, geo] of Object.entries(out)) {
    writeFileSync(`src/monopoly/maps-geo/${mapId}.js`, banner + `export default ${JSON.stringify(geo)};\n`);
  }
  const index = Object.keys(out).map((mapId) => `import ${mapId} from './maps-geo/${mapId}.js?v=000000000000';`).join('\n');
  writeFileSync('src/monopoly/maps-geo.js', banner + `${index}\n\nexport const MAP_GEO = { ${Object.keys(out).join(', ')} };\n`);
  process.stderr.write('written src/monopoly/maps-geo/*.js\n');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
