import { writeFileSync } from 'node:fs';
import { MAPS, getMap } from '../src/monopoly/maps.js';
import { createBoard } from '../src/monopoly/data.js';
import { MAP_GEO } from '../src/monopoly/maps-geo.js';

const INSTITUTION_ANCHORS = {
  world: {
    'exp-airport': '新加坡港', 'exp-bank': '纽约', 'exp-station': '伦敦港', 'exp-stock': '东京',
    'exp-university': '巴黎', 'exp-cityhall': '利雅得', 'exp-construction': '迪拜', 'exp-clinic': '开罗',
    'exp-court': '伦敦港', 'exp-park': '纽约', 'exp-community': '内罗毕', 'exp-chance': '悉尼'
  },
  china: {
    'exp-airport': '北京西站', 'exp-bank': '上海', 'exp-station': '上海虹桥站', 'exp-stock': '深圳',
    'exp-university': '武汉', 'exp-cityhall': '北京', 'exp-construction': '深圳', 'exp-clinic': '长沙',
    'exp-court': '郑州', 'exp-park': '杭州', 'exp-community': '成都', 'exp-chance': '广州'
  },
  usa: {
    'exp-airport': '洛杉矶联合站', 'exp-bank': '纽约', 'exp-station': '纽约中央站', 'exp-stock': '纽约',
    'exp-university': '波士顿', 'exp-cityhall': '华盛顿', 'exp-construction': '休斯顿', 'exp-clinic': '亚特兰大',
    'exp-court': '华盛顿', 'exp-park': '旧金山', 'exp-community': '芝加哥', 'exp-chance': '拉斯维加斯'
  },
  japan: {
    'exp-airport': '东京站', 'exp-bank': '东京', 'exp-station': '新大阪站', 'exp-stock': '东京',
    'exp-university': '京都', 'exp-cityhall': '东京', 'exp-construction': '大阪', 'exp-clinic': '名古屋',
    'exp-court': '大阪', 'exp-park': '札幌', 'exp-community': '福冈', 'exp-chance': '横滨'
  },
  india: {
    'exp-airport': '德里枢纽站', 'exp-bank': '孟买', 'exp-station': '孟买总站', 'exp-stock': '孟买',
    'exp-university': '加尔各答', 'exp-cityhall': '新德里', 'exp-construction': '孟买', 'exp-clinic': '金奈',
    'exp-court': '新德里', 'exp-park': '班加罗尔', 'exp-community': '浦那', 'exp-chance': '果阿'
  },
  europe: {
    'exp-airport': '巴黎北站', 'exp-bank': '苏黎世', 'exp-station': '伦敦国王十字站', 'exp-stock': '伦敦',
    'exp-university': '维也纳', 'exp-cityhall': '布鲁塞尔', 'exp-construction': '慕尼黑', 'exp-clinic': '巴黎',
    'exp-court': '维也纳', 'exp-park': '伦敦', 'exp-community': '罗马', 'exp-chance': '阿姆斯特丹'
  }
};

const METROPOLIS_ANCHORS = {
  world: {
    'mega-port': '新加坡港', 'mega-customs': '上海', 'mega-library': '伦敦港', 'mega-museum': '巴黎',
    'mega-tv': '纽约', 'mega-sports': '东京', 'mega-expo': '上海', 'mega-lab': '深圳',
    'mega-charity': '内罗毕', 'mega-trade': '香港', 'mega-tax': '伦敦港', 'mega-mint': '苏黎世'
  },
  china: {
    'mega-port': '广州南站', 'mega-customs': '北京', 'mega-library': '北京', 'mega-museum': '北京',
    'mega-tv': '上海', 'mega-sports': '北京', 'mega-expo': '上海', 'mega-lab': '深圳',
    'mega-charity': '成都', 'mega-trade': '香港', 'mega-tax': '北京', 'mega-mint': '北京'
  },
  usa: {
    'mega-port': '洛杉矶联合站', 'mega-customs': '华盛顿', 'mega-library': '波士顿', 'mega-museum': '华盛顿',
    'mega-tv': '洛杉矶', 'mega-sports': '洛杉矶', 'mega-expo': '纽约', 'mega-lab': '硅谷',
    'mega-charity': '亚特兰大', 'mega-trade': '纽约', 'mega-tax': '华盛顿', 'mega-mint': '华盛顿'
  },
  japan: {
    'mega-port': '博多站', 'mega-customs': '东京', 'mega-library': '京都', 'mega-museum': '东京',
    'mega-tv': '东京', 'mega-sports': '大阪', 'mega-expo': '东京', 'mega-lab': '筑波',
    'mega-charity': '札幌', 'mega-trade': '大阪', 'mega-tax': '东京', 'mega-mint': '东京'
  },
  india: {
    'mega-port': '孟买总站', 'mega-customs': '新德里', 'mega-library': '新德里', 'mega-museum': '新德里',
    'mega-tv': '孟买', 'mega-sports': '新德里', 'mega-expo': '孟买', 'mega-lab': '班加罗尔',
    'mega-charity': '金奈', 'mega-trade': '孟买', 'mega-tax': '新德里', 'mega-mint': '孟买'
  },
  europe: {
    'mega-port': '鹿特丹', 'mega-customs': '法兰克福站', 'mega-library': '剑桥', 'mega-museum': '维也纳',
    'mega-tv': '伦敦', 'mega-sports': '慕尼黑', 'mega-expo': '法兰克福站', 'mega-lab': '埃因霍温',
    'mega-charity': '日内瓦', 'mega-trade': '鹿特丹', 'mega-tax': '苏黎世', 'mega-mint': '苏黎世'
  }
};

