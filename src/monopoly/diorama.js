// 大富翁微缩景观：原创程序化 SVG，无外部图片或字体依赖。
// 所有模型只负责视觉，不读取或修改游戏引擎状态。

const THEMES = {
  world: { oceanA: '#8bd9dc', oceanB: '#2c8da8', landA: '#cce89a', landB: '#69ad73', rim: '#3f765d', accent: '#ffd166' },
  china: { oceanA: '#91d4cb', oceanB: '#3a939a', landA: '#dce9a5', landB: '#7fb678', rim: '#537957', accent: '#ef7661' },
  usa: { oceanA: '#8fd3e7', oceanB: '#438fb9', landA: '#eadca6', landB: '#8ebe7d', rim: '#647b51', accent: '#ffbf69' },
  japan: { oceanA: '#b0ddea', oceanB: '#5b9cbc', landA: '#e7edbd', landB: '#91c48e', rim: '#5d8465', accent: '#ef9fb4' },
  india: { oceanA: '#82cec5', oceanB: '#338a96', landA: '#f0d99a', landB: '#c6a263', rim: '#8a6d42', accent: '#e88a5f' },
  europe: { oceanA: '#a0d2dc', oceanB: '#568fa9', landA: '#dbe6ad', landB: '#88b381', rim: '#5d7d5a', accent: '#a795cf' }
};

export function getDioramaTheme(id) {
  return THEMES[id] ?? THEMES.world;
}

function box(x, y, w, h, d, front = '#f7ead2', side = '#9dadaf', roof = '#e4f0e8') {
  return `
    <path d="M${x + w} ${y} l${d} ${-d * 0.55} v${h} l${-d} ${d * 0.55} Z" fill="${side}"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.2" fill="${front}"/>
    <path d="M${x} ${y} l${d} ${-d * 0.55} h${w} l${-d} ${d * 0.55} Z" fill="${roof}"/>
    <path d="M${x + 1} ${y + 1} h${w - 2}" stroke="rgba(255,255,255,.55)" stroke-width="1"/>`;
}

function windows(x, y, w, h, cols = 3, rows = 2, color = '#54809a') {
  const out = [];
  const gapX = w / (cols + 1);
  const gapY = h / (rows + 1);
  const ww = Math.min(5, gapX * 0.5);
  const wh = Math.min(6, gapY * 0.48);
  for (let row = 1; row <= rows; row += 1) {
    for (let col = 1; col <= cols; col += 1) {
      out.push(`<rect x="${x + gapX * col - ww / 2}" y="${y + gapY * row - wh / 2}" width="${ww}" height="${wh}" rx=".8" fill="${color}"/>`);
      out.push(`<path d="M${x + gapX * col - ww / 2 + .8} ${y + gapY * row - wh / 2 + .8} h${Math.max(1, ww - 1.6)}" stroke="rgba(255,255,255,.5)" stroke-width=".6"/>`);
    }
  }
  return out.join('');
}

function house(x, y, scale = 1, roof = 'var(--group-color)') {
  const w = 25 * scale;
  const h = 20 * scale;
  return `<g>
    ${box(x, y + 9 * scale, w, h, 6 * scale, '#fff0d7', '#b89f8d', '#f6e6ca')}
    <path d="M${x - 3 * scale} ${y + 10 * scale} L${x + w * 0.48} ${y - 3 * scale} L${x + w + 4 * scale} ${y + 10 * scale} Z" fill="${roof}" stroke="rgba(74,54,45,.28)" stroke-width=".8"/>
    <path d="M${x + w} ${y + 10 * scale} l${7 * scale} ${-4 * scale} l${-8 * scale} ${-7 * scale} l${-4 * scale} ${4 * scale}" fill="rgba(60,45,60,.25)"/>
    <rect x="${x + w * 0.42}" y="${y + 18 * scale}" width="${5 * scale}" height="${11 * scale}" rx=".8" fill="#8b654e"/>
    <rect x="${x + 3 * scale}" y="${y + 14 * scale}" width="${5 * scale}" height="${6 * scale}" rx=".8" fill="#6da0b4"/>
    <rect x="${x + w - 8 * scale}" y="${y + 14 * scale}" width="${5 * scale}" height="${6 * scale}" rx=".8" fill="#6da0b4"/>
  </g>`;
}

// ---- 地域建筑风格：由地图决定（神州 → 汉式，日本 → 和式，欧罗巴 → 欧式，美利坚 → 现代，印度 → 伊斯兰） ----
const STYLE_BY_MAP = { china: 'han', japan: 'wa', europe: 'euro', usa: 'modern', india: 'islamic', world: 'global' };
let styleId = 'global';

export function setDioramaStyle(mapId) {
  styleId = STYLE_BY_MAP[mapId] ?? 'global';
}

/** 汉式屋顶：两角起翘的歇山檐口 */
function hanRoof(x, y, w, color, ridge = '#3a3432') {
  return `<path d="M${x - 7} ${y + 6} Q${x + w * 0.18} ${y - 1} ${x + w / 2} ${y - 9} Q${x + w * 0.82} ${y - 1} ${x + w + 7} ${y + 6} Q${x + w * 0.72} ${y + 2} ${x + w / 2} ${y + 3} Q${x + w * 0.28} ${y + 2} ${x - 7} ${y + 6} Z" fill="${color}" stroke="${ridge}" stroke-width="1" stroke-linejoin="round"/>
    <path d="M${x + w / 2 - 7} ${y - 9} h14" stroke="${ridge}" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M${x + w * 0.3} ${y - 4} Q${x + w / 2} ${y - 7} ${x + w * 0.7} ${y - 4}" stroke="rgba(255,255,255,.28)" stroke-width="1" fill="none"/>`;
}

function shop() {
  return `<g>
    ${box(25, 39, 39, 27, 9, '#fff0d8', '#a8b5ae', '#f8f2df')}
    <path d="M22 39 L34 29 H70 L64 39 Z" fill="var(--group-color)"/>
    <path d="M23 42 H65 V49 H23 Z" fill="#fff4df"/>
    ${[0, 1, 2, 3, 4, 5].map((n) => `<path d="M${24 + n * 7} 42 h4 v7 h-4 Z" fill="var(--group-color)"/>`).join('')}
    <rect x="31" y="52" width="11" height="14" rx="1" fill="#7b6656"/>
    <rect x="47" y="53" width="12" height="9" rx="1" fill="#6c9cae"/>
    <path d="M29 37 H62" stroke="rgba(255,255,255,.65)" stroke-width="2"/>
  </g>`;
}

