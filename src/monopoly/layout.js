// 棋盘布局：地块落在真实地理位置上。
//
// 纯几何模块，不碰 DOM。scripts/build-map-static.mjs 用它生成 maps-static.js。
//
// 做法：
//   1. 街道 / 车站 / 公用事业直接放在城市的真实投影位置；
//   2. 机构格（机场、银行、公园……）没有真实地址，贴着参照城市找一块空地；
//   3. 起点、机会、税收、监狱这类功能格放在前后两个有位置格子的正中间，旅行线路正好经过；
//   4. 两两推开直到任意两格间距不小于 minDistance；前段带一点「拉回真实位置」的弹力，
//      城市群会围绕真实位置摊开而不是整体漂走；
//   5. 棋盘宽度由调用方给定：城市越密，地图要越大。
// 单位约定：1 单位 = 地块边长的 1/3（tileSize = 3 时即 3 单位见方）；棋盘宽 width、高 width × aspect。

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (value) => Math.round(value * 100) / 100;

export const TILE_SIZE = 3;

/**
 * @param {object} options
 * @param {Array<{id:string,name:string,type:string}>} options.tiles 棋盘格子（按行进顺序）
 * @param {Record<string,[number,number]>} [options.cities] 真实地理坐标（x%，y%）
 * @param {Record<string,string>} [options.anchors] 机构格参照的城市名
 * @param {number} options.aspect 棋盘高/宽
 * @param {number} options.width 棋盘宽度（单位）
 * @param {number} [options.tileSize] 地块边长（单位）
 * @param {number} [options.minDistance] 地块中心的最小间距（单位）
 */
export function layoutGeo({
  tiles, cities = {}, anchors = {}, aspect, width, tileSize = TILE_SIZE, minDistance = tileSize * 1.3
}) {
  const height = width * aspect;
  const count = tiles.length;
  const toUnits = ([x, y]) => [(x / 100) * width, (y / 100) * height];
  const positions = new Array(count).fill(null);
  const truth = new Array(count).fill(null);

  // 1) 有真实位置的格子
  tiles.forEach((tile, index) => {
    const seed = tile.type === 'institution' ? null : cities[tile.name];
    if (!seed) return;
    truth[index] = toUnits(seed);
    positions[index] = [...truth[index]];
  });

  const within = ([x, y]) => [clamp(x, tileSize * 0.75, width - tileSize * 0.75), clamp(y, tileSize * 0.75, height - tileSize * 0.75)];
  const clearOf = (spot, taken) => taken.every((other) => Math.hypot(spot[0] - other[0], spot[1] - other[1]) >= minDistance);

  // 2) 没有真实地址的格子（机构格、扩建车站）：贴着参照城市，由近及远找空位（角度固定顺序，结果稳定）
  tiles.forEach((tile, index) => {
    if (positions[index] || !anchors[tile.id]) return;
    const seed = cities[anchors[tile.id]] ?? cities[tile.name];
    if (!seed) return;
    const origin = toUnits(seed);
    const taken = positions.filter(Boolean);
    if (clearOf(origin, taken)) {
      positions[index] = origin;
      return;
    }
    for (let ring = 1; ring <= 12; ring += 1) {
      const radius = minDistance * (0.9 + ring * 0.35);
      for (let k = 0; k < 12; k += 1) {
        const theta = (k / 12) * TAU + ring * 0.26;
        const spot = within([origin[0] + Math.cos(theta) * radius, origin[1] + Math.sin(theta) * radius]);
        if (clearOf(spot, taken)) {
          positions[index] = spot;
          return;
        }
      }
    }
  });

  // 3) 功能格：放在前后最近的有位置格子的中点
  tiles.forEach((tile, index) => {
    if (positions[index]) return;
    let prev = index;
    let next = index;
    for (let k = 1; k < count; k += 1) {
      prev = (index - k + count) % count;
      if (positions[prev]) break;
    }
    for (let k = 1; k < count; k += 1) {
      next = (index + k) % count;
      if (positions[next]) break;
    }
    if (!positions[prev] || !positions[next]) return;
    positions[index] = within([(positions[prev][0] + positions[next][0]) / 2, (positions[prev][1] + positions[next][1]) / 2]);
  });
  // 兜底：仍有没位置的格子（缺城市坐标）放到棋盘中央附近
  for (let index = 0; index < count; index += 1) {
    if (!positions[index]) positions[index] = within([width / 2 + ((index % 10) - 4.5) * minDistance, height / 2 + (Math.floor(index / 10) - 4.5) * minDistance]);
  }

  // 4) 松弛：两两推开；前段带一点拉回真实位置的弹力，最后一段纯约束保证不重叠
  const SPRING_ITERATIONS = 240;
  for (let iteration = 0; iteration < 600; iteration += 1) {
    let moved = false;
    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        const dx = positions[j][0] - positions[i][0];
        const dy = positions[j][1] - positions[i][1];
        const distance = Math.hypot(dx, dy);
        if (distance >= minDistance) continue;
        // 完全重合时用一个固定的伪随机方向分开，避免除以零
        const angle = distance < 1e-6 ? (i * 2.399963 + j * 0.618034) % TAU : Math.atan2(dy, dx);
        const push = (minDistance - distance) / 2 + 0.005;
        positions[i] = [positions[i][0] - Math.cos(angle) * push, positions[i][1] - Math.sin(angle) * push];
        positions[j] = [positions[j][0] + Math.cos(angle) * push, positions[j][1] + Math.sin(angle) * push];
        moved = true;
      }
    }
    if (iteration < SPRING_ITERATIONS) {
      for (let i = 0; i < count; i += 1) {
        if (!truth[i]) continue;
        positions[i] = [
          positions[i][0] + (truth[i][0] - positions[i][0]) * 0.04,
          positions[i][1] + (truth[i][1] - positions[i][1]) * 0.04
        ];
      }
    }
    for (let i = 0; i < count; i += 1) positions[i] = within(positions[i]);
    if (!moved && iteration >= SPRING_ITERATIONS) break;
  }

  let min = Infinity;
  for (let i = 0; i < count; i += 1) {
    for (let j = i + 1; j < count; j += 1) {
      min = Math.min(min, Math.hypot(positions[i][0] - positions[j][0], positions[i][1] - positions[j][1]));
    }
  }
  let maxDisplacement = 0;
  let displaced = 0;
  for (let i = 0; i < count; i += 1) {
    if (!truth[i]) continue;
    const displacement = Math.hypot(positions[i][0] - truth[i][0], positions[i][1] - truth[i][1]);
    maxDisplacement = Math.max(maxDisplacement, displacement);
    displaced += 1;
  }

  return {
    width,
    height,
    tileSize,
    coords: positions.map(([x, y]) => [round((x / width) * 100), round((y / height) * 100)]),
    minDistance: round(min),
    maxDisplacement: round(maxDisplacement),
    placed: displaced
  };
}
