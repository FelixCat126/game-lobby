// 立体地图的「世界层」：旅行线路几何 + 程序化地形 + 地标/帆船落位。
//
// 纯函数模块，不碰 DOM、不读游戏状态；输入只有地图包的公开数据（格子坐标、大陆轮廓）。
// 所有几何在「布局单位」里各向同性计算（1 单位 = 地块边长的 1/3，棋盘宽 width、高 width × aspect），
// 输出时再换算成百分比坐标，避免非等比缩放把圆压成椭圆。

const TAU = Math.PI * 2;

function hashSeed(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return () => {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    return ((hash >>> 0) % 1000000) / 1000000;
  };
}

const round = (value, digits = 2) => Number(value.toFixed(digits));

/** 解析 "M x,y L x,y … Z" 折线（maps-geo.js 的大陆轮廓只有这三种指令）。 */
export function parsePolygons(paths) {
  return (paths ?? []).map((d) => {
    const points = [];
    const re = /(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g;
    let match;
    while ((match = re.exec(d))) points.push([Number(match[1]), Number(match[2])]);
    if (points.length < 3) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of points) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    return { points, minX, minY, maxX, maxY };
  }).filter(Boolean);
}

function inPolygon(x, y, polygon) {
  let inside = false;
  const { points } = polygon;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** 陆地判定（布局单位）：点落在任一大陆多边形内即为陆地。 */
export function createLandTest(paths, width, height) {
  const polygons = parsePolygons(paths).map((polygon) => ({
    ...polygon,
    minX: (polygon.minX / 100) * width,
    maxX: (polygon.maxX / 100) * width,
    minY: (polygon.minY / 100) * height,
    maxY: (polygon.maxY / 100) * height,
    points: polygon.points.map(([x, y]) => [(x / 100) * width, (y / 100) * height])
  }));
  return (x, y) => {
    for (const polygon of polygons) {
      if (x < polygon.minX || x > polygon.maxX || y < polygon.minY || y > polygon.maxY) continue;
      if (inPolygon(x, y, polygon)) return true;
    }
    return false;
  };
}

/** 完整行进路线（百分比坐标）：按棋盘顺序穿过每一格；末格回起点的那一段是「返程航线」。 */
export function buildRoute(coords, count = coords.length) {
  const road = coords.slice(0, count);
  return { road, air: count > 1 ? [road[count - 1], road[0]] : [road[0], road[0]], hasAir: count > 1 };
}

/** 旅行线路：相邻两格之间一条略微弯曲的弧线（奇偶交替方向，减少重叠）。返回 SVG path 数据。 */
export function routePath(points) {
  let d = '';
  for (let i = 0; i < points.length - 1; i += 1) {
    const [ax, ay] = points[i];
    const [bx, by] = points[i + 1];
    const bow = (i % 2 === 0 ? 1 : -1) * 0.07;
    const mx = (ax + bx) / 2 - (by - ay) * bow;
    const my = (ay + by) / 2 + (bx - ax) * bow;
    d += `M${round(ax, 1)} ${round(ay, 1)}Q${round(mx, 1)} ${round(my, 1)} ${round(bx, 1)} ${round(by, 1)}`;
  }
  return d;
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared)) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

/** 折线（布局单位）切成不超过 1.5 单位的短段，保证逐段距离检测均匀。 */
function toSegments(points) {
  const segments = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const [ax, ay] = points[i];
    const [bx, by] = points[i + 1];
    const pieces = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 1.5));
    for (let piece = 0; piece < pieces; piece += 1) {
      segments.push([
        ax + ((bx - ax) * piece) / pieces,
        ay + ((by - ay) * piece) / pieces,
        ax + ((bx - ax) * (piece + 1)) / pieces,
        ay + ((by - ay) * (piece + 1)) / pieces
      ]);
    }
  }
  return segments;
}

function distanceToSegments(x, y, segments) {
  let best = Infinity;
  for (const [ax, ay, bx, by] of segments) {
    const distance = distanceToSegment(x, y, ax, ay, bx, by);
    if (distance < best) best = distance;
  }
  return best;
}

const toUnits = (points, width, height) => points.map(([x, y]) => [(x / 100) * width, (y / 100) * height]);

/**
 * 给地标（真实经纬度投影后的位置）找一个不压线路、不压地块、落在陆地上的落脚点。
 * 返回 [[模型 id, emoji, x%, y%], ...]；找不到位置的地标直接舍弃。
 */
