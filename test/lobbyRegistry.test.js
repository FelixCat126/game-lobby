import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';

const main = readFileSync('src/main.js', 'utf8');
const manifest = readFileSync('src/manifest.js', 'utf8');
const index = readFileSync('index.html', 'utf8');
const globalCss = readFileSync('src/style.css', 'utf8');

const moduleEntries = [...main.matchAll(/^  '([^']+)': \['([^']+\.js)', '(\w+)'\],$/gm)]
  .map((match) => ({ id: match[1], file: match[2], exportName: match[3] }));
const styleEntries = [...main.matchAll(/^  '?([\w-]+)'?: \[([^\]]+)\]/gm)]
  .map((match) => ({
    id: match[1],
    files: [...match[2].matchAll(/'([^']+\.css)'/g)].map((file) => file[1])
  }));
const stylePaths = styleEntries.flatMap((entry) => entry.files);
const manifestVersion = manifest.match(/ASSET_VERSION = '([^']+)'/)[1];
const assetHashes = JSON.parse(manifest.match(/export const ASSET_HASHES = (\{[\s\S]*?\});\n/)[1]);

test('all lazy game modules exist and export their mount factory', () => {
  assert.equal(moduleEntries.length, 26);
  for (const { id, file, exportName } of moduleEntries) {
    const path = `src/${file}`;
    assert.ok(existsSync(path), `${id}: ${file} 不存在`);
    const code = readFileSync(path, 'utf8');
    assert.ok(
      code.includes(`export function ${exportName}`) || code.includes(`export const ${exportName}`),
      `${id}: ${file} 未导出 ${exportName}`
    );
    assert.ok(manifest.includes(`"${file}"`), `${id}: ${file} 未进入 manifest`);
  }
});

test('all lazy styles exist, are manifest-hashed, and keep shared responsive last', () => {
  assert.ok(stylePaths.length >= 25, '应至少覆盖 25 个有独立/分组样式的游戏');
  for (const path of stylePaths) {
    assert.ok(existsSync(`src/${path}`), `${path} 不存在`);
    assert.ok(manifest.includes(`"${path}"`), `${path} 未进入 manifest`);
  }
  for (const { id, files } of styleEntries) {
    if (files.includes('shared/game-responsive.css')) {
      assert.equal(files.at(-1), 'shared/game-responsive.css', `${id}: 共享响应式必须放在游戏样式之后`);
    }
  }
});

test('global stylesheet no longer owns game-specific selectors', () => {
  const forbidden = [
    '.mnp-header', '.sg-wrap', '.gd-table', '.blackjack-table',
    '.sudoku-board', '.minesweeper-board', '.reversi-board', '.maze-board', '.cell.snake'
  ];
  for (const selector of forbidden) {
    assert.equal(globalCss.includes(selector), false, `全局 CSS 不应包含 ${selector}`);
  }
});