function lattice(x, y, w, h) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#6f8fa6" stroke="#8a3a32" stroke-width="1.2"/>
    <path d="M${x + w / 2} ${y} V${y + h} M${x} ${y + h / 2} H${x + w}" stroke="#8a3a32" stroke-width=".8"/>`;
}

function shopFor(style) {
  const color = 'var(--group-color)';
  if (style === 'han') return `<g>
    ${box(24, 44, 50, 24, 8, '#f7ecd8', '#b89f8d', '#f3e2c4')}
    ${lattice(30, 50, 10, 10)}${lattice(58, 50, 10, 10)}
    <rect x="44" y="54" width="10" height="14" rx="1" fill="#7b4a3a"/>
    <path d="M26 46 V68 M48 46 V54 M70 46 V68" stroke="#a8433a" stroke-width="3"/>
    ${hanRoof(22, 43, 54, color)}
    <circle cx="33" cy="47" r="3" fill="#e8483f"/><circle cx="65" cy="47" r="3" fill="#e8483f"/>
    <path d="M33 50 V53 M65 50 V53" stroke="#d9a441" stroke-width="1"/>
  </g>`;
  if (style === 'wa') return `<g>
    ${box(24, 46, 50, 22, 8, '#ecdcb8', '#9a8a74', '#e6d7b2')}
    <path d="M18 48 L49 29 L80 48 L72 48 L49 36 L26 48 Z" fill="#4d5c68" stroke="#37434c" stroke-width=".8" stroke-linejoin="round"/>
    <path d="M26 48 L49 35 L72 48" fill="none" stroke="#6b7c88" stroke-width="1.6"/>
    <rect x="28" y="52" width="13" height="13" fill="#f6efe0" stroke="#5b4636" stroke-width="1.2"/>
    <path d="M32.3 52 V65 M36.6 52 V65 M28 56.3 H41 M28 60.6 H41" stroke="#5b4636" stroke-width=".6"/>
    <rect x="57" y="52" width="13" height="13" fill="#f6efe0" stroke="#5b4636" stroke-width="1.2"/>
    <path d="M61.3 52 V65 M65.6 52 V65 M57 56.3 H70 M57 60.6 H41" stroke="#5b4636" stroke-width=".6"/>
    <path d="M34 48 V68 M64 48 V68" stroke="#5b4636" stroke-width="2"/>
    <rect x="44" y="50" width="10" height="18" fill="#4a3a2e"/>
    <path d="M43 50 H55 V57 H43 Z" fill="${color}"/>
    <path d="M46 50 V57 M52 50 V57" stroke="rgba(255,255,255,.7)" stroke-width="1"/>
  </g>`;
  if (style === 'euro') return `<g>
    ${box(24, 38, 50, 30, 8, '#f5e7cf', '#b39c84', '#efe1ca')}
    <path d="M17 40 L49 20 L81 40 L74 40 L49 25 L24 40 Z" fill="${color}" stroke="rgba(60,40,30,.45)" stroke-width=".9" stroke-linejoin="round"/>
    <path d="M26 42 L48 56 M48 42 L26 56 M50 42 L72 56 M72 42 L50 56" stroke="#7b5a3e" stroke-width="1.8"/>
    <rect x="31" y="45" width="8" height="7" fill="#87a9bf" stroke="#fff" stroke-width=".8"/>
    <rect x="59" y="45" width="8" height="7" fill="#87a9bf" stroke="#fff" stroke-width=".8"/>
    <circle cx="33" cy="53" r="1.3" fill="#e0606a"/><circle cx="36" cy="53.4" r="1.3" fill="#e8a040"/><circle cx="61" cy="53" r="1.3" fill="#e0606a"/><circle cx="64" cy="53.4" r="1.3" fill="#e0606a"/>
    <rect x="30" y="58" width="12" height="10" fill="#87a9bf" stroke="#fff" stroke-width=".8"/>
    <rect x="56" y="58" width="12" height="10" fill="#87a9bf" stroke="#fff" stroke-width=".8"/>
    <path d="M43 68 V58 Q49 52 55 58 V68 Z" fill="#6b4a35"/>
    <path d="M49 20 V12" stroke="#5b4636" stroke-width="1.4"/>
  </g>`;
  if (style === 'modern') return `<g>
    ${box(24, 45, 50, 23, 8, '#e9eef0', '#8fa3a8', '#dfe7e9')}
    <rect x="20" y="41" width="58" height="5" rx="1" fill="${color}"/>
    <rect x="29" y="34" width="40" height="7" rx="1.5" fill="#2f3f4a"/>
    <path d="M33 37.5 H45 M49 37.5 H65" stroke="#9fe3f0" stroke-width="1.6" stroke-linecap="round"/>
    <rect x="28" y="52" width="20" height="14" fill="#6fa6bd" stroke="#567d90" stroke-width=".8"/>
    <rect x="52" y="52" width="18" height="14" fill="#6fa6bd" stroke="#567d90" stroke-width=".8"/>
    <path d="M30 54 L36 66 M54 54 L60 66" stroke="rgba(255,255,255,.5)" stroke-width="1.2"/>
    <path d="M24 50 H74" stroke="${color}" stroke-width="2"/>
  </g>`;
  if (style === 'islamic') return `<g>
    ${box(24, 44, 50, 24, 8, '#f0d9ad', '#b89468', '#ead0a0')}
    ${[27, 35, 43, 58, 66].map((x) => `<rect x="${x}" y="39" width="5" height="5" fill="#e6c894"/>`).join('')}
    <path d="M30 64 V55 Q34 50 38 55 V64 Z M60 64 V55 Q64 50 68 55 V64 Z" fill="#6b8fa3"/>
    <path d="M42 68 V56 Q49 48 56 56 V68 Z" fill="#6b4a35"/>
    <path d="M44 46 H54" stroke="#c9a56a" stroke-width="2"/>
    <path d="M41 39 Q41 28 49 27 Q57 28 57 39 Z" fill="${color}" stroke="rgba(60,50,30,.4)" stroke-width=".8"/>
    <path d="M49 27 V21" stroke="#d6a84e" stroke-width="1.6"/><circle cx="49" cy="20" r="1.8" fill="#ffd166"/>
  </g>`;
  return shop();
}

const WALLS = {
  global: ['#f3e6d4', '#96a9ae'],
  han: ['#f8eedb', '#b39c8a'],
  wa: ['#efdcb8', '#a08e74'],
  euro: ['#f6e8d2', '#b7a08a'],
  modern: ['#e6ecee', '#8da1a6'],
  islamic: ['#f1dcb4', '#bb9669']
};

function roofFor(style, x, y, w, color) {
  if (style === 'han') return hanRoof(x - 1, y, w + 2, color);
  if (style === 'wa') return `<path d="M${x - 6} ${y + 3} L${x + w / 2} ${y - 8} L${x + w + 6} ${y + 3} L${x + w + 1} ${y + 3} L${x + w / 2} ${y - 4} L${x - 1} ${y + 3} Z" fill="#4d5c68" stroke="#37434c" stroke-width=".8" stroke-linejoin="round"/><path d="M${x} ${y + 4} H${x + w}" stroke="${color}" stroke-width="3"/>`;
  if (style === 'euro') return `<path d="M${x - 3} ${y + 3} L${x + 5} ${y - 9} H${x + w - 5} L${x + w + 3} ${y + 3} Z" fill="${color}" stroke="rgba(60,40,30,.45)" stroke-width=".8" stroke-linejoin="round"/><rect x="${x + w - 12}" y="${y - 15}" width="5" height="9" fill="#9a7a62"/><rect x="${x + w / 2 - 4}" y="${y - 5}" width="8" height="6" fill="#fff4dc" stroke="#7b5a3e" stroke-width=".7"/>`;
  if (style === 'modern') return `<rect x="${x + 6}" y="${y - 5}" width="11" height="5" fill="#c9d3d6"/><rect x="${x + w - 16}" y="${y - 8}" width="9" height="8" fill="#b7c3c7"/><path d="M${x + 10} ${y - 5} V${y - 13}" stroke="#657d85" stroke-width="1.4"/><path d="M${x} ${y + 1} H${x + w}" stroke="${color}" stroke-width="3"/>`;
  if (style === 'islamic') return `${Array.from({ length: 6 }, (_, n) => `<rect x="${x + n * (w / 6)}" y="${y - 4}" width="${w / 12}" height="4" fill="#e6c894"/>`).join('')}<path d="M${x + w - 14} ${y - 4} Q${x + w - 14} ${y - 14} ${x + w - 8} ${y - 14} Q${x + w - 2} ${y - 14} ${x + w - 2} ${y - 4} Z" fill="${color}"/><path d="M${x + w - 8} ${y - 14} V${y - 18}" stroke="#d6a84e" stroke-width="1.4"/>`;
  return `<path d="M${x - 3} ${y + 2} L${x + w / 2} ${y - 9} L${x + w + 3} ${y + 2} Z" fill="${color}" stroke="rgba(60,40,30,.45)" stroke-width=".8" stroke-linejoin="round"/>`;
}

const FRAMES = { global: '#54809a', han: '#a8433a', wa: '#5b4636', euro: '#fff8ea', modern: '#54809a', islamic: '#8a6a3c' };
const GLASS = { global: '#6f9fb6', han: '#6f8fa6', wa: '#7c93a0', euro: '#7fa6bd', modern: '#5f95b3', islamic: '#6b8fa3' };

/** 墙面：按楼层排窗，零星几扇亮灯；skip 用来给门让位，band 是檐口色带 */
function wallFace(x, y, w, h, { cols = 2, floors = 1, frame = '#54809a', glass = '#6f9fb6', door = null, seed = 1, band = null, skip = null }) {
  const out = [];
  const floorH = h / floors;
  for (let f = 0; f < floors; f += 1) {
    const top = y + f * floorH;
    if (f > 0) out.push(`<path d="M${x + 1} ${top.toFixed(1)} h${w - 2}" stroke="rgba(60,50,40,.2)" stroke-width=".7"/>`);
    for (let c = 0; c < cols; c += 1) {
      if (skip && skip(f, c)) continue;
      const wx = x + (w * (c + 0.5)) / cols;
      const ww = Math.min(7, (w / cols) * 0.5);
      const wh = Math.min(floorH * 0.5, 6.5);
      const wy = top + floorH * 0.24;
      const lit = (seed * 7 + f * 3 + c * 5) % 6 === 0;
      out.push(`<rect x="${(wx - ww / 2).toFixed(1)}" y="${wy.toFixed(1)}" width="${ww.toFixed(1)}" height="${wh.toFixed(1)}" rx=".7" fill="${lit ? '#ffe39a' : glass}" stroke="${frame}" stroke-width=".8"/>`);
    }
  }
  if (band) out.push(`<path d="M${x} ${y + 1.5} H${x + w}" stroke="${band}" stroke-width="2"/>`);
  if (door) out.push(`<rect x="${door.x}" y="${door.y}" width="${door.w}" height="${door.h}" rx=".8" fill="${door.fill ?? '#6f4a35'}"/>`);
  return out.join('');
}

function treeAt(x, y, scale = 1) {
  return `<g transform="translate(${x} ${y}) scale(${scale})"><ellipse cx="1" cy="1" rx="7" ry="2.2" fill="rgba(30,64,40,.25)"/><path d="M-1 0 V-9" stroke="#8a6a4a" stroke-width="2.4"/><circle cx="0" cy="-14" r="7" fill="#4f9a5e"/><circle cx="-2.5" cy="-16" r="4" fill="#7cc27c" opacity=".8"/></g>`;
}

function nameSeed(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) % 9973;
  return hash;
}

/** 独栋小屋：一到两层，坡屋顶按地域风格 */
function houseUnit(x, y, w, h, style, color, seed) {
  const [front, side] = WALLS[style] ?? WALLS.global;
  const floors = h > 20 ? 2 : 1;
  const cols = w > 26 ? 3 : 2;
  const doorCol = Math.floor(cols / 2);
  return `${box(x, y, w, h, 6, front, side, front)}${wallFace(x, y, w, h, { cols, floors, frame: FRAMES[style], glass: GLASS[style], seed, skip: (f, c) => f === floors - 1 && c === doorCol, door: { x: x + (w * (doorCol + 0.5)) / cols - 2.5, y: y + h - 8, w: 5, h: 8 } })}${roofFor(style, x, y, w, color)}`;
}

/** 联排：窄面宽三层楼 */
function townhouse(x, y, w, h, style, color, seed) {
  const [front, side] = WALLS[style] ?? WALLS.global;
  return `${box(x, y, w, h, 5, front, side, front)}${wallFace(x, y, w, h, { cols: 1, floors: 3, frame: FRAMES[style], glass: GLASS[style], seed, skip: (f) => f === 2, door: { x: x + w / 2 - 2.2, y: y + h - 7, w: 4.4, h: 7 } })}${roofFor(style, x, y, w, color)}`;
}

/** 公寓楼：六层板楼，带阳台线、雨棚和屋顶设备 */
function apartmentBlock(style, color, seed) {
  const [front, side] = WALLS[style] ?? WALLS.global;
  const y = 22;
  const h = 46;
  const balconies = [1, 2, 3, 4, 5].map((f) => `<path d="M22 ${(y + (f * h) / 6 + 6.4).toFixed(1)} h50" stroke="rgba(70,60,50,.28)" stroke-width=".8"/>`).join('');
  return `<g>
    ${treeAt(13, 68, 0.8)}
    ${box(20, y, 54, h, 9, front, side, front)}
    ${wallFace(20, y, 54, h, { cols: 5, floors: 6, frame: FRAMES[style], glass: GLASS[style], seed, skip: (f, c) => f === 5 && c === 2, door: { x: 43.5, y: 59, w: 7, h: 9 }, band: color })}
    ${balconies}
    <path d="M41 59 h13" stroke="${color}" stroke-width="2.6"/>
    ${roofFor(style, 20, y, 54, color)}
    <rect x="58" y="${y - 8}" width="7" height="6" rx="1" fill="#b9c3c6"/><path d="M30 ${y - 4} v-9 M27 ${y - 10} h6" stroke="#657d85" stroke-width="1.1"/>
  </g>`;
}

function hotel(name, style = 'global') {
  const needle = /迪拜|东京|上海|纽约|硅谷/.test(name);
  const color = 'var(--group-color)';
  const crown = {
    han: hanRoof(24, 13, 46, color) + '<rect x="37" y="1" width="20" height="11" fill="#f8eedb"/>' + hanRoof(34, 1, 26, color),
    wa: hanRoof(24, 13, 46, '#4d5c68', '#2f3a42') + '<rect x="37" y="1" width="20" height="11" fill="#efdcb8"/>' + hanRoof(34, 1, 26, '#4d5c68', '#2f3a42'),
    euro: `<path d="M36 12 L47 -10 L58 12 Z" fill="${color}" stroke="rgba(60,40,30,.45)" stroke-width=".8"/><path d="M47 -10 V-18" stroke="#5b4636" stroke-width="1.4"/><path d="M47 -18 L56 -15 L47 -12 Z" fill="#e0606a"/>`,
    modern: `<path d="M38 12 V5 H56 V12" fill="#d5e2e2"/>${needle ? '<path d="M47 5 V-8" stroke="#eef7f5" stroke-width="2"/><circle cx="47" cy="-8" r="2" fill="#ffd166"/>' : ''}`,
    islamic: `<path d="M32 12 Q32 -5 47 -6 Q62 -5 62 12 Z" fill="${color}" stroke="rgba(60,50,30,.4)" stroke-width=".8"/><path d="M47 -6 V-13" stroke="#d6a84e" stroke-width="1.6"/><circle cx="47" cy="-14" r="2" fill="#ffd166"/>`
  }[style] ?? `<path d="M34 12 V4 H60 V12" fill="#d5e2e2"/>${needle ? '<path d="M47 4 V-8" stroke="#eef7f5" stroke-width="2"/><circle cx="47" cy="-8" r="2" fill="#ffd166"/>' : ''}`;
  const [front, side] = style === 'modern' ? ['#e8edf0', '#829da9'] : style === 'han' ? ['#f8eedb', '#b39c8a'] : style === 'wa' ? ['#efdcb8', '#a08e74'] : style === 'islamic' ? ['#f1dcb4', '#bb9669'] : ['#f6e8d2', '#b7a08a'];
  return `<g>
    ${box(17, 54, 60, 14, 8, front, side, color)}
    ${wallFace(17, 54, 60, 14, { cols: 6, floors: 1, frame: FRAMES[style], glass: GLASS[style], seed: 3, skip: (f, c) => c === 2 || c === 3, door: { x: 42, y: 59, w: 9, h: 9, fill: '#5b4636' } })}
    <path d="M38 59 h18" stroke="${color}" stroke-width="2.6"/>
    <rect x="36" y="45" width="22" height="8" rx="1.6" fill="${color}"/><text x="47" y="51.4" text-anchor="middle" font-size="5.6" font-weight="900" fill="#fff">HOTEL</text>
    ${box(27, 12, 40, 34, 10, front, side, color)}
    ${wallFace(27, 12, 40, 34, { cols: 4, floors: 5, frame: FRAMES[style], glass: GLASS[style], seed: 5, band: color })}
    ${crown}
    <path d="M17 68 H78" stroke="#6f7f80" stroke-width="3"/>
  </g>`;
}

/** 街道建筑按等级换体量：空地小铺 → 独栋 → 两栋 → 联排 → 公寓楼 → 酒店 */
function streetBuilding(level, style, name) {
  const color = 'var(--group-color)';
  const seed = nameSeed(name);
  // 低等级体量小，放大一些才不至于在 billboard 里显得空
  const grow = (scale, inner) => `<g transform="translate(47 70) scale(${scale}) translate(-47 -70)">${inner}</g>`;
  if (level === 0) return grow(1.22, signatureModel(name) || shopFor(style));
  if (level === 1) return grow(1.32, `${treeAt(17, 68, 0.85)}${houseUnit(30, 48, 36, 20, style, color, seed)}`);
  if (level === 2) return grow(1.2, `${houseUnit(10, 50, 30, 18, style, color, seed)}${houseUnit(48, 45, 32, 23, style, color, seed + 2)}`);
  if (level === 3) return grow(1.16, `${townhouse(10, 40, 21, 28, style, color, seed)}${townhouse(34, 44, 21, 24, style, color, seed + 1)}${townhouse(58, 37, 21, 31, style, color, seed + 2)}`);
  if (level === 4) return apartmentBlock(style, color, seed);
  return hotel(name, style);
}

function pagoda() {
  return `<g>
    ${box(34, 54, 27, 15, 7, '#f0d3ad', '#a6755c', '#c74f43')}
    ${box(38, 37, 20, 15, 6, '#f3dbb6', '#a6755c', '#c74f43')}
    ${box(42, 22, 13, 13, 5, '#f3dbb6', '#a6755c', '#c74f43')}
    <path d="M27 54 Q47 47 68 54 L63 58 H32 Z M31 37 Q48 30 65 37 L61 41 H35 Z M36 22 Q48 16 61 22 L58 26 H40 Z" fill="var(--group-color)" stroke="#78453d" stroke-width="1"/>
    <path d="M48 17 V7" stroke="#d6a84e" stroke-width="2"/><circle cx="48" cy="6" r="2.5" fill="#ffd166"/>
    <rect x="44" y="58" width="7" height="11" fill="#704c40"/>
  </g>`;
}

function dome() {
  return `<g>
    ${box(25, 47, 45, 22, 8, '#f3dfba', '#b79778', '#f7e9ca')}
    <path d="M34 46 Q36 24 49 20 Q63 25 64 46 Z" fill="var(--group-color)"/>
    <path d="M49 20 V12" stroke="#d7aa52" stroke-width="2"/><circle cx="49" cy="11" r="2" fill="#ffd166"/>
    <path d="M31 68 V50 M67 68 V50" stroke="#d1b58d" stroke-width="5"/>
    ${windows(31, 51, 34, 14, 4, 1, '#786b69')}
  </g>`;
}

function tower() {
  return `<g fill="none" stroke="var(--group-color)" stroke-linejoin="round">
    <path d="M25 69 L44 15 H51 L72 69 M34 47 H63 M29 59 H68 M39 31 H58" stroke-width="4"/>
    <path d="M39 69 Q48 54 58 69" stroke-width="3"/>
    <path d="M48 15 V5" stroke="#f1d39a" stroke-width="2"/>
    <circle cx="48" cy="5" r="2" fill="#ffd166" stroke="none"/>
  </g>`;
}

function clockTower() {
  return `<g>
    ${box(35, 24, 26, 45, 7, '#e6c998', '#9f8065', '#8b684f')}
    <path d="M32 25 L48 7 L65 25 Z" fill="var(--group-color)"/>
    <path d="M48 8 V1" stroke="#725949" stroke-width="2"/>
    <circle cx="48" cy="35" r="8" fill="#fff6da" stroke="#8b684f" stroke-width="2"/>
    <path d="M48 30 V35 L52 38" stroke="#65534b" stroke-width="1.5" fill="none"/>
    ${windows(40, 47, 16, 17, 2, 2, '#6f796f')}
  </g>`;
}

function opera() {
  return `<g>
    <path d="M18 66 H77 L70 72 H25 Z" fill="#b8c8c4"/>
    <path d="M25 62 Q25 31 45 19 Q42 43 50 62 Z" fill="#fff8e9" stroke="#b8c8c4"/>
    <path d="M43 63 Q49 30 66 25 Q58 44 61 64 Z" fill="#f4eddf" stroke="#b8c8c4"/>
    <path d="M54 64 Q63 43 76 42 Q67 52 68 65 Z" fill="#e8e3d8" stroke="#b8c8c4"/>
    <path d="M22 66 H74" stroke="var(--group-color)" stroke-width="3"/>
  </g>`;
}

function skyline(name) {
  const needle = /迪拜|东京|上海|纽约|硅谷/.test(name);
  return `<g>
    ${box(28, 25, 39, 44, 10, '#e8edf0', '#829da9', 'var(--group-color)')}
    ${windows(32, 32, 31, 31, 4, 4, '#477c9b')}
    <path d="M27 27 H68" stroke="var(--group-color)" stroke-width="5"/>
    <path d="M38 25 V17 H59 V25" fill="#d5e2e2"/>
    ${needle ? '<path d="M49 17 V3" stroke="#eef7f5" stroke-width="2"/><circle cx="49" cy="3" r="2" fill="#ffd166"/>' : ''}
    <path d="M26 68 H70" stroke="#6f7f80" stroke-width="3"/>
  </g>`;
}

function signatureModel(name) {
  if (/北京|西安|京都|洛阳|南京/.test(name)) return pagoda();
  if (/巴黎|东京塔/.test(name)) return tower();
  if (/伦敦/.test(name)) return clockTower();
  if (/悉尼/.test(name)) return opera();
  if (/新德里|阿格拉|斋浦尔|罗马|伊斯坦布尔/.test(name)) return dome();
  if (/迪拜|上海|纽约|东京|硅谷|芝加哥|拉斯维加斯/.test(name)) return skyline(name);
  return null;
}

function station() {
  return `<g>
    <path d="M18 69 H78 M23 74 H73" stroke="#65777b" stroke-width="3"/>
    <path d="M28 62 V37 Q28 22 47 22 Q66 22 66 37 V62 Q66 69 47 69 Q28 69 28 62 Z" fill="#edf0e8" stroke="#73868a" stroke-width="1.5"/>
    <path d="M29 38 Q47 24 65 38 V47 H29 Z" fill="var(--group-color)"/>
    <rect x="34" y="36" width="25" height="12" rx="3" fill="#4f7c91"/>
    <path d="M47 36 V48" stroke="#d9eef2" stroke-width="2"/>
    <circle cx="36" cy="58" r="4" fill="#ffd166"/><circle cx="58" cy="58" r="4" fill="#ffd166"/>
    <circle cx="36" cy="69" r="4" fill="#4b5b60"/><circle cx="58" cy="69" r="4" fill="#4b5b60"/>
  </g>`;
}

function utility(tile) {
  if (/水务|水道/.test(tile.name)) {
    return `<g>
      ${box(27, 48, 43, 20, 8, '#e6f0ec', '#8ea9aa', '#d9e9e2')}
      <path d="M49 8 Q66 31 66 43 Q66 56 49 56 Q32 56 32 43 Q32 31 49 8 Z" fill="#63bfe0" stroke="#e8f8ff" stroke-width="2"/>
      <path d="M41 43 Q42 50 50 50" stroke="rgba(255,255,255,.7)" stroke-width="3" fill="none" stroke-linecap="round"/>
    </g>`;
  }
  return `<g>
    ${box(28, 51, 41, 18, 8, '#e9e5cf', '#9a9f91', '#d9ddc8')}
    <path d="M48 9 L35 42 H47 L42 60 L64 31 H52 L58 9 Z" fill="#ffd447" stroke="#bd8f2c" stroke-width="1.5"/>
    <path d="M25 69 H73" stroke="var(--group-color)" stroke-width="3"/>
  </g>`;
}

function hospital() {
  return `<g>
    ${box(23, 30, 48, 39, 10, '#f7f3e8', '#a8b9ba', '#e8f1eb')}
    ${windows(29, 46, 36, 17, 4, 2, '#75a4b4')}
    <rect x="38" y="10" width="20" height="25" rx="4" fill="#fff" stroke="#d8e3df"/>
    <path d="M45 14 H51 V21 H58 V27 H51 V34 H45 V27 H38 V21 H45 Z" fill="#ef6262"/>
    <rect x="42" y="56" width="12" height="13" fill="#6e939d"/>
  </g>`;
}

function jail(police = false) {
  return `<g>
    ${box(23, 31, 48, 38, 9, police ? '#dce9f2' : '#d5d4cb', '#8d9698', police ? '#6f9fc4' : '#777d7c')}
    <path d="M31 39 H64 V66 H31 Z" fill="#53636a"/>
    ${[0, 1, 2, 3, 4].map((n) => `<path d="M${34 + n * 7} 39 V66" stroke="#d7ddd9" stroke-width="2.5"/>`).join('')}
    <path d="M29 48 H66 M29 59 H66" stroke="#d7ddd9" stroke-width="2"/>
    <path d="M22 31 H72" stroke="${police ? '#5f96c1' : '#6e7371'}" stroke-width="6"/>
    ${police ? '<circle cx="39" cy="24" r="5" fill="#ef6262"/><circle cx="55" cy="24" r="5" fill="#62a5ef"/>' : '<path d="M40 23 H56" stroke="#737b79" stroke-width="7"/>'}
  </g>`;
}

function cardModel(community = false) {
  return `<g>
    <rect x="29" y="23" width="36" height="45" rx="5" fill="#718aa0" transform="rotate(-10 47 45)"/>
    <rect x="32" y="18" width="36" height="45" rx="5" fill="${community ? '#75c49a' : '#f2b85f'}" stroke="#fff2d6" stroke-width="2"/>
    <rect x="37" y="23" width="26" height="35" rx="3" fill="rgba(255,255,255,.2)" stroke="rgba(255,255,255,.5)"/>
    <text x="50" y="49" text-anchor="middle" font-size="28" font-weight="900" fill="#fff">${community ? '▣' : '?'}</text>
    <path d="M25 70 H72" stroke="#758d88" stroke-width="3"/>
  </g>`;
}

function taxModel() {
  return `<g>
    <ellipse cx="46" cy="66" rx="25" ry="8" fill="#b58b36"/>
    <ellipse cx="46" cy="61" rx="25" ry="8" fill="#ffd166" stroke="#d6a43d"/>
    <ellipse cx="46" cy="54" rx="21" ry="7" fill="#f6c453" stroke="#d6a43d"/>
    <ellipse cx="46" cy="47" rx="17" ry="6" fill="#ffdb78" stroke="#d6a43d"/>
    <circle cx="49" cy="28" r="17" fill="#ffd166" stroke="#fff0b0" stroke-width="2"/>
    <text x="49" y="36" text-anchor="middle" font-size="24" font-weight="900" fill="#9c702b">¥</text>
  </g>`;
}

function goModel() {
  return `<g>
    <path d="M17 65 H79" stroke="#f5f0dc" stroke-width="10" stroke-linecap="round"/>
    <path d="M24 65 H72" stroke="#77a0a4" stroke-width="2" stroke-dasharray="5 4"/>
    <path d="M23 43 L50 34 L64 16 Q67 12 70 15 Q72 17 69 21 L56 39 L76 44 Q80 45 78 49 L74 52 L51 48 L39 59 L33 58 L38 46 L24 48 Z" fill="#f4f7f2" stroke="#6d939d" stroke-width="1.3"/>
    <path d="M45 39 L55 42" stroke="var(--group-color)" stroke-width="3"/>
  </g>`;
}

const lotCache = new Map();

export function renderDioramaLot(owned = false, mortgaged = false) {
  const cacheKey = `${owned ? 1 : 0}${mortgaged ? 1 : 0}`;
  const cached = lotCache.get(cacheKey);
  if (cached) return cached;
  const svg = renderLotSvg(owned, mortgaged);
  lotCache.set(cacheKey, svg);
  return svg;
}

function renderLotSvg(owned, mortgaged) {
  return `<svg class="mnp-lot" viewBox="0 0 100 64" aria-hidden="true">
    <ellipse cx="51" cy="51" rx="40" ry="9" fill="rgba(21,55,58,.22)"/>
    <path d="M8 30 L50 10 L92 30 V39 L50 60 L8 39 Z" fill="#829b98"/>
    <path d="M8 30 L50 49 L92 30 L50 10 Z" fill="${mortgaged ? '#a7a9a4' : '#e7e1c9'}" stroke="#f8f3df" stroke-width="1.4"/>
    <path d="M15 30 L50 14 L85 30 L50 46 Z" fill="var(--group-color)" opacity=".88"/>
    <path d="M23 30 L50 18 L77 30 L50 42 Z" fill="${mortgaged ? '#b9b9ae' : '#d6dfb5'}"/>
    ${owned ? '<path d="M79 33 V7" stroke="#6e5642" stroke-width="2.4"/><path d="M80 8 Q89 4 96 9 V20 Q88 15 80 20 Z" fill="var(--owner-color)" stroke="#fff" stroke-width="1.2"/><circle cx="79" cy="34" r="3" fill="var(--owner-color)"/>' : ''}
  </svg>`;
}

function bankModel() {
  return `<g>
    ${box(18, 44, 58, 24, 9, '#f4e7c8', '#a99a7e', '#d5a84e')}
    <path d="M15 44 L47 26 L79 44 Z" fill="#d5a84e" stroke="rgba(83,65,48,.35)"/>
    ${[0, 1, 2, 3, 4].map((n) => `<path d="M${24 + n * 11.5} 47 V66" stroke="#fff7e2" stroke-width="4.5"/>`).join('')}
    <path d="M16 69 H78" stroke="#8f8b7d" stroke-width="4"/>
    <circle cx="47" cy="19" r="10" fill="#ffd166" stroke="#fff0b0" stroke-width="2"/>
    <text x="47" y="25" text-anchor="middle" font-size="17" font-weight="900" fill="#8a652b">$</text>
  </g>`;
}

function stockModel() {
  return `<g>
    ${box(24, 26, 45, 43, 10, '#e4eceb', '#8ca3a7', '#5e8ea0')}
    ${windows(29, 43, 35, 20, 4, 2, '#537e91')}
    <path d="M30 51 L39 43 L47 47 L62 31" stroke="#62d69b" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M55 30 H63 V38" stroke="#62d69b" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M25 25 H70" stroke="var(--group-color)" stroke-width="5"/>
  </g>`;
}

function universityModel() {
  return `<g>
    ${box(30, 42, 44, 26, 8, '#eef0ea', '#9aa7ad', '#7e9cc4')}
    ${box(18, 24, 15, 44, 7, '#f2ead6', '#a79c8c', '#7e9cc4')}
    <circle cx="25.5" cy="34" r="5" fill="#fff7e2" stroke="#6f5f4c" stroke-width="1.4"/>
    <path d="M25.5 31 V34 L27.8 35.4" stroke="#6f5f4c" stroke-width="1.2" fill="none"/>
    <path d="M30 42 L52 31 L74 42 Z" fill="#7e9cc4" stroke="rgba(83,65,48,.3)"/>
    ${windows(36, 48, 32, 14, 3, 1, '#5d7f9b')}
    <path d="M44 26 Q51 21 58 26 V33 Q51 28 44 33 Z M58 26 Q65 21 72 26 V33 Q65 28 58 33 Z" fill="#fbf3df" stroke="#7c6c5b" stroke-width="1"/>
    <path d="M16 69 H78" stroke="#8f8b7d" stroke-width="4"/>
  </g>`;
}

function cityHallModel() {
  return `<g>
    ${box(16, 44, 62, 24, 9, '#f3e6cf', '#a89b88', '#c98c68')}
    <path d="M28 44 Q28 16 47 16 Q66 16 66 44 Z" fill="#c98c68" stroke="rgba(83,65,48,.35)"/>
    <path d="M33 44 Q33 24 47 24 Q61 24 61 44" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>
    <path d="M47 16 V3" stroke="#6c5c4c" stroke-width="2.5"/>
    <path d="M48 4 Q59 0 68 6 V17 Q58 12 48 17 Z" fill="var(--group-color)" stroke="#fff" stroke-width="1"/>
    ${[0, 1, 2, 3, 4].map((n) => `<path d="M${23 + n * 12} 48 V66" stroke="#fff4dc" stroke-width="4.5"/>`).join('')}
    <path d="M14 69 H80" stroke="#8f8b7d" stroke-width="4"/>
  </g>`;
}

function courtModel() {
  return `<g>
    ${box(12, 50, 20, 18, 6, '#e9e3d6', '#9aa0a8', '#8e99a8')}
    ${box(62, 50, 20, 18, 6, '#e9e3d6', '#9aa0a8', '#8e99a8')}
    ${box(28, 38, 38, 30, 9, '#f1ece0', '#a3a9b1', '#8e99a8')}
    <path d="M25 38 L47 22 L69 38 Z" fill="#8e99a8" stroke="rgba(60,66,78,.35)"/>
    ${[0, 1, 2].map((n) => `<path d="M${35 + n * 12} 42 V66" stroke="#fbf7ea" stroke-width="4.5"/>`).join('')}
    <path d="M47 4 V22 M35 8 H59 M39 22 H55" stroke="#6f5b3e" stroke-width="2.2"/>
    <path d="M36 9 L30 18 H42 Z M58 9 L52 18 H64 Z" fill="#ffd166" stroke="#9c7b3f"/>
    <path d="M10 69 H84" stroke="#8f8b7d" stroke-width="4"/>
  </g>`;
}

function constructionModel() {
  return `<g>
    ${box(24, 50, 34, 19, 8, '#eee0c5', '#a89b88', '#d6b25c')}
    <path d="M30 55 V67 M40 55 V67 M50 55 V67" stroke="#6e8390" stroke-width="3"/>
    <path d="M28 63 V12 H34 V63 M24 17 H73 L65 23 H34" stroke="#e0a83f" stroke-width="4" fill="none"/>
    <path d="M30 13 L42 4 L54 17 M65 18 V39" stroke="#b97e2d" stroke-width="2.5" fill="none"/>
    <path d="M60 39 H70 V47 H60 Z" fill="#e8b84e" stroke="#9c762e"/>
  </g>`;
}

function parkModel() {
  return `<g>
    <ellipse cx="47" cy="65" rx="34" ry="12" fill="#8dbc7c"/>
    <ellipse cx="48" cy="62" rx="18" ry="7" fill="#d8d3ac"/>
    <ellipse cx="48" cy="59" rx="12" ry="5" fill="#72c4d4" stroke="#e8f3dc" stroke-width="2"/>
    <path d="M48 57 Q43 44 48 37 Q53 44 48 57" fill="#a5e5ee"/>
    <g transform="translate(4,13) scale(.55)">${tree()}</g>
    <g transform="translate(50,18) scale(.48)">${tree(true)}</g>
    <path d="M26 68 H68" stroke="#f4e7bd" stroke-width="3" stroke-dasharray="5 3"/>
  </g>`;
}

function portModel() {
  return `<g>
    <path d="M12 67 H80" stroke="#6e9ba4" stroke-width="5"/>
    <g transform="translate(8,19) scale(.72)">${ship()}</g>
    <path d="M60 62 V20 M54 25 H76 M72 25 V45" stroke="#d6a34d" stroke-width="4" fill="none"/>
    <path d="M69 45 H76 V52 H69 Z" fill="#e6b457"/>
  </g>`;
}

function customsModel() {
  return `<g>
    ${box(14, 40, 14, 28, 6, '#e8ece2', '#94a59f', '#7f9fa7')}
    ${box(66, 40, 14, 28, 6, '#e8ece2', '#94a59f', '#7f9fa7')}
    <path d="M26 44 Q47 26 68 44 V50 H26 Z" fill="#7f9fa7" stroke="rgba(60,80,84,.35)"/>
    <path d="M28 68 V48 H66 V68" fill="none" stroke="#5d7c80" stroke-width="3"/>
    <path d="M32 62 H62" stroke="#e9c46a" stroke-width="4" stroke-dasharray="6 4"/>
    <path d="M47 18 V31 M40 24 L45 29 L54 18" stroke="#5fa67c" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M12 69 H82" stroke="#8f8b7d" stroke-width="4"/>
  </g>`;
}

function libraryModel() {
  return `<g>
    ${box(12, 46, 70, 22, 8, '#efe6d2', '#a59a8a', '#8a9dbb')}
    <path d="M10 46 L20 34 H76 L84 46 Z" fill="#8a9dbb" stroke="rgba(60,72,96,.35)"/>
    ${[0, 1, 2, 3, 4].map((n) => `<path d="M${19 + n * 13.5} 68 V54 Q${23 + n * 13.5} 48 ${27 + n * 13.5} 54 V68 Z" fill="#6f8fb0" stroke="#fbf3df" stroke-width="1.2"/>`).join('')}
    <path d="M40 34 V22 Q47 15 54 22 V34 Z" fill="#f8efda" stroke="#776b5c" stroke-width="1.3"/>
    <path d="M47 20 V33 M41 25 Q45 23 47 26 M53 26 Q51 23 47 25" stroke="#ad967a" stroke-width="1.1" fill="none"/>
    <path d="M10 69 H84" stroke="#8f8b7d" stroke-width="4"/>
  </g>`;
}

function museumModel() {
  return `<g>
    ${box(16, 40, 62, 24, 9, '#f1e4d2', '#a8927f', '#b48e78')}
    <path d="M13 40 L47 22 L81 40 Z" fill="#b48e78" stroke="rgba(83,65,48,.35)"/>
    ${[0, 1, 2, 3, 4, 5].map((n) => `<path d="M${21 + n * 10.5} 43 V62" stroke="#fbf1e2" stroke-width="4"/>`).join('')}
    <path d="M12 64 H82 M16 67 H78" stroke="#d9c6ad" stroke-width="3"/>
    <path d="M47 2 L58 13 L47 24 L36 13 Z" fill="#a98bd0" stroke="#f4e7ff" stroke-width="1.5"/>
    <path d="M36 13 H58 M47 2 V24" stroke="rgba(255,255,255,.45)"/>
    <path d="M10 70 H84" stroke="#8f8b7d" stroke-width="4"/>
  </g>`;
}

function tvModel() {
  return `<g>
    ${box(26, 38, 42, 31, 9, '#e3e9e6', '#8ea4a5', '#6f92a0')}
    <rect x="31" y="44" width="31" height="16" rx="3" fill="#527d91"/>
    <path d="M36 52 H57" stroke="#b9e3e5" stroke-width="3"/>
    <path d="M47 37 V14 M47 15 L36 5 M47 15 L58 5" stroke="#657d85" stroke-width="2.5"/>
    <circle cx="36" cy="5" r="3" fill="#ffd166"/><circle cx="58" cy="5" r="3" fill="#ef8b8b"/>
    <path d="M61 23 Q76 14 79 28 Q69 32 61 23 Z" fill="#eef1df" stroke="#728b90"/>
    <path d="M68 26 L73 36" stroke="#728b90" stroke-width="2.5"/>
  </g>`;
}

function sportsModel() {
  return `<g>
    <ellipse cx="47" cy="53" rx="37" ry="23" fill="#d5d7c5" stroke="#889b94" stroke-width="3"/>
    <ellipse cx="47" cy="51" rx="29" ry="16" fill="#77af72"/>
    <ellipse cx="47" cy="51" rx="19" ry="10" fill="#94c482" stroke="#f1efd5" stroke-width="1.5"/>
    <path d="M47 36 V66 M18 51 H76" stroke="#f1efd5" stroke-width="1.4"/>
    <ellipse cx="47" cy="51" rx="6" ry="3.5" fill="none" stroke="#f1efd5"/>
    <path d="M15 38 Q47 15 79 38" stroke="var(--group-color)" stroke-width="5" fill="none"/>
  </g>`;
}

function expoModel() {
  return `<g>
    ${box(14, 48, 66, 20, 8, '#e6efe9', '#93a9a4', '#6fa8a0')}
    <path d="M12 48 Q47 14 82 48 Z" fill="#6fa8a0" stroke="rgba(40,84,80,.35)"/>
    <path d="M22 48 Q47 24 72 48" fill="none" stroke="rgba(255,255,255,.4)" stroke-width="1.6"/>
    ${[0, 1, 2, 3, 4, 5].map((n) => `<path d="M${20 + n * 11} 52 V66" stroke="#f4fbf6" stroke-width="4"/>`).join('')}
    <circle cx="47" cy="35" r="8" fill="#77c4c3" stroke="#eaf4dc" stroke-width="1.4"/>
    <path d="M39 35 H55 M47 27 Q42 35 47 43 Q52 35 47 27 M40 30 Q47 34 54 30 M40 40 Q47 36 54 40" stroke="#eaf4dc" stroke-width="1" fill="none"/>
    <path d="M12 69 H82" stroke="#8f8b7d" stroke-width="4"/>
  </g>`;
}

function labModel() {
  return `<g>
    ${box(24, 39, 44, 30, 9, '#e8eddf', '#96a9a0', '#7fa48e')}
    ${windows(30, 51, 32, 13, 4, 1, '#648e91')}
    <path d="M42 11 H54 M45 12 V25 L36 43 Q33 49 40 49 H55 Q62 49 58 43 L51 25 V12" fill="#d9f0df" stroke="#5f8f78" stroke-width="2"/>
    <path d="M40 39 H55 L58 45 Q60 48 55 48 H40 Q35 48 38 44 Z" fill="#7fd5a2"/>
    <circle cx="45" cy="34" r="2" fill="#f3d76c"/><circle cx="51" cy="29" r="1.6" fill="#f3d76c"/>
  </g>`;
}

function charityModel() {
  return `<g>
    ${box(24, 44, 46, 24, 8, '#f6e6e2', '#ab9a96', '#d8949b')}
    <path d="M21 44 L47 28 L73 44 Z" fill="#d8949b" stroke="rgba(96,60,64,.35)"/>
    <path d="M38 68 V54 Q47 47 56 54 V68 Z" fill="#fbe9df" stroke="#a98680" stroke-width="1.2"/>
    <path d="M47 28 V8" stroke="#6c5c4c" stroke-width="2.4"/>
    <path d="M47 20 Q33 10 38 3 Q43 -3 47 4 Q51 -3 56 3 Q61 10 47 20 Z" fill="#ef8fa0" stroke="#fff0e8" stroke-width="1.5"/>
    <path d="M22 69 H74" stroke="#8f8b7d" stroke-width="4"/>
  </g>`;
}

function tradeCenterModel() {
  return `<g>
    ${box(20, 43, 25, 26, 7, '#efe2c9', '#a99b89', '#d39c63')}
    ${box(52, 32, 24, 37, 7, '#e2e9e7', '#8ea3a0', '#75a29a')}
    <path d="M33 30 H62 L55 23 M62 30 L55 37 M61 55 H32 L39 48 M32 55 L39 62" stroke="#ffd166" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`;
}

function taxBureauModel() {
  return `<g>
    ${box(22, 42, 50, 26, 9, '#f0e6d0', '#a6987f', '#a4927c')}
    <path d="M19 42 L47 26 L75 42 Z" fill="#a4927c" stroke="rgba(83,65,48,.35)"/>
    ${[0, 1, 2, 3].map((n) => `<path d="M${29 + n * 12} 46 V66" stroke="#fff4dc" stroke-width="4.5"/>`).join('')}
    <circle cx="47" cy="15" r="11" fill="#f3e4bd" stroke="#a98a54"/>
    <text x="47" y="21" text-anchor="middle" font-size="17" font-weight="900" fill="#856834">¥</text>
    <path d="M20 69 H76" stroke="#8f8b7d" stroke-width="4"/>
  </g>`;
}

function institutionModel(tile) {
  switch (tile.institution) {
    case 'airport': return goModel();
    case 'bank': return bankModel();
    case 'stock': return stockModel();
    case 'university': return universityModel();
    case 'cityhall': return cityHallModel();
    case 'construction': return constructionModel();
    case 'clinic': return hospital();
    case 'court': return courtModel();
    case 'port': return portModel();
    case 'customs': return customsModel();
    case 'library': return libraryModel();
    case 'museum': return museumModel();
    case 'tv': return tvModel();
    case 'sports': return sportsModel();
    case 'expo': return expoModel();
    case 'lab': return labModel();
    case 'charity': return charityModel();
    case 'tradeCenter': return tradeCenterModel();
    case 'taxBureau': return taxBureauModel();
    case 'mint': return taxModel();
    default: return parkModel();
  }
}

// 模型只取决于 类型/房屋数/名称/机构，缓存字符串避免每次渲染重算
const buildingCache = new Map();

export function renderDioramaBuilding(tile) {
  const cacheKey = `${styleId}|${tile.type}|${tile.houses || 0}|${tile.name}|${tile.institution || ''}`;
  const cached = buildingCache.get(cacheKey);
  if (cached) return cached;

  let model;
  if (tile.type === 'street') {
    const level = Math.max(0, Math.min(5, tile.houses || 0));
    model = streetBuilding(level, styleId, tile.name);
  } else if (tile.type === 'station') model = station();
  else if (tile.type === 'institution') model = institutionModel(tile);
  else if (tile.type === 'utility') model = utility(tile);
  else if (tile.type === 'parking') model = hospital();
  else if (tile.type === 'jail') model = jail(false);
  else if (tile.type === 'go-jail') model = jail(true);
  else if (tile.type === 'chance') model = cardModel(false);
  else if (tile.type === 'community') model = cardModel(true);
  else if (tile.type === 'tax') model = taxModel();
  else model = goModel();
  const svg = `<svg class="mnp-building-svg mnp-model-${tile.type}" viewBox="-4 -10 104 94" aria-hidden="true">${model}</svg>`;
  if (buildingCache.size > 800) buildingCache.clear();
  buildingCache.set(cacheKey, svg);
  return svg;
}

function tree(cherry = false, palm = false) {
  if (palm) {
    return `<ellipse cx="40" cy="86" rx="24" ry="6" fill="rgba(30,70,60,.18)"/><path d="M39 82 Q47 51 40 25" stroke="#9b744d" stroke-width="7" fill="none"/><path d="M41 27 Q16 13 7 30 Q25 24 41 32 M41 27 Q65 8 77 24 Q58 22 42 32 M41 29 Q17 34 17 49 Q31 37 43 34 M42 29 Q67 34 66 49 Q55 37 41 34" fill="#5d9f68"/>`;
  }
  const colors = cherry ? ['#efabc0', '#f5c2cf', '#dc8eaa'] : ['#72ad68', '#91c775', '#4f8e62'];
  return `<ellipse cx="40" cy="87" rx="23" ry="6" fill="rgba(30,70,60,.18)"/><path d="M37 52 H44 V83 H37 Z" fill="#92704f"/><circle cx="28" cy="48" r="19" fill="${colors[2]}"/><circle cx="52" cy="47" r="20" fill="${colors[0]}"/><circle cx="40" cy="29" r="22" fill="${colors[1]}"/><circle cx="33" cy="22" r="7" fill="rgba(255,255,255,.22)"/>`;
}

function mountain() {
  return `<ellipse cx="43" cy="82" rx="37" ry="8" fill="rgba(30,70,60,.15)"/><path d="M5 80 L38 17 L53 42 L63 28 L86 80 Z" fill="#829c91"/><path d="M38 17 L25 41 L36 36 L43 43 L50 38 Z M63 28 L54 45 L63 42 L70 47 Z" fill="#f4f3df"/><path d="M5 80 L38 17 L33 80 Z" fill="#a5b59b"/>`;
}

function ship() {
  return `<path d="M12 62 H70 L59 76 H25 Z" fill="#b76750"/><path d="M40 12 V62" stroke="#795e48" stroke-width="3"/><path d="M37 17 L37 52 H12 Z" fill="#fff3d9"/><path d="M44 21 L44 52 H65 Z" fill="#f1d49c"/><path d="M8 81 Q25 75 41 81 T75 81" stroke="rgba(255,255,255,.55)" stroke-width="3" fill="none"/>`;
}

// ---- 地标模型：统一光照（左亮右暗）、统一地面阴影，尺寸约 82×94，地面在 y=84 ----
const lmShadow = (cx = 41, cy = 85, rx = 32, ry = 4.5) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="rgba(30,64,40,.22)"/>`;
const lmPines = (list) => list.map(([x, y, s = 1]) => `<path d="M${x} ${y - 12 * s} L${x + 4.5 * s} ${y} L${x - 4.5 * s} ${y} Z" fill="#2f6b4a"/><path d="M${x} ${y - 12 * s} L${x + 4.5 * s} ${y} L${x + 0.6 * s} ${y} Z" fill="#24543b"/>`).join('');

