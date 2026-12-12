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

function apartments(level) {
  const height = 28 + level * 6;
  const y = 68 - height;
  return `<g>
    ${box(27, y, 37, height, 10, '#f3e6d4', '#96a9ae', 'var(--group-color)')}
    ${windows(30, y + 5, 31, height - 9, 3, Math.max(2, level + 1))}
    <rect x="42" y="59" width="9" height="9" rx="1" fill="#6f5b50"/>
    <path d="M24 ${y + 1} H65" stroke="var(--group-color)" stroke-width="4"/>
    ${level >= 3 ? `<path d="M34 ${y - 4} v-8 M53 ${y - 5} v-10" stroke="#5d6e75" stroke-width="2"/><circle cx="53" cy="${y - 16}" r="2" fill="#ffd166"/>` : ''}
  </g>`;
}

function hotel(name) {
  const needle = /迪拜|东京|上海|纽约|硅谷/.test(name);
  return `<g>
    ${box(25, 13, 43, 57, 11, '#e8edf0', '#829da9', 'var(--group-color)')}
    ${windows(29, 23, 35, 40, 4, 5, '#477c9b')}
    <path d="M24 15 H69" stroke="var(--group-color)" stroke-width="7"/>
    <rect x="34" y="6" width="27" height="11" rx="3" fill="var(--group-color)"/>
    <text x="47.5" y="14" text-anchor="middle" font-size="8" font-weight="900" fill="#fff">HOTEL</text>
    ${needle ? '<path d="M49 6 V-4" stroke="#eef7f5" stroke-width="2"/><circle cx="49" cy="-4" r="2" fill="#ffd166"/>' : ''}
    <path d="M25 66 H70" stroke="#6f7f80" stroke-width="3"/>
  </g>`;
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
  const cacheKey = `${tile.type}|${tile.houses || 0}|${tile.name}|${tile.institution || ''}`;
  const cached = buildingCache.get(cacheKey);
  if (cached) return cached;

  let model;
  if (tile.type === 'street') {
    const level = Math.max(0, Math.min(5, tile.houses || 0));
    if (level === 5) model = hotel(tile.name);
    else if (level > 0) model = apartments(level);
    else model = signatureModel(tile.name) || shop();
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

function decorModel(icon) {
  if (icon === '🌴') return tree(false, true);
  if (icon === '🌸') return tree(true);
  if (icon === '🗻') return mountain();
  if (['🏮', '⛩️', '🐉'].includes(icon)) return pagoda();
  if (['🏰', '🕌', '🛕', '⛪', '🏛️'].includes(icon)) return dome();
  if (['🗼', '🗽', '🌉'].includes(icon)) return tower();
  return tree();
}

export function renderDioramaDecor(pack) {
  const landmarks = pack.landmarks.map(([icon, x, y], index) => `
    <svg class="mnp-decor mnp-decor-${index}" x="${x - 4}" y="${y - 7}" width="9" height="11" viewBox="0 0 82 94" aria-hidden="true">${decorModel(icon)}</svg>`).join('');
  const used = [];
  const boats = [[9, 18], [88, 73], [13, 82], [87, 16], [48, 91], [7, 59]].filter(([x, y]) => {
    const clear = pack.coords.every(([tx, ty]) => Math.hypot(tx - x, ty - y) > 8) && used.every(([ux, uy]) => Math.hypot(ux - x, uy - y) > 16);
    if (clear) used.push([x, y]);
    return clear;
  }).slice(0, 2).map(([x, y]) => `<svg class="mnp-ship" x="${x - 3}" y="${y - 3}" width="7" height="7" viewBox="0 0 82 88" aria-hidden="true">${ship()}</svg>`).join('');
  return landmarks + boats;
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