test('index entry versions follow the generated content manifest', () => {
  assert.ok(index.includes(`src/style.css?v=${manifestVersion}`), 'CSS 入口未使用 manifest 版本');
  assert.ok(index.includes(`src/main.js?v=${manifestVersion}`), 'JS 入口未使用 manifest 版本');
  assert.equal(/GAME_MODULE_VERSION\s*=\s*'2026/.test(main), false, 'main.js 不应再维护手工日期版本');
});

test('nested versioned imports use the content hash of their actual target', () => {
  function walk(dir) {
    return readdirSync(dir).flatMap((name) => {
      if (name.startsWith('.') || name === 'manifest.js') return [];
      const path = join(dir, name);
      return statSync(path).isDirectory() ? walk(path) : path.endsWith('.js') ? [path] : [];
    });
  }
  for (const file of walk('src')) {
    const code = readFileSync(file, 'utf8');
    for (const match of code.matchAll(/(\.{1,2}\/[^'"`]+?\.js)\?v=([^'"`\s)]+)/g)) {
      const target = normalize(relative('src', join(dirname(file), match[1]))).replaceAll('\\', '/');
      // 按变量拼出来的路径（如地图分片 ./maps-geo/${id}.js）无法逐个写哈希，统一跟整体资源版本
      if (match[2] === '${ASSET_VERSION}') continue;
      assert.equal(match[2], assetHashes[target], `${file}: ${match[1]} 的 query 不是目标内容哈希`);
    }
  }
});

test('idle prefetch never pulls heavyweight games before explicit intent', () => {
  assert.ok(main.includes("const HEAVY_GAMES = new Set(['sanguosha', 'monopoly', 'guandan'])"), '缺少重型游戏名单');
  assert.ok(main.includes('!HEAVY_GAMES.has(id)'), '闲时预取必须排除重型游戏');
});

test('lobby restores the active game from the URL hash after reload', () => {
  assert.ok(main.includes('function initialGameId()'), '缺少 hash 初始游戏解析');
  assert.ok(main.includes("localStorage.getItem('lobby:lastGame')"), 'hash 缺失时应回退最后玩过的游戏');
  assert.ok(main.includes("localStorage.setItem('lobby:lastGame', gameId)"), 'mountGame 必须持久化最后游戏');
  assert.ok(main.includes("history.replaceState(null, '', `#${gameId}`)"), 'mountGame 必须同步 URL hash');
});

test('every game with achievement hooks reports getResultStats', () => {
  const hooksCode = readFileSync('src/achievements.js', 'utf8');
  const hookBlock = hooksCode.split('GAME_ACHIEVEMENT_HOOKS = {')[1].split('};')[0];
  const hookGames = [...hookBlock.matchAll(/^\s*'?([\w-]+)'?:/gm)].map((match) => match[1]);
  const fileFor = (id) => {
    const entry = moduleEntries.find((item) => item.id === id);
    if (entry) return entry.file;
    return { '2048': 'game2048.js' }[id] ?? null;
  };
  for (const id of hookGames) {
    const file = fileFor(id);
    assert.ok(file, `成就钩子引用了未知游戏 ${id}`);
    const code = readFileSync(`src/${file}`, 'utf8');
    assert.ok(code.includes('getResultStats'), `${id}（${file}）缺 getResultStats，成就将永远无法解锁`);
  }
});

test('achievement collector lists and hooks only reference registered games', () => {
  const hooksCode = readFileSync('src/achievements.js', 'utf8');
  const registered = new Set(moduleEntries.map((entry) => entry.id));
  for (const name of ['DICE_GAMES', 'CARD_GAMES', 'PUZZLE_GAMES']) {
    const block = hooksCode.split(`const ${name} = [`)[1]?.split(']')[0] ?? '';
    const ids = [...block.matchAll(/'([^']+)'/g)].map((match) => match[1]);
    assert.ok(ids.length > 0, `${name} 清单为空`);
    for (const id of ids) {
      assert.ok(registered.has(id), `${name} 引用了未注册的游戏 ${id}（成就将永久不可解锁）`);
    }
  }
  // 最高一档「已覆盖全馆」必须等于当前游戏数
  const top = Number(hooksCode.match(/const triedLevels = \[[^\]]*?(\d+)\][^\n]*当前全馆游戏数/)?.[1]);
  assert.equal(top, moduleEntries.length, 'triedLevels 最高档应等于注册游戏数');
  assert.ok(hooksCode.includes(`'tried-${moduleEntries.length}'`), '缺少最高档成就定义');
});

test('every achievement hook id has a definition', () => {
  const hooksCode = readFileSync('src/achievements.js', 'utf8');
  const hookBlock = hooksCode.split('GAME_ACHIEVEMENT_HOOKS = {')[1].split('\n};')[0];
  const hookIds = [...hookBlock.matchAll(/id: '([^']+)'/g)].map((match) => match[1]);
  const defBlock = hooksCode.split('const ACHIEVEMENT_DEFS = {')[1].split('\n};')[0];
  for (const id of hookIds) {
    assert.ok(defBlock.includes(`'${id}':`), `成就钩子 ${id} 没有对应定义`);
  }
});

test('catalog, lazy modules and style registry stay in sync', () => {
  const catalogBlock = main.split('const games = [')[1].split('\n];')[0];
  const catalogIds = [...catalogBlock.matchAll(/^  \{ id: '([^']+)'/gm)].map((match) => match[1]);
  const moduleIds = moduleEntries.map((entry) => entry.id);
  assert.equal(new Set(catalogIds).size, catalogIds.length, '展示表不能有重复 id');
  assert.deepEqual([...catalogIds].sort(), [...moduleIds].sort(), '展示表与懒加载模块必须一一对应');
  const styleIds = new Set(styleEntries.map((entry) => entry.id));
  for (const id of ['freecell', 'uno', 'twenty-four', 'tetris', 'nonogram']) {
    assert.ok(styleIds.has(id), `${id} 缺少样式登记`);
  }
});

test('key game selectors have real styles instead of bare DOM', () => {
  const allCss = [
    'src/card-games/cards.css', 'src/card-games/uno.css', 'src/puzzle-games/puzzle.css', 'src/arcade-games/arcade.css'
  ].map((path) => readFileSync(path, 'utf8')).join('\n');
  for (const selector of ['.fc-tableau', '.uno-hand', '.uno-card', '.tf-cards', '.ts-board', '.nonogram-stage']) {
    assert.ok(allCss.includes(selector), `${selector} 没有实际样式`);
  }
});

test('snake achievement is reachable on both desktop and mobile boards', () => {
  const hooksCode = readFileSync('src/achievements.js', 'utf8');
  assert.ok(hooksCode.includes("'snake-score-400'"));
  assert.ok(!hooksCode.includes("'snake-score-1000'"));
  const mobileCapacity = 18 * 24 - 3;
  assert.ok(400 <= mobileCapacity, '400 分必须在手机棋盘容量内');
});