const LANDMARKS = {
  'great-wall': () => `${lmShadow()}<path d="M4 72 Q20 54 38 62 T78 48 V62 Q60 72 40 68 T4 86 Z" fill="#c9b48f" stroke="#8a7550" stroke-width="1"/><path d="M4 72 Q20 54 38 62 T78 48" fill="none" stroke="#eadfc6" stroke-width="3.4"/><path d="M4 72 Q20 54 38 62 T78 48" fill="none" stroke="#8a7550" stroke-width="3.4" stroke-dasharray="3 3"/><rect x="12" y="46" width="15" height="20" fill="#d6c39c" stroke="#8a7550"/><path d="M11 46 h3 v-3 h3 v3 h3 v-3 h3 v3 h3 v-3 h3 v3 h-18 Z" fill="#b9a47c"/><rect x="57" y="30" width="15" height="20" fill="#d6c39c" stroke="#8a7550"/><path d="M56 30 h3 v-3 h3 v3 h3 v-3 h3 v3 h3 v-3 h3 v3 h-18 Z" fill="#b9a47c"/><path d="M18 52 h4 v6 h-4 Z M63 36 h4 v6 h-4 Z" fill="#5b4636"/>`,
  mogao: () => `${lmShadow()}<path d="M6 86 V42 Q20 32 41 36 Q62 30 76 42 V86 Z" fill="#d9b98a" stroke="#a8875a"/><path d="M6 86 V42 Q20 32 41 36 Q62 30 76 42" fill="none" stroke="#e9d2a8" stroke-width="3"/>${[12, 26, 40].map((x, i) => `<path d="M${x} 86 V${64 - (i % 2) * 8} Q${x + 5} ${55 - (i % 2) * 8} ${x + 10} ${64 - (i % 2) * 8} V86 Z" fill="#6b4f3a"/>`).join('')}<path d="M58 86 V50 h16 v36 Z" fill="#b5533f"/><path d="M55 50 L66 40 L77 50 Z M56 60 L66 52 L76 60 Z M57 70 L66 63 L75 70 Z" fill="#8a3a32"/>`,
  everest: () => `${lmShadow()}<path d="M4 86 L26 46 L34 54 L44 16 L56 42 L64 36 L78 86 Z" fill="#b9bdb0"/><path d="M44 16 L56 42 L64 36 L78 86 L50 86 Z" fill="#8b9184"/><path d="M44 16 L36 36 L41 31 L44 40 L48 31 L53 38 L56 42 Z" fill="#fff"/><path d="M34 54 L28 62 L33 59 L36 64 Z M64 36 L60 44 L64 42 L68 46 Z" fill="#fff" opacity=".9"/><path d="M44 16 V5" stroke="#5b4636" stroke-width="1.2"/><path d="M44 5 l9 3.4 l-9 3.4 Z" fill="#e8483f"/>`,
  'leshan-buddha': () => `${lmShadow()}<path d="M8 86 V32 Q41 18 74 32 V86 Z" fill="#c98f6b" stroke="#9a6a4c"/><path d="M8 86 V32 Q41 18 74 32" fill="none" stroke="#7fae66" stroke-width="5"/><path d="M24 86 V58 Q41 46 58 58 V86 Z" fill="#b5563f"/><circle cx="41" cy="42" r="10.5" fill="#c0684c"/><path d="M30.5 38 Q41 25 51.5 38 Q41 33 30.5 38 Z" fill="#7a3f2e"/><path d="M26 62 Q41 72 56 62" stroke="#8a4634" stroke-width="2" fill="none"/><path d="M20 86 Q41 76 62 86 Z" fill="#a34a36"/>`,
  'flaming-mountain': () => `${lmShadow()}${[[8, 58, 28], [30, 44, 32], [54, 56, 26]].map(([x, top, w]) => `<path d="M${x} 86 L${x + w * 0.28} ${top + 14} L${x + w * 0.5} ${top} L${x + w * 0.72} ${top + 12} L${x + w} 86 Z" fill="#d9623a"/><path d="M${x + w * 0.5} ${top} L${x + w * 0.72} ${top + 12} L${x + w} 86 L${x + w * 0.56} 86 Z" fill="#b04828"/>`).join('')}<path d="M4 86 Q41 74 78 86 Z" fill="#e9b98a"/>`,
  'kanas-lake': () => `${lmShadow()}<path d="M4 86 L18 50 L30 62 L44 38 L60 64 L70 54 L78 86 Z" fill="#6f9a78"/><path d="M44 38 L38 51 L44 47 L50 53 Z" fill="#fff"/><path d="M6 86 Q41 66 76 86 Z" fill="#4fb3c4"/><path d="M14 80 Q41 72 68 80" stroke="#bfeaf0" stroke-width="1.2" fill="none"/>${lmPines([[12, 82, 0.8], [20, 80, 0.7], [64, 81, 0.8], [72, 83, 0.7]])}<path d="M34 79 h14 l-3 3.4 h-8 Z" fill="#8a5a3c"/><path d="M41 79 v-7" stroke="#5b4636"/><path d="M41 72 l7 5 h-7 Z" fill="#f6efdc"/>`,
  changbai: () => `${lmShadow()}<path d="M4 86 L30 36 Q41 28 52 36 L78 86 Z" fill="#9aa58a"/><path d="M52 36 L78 86 L46 86 Z" fill="#7c8870"/><path d="M30 36 Q41 28 52 36 Q41 43 30 36 Z" fill="#5fb0d0"/><path d="M22 52 L30 36 Q41 28 52 36 L60 52 Q52 45 48 52 Q41 43 34 52 Q28 45 22 52 Z" fill="#fff"/><path d="M36 26 q3 -6 0 -10 M44 24 q3 -6 0 -10" stroke="#fff" stroke-width="2.2" fill="none" opacity=".85"/>`,
  hukou: () => `${lmShadow()}<path d="M4 86 V46 L24 42 L30 54 H52 L58 42 L78 46 V86 Z" fill="#c9a26c"/><path d="M30 54 H52 L57 86 H25 Z" fill="#e8c45a"/><path d="M32 58 v26 M38 56 v30 M44 58 v28 M50 56 v30" stroke="#fff3c4" stroke-width="2.6" opacity=".9"/><path d="M22 86 Q41 74 60 86 Z" fill="#fff" opacity=".85"/>`,
  erhai: () => `${lmShadow()}<path d="M4 86 L20 56 L34 66 L48 50 L64 68 L78 60 V86 Z" fill="#8fb39a"/><path d="M4 86 Q41 68 78 86 Z" fill="#5fb4d0"/><path d="M28 79 h18 l-4 4 h-10 Z" fill="#8a5a3c"/><path d="M37 79 v-10" stroke="#5b4636"/><path d="M37 70 l9 7 h-9 Z" fill="#f6efdc"/><path d="M60 72 h11 v-7 h-11 Z" fill="#f6efdc" stroke="#a8433a" stroke-width=".8"/><path d="M57 65 L65.5 58 L74 65 Z" fill="#a8433a"/>`,
  gulangyu: () => `${lmShadow()}<path d="M6 86 Q41 62 76 86 Z" fill="#7fbf86"/><rect x="27" y="58" width="28" height="15" fill="#f4e6cf" stroke="#b39c8a"/><path d="M27 62 h28" stroke="#c74f43" stroke-width="2"/><path d="M31 58 Q41 38 51 58 Z" fill="#c74f43"/><path d="M41 40 v-6" stroke="#d6a84e" stroke-width="1.3"/><path d="M14 84 q1 -12 -1 -18 M14 66 q-7 -3 -9 3 M14 66 q7 -4 10 1" stroke="#3f8f55" stroke-width="2.4" fill="none"/><path d="M68 84 q-1 -12 1 -18 M68 66 q7 -3 9 3 M68 66 q-7 -4 -10 1" stroke="#3f8f55" stroke-width="2.4" fill="none"/>`,
  'grand-canyon': () => `${lmShadow()}<path d="M4 86 V54 H18 V46 H34 V56 H48 V42 H64 V52 H78 V86 Z" fill="#c9683f"/><path d="M4 64 H78 M4 74 H78" stroke="#a04e2c" stroke-width="2.6"/><path d="M4 70 H78 V75 H4 Z" fill="#e09a62" opacity=".85"/><path d="M4 54 H18 V46 H34 M48 42 H64 V52 H78" fill="none" stroke="#e8a878" stroke-width="2"/><path d="M28 86 Q36 72 44 78 T60 86 Z" fill="#5fb0d0"/>`,
  rushmore: () => `${lmShadow()}<path d="M4 86 L16 50 L28 40 L54 38 L68 50 L78 86 Z" fill="#b9b3a2"/><path d="M54 38 L68 50 L78 86 L50 86 Z" fill="#989283"/>${[20, 31, 42, 53].map((x) => `<path d="M${x} 56 q1 -11 6 -11 q5 0 5 11 q-1 8 -5.5 8 q-4.5 0 -5.5 -8 Z" fill="#dcd7c8"/><path d="M${x + 2} 51 h2 M${x + 5} 51 h2 M${x + 2.5} 57 h3.5" stroke="#8a8578" stroke-width=".9"/>`).join('')}<path d="M4 86 L14 72 L24 80 L36 70 L50 82 L64 72 L78 86 Z" fill="#5f8f55"/>`,
  arches: () => `${lmShadow()}<path d="M4 86 V62 H20 V54 H30 V86 Z M56 86 V52 H78 V86 Z" fill="#c9683f"/><path d="M20 86 V62 Q41 22 62 58 V86 H52 V64 Q41 42 30 64 V86 Z" fill="#d97a4a"/><path d="M20 86 V62 Q41 22 62 58" fill="none" stroke="#eaa070" stroke-width="2"/><path d="M4 72 H20 M56 66 H78" stroke="#a04e2c" stroke-width="2"/><path d="M4 86 Q41 80 78 86 Z" fill="#d9a070"/>`,
  'monument-valley': () => `${lmShadow()}<path d="M4 86 H78 V76 H4 Z" fill="#d98a5a"/><path d="M10 76 V52 L14 46 H28 L32 52 V76 Z" fill="#c0562f"/><path d="M22 46 H28 L32 52 V76 H24 Z" fill="#9c4426"/><path d="M43 76 V36 L46 30 L49 36 V76 Z" fill="#c0562f"/><path d="M46 30 L49 36 V76 H46 Z" fill="#9c4426"/><path d="M56 76 V58 L60 54 H74 L78 58 V76 Z" fill="#b8502c"/><path d="M68 54 H74 L78 58 V76 H70 Z" fill="#963f22"/>`,
  yosemite: () => `${lmShadow()}<path d="M8 86 V46 Q10 32 24 30 Q36 28 38 42 L40 86 Z" fill="#c9c6b8"/><path d="M24 30 Q36 28 38 42 L40 86 H30 V46 Z" fill="#a8a596"/><path d="M40 86 L52 52 L60 64 L68 48 L78 86 Z" fill="#9fb39a"/>${lmPines([[10, 86, 1], [18, 86, 0.8], [62, 86, 0.9], [72, 86, 1]])}<path d="M44 86 Q54 78 64 86 Z" fill="#7fb6d6"/>`,
  yellowstone: () => `${lmShadow()}<path d="M4 86 Q41 68 78 86 Z" fill="#d9cfa0"/><ellipse cx="41" cy="78" rx="17" ry="5" fill="#7fc3dc"/><path d="M41 78 Q35 58 41 46 Q47 58 41 78 Z" fill="#fff"/><path d="M41 46 Q31 32 37 20 Q44 10 51 20 Q57 32 41 46 Z" fill="#fff" opacity=".88"/>${lmPines([[10, 86, 0.9], [18, 86, 0.7], [66, 86, 0.8], [74, 86, 1]])}`,
  niagara: () => `${lmShadow()}<path d="M4 86 V48 H30 V86 Z M52 86 V48 H78 V86 Z" fill="#8fae7c"/><path d="M30 48 H52 V86 H30 Z" fill="#6fb8d8"/><path d="M33 50 v34 M38 50 v34 M43 50 v34 M48 50 v34" stroke="#eaf8ff" stroke-width="2.6" opacity=".92"/><path d="M22 86 Q41 70 60 86 Z" fill="#fff" opacity=".88"/><path d="M30 48 Q41 42 52 48" stroke="#bfe6f4" stroke-width="3" fill="none"/>`,
  'space-needle': () => `${lmShadow(41, 86, 16, 3)}<path d="M36 86 L41 42 L46 86 Z" fill="#c9d0d3"/><path d="M41 42 V30" stroke="#d9dee0" stroke-width="4"/><ellipse cx="41" cy="28" rx="21" ry="6.4" fill="#e9eef0" stroke="#8fa3a8"/><path d="M22 28 Q41 15 60 28 Z" fill="#b5533f"/><path d="M41 21 V5" stroke="#8fa3a8" stroke-width="1.4"/>`,
  volcano: () => `${lmShadow()}<path d="M4 86 L30 42 Q41 36 52 42 L78 86 Z" fill="#6f6a5e"/><path d="M52 42 L78 86 L48 86 Z" fill="#565247"/><path d="M32 42 Q41 48 50 42 Q46 36 41 38 Q36 36 32 42 Z" fill="#f2683a"/><path d="M36 46 Q40 62 34 72 M46 46 Q44 58 50 68" stroke="#f2683a" stroke-width="2" fill="none"/><path d="M41 36 Q30 24 36 14 Q44 6 52 16 Q58 26 41 36 Z" fill="#d9d4cc" opacity=".88"/><path d="M4 86 Q41 78 78 86 Z" fill="#4f9a5e"/>`,
  fuji: () => `${lmShadow()}<path d="M4 86 L32 38 Q41 34 50 38 L78 86 Z" fill="#6f8fb0"/><path d="M50 38 L78 86 L46 86 Z" fill="#587a9c"/><path d="M32 38 Q41 34 50 38 L58 52 L52 48 L47 56 L41 48 L35 56 L29 48 L24 52 Z" fill="#fff"/><path d="M4 86 Q41 76 78 86 Z" fill="#7fb6d6"/><path d="M62 86 V72 h11 v14 Z" fill="#c74f43"/><path d="M59 72 L67.5 66 L76 72 Z M60 78 L67.5 73 L75 78 Z" fill="#8a3a32"/>`,
  torii: () => `${lmShadow(41, 86, 30, 4)}<path d="M4 86 Q41 74 78 86 Z" fill="#5fb4d0"/><path d="M22 80 V38 M60 80 V38" stroke="#d9432f" stroke-width="6.4"/><path d="M12 36 Q41 28 70 36 L68 42 Q41 35 14 42 Z" fill="#d9432f"/><path d="M10 32 Q41 22 72 32 L70 37 Q41 28 12 37 Z" fill="#2f3a42"/><path d="M24 50 H58" stroke="#d9432f" stroke-width="4.4"/><path d="M18 82 q4 -4 8 0 M54 82 q4 -4 8 0" stroke="#eaf8ff" stroke-width="1.6" fill="none"/>`,
  'snow-wall': () => `${lmShadow()}<path d="M4 86 V32 L30 26 V86 Z M78 86 V32 L52 26 V86 Z" fill="#f4f8fb"/><path d="M30 26 H52 V86 H30 Z" fill="#b9c6cf"/><path d="M30 86 V26 M52 86 V26" stroke="#dfe9ef" stroke-width="2"/><rect x="33" y="64" width="16" height="11" rx="2.2" fill="#e8483f"/><rect x="35" y="66" width="12" height="4.4" fill="#bfe6f4"/><circle cx="36.5" cy="77" r="2.2" fill="#2f3a42"/><circle cx="45.5" cy="77" r="2.2" fill="#2f3a42"/><path d="M4 32 L30 26 M78 32 L52 26" stroke="#9fb4c0" stroke-width="2"/>`,
  'tottori-dunes': () => `${lmShadow()}<path d="M4 86 Q20 52 41 64 Q60 46 78 86 Z" fill="#e9d6a2"/><path d="M41 64 Q60 46 78 86 H50 Z" fill="#cfb878"/><path d="M10 78 q8 -6 16 0 M22 72 q8 -6 16 0 M50 74 q8 -6 16 0 M56 66 q6 -4 12 0" stroke="#b89f62" stroke-width="1.3" fill="none"/><circle cx="64" cy="34" r="7.5" fill="#ffd166"/>`,
  aso: () => `${lmShadow()}<path d="M4 86 L22 54 Q41 42 60 54 L78 86 Z" fill="#7fae66"/><path d="M60 54 L78 86 H50 Z" fill="#6a9856"/><path d="M28 54 Q41 64 54 54 Q41 46 28 54 Z" fill="#8a8f84"/><path d="M36 50 q2 -8 0 -14 M44 48 q2 -8 0 -14" stroke="#fff" stroke-width="2.6" fill="none" opacity=".88"/><path d="M4 86 Q41 74 78 86 Z" fill="#a9cf86"/>`,
  matsushima: () => `${lmShadow(41, 86, 34, 4)}<path d="M4 86 Q41 72 78 86 Z" fill="#5fb4d0"/><path d="M8 82 Q15 62 24 82 Z" fill="#c9b48f"/><path d="M16 66 q-7 -4 -9 3 M16 66 q7 -6 11 0" stroke="#3f7f4f" stroke-width="2.6" fill="none"/><path d="M32 82 Q41 54 52 82 Z" fill="#b9a27c"/><path d="M41 60 q-9 -6 -13 3 M41 60 q9 -6 13 3" stroke="#3f7f4f" stroke-width="2.8" fill="none"/><path d="M58 82 Q65 68 73 82 Z" fill="#c9b48f"/><path d="M65 71 q-6 -4 -8 3 M65 71 q6 -4 9 1" stroke="#3f7f4f" stroke-width="2.4" fill="none"/><path d="M6 84 q7 -3 14 0 M54 85 q7 -3 14 0" stroke="#eaf8ff" stroke-width="1.3" fill="none"/>`,
  himeji: () => `${lmShadow()}<path d="M8 86 Q41 72 74 86 Z" fill="#b9c6a0"/><path d="M22 82 V64 H58 V82 Z" fill="#f4f1ea" stroke="#b9b3a6"/><path d="M17 64 L40 56 L63 64 Z" fill="#5d6e75"/><path d="M28 58 V44 H52 V58 Z" fill="#f4f1ea" stroke="#b9b3a6"/><path d="M23 44 L40 36 L57 44 Z" fill="#5d6e75"/><path d="M33 38 V26 H47 V38 Z" fill="#f4f1ea" stroke="#b9b3a6"/><path d="M28 26 L40 16 L52 26 Z" fill="#5d6e75"/><path d="M36 82 v-9 h8 v9 Z" fill="#6f5b50"/><path d="M31 58 v-6 h4 v6 Z M45 58 v-6 h4 v6 Z M37 38 v-5 h3 v5 Z" fill="#6f7f80"/>`,
  'kamakura-buddha': () => `${lmShadow()}<path d="M8 86 Q41 74 74 86 Z" fill="#9fb39a"/><path d="M22 86 V64 Q41 52 60 64 V86 Z" fill="#6f8f7a"/><circle cx="41" cy="44" r="11.5" fill="#7fa08a"/><path d="M30 40 Q41 26 52 40 Q41 34 30 40 Z" fill="#4f6f5c"/><circle cx="41" cy="29" r="3.6" fill="#4f6f5c"/><path d="M24 66 Q41 78 58 66" stroke="#4f6f5c" stroke-width="2" fill="none"/><path d="M34 46 h3.4 M44.6 46 h3.4" stroke="#2f3a42" stroke-width="1.5"/><path d="M16 86 V68 M66 86 V68" stroke="#8a6a4a" stroke-width="2.6"/>`,
  shuri: () => `${lmShadow()}<path d="M10 86 V58 H72 V86 Z" fill="#c74f43" stroke="#8a3a32"/><path d="M5 58 L41 45 L77 58 Z" fill="#8a3a32"/><path d="M14 52 L41 41 L68 52 Z" fill="#b5533f"/><path d="M32 86 V68 Q41 60 50 68 V86 Z" fill="#5b2f28"/><path d="M19 64 h7 v7 h-7 Z M56 64 h7 v7 h-7 Z" fill="#f4e6cf"/><path d="M10 86 Q41 80 72 86 Z" fill="#d9cfa0"/>`,
  'taj-mahal': () => `${lmShadow()}<path d="M4 86 H78 V78 H4 Z" fill="#e9e4d6"/><rect x="22" y="52" width="38" height="26" fill="#fbfaf4" stroke="#cfcabb"/><path d="M22 52 Q41 20 60 52 Z" fill="#fbfaf4" stroke="#cfcabb"/><path d="M41 22 V12" stroke="#d6a84e" stroke-width="1.5"/><path d="M34 78 V64 Q41 56 48 64 V78 Z" fill="#b9b3a6"/><path d="M26 78 V66 Q29 62 32 66 V78 Z M50 78 V66 Q53 62 56 66 V78 Z" fill="#cfcabb"/><path d="M9 78 V36 L12.5 29 L16 36 V78 Z M66 78 V36 L69.5 29 L73 36 V78 Z" fill="#fbfaf4" stroke="#cfcabb"/><path d="M4 86 H78 V82 H4 Z" fill="#7fc3dc"/>`,
  charminar: () => `${lmShadow()}<path d="M16 86 V50 H66 V86 Z" fill="#e6d2a8" stroke="#b39c6c"/><path d="M32 86 V64 Q41 52 50 64 V86 Z" fill="#8a7550"/><path d="M16 50 V18 L20 9 L24 18 V50 Z M58 50 V18 L62 9 L66 18 V50 Z" fill="#e6d2a8" stroke="#b39c6c"/><circle cx="20" cy="8" r="2.2" fill="#d6a84e"/><circle cx="62" cy="8" r="2.2" fill="#d6a84e"/><path d="M16 50 Q41 40 66 50" fill="none" stroke="#b39c6c" stroke-width="2.2"/>`,
  hampi: () => `${lmShadow()}<path d="M4 86 Q41 72 78 86 Z" fill="#c9b48f"/><path d="M18 80 h38 v-11 h-38 Z" fill="#b9a27c" stroke="#8a7550"/><path d="M23 69 V53 h28 v16 Z" fill="#c9b48f" stroke="#8a7550"/><path d="M20 53 L37 42 L54 53 Z" fill="#a89068"/><circle cx="27" cy="82" r="7.4" fill="none" stroke="#8a7550" stroke-width="2.6"/><circle cx="47" cy="82" r="7.4" fill="none" stroke="#8a7550" stroke-width="2.6"/><path d="M60 86 Q64 66 73 70 Q81 74 77 86 Z" fill="#b9a27c"/>`,
  konark: () => `${lmShadow()}<path d="M8 86 V62 H74 V86 Z" fill="#c9a878" stroke="#9a7f55"/><path d="M13 62 L41 34 L69 62 Z" fill="#b8976a"/><path d="M27 62 L41 44 L55 62 Z" fill="#a8875c"/><circle cx="41" cy="74" r="10.5" fill="none" stroke="#8a6f48" stroke-width="2.8"/><path d="M41 63.5 v21 M30.5 74 h21 M33.6 66.6 l14.8 14.8 M48.4 66.6 l-14.8 14.8" stroke="#8a6f48" stroke-width="1.5"/><path d="M8 86 H74 V82 H8 Z" fill="#a89068"/>`,
  ajanta: () => `${lmShadow()}<path d="M4 86 V46 Q41 24 78 46 V86 Z" fill="#b9976a"/><path d="M4 46 Q41 24 78 46" fill="none" stroke="#8fb36a" stroke-width="5.4"/>${[12, 26, 40, 54].map((x, i) => `<path d="M${x} 86 V${66 - (i % 2) * 6} Q${x + 5} ${57 - (i % 2) * 6} ${x + 10} ${66 - (i % 2) * 6} V86 Z" fill="#5b4636"/>`).join('')}<path d="M68 86 V60 Q72 55 76 60 V86 Z" fill="#5b4636"/>`,
  'golden-temple': () => `${lmShadow(41, 86, 36, 4)}<path d="M4 86 H78 V74 H4 Z" fill="#5fb4d0"/><path d="M18 74 V54 H64 V74 Z" fill="#f4d77a" stroke="#c9a23a"/><path d="M18 54 L41 42 L64 54 Z" fill="#e8c14a"/><path d="M32 54 Q41 30 50 54 Z" fill="#f4d77a" stroke="#c9a23a"/><path d="M41 32 V24" stroke="#c9a23a" stroke-width="1.5"/><path d="M22 54 Q25 46 28 54 Z M54 54 Q57 46 60 54 Z" fill="#f4d77a" stroke="#c9a23a"/><path d="M8 86 L14 77 L20 86 Z M62 86 L68 77 L74 86 Z" fill="#f4d77a"/><path d="M10 80 q6 -3 12 0 M56 82 q6 -3 12 0" stroke="#eaf8ff" stroke-width="1.3" fill="none"/>`,
  sanchi: () => `${lmShadow()}<path d="M4 86 Q41 74 78 86 Z" fill="#c9b48f"/><path d="M16 80 Q16 46 41 46 Q66 46 66 80 Z" fill="#d9c39c" stroke="#a89068"/><path d="M36 46 V34 M31 38 H51 M34 42 H48" stroke="#a89068" stroke-width="2.6"/><path d="M12 80 H70 V86 H12 Z" fill="#b9a27c"/><path d="M68 86 V60 h9 v26 Z" fill="#c9b48f"/><path d="M66 60 h13 M67 66 h11 M67 72 h11" stroke="#8a7550" stroke-width="1.5"/>`,
  backwaters: () => `${lmShadow(41, 86, 34, 4)}<path d="M4 86 Q41 72 78 86 Z" fill="#4fa9b8"/><path d="M20 78 h40 q6 0 6 4 h-52 q0 -4 6 -4 Z" fill="#8a5a3c"/><path d="M24 78 V66 Q39 56 54 66 V78 Z" fill="#e9d9a8" stroke="#a89068"/><path d="M21 66 Q39 54 57 66 Z" fill="#b9976a"/><path d="M8 86 Q10 68 8 58 M8 58 q-10 -4 -12 4 M8 58 q10 -6 14 2 M8 58 q-6 4 -8 10 M8 58 q8 2 10 8" stroke="#3f8f55" stroke-width="2.6" fill="none"/><path d="M74 86 Q72 68 74 58 M74 58 q10 -4 12 4 M74 58 q-10 -6 -14 2 M74 58 q6 4 8 10 M74 58 q-8 2 -10 8" stroke="#3f8f55" stroke-width="2.6" fill="none"/><path d="M10 82 q8 -3 16 0 M50 84 q8 -3 16 0" stroke="#eaf8ff" stroke-width="1.3" fill="none"/>`,
  eiffel: () => `${lmShadow(41, 86, 26, 3.4)}<path d="M41 8 V30" stroke="#8a6a4a" stroke-width="2"/><path d="M30 86 Q38 62 39 30 H43 Q44 62 52 86" fill="none" stroke="#8a6a4a" stroke-width="3.6"/><path d="M24 86 Q36 64 39 46 M58 86 Q46 64 43 46" fill="none" stroke="#8a6a4a" stroke-width="2.8"/><path d="M33 68 H49 M36 54 H46 M27 80 H55" stroke="#8a6a4a" stroke-width="2.6"/><path d="M31 86 Q41 74 51 86" fill="none" stroke="#8a6a4a" stroke-width="2.8"/><path d="M4 86 H78" stroke="#b9a27c" stroke-width="3"/>`,
  colosseum: () => `${lmShadow()}<path d="M8 86 V46 Q41 36 74 46 V86 Z" fill="#d9c39c" stroke="#a89068"/><path d="M8 46 Q41 36 74 46 V54 Q41 44 8 54 Z" fill="#c9b48f"/>${[0, 1, 2].flatMap((r) => [0, 1, 2, 3, 4].map((c) => `<path d="M${13 + c * 10} ${82 - r * 12} v-7 q3 -4 6 0 v7 Z" fill="#7a6548"/>`)).join('')}<path d="M58 86 V44 L74 46 V86 Z" fill="#bfa880"/>`,
  'big-ben': () => `${lmShadow(41, 86, 24, 3.4)}<path d="M30 86 V32 H52 V86 Z" fill="#d9c39c" stroke="#a89068"/><path d="M30 32 L41 12 L52 32 Z" fill="#6f7f80"/><path d="M41 12 V5" stroke="#6f7f80" stroke-width="1.5"/><circle cx="41" cy="42" r="7.4" fill="#fff8e0" stroke="#8a7550" stroke-width="1.5"/><path d="M41 38 V42 L44 44" stroke="#5b4636" stroke-width="1.3" fill="none"/><path d="M34 56 h3 v8 h-3 Z M45 56 h3 v8 h-3 Z M34 70 h3 v8 h-3 Z M45 70 h3 v8 h-3 Z" fill="#7a8f9a"/><path d="M17 86 V66 H30 V86 Z M52 86 V66 H65 V86 Z" fill="#c9b48f" stroke="#a89068"/>`,
  parthenon: () => `${lmShadow()}<path d="M4 86 L14 66 H68 L78 86 Z" fill="#c9b48f"/><path d="M14 66 H68 V72 H14 Z" fill="#e9e2d0"/>${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<path d="M${17.4 + i * 6.6} 72 V46" stroke="#f4efe2" stroke-width="3.8"/>`).join('')}<path d="M12 46 H70 V42 H12 Z" fill="#e9e2d0"/><path d="M12 42 L41 29 L70 42 Z" fill="#e9e2d0" stroke="#b9b3a6"/><path d="M4 86 Q41 78 78 86 Z" fill="#8fb36a"/>`,
  neuschwanstein: () => `${lmShadow()}<path d="M6 86 Q41 62 76 86 Z" fill="#6f9a5e"/><path d="M22 74 V48 H58 V74 Z" fill="#f4f1ea" stroke="#b9b3a6"/><path d="M22 48 V32 L27 21 L32 32 V48 Z M48 48 V28 L53 17 L58 28 V48 Z" fill="#f4f1ea" stroke="#b9b3a6"/><path d="M22 32 L27 21 L32 32 Z M48 28 L53 17 L58 28 Z" fill="#5d7fa8"/><path d="M34 48 V38 L38 31 L42 38 V48 Z" fill="#f4f1ea" stroke="#b9b3a6"/><path d="M34 38 L38 31 L42 38 Z" fill="#5d7fa8"/><path d="M28 74 v-9 h4 v9 Z M40 74 v-9 h4 v9 Z M52 74 v-9 h4 v9 Z" fill="#6f7f80"/>`,
  stonehenge: () => `${lmShadow()}<path d="M4 86 Q41 74 78 86 Z" fill="#a9cf86"/>${[[14, 22], [34, 22], [54, 22]].map(([x, w]) => `<path d="M${x} 82 V56 h5.4 v26 Z M${x + w - 5.4} 82 V56 h5.4 v26 Z" fill="#b9b3a6"/><path d="M${x - 2} 56 h${w + 4} v-5.4 h-${w + 4} Z" fill="#a39d90"/>`).join('')}<path d="M5 82 h5.4 v-15 h-5.4 Z M72 82 h5.4 v-15 h-5.4 Z" fill="#b9b3a6"/>`,
  santorini: () => `${lmShadow()}<path d="M4 86 V58 Q20 46 40 52 Q60 42 78 54 V86 Z" fill="#c9b48f"/><path d="M4 86 H78 V76 Q41 68 4 76 Z" fill="#3f8fc4"/>${[10, 30, 50].map((x, i) => `<path d="M${x} ${64 - (i % 2) * 4} h16 v-11 h-16 Z" fill="#fff"/><path d="M${x} ${53 - (i % 2) * 4} Q${x + 8} ${42 - (i % 2) * 4} ${x + 16} ${53 - (i % 2) * 4} Z" fill="#2f6fb0"/><path d="M${x + 6} ${64 - (i % 2) * 4} v-6 h4 v6 Z" fill="#6f8fb0"/>`).join('')}`,
  hallstatt: () => `${lmShadow()}<path d="M4 86 L20 46 L32 62 L46 32 L62 64 L70 52 L78 86 Z" fill="#7f9aa8"/><path d="M46 32 L40 44 L46 40 L52 46 Z" fill="#fff"/><path d="M4 86 H78 V76 H4 Z" fill="#5fb4d0"/>${[8, 20, 32, 44].map((x, i) => `<path d="M${x} 76 V${64 - (i % 2) * 4} h11 v${12 + (i % 2) * 4} Z" fill="#f4e6cf"/><path d="M${x - 1} ${64 - (i % 2) * 4} L${x + 5.5} ${56 - (i % 2) * 4} L${x + 12} ${64 - (i % 2) * 4} Z" fill="#8a5a3c"/>`).join('')}<path d="M60 76 V54 h4.4 v22 Z" fill="#f4f1ea"/><path d="M59 54 L62.2 43 L65.4 54 Z" fill="#5d6e75"/>`,
  alhambra: () => `${lmShadow()}<path d="M6 86 V52 H76 V86 Z" fill="#c9744f" stroke="#9a5236"/><path d="M6 52 V38 h13 v14 Z M63 52 V38 h13 v14 Z" fill="#c9744f" stroke="#9a5236"/><path d="M5 38 h15 v-3.4 h-15 Z M62 38 h15 v-3.4 h-15 Z" fill="#a85f3e"/><path d="M31 52 Q41 30 51 52 Z" fill="#b5533f"/><path d="M41 32 V25" stroke="#d6a84e" stroke-width="1.3"/>${[13, 30, 47, 64].map((x) => `<path d="M${x} 86 V70 Q${x + 4} 62 ${x + 8} 70 V86 Z" fill="#7a3f2a"/>`).join('')}<path d="M4 86 Q41 78 78 86 Z" fill="#8fb36a"/>`,
  'mont-saint-michel': () => `${lmShadow(41, 86, 34, 4)}<path d="M4 86 Q41 78 78 86 Z" fill="#7fb6d6"/><path d="M14 84 Q20 52 41 46 Q62 52 68 84 Z" fill="#8a9a7c"/><path d="M26 72 V56 H56 V72 Z" fill="#e9dcc0" stroke="#a89068"/><path d="M34 56 V42 H48 V56 Z" fill="#e9dcc0" stroke="#a89068"/><path d="M39 42 V16 L41 9 L43 16 V42 Z" fill="#e9dcc0" stroke="#a89068"/><path d="M41 9 V3" stroke="#d6a84e" stroke-width="1.3"/><path d="M24 56 L41 48 L58 56 Z" fill="#7a8fa0"/>`,
  pyramids: () => `${lmShadow()}<path d="M4 86 H78 V78 H4 Z" fill="#e6cf9a"/><path d="M8 78 L30 40 L52 78 Z" fill="#e0bd78"/><path d="M30 40 L52 78 H36 Z" fill="#c49a52"/><path d="M38 78 L56 50 L74 78 Z" fill="#d9b46e"/><path d="M56 50 L74 78 H60 Z" fill="#b98f48"/><path d="M1 78 L11 60 L21 78 Z" fill="#d9b46e"/><path d="M4 86 Q41 80 78 86 Z" fill="#d9c08a"/>`,
  'machu-picchu': () => `${lmShadow()}<path d="M4 86 L18 54 L30 42 L44 26 L58 46 L70 40 L78 86 Z" fill="#6f9a5e"/><path d="M44 26 L40 36 L44 32 L48 38 L54 46 Z" fill="#8fae7c"/><path d="M14 78 H68 M18 70 H64 M22 62 H60" stroke="#a9cf86" stroke-width="3.2"/>${[26, 36, 46].map((x) => `<path d="M${x} 68 V60 h8 v8 Z" fill="#d9d2c0"/><path d="M${x + 1.5} 60 L${x + 4} 55.5 L${x + 6.5} 60 Z" fill="#b9a27c"/>`).join('')}<path d="M4 86 Q41 78 78 86 Z" fill="#4f8f55"/>`,
  moai: () => `${lmShadow()}<path d="M4 86 Q41 68 78 86 Z" fill="#8fb36a"/>${[[13, 30], [33, 22], [53, 32]].map(([x, top]) => `<path d="M${x} 82 V${top + 22} Q${x} ${top} ${x + 6.5} ${top} Q${x + 13} ${top} ${x + 13} ${top + 22} V82 Z" fill="#9a958a"/><path d="M${x + 6.5} ${top} Q${x + 13} ${top} ${x + 13} ${top + 22} V82 h-5.4 Z" fill="#7d786e"/><path d="M${x + 2.4} ${top + 10} h8.4 M${x + 3.4} ${top + 18} h6.4" stroke="#5d5a52" stroke-width="1.5"/>`).join('')}`,
  uluru: () => `${lmShadow()}<path d="M4 86 H78 V78 H4 Z" fill="#d98a5a"/><path d="M8 78 Q10 46 28 42 Q44 38 58 42 Q72 46 74 78 Z" fill="#c9552f"/><path d="M8 78 Q10 46 28 42 Q24 60 30 78 Z" fill="#a8431f"/><path d="M22 54 q4 6 2 14 M40 48 q4 8 2 18 M58 52 q4 8 2 16" stroke="#8a3418" stroke-width="1.7" fill="none"/><path d="M4 86 Q41 80 78 86 Z" fill="#e0a070"/>`,
  kilimanjaro: () => `${lmShadow()}<path d="M4 86 L26 46 Q41 36 56 46 L78 86 Z" fill="#8a9a8c"/><path d="M56 46 L78 86 H50 Z" fill="#6f8072"/><path d="M26 46 Q41 36 56 46 L60 52 L54 49 L48 55 L41 48 L34 55 L28 49 L22 52 Z" fill="#fff"/><path d="M4 86 Q41 74 78 86 Z" fill="#d9c08a"/><path d="M14 84 V72" stroke="#5b4636" stroke-width="2"/><ellipse cx="14" cy="70" rx="10.5" ry="3.6" fill="#5f8f4f"/>`,
  'victoria-falls': () => `${lmShadow()}<path d="M4 86 V50 H78 V86 Z" fill="#8fae7c"/><path d="M4 50 H78 V58 H4 Z" fill="#5fb4d0"/>${[8, 16, 24, 32, 40, 48, 56, 64, 72].map((x) => `<path d="M${x} 58 V86" stroke="#eaf8ff" stroke-width="5.2" opacity=".92"/>`).join('')}<path d="M4 86 Q41 74 78 86 Z" fill="#fff" opacity=".82"/><path d="M20 46 Q41 22 62 46" fill="none" stroke="#e8483f" stroke-width="2.2"/><path d="M23 46 Q41 26 59 46" fill="none" stroke="#ffd166" stroke-width="2.2"/><path d="M26 46 Q41 30 56 46" fill="none" stroke="#62d69b" stroke-width="2.2"/>`,
  petra: () => `${lmShadow()}<path d="M4 86 V32 Q41 20 78 32 V86 Z" fill="#c97a5a"/><path d="M24 86 V52 H58 V86 Z" fill="#e0a080"/><path d="M21 52 L41 37 L61 52 Z" fill="#d08a68"/><path d="M35 52 V44 Q41 38 47 44 V52 Z" fill="#e9b79a"/><path d="M37 86 V68 Q41 62 45 68 V86 Z" fill="#7a3f2a"/><path d="M27 86 V62 h4 v24 Z M51 86 V62 h4 v24 Z" fill="#c98a6a"/><path d="M4 86 Q41 80 78 86 Z" fill="#d9a070"/>`,
  angkor: () => `${lmShadow(41, 86, 36, 4)}<path d="M4 86 H78 V78 H4 Z" fill="#5fb4d0"/><path d="M12 78 V64 H70 V78 Z" fill="#b9a27c"/>${[[16, 46], [28, 37], [41, 26], [54, 37], [66, 46]].map(([x, top]) => `<path d="M${x - 5.4} 64 V${top + 8} Q${x} ${top - 4} ${x + 5.4} ${top + 8} V64 Z" fill="#a89068"/><path d="M${x} ${top} V${top - 5}" stroke="#8a7550" stroke-width="1.3"/>`).join('')}<path d="M36 78 V68 Q41 62 46 68 V78 Z" fill="#6b5a40"/>`,
  borobudur: () => `${lmShadow()}<path d="M4 86 Q41 74 78 86 Z" fill="#8fb36a"/>${[0, 1, 2, 3].map((i) => `<path d="M${10 + i * 6} ${80 - i * 9} H${72 - i * 6} V${71 - i * 9} H${10 + i * 6} Z" fill="${i % 2 ? '#a89068' : '#b9a27c'}"/>`).join('')}<path d="M36 44 V32 Q41 30 41 44 Z M41 44 V30 Q47 32 47 44 Z" fill="#8a7550"/><path d="M41 30 V23" stroke="#8a7550" stroke-width="1.5"/>`,
  nazca: () => `${lmShadow()}<path d="M4 86 V52 Q41 42 78 52 V86 Z" fill="#d9b98a"/><path d="M14 72 q6 -14 14 -6 q6 6 12 -4 q4 -6 8 0 M30 60 l-10 -8 M52 58 l12 -6 M50 74 q8 -4 16 0" stroke="#f4e6c8" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M4 86 Q41 78 78 86 Z" fill="#c9a26c"/>`,
  aurora: () => `${lmShadow()}<path d="M4 86 Q41 70 78 86 Z" fill="#e9f2f6"/><path d="M8 62 Q20 22 30 46 Q40 12 50 42 Q60 18 72 48 V62 H8 Z" fill="#62d69b" opacity=".55"/><path d="M14 62 Q24 36 32 52 Q42 28 50 50 Q60 32 68 52 V62 H14 Z" fill="#a5f0c8" opacity=".75"/><path d="M30 86 V74 h15 v12 Z" fill="#8a5a3c"/><path d="M27 74 L37.5 65 L48 74 Z" fill="#f4f1ea"/><path d="M35 86 v-7 h5 v7 Z" fill="#ffd166"/>${lmPines([[12, 86, 0.9], [66, 86, 1], [74, 86, 0.8]])}`,
  sahara: () => `${lmShadow()}<path d="M4 86 Q18 48 34 62 Q50 38 66 60 Q74 52 78 86 Z" fill="#e9c98a"/><path d="M34 62 Q50 38 66 60 Q74 52 78 86 H44 Z" fill="#d4aa62"/><path d="M10 82 q8 -6 16 0 M50 78 q8 -6 16 0" stroke="#b98f48" stroke-width="1.3" fill="none"/>${[18, 31, 44].map((x) => `<path d="M${x} 82 v-7 q-2 -4 2 -4 q2 -4 5 0 q3 -2 4 2 q1 4 -2 4 v5 M${x + 7} 73 v-5" stroke="#7a5a3c" stroke-width="2" fill="none"/>`).join('')}<circle cx="64" cy="26" r="7.5" fill="#ffd166"/>`,
  amazon: () => `${lmShadow()}<path d="M4 86 V62 Q12 50 22 58 Q30 46 42 56 Q52 44 62 56 Q72 48 78 60 V86 Z" fill="#2f7f4a"/><path d="M4 86 V72 Q14 62 24 70 Q34 60 46 70 Q56 62 66 70 Q74 64 78 72 V86 Z" fill="#3f9a5a"/><path d="M28 86 Q36 72 44 76 Q52 80 60 86 Z" fill="#5fb4d0"/><path d="M36 82 h13 l-3 3.4 h-7 Z" fill="#8a5a3c"/><circle cx="14" cy="60" r="5" fill="#5fb56a" opacity=".8"/><circle cx="38" cy="54" r="5" fill="#5fb56a" opacity=".8"/><circle cx="60" cy="54" r="5" fill="#5fb56a" opacity=".8"/>`,
  liberty: () => `${lmShadow(41, 86, 20, 3.4)}<path d="M28 86 V62 H54 V86 Z" fill="#c9b48f" stroke="#a89068"/><path d="M24 62 H58 V56 H24 Z" fill="#b9a27c"/><path d="M33 56 V38 Q41 32 49 38 V56 Z" fill="#7fb8a0"/><circle cx="41" cy="30" r="6.4" fill="#8fc7ae"/><path d="M34 28 L41 17 L48 28 M36 24 L41 19.5 L46 24" stroke="#7fb8a0" stroke-width="2.2" fill="none"/><path d="M47 36 L56 20" stroke="#7fb8a0" stroke-width="3.6"/><path d="M54 20 l3 -6.4 l3 6.4 Z" fill="#ffd166"/><path d="M33 42 L25 48" stroke="#7fb8a0" stroke-width="3.2"/>`,
  burj: () => `${lmShadow(41, 86, 26, 3.4)}<path d="M36 86 V22 L41 6 L46 22 V86 Z" fill="#b9c9d6"/><path d="M41 6 L46 22 V86 H41 Z" fill="#8fa3b3"/><path d="M30 86 V48 L36 38 V86 Z M46 86 V38 L52 48 V86 Z" fill="#a9bccb"/><path d="M24 86 V64 L30 56 V86 Z M52 86 V56 L58 64 V86 Z" fill="#9ab0c0"/><path d="M4 86 H78 V80 H4 Z" fill="#d9c08a"/>`,
  christ: () => `${lmShadow(41, 86, 22, 3.4)}<path d="M30 86 V64 H52 V86 Z" fill="#d9d2c0"/><path d="M38 64 V32 H44 V64 Z" fill="#e9e4d6"/><path d="M21 38 H61" stroke="#e9e4d6" stroke-width="5.4"/><circle cx="41" cy="26" r="5.8" fill="#e9e4d6"/><path d="M4 86 Q41 72 78 86 Z" fill="#6f9a5e"/>`,
  opera: () => `${lmShadow()}<path d="M14 82 H68 L62 86 H20 Z" fill="#b8c8c4"/><path d="M22 80 Q22 46 44 32 Q40 58 48 80 Z" fill="#fff8e9" stroke="#b8c8c4"/><path d="M42 80 Q48 44 66 38 Q58 58 62 80 Z" fill="#f4eddf" stroke="#b8c8c4"/><path d="M54 80 Q64 58 76 56 Q68 68 70 80 Z" fill="#e8e3d8" stroke="#b8c8c4"/><path d="M4 86 H78 V82 H4 Z" fill="#5fb4d0"/>`
};