export function placeLandmarks({ landmarks = [], coords, route, width, height, land }) {
  const isLand = createLandTest(land, width, height);
  const tiles = toUnits(coords, width, height);
  const segments = toSegments(toUnits(route, width, height));
  const free = (x, y) => {
    if (x < 5.5 || x > width - 5.5 || y < 4.5 || y > height - 4.5) return false;
    if (!isLand(x, y)) return false;
    if (distanceToSegments(x, y, segments) < 3.4) return false;
    return tiles.every(([tx, ty]) => Math.hypot(x - tx, y - ty) > 4.8);
  };
  return landmarks.map(([model, emoji, x, y]) => {
    const [ox, oy] = toUnits([[x, y]], width, height)[0];
    if (free(ox, oy)) return [model, emoji, round((ox / width) * 100), round((oy / height) * 100)];
    for (let radius = 1.5; radius <= 15; radius += 1.5) {
      for (let k = 0; k < 16; k += 1) {
        const theta = (k / 16) * TAU;
        const px = ox + Math.cos(theta) * radius;
        const py = oy + Math.sin(theta) * radius;
        if (free(px, py)) return [model, emoji, round((px / width) * 100), round((py / height) * 100)];
      }
    }
    return null;
  }).filter(Boolean);
}

/** 帆船：在海面上找几处离地块和线路都够远的位置。返回 [[x%, y%], ...]。 */
export function placeBoats({ coords, route, width, height, land, max = 6 }) {
  const random = hashSeed(`boats:${width}x${height}`);
  const isLand = createLandTest(land, width, height);
  const tiles = toUnits(coords, width, height);
  const segments = toSegments(toUnits(route, width, height));
  const boats = [];
  for (let gy = 0; gy < 6; gy += 1) {
    for (let gx = 0; gx < 10; gx += 1) {
      const x = ((gx + 0.2 + random() * 0.6) / 10) * width;
      const y = ((gy + 0.2 + random() * 0.6) / 6) * height;
      if (isLand(x, y) || isLand(x + 2, y) || isLand(x - 2, y) || isLand(x, y + 2) || isLand(x, y - 2)) continue;
      if (distanceToSegments(x, y, segments) < 4) continue;
      if (!tiles.every(([tx, ty]) => Math.hypot(x - tx, y - ty) > 6)) continue;
      if (!boats.every(([bx, by]) => Math.hypot(x - bx, y - by) > 22)) continue;
      boats.push([x, y]);
    }
  }
  return boats.slice(0, max).map(([x, y]) => [round((x / width) * 100), round((y / height) * 100)]);
}

const PALETTES = {
  forest: '#3f8f55', forestLight: '#6dbd74',
  rock: '#a3a395', rockDark: '#72776b', snow: '#fbfbf3',
  field: ['#ecd98a', '#d9c36a'], fieldAlt: ['#bcd884', '#a3c46a'],
  villa: ['#d9574f', '#4f86c6', '#e39a3b', '#6aa06a', '#8a6fb0']
};
const MEADOW_BY_MAP = {
  india: ['#f0dda0', '#dcc283', '#e6cf92'],
  usa: ['#e6e6a4', '#c9d48e', '#d8df9a'],
  japan: ['#dcefa8', '#b6dd8f', '#cbe7a2']
};
const DEFAULT_MEADOW = ['#dff0a6', '#b9dc8c', '#c9e6a0'];
const SEA_HALO = 'rgba(214, 246, 240, 0.2)';

/**
 * 生成地形装饰（百分比坐标的 SVG 片段）。
 * 所有元素都避开地块（外扩 2.1）、旅行线路（外扩 1.25）和预留区域（图题、罗盘、地标）。
 * @param {object} options
 * @param {string} options.mapId 用于固定随机种子与地区配色
 * @param {number} options.width 棋盘宽度（布局单位）
 * @param {number} options.height 棋盘高度（布局单位）
 * @param {string[]} options.land 大陆轮廓路径（百分比坐标）
 * @param {Array<[number,number]>} options.coords 全部地块坐标（百分比）
 * @param {Array<[number,number]>} options.route 旅行线路折线（百分比）
 * @param {Array<[number,number,number,number]>} [options.reserve] 留空矩形 [x%, y%, 半宽, 半高]（布局单位）
 * @param {number} [options.densityCap] 装饰密度上限（相对旧版棋盘的倍数）
 * @param {Array<{d:string,kind:string,name?:string}>} [options.regions] 自然地理分区（山脉 / 高原 / 沙漠 / 平原……，百分比坐标）
 */
