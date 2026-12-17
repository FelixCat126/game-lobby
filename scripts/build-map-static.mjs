import { writeFileSync } from 'node:fs';
import { MAPS } from '../src/monopoly/maps.js';
import { createBoard } from '../src/monopoly/data.js';
import { layoutGeo, TILE_SIZE } from '../src/monopoly/layout.js';
import { GEO_ROUTES } from '../src/monopoly/geo-routes.js';
import { MAP_GEO } from '../src/monopoly/maps-geo.js';

/** 城市越密地图越大：从 200 起每次加 20，直到最挤的城市群被推开不超过 1.5 个地块边长 */
const MAX_DISPLACEMENT = TILE_SIZE * 1.5;

function bestLayout({ tiles, cities, anchors, aspect }) {
  let best = null;
  for (let width = 200; width <= 320; width += 20) {
    const result = layoutGeo({ tiles, cities, anchors, aspect, width });
    if (!best || result.maxDisplacement < best.result.maxDisplacement) best = { width, result };
    if (result.maxDisplacement <= MAX_DISPLACEMENT && result.minDistance >= TILE_SIZE * 1.3 * 0.985) return { width, result };
  }
  return best;
}

const staticMaps = Object.fromEntries(MAPS.map((pack) => {
  const board = createBoard(pack.id, 100);
  const geo = MAP_GEO[pack.id];
  const aspect = geo.aspect ?? 0.625;
  const { width, result } = bestLayout({
    tiles: board,
    cities: geo.cities,
    anchors: Object.fromEntries(Object.entries(GEO_ROUTES[pack.id].anchors).map(([id, [city]]) => [id, city])),
    aspect
  });
  process.stdout.write(`${pack.id}: aspect ${aspect}, board ${width}×${result.height.toFixed(0)}, minDistance ${result.minDistance}, max displacement ${result.maxDisplacement} (${result.placed} placed)\n`);
  return [pack.id, { aspect, width, tileSize: result.tileSize, coords: result.coords }];
}));

writeFileSync(
  'src/monopoly/maps-static.js',
  `// 此文件由 scripts/build-map-static.mjs 生成，请勿手改。\n// 布局：地块落在城市的真实投影位置，由 src/monopoly/layout.js 计算。\n// aspect = 棋盘高/宽（按陆地自然比例）；width = 棋盘宽度（单位：地块边长的 1/3）；coords 为百分比坐标。\nexport const MAP_STATIC = ${JSON.stringify(staticMaps)};\n`
);

console.log(`maps-static: ${Object.keys(staticMaps).length} maps × ${staticMaps.world.coords.length} tiles`);
