// 大富翁地图：地块落在真实位置且互不重叠；路线、地形与地标/帆船落位
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_STATIC } from '../src/monopoly/maps-static.js';
import { MAP_GEO } from '../src/monopoly/maps-geo.js';
import { createBoard } from '../src/monopoly/data.js';
import { GEO_ROUTES } from '../src/monopoly/geo-routes.js';
import { TILE_SIZE, layoutGeo } from '../src/monopoly/layout.js';
import {
  buildRoute, buildScenery, createLandTest, parsePolygons, placeBoats, placeLandmarks, routePath
} from '../src/monopoly/scenery.js';

const REAL = new Set(['street', 'station', 'utility']);
const SEA_HALO = 'rgba(214, 246, 240, 0.2)';
const distance = (a, b, width, height) => Math.hypot(((a[0] - b[0]) / 100) * width, ((a[1] - b[1]) / 100) * height);

test('静态布局：六张图都是 100 点、互不重叠、留在棋盘内', () => {
  for (const [id, pack] of Object.entries(MAP_STATIC)) {
    assert.equal(pack.coords.length, 100, id);
    assert.ok(pack.aspect >= 0.5 && pack.aspect <= 0.8, `${id} 棋盘比例 ${pack.aspect}`);
    assert.ok(pack.width >= 200 && pack.width <= 320, `${id} 棋盘宽度 ${pack.width}`);
    assert.equal(pack.tileSize, TILE_SIZE);
    for (const [x, y] of pack.coords) {
      assert.ok(x >= 1 && x <= 99 && y >= 1 && y <= 99, `${id} 出界 (${x}, ${y})`);
    }
    const height = pack.width * pack.aspect;
    let min = Infinity;
    for (let i = 0; i < 100; i += 1) {
      for (let j = i + 1; j < 100; j += 1) min = Math.min(min, distance(pack.coords[i], pack.coords[j], pack.width, height));
    }
    assert.ok(min >= TILE_SIZE * 1.3 * 0.985, `${id} 最小间距 ${min.toFixed(2)}，地块会互相压住`);
  }
});

test('静态布局：城市地块离真实位置不超过 1.5 个地块边长', () => {
  for (const [id, pack] of Object.entries(MAP_STATIC)) {
    const board = createBoard(id, 100);
    const height = pack.width * pack.aspect;
    let placed = 0;
    board.forEach((tile, index) => {
      const seed = REAL.has(tile.type) ? MAP_GEO[id].cities[tile.name] : null;
      if (!seed) return;
      placed += 1;
      const drift = distance(pack.coords[index], seed, pack.width, height);
      assert.ok(drift <= TILE_SIZE * 1.5, `${id} ${tile.name} 被推离真实位置 ${drift.toFixed(2)}`);
    });
    assert.equal(placed, 61, `${id} 应有 61 个有真实位置的地块（街道 54 + 车站 5 + 公用事业 2）`);
  }
});

test('路线：按棋盘顺序穿过每一格，返程航线从末格回到起点', () => {
  for (const [id, pack] of Object.entries(MAP_STATIC)) {
    const route = buildRoute(pack.coords, 100);
    assert.deepEqual(route.road, pack.coords, id);
    assert.ok(route.hasAir);
    assert.deepEqual(route.air, [pack.coords[99], pack.coords[0]]);
    assert.equal(buildRoute(pack.coords, 40).road.length, 40);
    assert.equal(buildRoute(pack.coords, 1).hasAir, false);
  }
  const d = routePath([[0, 0], [10, 0], [10, 10]]);
  assert.ok(d.startsWith('M0 0') && d.includes('Q') && d.endsWith('10 10'), d);
});