export function buildScenery({ mapId, width, height, land, coords, route, reserve = [], densityCap = 3.2, regions = [] }) {
  const random = hashSeed(`scenery:${mapId}`);
  const meadowColors = MEADOW_BY_MAP[mapId] ?? DEFAULT_MEADOW;
  const PX = 100 / width;
  const PY = 100 / height;
  const X = (value) => round(value * PX);
  const Y = (value) => round(value * PY);
  const P = (x, y) => `${X(x)},${Y(y)}`;
  const isLand = createLandTest(land, width, height);
  const tiles = toUnits(coords, width, height);
  const segments = toSegments(toUnits(route, width, height));
  const boxes = reserve.map(([cx, cy, hw, hh]) => [(cx / 100) * width, (cy / 100) * height, hw, hh]);
  // 地图越大装饰越多：以旧版 100×62.5 的棋盘为基准；densityCap 用来在手机上少画一些
  const density = Math.min(densityCap, (width * height) / 6250);
  const regionScale = Math.min(1, densityCap / 4);
  const placed = [];
  // 地图北部的林带用针叶林：世界、欧洲、美利坚的北方森林在北边三分之一
  const northern = mapId === 'world' ? 0.3 : mapId === 'europe' || mapId === 'usa' ? 0.24 : 0;

  // 完全在陆地上：中心与外圈 8 个采样点都是陆地
  const inland = (x, y, radius) => {
    if (!isLand(x, y)) return false;
    for (let i = 0; i < 8; i += 1) {
      const theta = (i / 8) * TAU;
      if (!isLand(x + Math.cos(theta) * radius, y + Math.sin(theta) * radius)) return false;
    }
    return true;
  };
  const farFromThings = (x, y, radius) => (
    tiles.every(([tx, ty]) => Math.hypot(x - tx, y - ty) > radius + 2.1)
    && distanceToSegments(x, y, segments) > radius + 1.25
    && !boxes.some(([cx, cy, hw, hh]) => Math.abs(x - cx) < hw + radius && Math.abs(y - cy) < hh + radius)
  );
  const notCrowded = (x, y, gap) => placed.every(([px, py, pr]) => Math.hypot(x - px, y - py) > gap + pr);
  // ---- 真实自然地理分区：山脉里撒山峰、高原上撒丘陵、平原与盆地里撒农田；沙漠与苔原不再长树和庄稼 ----
  const regionRings = { range: [], plateau: [], desert: [], tundra: [], plain: [], basin: [] };
  const regionList = regions.map((region) => {
    const rings = parsePolygons([region.d]).map((polygon) => polygon.points.map(([x, y]) => [(x / 100) * width, (y / 100) * height]));
    if (regionRings[region.kind]) regionRings[region.kind].push(...rings);
    return { kind: region.kind, name: region.name ?? '', rings };
  }).filter((region) => region.rings.length > 0);
  const inRings = (x, y, rings) => rings.some((ring) => inPolygon(x, y, { points: ring }));
  const barren = (x, y) => inRings(x, y, regionRings.desert) || inRings(x, y, regionRings.tundra);
  const ringArea = (ring) => {
    let area = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) area += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
    return Math.abs(area / 2);
  };
  /** 在分区内撒点：返回落在多边形内、避开地块与线路、彼此不挤的位置 */
  const scatterIn = (region, count, radius, gap) => {
    const out = [];
    if (count <= 0) return out;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const ring of region.rings) {
      for (const [x, y] of ring) {
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
    }
    for (let attempt = 0; attempt < count * 16 && out.length < count; attempt += 1) {
      const x = minX + random() * (maxX - minX);
      const y = minY + random() * (maxY - minY);
      const r = typeof radius === 'function' ? radius() : radius;
      if (!inRings(x, y, region.rings)) continue;
      if (!farFromThings(x, y, r) || !notCrowded(x, y, gap)) continue;
      placed.push([x, y, r]);
      out.push([x, y, r]);
    }
    return out;
  };

  /** 拒绝采样找一个空位；near 为 [最小, 最大, 圆心x, 圆心y] 时在给定点周围找（用来给城市配郊区小楼） */
  const tryPlace = (radius, { gap = 0.4, attempts = 60, near = null, coastal = false, filter = null } = {}) => {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      let x;
      let y;
      if (near) {
        const theta = random() * TAU;
        const distance = near[0] + random() * (near[1] - near[0]);
        x = near[2] + Math.cos(theta) * distance;
        y = near[3] + Math.sin(theta) * distance;
      } else {
        x = 3 + random() * (width - 6);
        y = 2.5 + random() * (height - 5);
      }
      if (!(coastal ? isLand(x, y) : inland(x, y, radius))) continue;
      if (filter && !filter(x, y)) continue;
      if (!farFromThings(x, y, radius)) continue;
      if (!notCrowded(x, y, gap)) continue;
      placed.push([x, y, radius]);
      return [x, y];
    }
    return null;
  };

  // ---- 模型：缓坡丘陵、沙丘与山体（草坡山脚 + 副峰 + 左亮右暗的主峰，雪线以上带锯齿雪顶）----
  const TONES = {
    green: ['#e2f1b4', '#b4d88c', '#7fae66'],
    rock: ['#d6d8bc', '#aeb290', '#858a6c'],
    dry: ['#efe2b4', '#d9c68e', '#b8a268']
  };
  const hillModel = (x, y, r, tone = 'green') => {
    const w = r * 1.25;
    const h = r * 0.62;
    const [light, mid, dark] = TONES[tone] ?? TONES.green;
    return `<ellipse cx="${X(x + w * 0.2)}" cy="${Y(y + h * 0.12)}" rx="${X(w * 1.05)}" ry="${Y(h * 0.42)}" fill="rgba(40, 70, 45, 0.18)"/>
      <path d="M${P(x - w, y)} Q${P(x - w * 0.2, y - h * 1.9)} ${P(x + w, y)} Z" fill="${mid}"/>
      <path d="M${P(x - w, y)} Q${P(x - w * 0.2, y - h * 1.9)} ${P(x + w * 0.08, y - h * 1.02)} Q${P(x - w * 0.4, y - h * 0.86)} ${P(x - w * 0.6, y)} Z" fill="${light}" opacity=".8"/>
      <path d="M${P(x + w * 0.3, y)} Q${P(x + w * 0.55, y - h * 0.7)} ${P(x + w, y)} Z" fill="${dark}" opacity=".5"/>`;
  };
  const duneModel = (x, y, r) => `<path d="M${P(x - r * 1.7, y)} Q${P(x - r * 0.3, y - r)} ${P(x + r * 1.7, y)} Z" fill="#eedba4"/>
    <path d="M${P(x + r * 0.05, y)} Q${P(x + r * 0.5, y - r * 0.52)} ${P(x + r * 1.7, y)} Z" fill="#cfb676" opacity=".85"/>`;
  const mountainModel = (x, y, r, snowy, variant = 0) => {
    const w = r * 1.7;
    const h = r * (snowy ? 1.9 : 1.45);
    const foot = y + h * 0.38;
    const peakX = x + (variant % 2 === 0 ? 0.12 : -0.1) * w;
    const sideX = x + (variant % 2 === 0 ? -0.6 : 0.6) * w;
    const sideH = h * (0.56 + (variant % 3) * 0.08);
    const rock = snowy ? ['#b6baa6', '#7d8474'] : ['#aeb88a', '#6f7f58'];
    const sideRock = snowy ? ['#929887', '#6c7364'] : ['#8c9a70', '#5f6e4b'];
    // 小山峰只画主峰（四个图元），大山才带草坡山脚与副峰：山脉里山峰成百上千，图元数要克制
    const full = r >= 1.25;
    return `<ellipse cx="${X(x + w * 0.15)}" cy="${Y(foot)}" rx="${X(w * 1.15)}" ry="${Y(h * 0.18)}" fill="rgba(40, 70, 45, 0.2)"/>
      ${full ? `<path d="M${P(x - w * 1.08, foot)} Q${P(x, foot - h * 0.34)} ${P(x + w * 1.08, foot)} Z" fill="${snowy ? '#a3b48b' : '#93b277'}"/>
      <path d="M${P(sideX - w * 0.5, foot)} L${P(sideX, foot - sideH)} L${P(sideX + w * 0.5, foot)} Z" fill="${sideRock[0]}"/>
      <path d="M${P(sideX, foot - sideH)} L${P(sideX + w * 0.5, foot)} L${P(sideX + w * 0.1, foot)} Z" fill="${sideRock[1]}"/>
      ${snowy ? `<path d="M${P(sideX, foot - sideH)} L${P(sideX + w * 0.17, foot - sideH * 0.7)} L${P(sideX + w * 0.04, foot - sideH * 0.78)} L${P(sideX - w * 0.1, foot - sideH * 0.64)} Z" fill="${PALETTES.snow}" opacity=".92"/>` : ''}` : ''}
      <path d="M${P(peakX - w * 0.82, foot)} L${P(peakX - w * 0.3, foot - h * 0.55)} L${P(peakX - w * 0.12, foot - h * 0.5)} L${P(peakX, foot - h)} L${P(peakX + w * 0.2, foot - h * 0.62)} L${P(peakX + w * 0.36, foot - h * 0.66)} L${P(peakX + w * 0.85, foot)} Z" fill="${rock[0]}"/>
      <path d="M${P(peakX, foot - h)} L${P(peakX + w * 0.2, foot - h * 0.62)} L${P(peakX + w * 0.36, foot - h * 0.66)} L${P(peakX + w * 0.85, foot)} L${P(peakX + w * 0.1, foot)} Z" fill="${rock[1]}"/>
      ${snowy
    ? `<path d="M${P(peakX, foot - h)} L${P(peakX + w * 0.2, foot - h * 0.62)} L${P(peakX + w * 0.1, foot - h * 0.7)} L${P(peakX + w * 0.02, foot - h * 0.6)} L${P(peakX - w * 0.08, foot - h * 0.72)} L${P(peakX - w * 0.18, foot - h * 0.62)} L${P(peakX - w * 0.28, foot - h * 0.7)} L${P(peakX - w * 0.34, foot - h * 0.56)} Z" fill="${PALETTES.snow}"/>`
    : `<path d="M${P(peakX, foot - h)} L${P(peakX + w * 0.12, foot - h * 0.84)} L${P(peakX + w * 0.02, foot - h * 0.88)} L${P(peakX - w * 0.08, foot - h * 0.78)} Z" fill="#e3e7c8" opacity=".7"/>`}`;
  };

  // ---- 草地色块：打破整块大陆的单色（整体裁剪到大陆轮廓内） ----
  const meadow = [];
  for (let i = 0; i < Math.round(46 * density); i += 1) {
    const x = 2 + random() * (width - 4);
    const y = 2 + random() * (height - 4);
    if (!isLand(x, y)) continue;
    meadow.push(`<ellipse cx="${X(x)}" cy="${Y(y)}" rx="${X(4 + random() * 8)}" ry="${Y(2.5 + random() * 3)}" fill="${meadowColors[Math.floor(random() * meadowColors.length)]}" opacity="${round(0.3 + random() * 0.3)}"/>`);
  }

  // ---- 山丘：带方向光的缓坡 ----
  const hills = [];
  for (let i = 0; i < Math.round(34 * density); i += 1) {
    const r = 0.9 + random() * 1.1;
    const spot = tryPlace(r, { gap: 0.9, filter: (x, y) => !barren(x, y) });
    if (spot) hills.push(hillModel(spot[0], spot[1], r));
  }

  // ---- 山体：真实山脉里撒雪峰 / 岩峰，高原上撒丘陵；其余地方只零星补几座 ----
  const dunes = [];
  const SNOWY = /HIMALAYA|TIBET|TIAN SHAN|KUNLUN|QILIAN|QUILIAN|ALPS|ROCKY|ANDES|CAUCASUS|ALASKA|ST\. ELIAS|KARAKORAM|PAMIR|HINDU KUSH|SAYAN|ALTAY|ALTAI|NAN SHAN|DAXUE|KJØLEN|PYRENEES|SIERRA NEVADA|CASCADE|COAST MOUNTAINS|CHUGACH|BROOKS|ATLAS/;
  const mountains = [];
  for (const region of regionList) {
    const area = region.rings.reduce((sum, ring) => sum + ringArea(ring), 0);
    if (region.kind === 'range') {
      const snowy = SNOWY.test(region.name);
      const spots = scatterIn(region, Math.max(2, Math.round(Math.min(44, area / (snowy ? 8 : 12)) * regionScale)), () => (snowy ? 0.95 + random() * 0.95 : 0.75 + random() * 0.6), 0.45);
      spots.forEach(([x, y, r], n) => mountains.push({ y, svg: mountainModel(x, y, r, snowy, n + Math.round(x)) }));
    } else if (region.kind === 'plateau') {
      const spots = scatterIn(region, Math.max(1, Math.round(Math.min(20, area / 36) * regionScale)), () => 0.7 + random() * 0.7, 0.6);
      for (const [x, y, r] of spots) hills.push(hillModel(x, y, r, 'rock'));
    } else if (region.kind === 'desert') {
      const spots = scatterIn(region, Math.max(2, Math.round(Math.min(70, area / 22) * regionScale)), () => 0.8 + random() * 0.8, 0.5);
      for (const [x, y, r] of spots) dunes.push(duneModel(x, y, r));
    }
  }
  for (let i = 0; i < Math.round(3 * density); i += 1) {
    const r = 1.1 + random() * 0.9;
    const spot = tryPlace(r, { gap: 1.6, filter: (x, y) => !barren(x, y) });
    if (spot) mountains.push({ y: spot[1], svg: mountainModel(spot[0], spot[1], r, true, i) });
  }
  mountains.sort((a, b) => a.y - b.y);

  // ---- 森林：成片的树冠，按 y 排序让近处盖住远处 ----
  const forest = [];
  for (let i = 0; i < Math.round(34 * density); i += 1) {
    const r = 1.6 + random() * 1.3;
    const spot = tryPlace(r, { gap: 1.4, filter: (x, y) => !barren(x, y) });
    if (!spot) continue;
    const canopies = [];
    const count = 5 + Math.floor(random() * 5);
    for (let n = 0; n < count; n += 1) {
      const angle = random() * TAU;
      const distance = random() * r;
      canopies.push({ x: spot[0] + Math.cos(angle) * distance, y: spot[1] + Math.sin(angle) * distance * 0.7, size: 0.42 + random() * 0.3 });
    }
    canopies.sort((a, b) => a.y - b.y);
    // 山地、高原与高纬度用针叶林（深绿三角），其余用阔叶林（圆冠）
    const conifer = inRings(spot[0], spot[1], regionRings.range) || inRings(spot[0], spot[1], regionRings.plateau) || (northern && spot[1] < height * northern);
    for (const c of canopies) {
      if (conifer) {
        const s = c.size * 0.95;
        forest.push(`<ellipse cx="${X(c.x + s * 0.25)}" cy="${Y(c.y + s * 0.2)}" rx="${X(s * 0.9)}" ry="${Y(s * 0.45)}" fill="rgba(30, 64, 40, 0.3)"/>
        <path d="M${P(c.x, c.y - s * 2.3)} L${P(c.x + s * 0.95, c.y)} L${P(c.x - s * 0.95, c.y)} Z" fill="#2f6b4a"/>
        <path d="M${P(c.x, c.y - s * 2.3)} L${P(c.x + s * 0.95, c.y)} L${P(c.x + s * 0.1, c.y)} Z" fill="#24543b"/>
        <path d="M${P(c.x - s * 0.15, c.y - s * 1.5)} L${P(c.x - s * 0.6, c.y - s * 0.2)} L${P(c.x - s * 0.05, c.y - s * 0.4)} Z" fill="#4f9468" opacity=".75"/>`);
      } else {
        forest.push(`<ellipse cx="${X(c.x + c.size * 0.2)}" cy="${Y(c.y + c.size * 0.25)}" rx="${X(c.size * 1.05)}" ry="${Y(c.size * 0.8)}" fill="rgba(30, 64, 40, 0.28)"/>
        <circle cx="${X(c.x)}" cy="${Y(c.y)}" r="${X(c.size)}" fill="${PALETTES.forest}"/>
        <circle cx="${X(c.x - c.size * 0.22)}" cy="${Y(c.y - c.size * 0.25)}" r="${X(c.size * 0.6)}" fill="${PALETTES.forestLight}" opacity=".8"/>`);
      }
    }
  }

  // ---- 农田：成条的田垄；平原与盆地里成片，其余地方零散 ----
  const fields = [];
  const fieldModel = (x, y, r) => {
    const [fill, stripe] = random() < 0.5 ? PALETTES.field : PALETTES.fieldAlt;
    const hw = r * 1.2;
    const hh = r * 0.62;
    const furrows = [1, 2, 3].map((n) => `<rect x="${X(-hw + (hw * 2 * n) / 4 - 0.07)}" y="${Y(-hh)}" width="${X(0.14)}" height="${Y(hh * 2)}" fill="${stripe}"/>`).join('');
    return `<g transform="translate(${X(x)} ${Y(y)}) rotate(${round((random() - 0.5) * 36, 0)})">
      <rect x="${X(-hw)}" y="${Y(-hh)}" width="${X(hw * 2)}" height="${Y(hh * 2)}" fill="${fill}" stroke="rgba(110, 100, 60, 0.35)" stroke-width="${X(0.12)}"/>${furrows}</g>`;
  };
  for (const region of regionList) {
    if (region.kind !== 'plain' && region.kind !== 'basin') continue;
    const area = region.rings.reduce((sum, ring) => sum + ringArea(ring), 0);
    const spots = scatterIn(region, Math.max(2, Math.round(Math.min(60, area / 20) * regionScale)), () => 1.3 + random() * 0.9, 0.5);
    for (const [x, y, r] of spots) fields.push(fieldModel(x, y, r));
  }
  for (let i = 0; i < Math.round(30 * density); i += 1) {
    const r = 1.5 + random();
    const spot = tryPlace(r, { gap: 1, filter: (x, y) => !barren(x, y) });
    if (spot) fields.push(fieldModel(spot[0], spot[1], r));
  }

  // ---- 郊区小楼：围着每座城市地块外沿排布，让地块看起来像城镇而不是孤零零的卡片 ----
  const villas = [];
  const perTile = Math.max(3, Math.round(4 * Math.min(1.6, density)));
  for (const [tx, ty] of tiles) {
    for (let n = 0; n < perTile; n += 1) {
      const spot = tryPlace(0.5, { near: [2.7, 5.6, tx, ty], attempts: 10, gap: 0.25, coastal: true });
      if (!spot) continue;
      const roof = random() < 0.55 ? PALETTES.villa[Math.floor(random() * PALETTES.villa.length)] : '#f2ead6';
      const w = 0.5 + random() * 0.35;
      const h = w * 0.7;
      villas.push(`<g transform="translate(${X(spot[0])} ${Y(spot[1])})">
        <rect x="${X(-w / 2)}" y="${Y(-h / 2 + 0.08)}" width="${X(w)}" height="${Y(h)}" fill="#f8f1de" stroke="rgba(70, 60, 45, 0.35)" stroke-width="${X(0.06)}"/>
        <path d="M${X(-w / 2 - 0.06)} ${Y(-h / 2 + 0.09)} L0 ${Y(-h / 2 - 0.26)} L${X(w / 2 + 0.06)} ${Y(-h / 2 + 0.09)} Z" fill="${roof}" stroke="rgba(70, 50, 40, 0.3)" stroke-width="${X(0.05)}"/></g>`);
    }
  }

  // ---- 地表细节：草丛、灌木、石块、沙纹；数量多、体积小，只避开地块与线路 ----
  const sprigs = [];
  const sprigSpot = (x, y) => tiles.every(([tx, ty]) => Math.hypot(x - tx, y - ty) > 2.2)
    && distanceToSegments(x, y, segments) > 0.45
    && !boxes.some(([cx, cy, hw, hh]) => Math.abs(x - cx) < hw && Math.abs(y - cy) < hh);
  for (let i = 0; i < Math.round(110 * density); i += 1) {
    const x = 1.5 + random() * (width - 3);
    const y = 1.5 + random() * (height - 3);
    if (!isLand(x, y) || !sprigSpot(x, y)) continue;
    const dry = inRings(x, y, regionRings.desert);
    const cold = inRings(x, y, regionRings.tundra);
    const kind = random();
    const sw = X(0.07);
    if (dry) {
      sprigs.push(kind < 0.6
        ? `<path d="M${P(x - 0.5, y)} q${X(0.25)} ${Y(-0.16)} ${X(0.5)} 0 q${X(0.25)} ${Y(-0.16)} ${X(0.5)} 0" stroke="#c9a86a" stroke-width="${sw}" fill="none" stroke-linecap="round"/>`
        : `<ellipse cx="${X(x)}" cy="${Y(y)}" rx="${X(0.2)}" ry="${Y(0.12)}" fill="#b89a66"/>`);
    } else if (kind < 0.62) {
      sprigs.push(`<path d="M${P(x, y)} l${X(-0.18)} ${Y(-0.3)} M${P(x, y)} l0 ${Y(-0.38)} M${P(x, y)} l${X(0.18)} ${Y(-0.3)}" stroke="${cold ? '#9aa88a' : '#5f9a4f'}" stroke-width="${sw}" fill="none" stroke-linecap="round"/>`);
    } else if (kind < 0.86) {
      sprigs.push(`<ellipse cx="${X(x + 0.06)}" cy="${Y(y + 0.06)}" rx="${X(0.3)}" ry="${Y(0.16)}" fill="rgba(30,64,40,.2)"/><circle cx="${X(x)}" cy="${Y(y - 0.14)}" r="${X(0.27)}" fill="${cold ? '#8fa08a' : '#4f9a5e'}"/><circle cx="${X(x - 0.07)}" cy="${Y(y - 0.22)}" r="${X(0.14)}" fill="${cold ? '#b9c6ae' : '#7cc27c'}" opacity=".8"/>`);
    } else {
      sprigs.push(`<path d="M${P(x - 0.26, y)} l${X(0.1)} ${Y(-0.26)} l${X(0.26)} ${Y(-0.06)} l${X(0.16)} ${Y(0.32)} Z" fill="#a3a698"/><path d="M${P(x - 0.16, y - 0.26)} l${X(0.26)} ${Y(-0.06)} l${X(-0.1)} ${Y(0.1)} Z" fill="#c6c8ba"/>`);
    }
  }

  // ---- 城市街区：地块越密，周围的小楼越多（纯装饰），让城市有天际线而不是孤零零的地块 ----
  const blocks = [];
  for (const [tx, ty] of tiles) {
    const neighbours = tiles.filter(([ox, oy]) => Math.hypot(ox - tx, oy - ty) < 13).length;
    const want = neighbours >= 8 ? 3 : neighbours >= 5 ? 2 : neighbours >= 3 ? 1 : 0;
    for (let n = 0; n < want; n += 1) {
      const spot = tryPlace(0.75, { near: [2.9, 5.4, tx, ty], attempts: 8, gap: 0.55, coastal: true });
      if (!spot) continue;
      const w = 0.95 + random() * 0.5;
      const h = w * (1.2 + random());
      const tone = random();
      const wall = tone < 0.45 ? '#f1e7d2' : tone < 0.75 ? '#e3e9ea' : '#f4dcc0';
      const roof = random() < 0.5 ? '#c98c68' : random() < 0.5 ? '#7e9cc4' : '#8a9a8c';
      const rows = Math.max(2, Math.round(h / 0.5));
      const wins = [];
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < 2; c += 1) {
          wins.push(`<rect x="${X(-w * 0.3 + c * w * 0.36)}" y="${Y(-h + (r + 0.3) * (h / rows))}" width="${X(w * 0.22)}" height="${Y(Math.min(0.22, (h / rows) * 0.5))}" fill="${random() < 0.2 ? '#ffe39a' : '#6f9fb6'}"/>`);
        }
      }
      blocks.push(`<g transform="translate(${X(spot[0])} ${Y(spot[1])})">
        <ellipse cx="${X(w * 0.22)}" cy="${Y(0.1)}" rx="${X(w * 0.8)}" ry="${Y(w * 0.22)}" fill="rgba(30, 64, 40, 0.22)"/>
        <rect x="${X(w / 2)}" y="${Y(-h - w * 0.16)}" width="${X(w * 0.22)}" height="${Y(h + w * 0.16)}" fill="rgba(60, 70, 80, 0.3)"/>
        <rect x="${X(-w / 2)}" y="${Y(-h)}" width="${X(w)}" height="${Y(h)}" fill="${wall}" stroke="rgba(70, 60, 45, 0.3)" stroke-width="${X(0.05)}"/>
        <path d="M${X(-w / 2 - 0.06)} ${Y(-h)} h${X(w + 0.12)} v${Y(-0.2)} h${X(-w - 0.12)} Z" fill="${roof}"/>${wins.join('')}</g>`);
    }
  }

  // ---- 海上小岛：落在海面的地块垫一座沙滩小岛，配一棵椰树 ----
  const islands = [];
  for (const [tx, ty] of tiles) {
    if (isLand(tx, ty)) continue;
    const rx = 1.9 + random() * 0.3;
    const ry = rx * (0.66 + random() * 0.1);
    // 同一座岛的沙滩与草地共用一个轮廓：每层用同样的种子重新生成
    const layer = (scale, fill) => {
      const shapeSeed = hashSeed(`island:${mapId}:${tx}:${ty}`);
      const pts = [];
      for (let n = 0; n < 8; n += 1) {
        const theta = (n / 8) * TAU;
        const k = 0.86 + shapeSeed() * 0.26;
        pts.push([tx + Math.cos(theta) * rx * scale * k, ty + Math.sin(theta) * ry * scale * k]);
      }
      const mid = (a, b) => P((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      let d = `M${mid(pts[7], pts[0])}`;
      for (let n = 0; n < 8; n += 1) d += ` Q${P(...pts[n])} ${mid(pts[n], pts[(n + 1) % 8])}`;
      return `<path d="${d} Z" fill="${fill}"/>`;
    };
    islands.push(`<ellipse cx="${X(tx)}" cy="${Y(ty)}" rx="${X(rx * 1.18)}" ry="${Y(ry * 1.25)}" fill="${SEA_HALO}"/>`);
    islands.push(layer(1, '#f3e6b6'));
    islands.push(layer(0.78, '#a7d482'));
    if (random() < 0.75) {
      const side = random() < 0.5 ? -1 : 1;
      const px = tx + side * rx * 0.62;
      const py = ty - ry * 0.42;
      islands.push(`<g transform="translate(${X(px)} ${Y(py)})">
        <ellipse cx="0" cy="${Y(0.3)}" rx="${X(0.42)}" ry="${Y(0.16)}" fill="rgba(30,64,40,.28)"/>
        <path d="M0 .3 Q.12 -.5 0 -1.05" stroke="#9b744d" stroke-width="${X(0.18)}" fill="none" stroke-linecap="round"/>
        <path d="M0 -1.05 Q-.7 -1.5 -.95 -.95 Q-.45 -1.15 0 -1 Q.6 -1.6 1 -.95 Q.5 -1.1 0 -1 Q-.55 -.7 -.8 -.5 Q-.4 -.85 0 -1 Q.55 -.7 .75 -.45 Q.4 -.85 0 -1 Z" fill="#5d9f68"/>
      </g>`);
    }
  }

  // ---- 云影：缓慢飘过大地的柔和云团 ----
  const clouds = [];
  for (let i = 0; i < Math.min(12, Math.round(5 * density)); i += 1) {
    const cx = 8 + random() * (width - 16);
    const cy = 6 + random() * (height - 12);
    const size = 5 + random() * 5;
    const puffs = [0, 1, 2, 3].map((n) => `<ellipse cx="${X(cx + (n - 1.5) * size * 0.42)}" cy="${Y(cy + Math.sin(n * 2.1) * size * 0.12)}" rx="${X(size * (0.34 + (n % 2) * 0.16))}" ry="${Y(size * 0.26)}"/>`).join('');
    clouds.push(`<g class="mnp-cloud" style="--drift:${round(70 + random() * 50, 0)}s;--delay:${round(-random() * 90, 0)}s">${puffs}</g>`);
  }

  return {
    land: meadow.join('') + dunes.join('') + hills.join('') + mountains.map((peak) => peak.svg).join('') + forest.join('') + fields.join(''),
    layers: {
      meadow: meadow.length,
      dunes: dunes.length,
      hills: hills.length,
      peaks: mountains.length,
      forest: forest.length,
      fields: fields.length
    },
    villas: villas.join(''),
    blocks: blocks.join(''),
    sprigs: sprigs.join(''),
    islands: islands.join(''),
    clouds: clouds.join('')
  };
}