/** 地标：id 走专属模型；旧 emoji 图标仍按类型回退 */
function decorModel(icon) {
  // 地标统一放大 1.25 倍（以地面中点为锚），在棋盘上更有存在感
  if (LANDMARKS[icon]) return `<g transform="translate(41 86) scale(1.25) translate(-41 -86)">${LANDMARKS[icon]()}</g>`;
  if (icon === '🌴') return tree(false, true);
  if (icon === '🌸') return tree(true);
  if (icon === '🗻') return mountain();
  if (['🏮', '⛩️', '🐉'].includes(icon)) return pagoda();
  if (['🏰', '🕌', '🛕', '⛪', '🏛️'].includes(icon)) return dome();
  if (['🗼', '🗽', '🌉'].includes(icon)) return tower();
  return tree();
}

/**
 * 地图装饰：地标模型与海面帆船。placed / boats 是 scenery.js 按布局单位算好的百分比坐标，
 * 模型尺寸也按布局单位换算（6×7.4 单位），所以棋盘放大后地标不会变成庞然大物。
 * 地标条目是 [模型 id, emoji, x%, y%]；旧的三元组 [emoji, x%, y%] 也能用。
 */
export function renderDioramaDecor(pack, placed = pack.landmarks, boats = []) {
  const width = pack.width ?? 100;
  const height = width * (pack.aspect ?? 0.625);
  const lw = (6 / width) * 100;
  const lh = (7.4 / height) * 100;
  const landmarks = placed.map((entry, index) => {
    const [model, , x, y] = entry.length === 4 ? entry : [entry[0], entry[0], entry[1], entry[2]];
    return `<svg class="mnp-decor mnp-decor-${index}" x="${x - lw / 2}" y="${y - lh * 0.9}" width="${lw}" height="${lh}" viewBox="0 0 82 94" aria-hidden="true">${decorModel(model)}</svg>`;
  }).join('');
  const sw = (4.2 / width) * 100;
  const sh = (4.2 / height) * 100;
  const ships = boats.map(([x, y]) => `
    <svg class="mnp-ship" x="${x - sw / 2}" y="${y - sh / 2}" width="${sw}" height="${sh}" viewBox="0 0 82 88" aria-hidden="true">${ship()}</svg>`).join('');
  return landmarks + ships;
}

