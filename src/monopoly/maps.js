// 地图包：同一套 40 格规则骨架（价格/租金/类型/分组不变），
// 每张地图提供自己的大陆轮廓、主题色与区域名；地名与行进路线见 geo-routes.js（按真实地理排成一条链）。

const routeGroups = (id) => ({ ...GEO_ROUTES[id].groups });
// 大陆轮廓与城市坐标来自 Natural Earth 公共领域数据（见 maps-geo/ 分片，由 scripts/build-monopoly-maps.mjs 生成）。

import { ASSET_VERSION } from '../manifest.js';
import { MAP_STATIC } from './maps-static.js';
import { GEO_ROUTES, routeTileNames } from './geo-routes.js';

const mapGeoPromises = new Map();

function loadMapGeo(id) {
  if (!mapGeoPromises.has(id)) {
    // 只加载当前地图的分片；版本号跟整体资源版本走，任一资源更新都会绕过缓存
    mapGeoPromises.set(id, import(`./maps-geo/${id}.js?v=${ASSET_VERSION}`).then((module) => module.default));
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

// ---- 地图定义 ----

export const MAPS = [
  {
    id: 'world',
    name: '世界巡回',
    icon: '🌏',
    desc: '五大洲 100 地点环球都会',
    groups: routeGroups('world'),
    tiles: routeTileNames('world'),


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
    groups: routeGroups('china'),
    tiles: routeTileNames('china'),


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
    groups: routeGroups('usa'),
    tiles: routeTileNames('usa'),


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
    groups: routeGroups('japan'),
    tiles: routeTileNames('japan'),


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
    groups: routeGroups('india'),
    tiles: routeTileNames('india'),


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
    groups: routeGroups('europe'),
    tiles: routeTileNames('europe'),


    landmarks: [['🏰', 40, 38], ['🗼', 30, 46], ['🎡', 30, 30], ['⛪', 56, 56], ['🏛️', 62, 62]],
    theme: {
      paperA: '#e6dec2', paperB: '#cbbe96',
      landA: '#c9c39a', landB: '#a39a6e', rim: 'rgba(59, 47, 35, 0.85)',
      cartouche: [2, 96], compass: [96, 4],
      subtitle: '环形铁路 · 欧罗巴名城'
    }
  }
];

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