const angleDistance = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const round = (value) => Math.round(value * 10) / 10;

function layoutRing(tiles, startAngle, radiusX, radiusY, geo, anchors, board) {
  const entries = tiles.map((tile) => {
    const tileIndex = board.indexOf(tile);
    const fallbackCity = board[60 + ((tileIndex - 60 + 24) % 24)]?.name;
    const seedName = tile.type === 'street' ? tile.name : (anchors[tile.id] ?? fallbackCity);
    const seed = geo.cities[seedName] ?? [50, 50];
    return { tile, angle: Math.atan2(seed[1] - 50, seed[0] - 50) };
  }).sort((a, b) => a.angle - b.angle);
  let first = 0;
  for (let i = 1; i < entries.length; i += 1) {
    if (angleDistance(entries[i].angle, startAngle) < angleDistance(entries[first].angle, startAngle)) first = i;
  }
  const ordered = [...entries.slice(first), ...entries.slice(0, first)];
  const byId = {};
  ordered.forEach((entry, rank) => {
    const angle = startAngle + (rank / Math.max(1, ordered.length - 1)) * Math.PI * 1.9;
    const rx = radiusX + Math.sin(rank * 1.7) * 0.65;
    const ry = radiusY + Math.cos(rank * 1.3) * 0.65;
    byId[entry.tile.id] = [
      round(Math.max(3, Math.min(97, 50 + Math.cos(angle) * rx))),
      round(Math.max(4, Math.min(95, 50 + Math.sin(angle) * ry)))
    ];
  });
  return byId;
}

function layoutWorldBands(tiles, geo, anchors, board) {
  const rowY = [10, 24, 38, 62, 76, 90];
  const byId = {};
  tiles.forEach((tile, index) => {
    const tileIndex = board.indexOf(tile);
    const fallbackCity = board[60 + ((tileIndex - 60 + 24) % 24)]?.name;
    const seedName = tile.type === 'street' ? tile.name : (anchors[tile.id] ?? fallbackCity);
    const seed = geo.cities[seedName] ?? [50, 50];
    const row = Math.floor(index / 10);
    const col = index % 10;
    const laneCol = row % 2 === 0 ? col : 9 - col;
    const x = 7 + (laneCol / 9) * 86 + (seed[0] - 50) / 50 * 0.65;
    const y = rowY[row] + (seed[1] - 50) / 50 * 0.55;
    byId[tile.id] = [
      round(Math.max(3, Math.min(97, x))),
      round(Math.max(4, Math.min(95, y)))
    ];
  });
  return byId;
}

const staticMaps = Object.fromEntries(MAPS.map((pack) => {
  const assembled = getMap(pack.id);
  const baseCoords = assembled.coords.slice(0, 40);
  const baseLabels = assembled.labelAbove?.slice(0, 40) ?? baseCoords.map(() => false);
  const board = createBoard(pack.id, 100);
  const geo = MAP_GEO[pack.id];
  const anchors = { ...INSTITUTION_ANCHORS[pack.id], ...METROPOLIS_ANCHORS[pack.id] };
  if (pack.id === 'world') {
    const bands = layoutWorldBands(board.slice(40, 100), geo, anchors, board);
    const expansion = board.slice(40, 100).map((tile) => bands[tile.id]);
    return [pack.id, {
      coords: [...baseCoords, ...expansion],
      labelAbove: [...baseLabels, ...expansion.map((_, index) => Math.floor(index / 10) % 2 === 0)]
    }];
  }
  const middleStart = Math.atan2(baseCoords[39][1] - 50, baseCoords[39][0] - 50) + Math.PI / 12;
  const outerStart = middleStart + Math.PI / 8;
  const middle = layoutRing(board.slice(40, 60), middleStart, 32, 31, geo, anchors, board);
  const outer = layoutRing(board.slice(60, 100), outerStart, 47, 45, geo, anchors, board);
  const middleCoords = board.slice(40, 60).map((tile) => middle[tile.id]);
  const outerCoords = board.slice(60, 100).map((tile) => outer[tile.id]);
  const coords = [...baseCoords, ...middleCoords, ...outerCoords];
  const labelAbove = [
    ...baseLabels,
    ...middleCoords.map(([x, y]) => y < 25 || x > 91),
    ...outerCoords.map(([x, y]) => y < 18 || x > 95)
  ];
  return [pack.id, { coords, labelAbove }];
}));

writeFileSync(
  'src/monopoly/maps-static.js',
  `// 此文件由 scripts/build-map-static.mjs 生成；世界图为横向六带，其他图为经典内城 40 + 都会中环 20 + 超级都会外环 40。\nexport const MAP_STATIC = ${JSON.stringify(staticMaps, null, 2)};\n`
);

console.log(`maps-static: ${Object.keys(staticMaps).length} maps × ${staticMaps.world.coords.length} tiles`);