const PAWN_STYLES = {
  banker: { skin: '#f2c6a0', hair: '#44332f', accessory: 'hat' },
  architect: { skin: '#edb98f', hair: '#56382c', accessory: 'helmet' },
  landlady: { skin: '#f4c6a5', hair: '#5c312c', accessory: 'bun' },
  traveler: { skin: '#e8b98e', hair: '#3d302b', accessory: 'cap' },
  lawyer: { skin: '#f0c5a3', hair: '#272d36', accessory: 'glasses' },
  insurer: { skin: '#e7b58d', hair: '#4d3b31', accessory: 'headset' },
  chain: { skin: '#f0c09a', hair: '#4a342a', accessory: 'visor' },
  charity: { skin: '#f4c9aa', hair: '#6b4435', accessory: 'bow' }
};

function pawnAccessory(kind, hair) {
  switch (kind) {
    case 'hat': return '<path d="M23 16 H49 V26 H23 Z" fill="#334454"/><path d="M18 26 H54" stroke="#202d3a" stroke-width="5" stroke-linecap="round"/><path d="M24 22 H48" stroke="#e0b657" stroke-width="3"/>';
    case 'helmet': return '<path d="M19 24 Q20 8 36 8 Q52 8 53 24 Z" fill="#ffd15c"/><path d="M17 24 H55" stroke="#d99d36" stroke-width="4" stroke-linecap="round"/><path d="M35 9 V23" stroke="#fff0a6" stroke-width="3"/>';
    case 'bun': return `<circle cx="19" cy="17" r="8" fill="${hair}"/><circle cx="53" cy="17" r="8" fill="${hair}"/><path d="M19 24 Q20 8 36 9 Q52 9 53 24 Q42 16 19 24" fill="${hair}"/>`;
    case 'cap': return '<path d="M19 22 Q22 8 37 9 Q49 10 51 22 Z" fill="#e89555"/><path d="M35 22 Q52 19 59 26 Q45 28 35 25" fill="#c87644"/>';
    case 'glasses': return '<path d="M21 30 H31 M41 30 H51 M31 30 H41" stroke="#344451" stroke-width="2"/><rect x="22" y="27" width="11" height="8" rx="3" fill="none" stroke="#344451" stroke-width="2"/><rect x="39" y="27" width="11" height="8" rx="3" fill="none" stroke="#344451" stroke-width="2"/>';
    case 'headset': return '<path d="M19 31 Q17 11 36 10 Q55 11 53 31" stroke="#455c67" stroke-width="3" fill="none"/><rect x="16" y="26" width="6" height="12" rx="3" fill="#607d88"/><rect x="50" y="26" width="6" height="12" rx="3" fill="#607d88"/><path d="M52 37 Q52 44 44 43" stroke="#455c67" stroke-width="2" fill="none"/>';
    case 'visor': return '<path d="M18 24 Q20 10 36 10 Q52 10 54 24 Z" fill="#67a883"/><path d="M17 24 H56" stroke="#e9f2d2" stroke-width="4"/>';
    case 'bow': return '<path d="M45 13 Q57 4 58 16 Q56 25 45 18 Q34 25 33 13 Q35 4 45 13 Z" fill="#ef8fa5"/><circle cx="45" cy="15" r="4" fill="#ffd0d9"/>';
    default: return '';
  }
}