test('布局算法：同一输入结果稳定，机构格贴着参照城市，功能格落在前后两格之间', () => {
  const tiles = createBoard('china', 100);
  const aspect = MAP_GEO.china.aspect;
  const width = 240;
  const height = width * aspect;
  const options = { tiles, cities: MAP_GEO.china.cities, anchors: { 'exp-airport': '成都', 'exp-bank': '成都' }, aspect, width };
  const a = layoutGeo(options);
  assert.deepEqual(a.coords, layoutGeo(options).coords);
  assert.equal(a.coords.length, 100);
  assert.ok(a.minDistance >= TILE_SIZE * 1.3 * 0.985, `最小间距 ${a.minDistance}`);
  assert.ok(a.coords.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
  // 机场与银行都参照成都：落在成都周围不远处，且彼此不重叠
  for (const index of [41, 43]) {
    const drift = distance(a.coords[index], MAP_GEO.china.cities['成都'], width, height);
    assert.ok(drift <= TILE_SIZE * 5, `机构格离参照城市 ${drift.toFixed(2)}`);
  }
  assert.ok(distance(a.coords[41], a.coords[43], width, height) >= TILE_SIZE * 1.3 * 0.985);
  // 没有参照城市的功能格：落在前后两格的中点附近（松弛只会做小幅推开）
  for (const [index, prev, next] of [[2, 1, 3], [10, 9, 11], [20, 19, 21], [30, 29, 31]]) {
    const middle = [(a.coords[prev][0] + a.coords[next][0]) / 2, (a.coords[prev][1] + a.coords[next][1]) / 2];
    const drift = distance(a.coords[index], middle, width, height);
    assert.ok(drift <= TILE_SIZE * 1.5, `${tiles[index].name} 离前后两格的中点 ${drift.toFixed(2)}`);
  }
  // 缺城市坐标也不会少格
  assert.equal(layoutGeo({ ...options, cities: {} }).coords.length, 100);
  assert.equal(layoutGeo({ ...options, tiles: tiles.slice(0, 60) }).coords.length, 60);
});

test('地图数据：六张图都带水系、自然地理分区与专属地标', () => {
  for (const [id, geo] of Object.entries(MAP_GEO)) {
    assert.ok(geo.rivers.length > 0, `${id} 没有河流`);
    assert.ok(geo.lakes.length > 0, `${id} 没有湖泊`);
    assert.ok(geo.regions.length > 0, `${id} 没有自然地理分区`);
    assert.ok(geo.landmarks.length >= 6, `${id} 地标太少`);
    for (const [model, emoji, x, y] of geo.landmarks) {
      assert.match(model, /^[a-z][a-z-]+$/, `${id} 地标缺少模型 id`);
      assert.ok(typeof emoji === 'string' && emoji.length > 0);
      assert.ok(x > 0 && x < 100 && y > 0 && y < 100, `${id} ${model} 落在棋盘外`);
    }
  }
});

test('地形：陆地判定、装饰确定性、海上小岛与地标/帆船落位', () => {
  const land = createLandTest(['M10,10 L30,10 L30,30 L10,30 Z'], 100, 100);
  assert.equal(land(20, 20), true);
  assert.equal(land(5, 20), false);
  assert.equal(land(20, 35), false);
  assert.equal(parsePolygons(['M0,0 L1,0 L1,1 Z']).length, 1);
  assert.equal(parsePolygons(['M0,0 L1,0']).length, 0);

  const pack = MAP_STATIC.china;
  const geo = MAP_GEO.china;
  const width = pack.width;
  const height = width * pack.aspect;
  const route = buildRoute(pack.coords, 100).road;
  const options = { mapId: 'china', width, height, land: geo.land, coords: pack.coords, route };
  const scenery = buildScenery(options);
  assert.deepEqual(scenery, buildScenery(options));
  assert.ok(scenery.land.length > 0 && scenery.villas.length > 0);
  const isLand = createLandTest(geo.land, width, height);
  const seaTiles = pack.coords.filter(([x, y]) => !isLand((x / 100) * width, (y / 100) * height)).length;
  assert.equal(scenery.islands.split(SEA_HALO).length - 1, seaTiles, '每个海上地块一座小岛，陆地地块没有岛');

  const landmarks = placeLandmarks({ landmarks: geo.landmarks, coords: pack.coords, route, width, height, land: geo.land });
  assert.ok(landmarks.length >= 1);
  for (const [, , x, y] of landmarks) {
    assert.ok(isLand((x / 100) * width, (y / 100) * height), '地标落在海里');
    for (const tile of pack.coords) assert.ok(distance([x, y], tile, width, height) > 4.7, '地标压到地块');
  }
  const boats = placeBoats({ coords: pack.coords, route, width, height, land: geo.land });
  assert.ok(boats.length >= 1);
  for (const [x, y] of boats) assert.equal(isLand((x / 100) * width, (y / 100) * height), false, '帆船落在陆地上');
});

test('行进路线顺着地理走：相邻格之间的总路程不超过地图对角线的 8 倍，机构格各自锚定不同位置', () => {
  const GEO_ANCHORS = new Set();
  for (const [id, pack] of Object.entries(MAP_STATIC)) {
    const board = createBoard(id, 100);
    const aspect = pack.aspect;
    let tour = 0;
    for (let i = 0; i < board.length; i += 1) {
      const a = pack.coords[i];
      const b = pack.coords[(i + 1) % board.length];
      tour += Math.hypot(a[0] - b[0], (a[1] - b[1]) * aspect);
    }
    const xs = pack.coords.map(([x]) => x);
    const ys = pack.coords.map(([, y]) => y);
    const diagonal = Math.hypot(Math.max(...xs) - Math.min(...xs), (Math.max(...ys) - Math.min(...ys)) * aspect);
    assert.ok(tour / diagonal <= 8, `${id} 路线总长是对角线的 ${(tour / diagonal).toFixed(1)} 倍，行进顺序在地图上来回跳`);
    // 地块要铺开到地图各处（美国图含阿拉斯加，本土占比小，下限放宽）
    const [minX, minY] = id === 'usa' ? [45, 35] : [50, 50];
    assert.ok(Math.max(...xs) - Math.min(...xs) > minX, `${id} 地块横向铺得不够开`);
    assert.ok(Math.max(...ys) - Math.min(...ys) > minY, `${id} 地块纵向铺得不够开`);
  }
  for (const [id, route] of Object.entries(GEO_ROUTES)) {
    const cities = new Set(Object.values(route.tiles).map(([name]) => name));
    assert.equal(cities.size, Object.keys(route.tiles).length, `${id} 地图里有重名地块`);
    const spots = Object.values(route.anchors).map(([, lon, lat]) => `${lon},${lat}`);
    assert.equal(new Set(spots).size, spots.length, `${id} 有机构格锚定在同一位置`);
  }
});
