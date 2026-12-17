import { writeFileSync } from 'node:fs';
import { MAPS } from '../src/monopoly/maps.js';
import { createBoard } from '../src/monopoly/data.js';
import { layoutGeo, TILE_SIZE } from '../src/monopoly/layout.js';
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

// 世界图更宽更扁：画布高一点、格子略小，内环才放得下 40 格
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
    anchors: { ...INSTITUTION_ANCHORS[pack.id], ...METROPOLIS_ANCHORS[pack.id] },
    aspect
  });
  process.stdout.write(`${pack.id}: aspect ${aspect}, board ${width}×${result.height.toFixed(0)}, minDistance ${result.minDistance}, max displacement ${result.maxDisplacement} (${result.placed} placed)\n`);
  return [pack.id, { aspect, width, tileSize: result.tileSize, coords: result.coords }];
}));

writeFileSync(
  'src/monopoly/maps-static.js',
  `// 此文件由 scripts/build-map-static.mjs 生成，请勿手改。\n// 布局：地块落在城市的真实投影位置，由 src/monopoly/layout.js 计算。\n// aspect = 棋盘高/宽（按陆地自然比例）；width = 棋盘宽度（单位：地块边长的 1/3）；coords 为百分比坐标。\nexport const MAP_STATIC = ${JSON.stringify(staticMaps, null, 1)};\n`
);

console.log(`maps-static: ${Object.keys(staticMaps).length} maps × ${staticMaps.world.coords.length} tiles`);