export function renderPawnAvatar(characterId) {
  const style = PAWN_STYLES[characterId] ?? PAWN_STYLES.banker;
  return `<svg class="mnp-avatar-svg mnp-chibi" viewBox="0 0 72 86" aria-hidden="true">
    <ellipse cx="36" cy="80" rx="18" ry="4.5" fill="rgba(21,47,50,.26)"/>
    <path d="M25 65 L23 77 H32 L35 66 M40 66 L42 77 H51 L48 64" fill="#465663"/>
    <path d="M20 77 H33 M41 77 H53" stroke="#26343e" stroke-width="5" stroke-linecap="round"/>
    <path d="M22 48 Q22 41 36 41 Q50 41 50 48 L52 67 Q36 74 20 67 Z" fill="var(--player-color)" stroke="rgba(255,255,255,.8)" stroke-width="1.5"/>
    <path d="M36 43 Q48 43 49 50 L51 66 Q45 69 36 69 Z" fill="rgba(0,0,0,.13)"/>
    <path d="M22 49 Q14 55 17 64 M50 49 Q58 55 55 64" stroke="var(--player-color)" stroke-width="8" stroke-linecap="round"/>
    <circle cx="17" cy="65" r="4" fill="${style.skin}"/><circle cx="55" cy="65" r="4" fill="${style.skin}"/>
    <path d="M29 44 H43 V51 H29 Z" fill="${style.skin}"/>
    <circle cx="19" cy="31" r="5" fill="${style.skin}"/><circle cx="53" cy="31" r="5" fill="${style.skin}"/>
    <circle cx="36" cy="28" r="18" fill="${style.skin}" stroke="rgba(120,74,55,.18)"/>
    <path d="M19 26 Q18 10 36 9 Q54 10 53 27 Q45 18 36 19 Q27 18 19 26" fill="${style.hair}"/>
    <ellipse cx="29" cy="31" rx="2.2" ry="3" fill="#30343a"/><ellipse cx="43" cy="31" rx="2.2" ry="3" fill="#30343a"/>
    <circle cx="28.3" cy="30" r=".7" fill="#fff"/><circle cx="42.3" cy="30" r=".7" fill="#fff"/>
    <path d="M31 38 Q36 42 41 38" stroke="#a55f54" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    <circle cx="24" cy="37" r="3" fill="rgba(235,125,120,.22)"/><circle cx="48" cy="37" r="3" fill="rgba(235,125,120,.22)"/>
    <path d="M31 54 L36 59 L41 54" fill="none" stroke="rgba(255,255,255,.8)" stroke-width="2"/>
    ${pawnAccessory(style.accessory, style.hair)}
  </svg>`;
}
