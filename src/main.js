/**
 * 游戏大厅主控制器（v2 — 收藏 + 最近玩 + 智能搜索）
 *
 * 数据存储：
 *  - lobby:favorites = ["gameId", ...]        用户收藏（localStorage）
 *  - lobby:recent     = [{id, ts}, ...]        最近 5 局
 *
 * 排序：收藏 → 最近玩 → 字母
 * 筛选：搜索文本 + 当前分类 + 收藏过滤
 */

import { recordResult } from './achievements.js';
import { mountAchievementsUi } from './achievementsUi.js';
import { assetUrl } from './manifest.js';

const GAME_MODULES = {
  'snake': ['snakeGame.js', 'createSnakeGame'],
  'reaction': ['reactionGame.js', 'createReactionGame'],
  'whack': ['whackGame.js', 'createWhackGame'],
  'breakout': ['breakoutGame.js', 'createBreakoutGame'],
  'maze': ['mazeGame.js', 'createMazeGame'],
  'sokoban': ['sokobanGame.js', 'createSokobanGame'],
  'ping-pong': ['pingPongGame.js', 'createPingPongGame'],
  'memory': ['memoryGame.js', 'createMemoryGame'],
  'lights': ['lightsGame.js', 'createLightsGame'],
  'sudoku': ['sudokuGame.js', 'createSudokuGame'],
  'puzzle15': ['puzzle15Game.js', 'createPuzzle15Game'],
  'killer-sudoku': ['killerSudokuGame.js', 'createKillerSudokuGame'],
  'nonogram': ['nonogramGame.js', 'createNonogramGame'],
  'klotski': ['klotskiGame.js', 'createKlotskiGame'],
  'link': ['linkGame.js', 'createLinkGame'],
  '2048': ['game2048.js', 'create2048Game'],
  'guess': ['guessNumberGame.js', 'createGuessNumberGame'],
  'simon': ['simonGame.js', 'createSimonGame'],
  'water-sort': ['waterSortGame.js', 'createWaterSortGame'],
  'idiom': ['idiomGame.js', 'createIdiomGame'],
  'peg': ['pegSolitaireGame.js', 'createPegSolitaireGame'],
  'minesweeper': ['minesweeperGame.js', 'createMinesweeperGame'],
  'tictactoe': ['tictactoeGame.js', 'createTicTacToeGame'],
  'reversi': ['reversiGame.js', 'createReversiGame'],
  'xiangqi': ['xiangqiGame.js', 'createXiangqiGame'],
  'chinese-checkers': ['chineseCheckersGame.js', 'createChineseCheckersGame'],
  'jungle': ['jungleGame.js', 'createJungleGame'],
  'dots': ['dotsGame.js', 'createDotsGame'],
  'spider': ['spiderGame.js', 'createSpiderGame'],
  'freecell': ['freecellGame.js', 'createFreecellGame'],
  'domino': ['dominoGame.js', 'createDominoGame'],
  'uno': ['unoGame.js', 'createUnoGame'],
  'blackjack': ['blackjackGame.js', 'createBlackjackGame'],
  'bridge': ['bridgeGame.js', 'createBridgeGame'],
  'guandan': ['guandanGame.js', 'createGuandanGame'],
  'sanguosha': ['sanguoshaGame.js', 'createSanguoshaGame'],
  'solitaire': ['solitaireGame.js', 'createSolitaireGame'],
  'monopoly': ['monopolyGame.js', 'createMonopolyGame'],
  'twenty-four': ['twentyFourGame.js', 'createTwentyFourGame'],
  'ludo': ['ludoGame.js', 'createLudoGame'],
  'snakes-ladders': ['snakesLaddersGame.js', 'createSnakesLaddersGame'],
  'yahtzee': ['yahtzeeGame.js', 'createYahtzeeGame'],
  'baseball': ['baseballGame.js', 'createBaseballGame'],
  'tetris': ['tetrisGame.js', 'createTetrisGame'],
};

const GAME_STYLES = {
  monopoly: ['monopoly/monopoly.css', 'monopoly/diorama.css', 'monopoly/dice.css'],
  sanguosha: ['sanguosha/sanguosha.css'],
  guandan: ['guandan/guandan.css'],
  blackjack: ['card-games/cards.css', 'shared/game-responsive.css'],
  bridge: ['card-games/cards.css', 'shared/game-responsive.css'],
  solitaire: ['card-games/cards.css', 'shared/game-responsive.css'],
  spider: ['card-games/cards.css', 'shared/game-responsive.css'],
  uno: ['card-games/uno.css'],
  snake: ['arcade-games/snake.css'],
  reaction: ['arcade-games/arcade.css', 'shared/game-responsive.css'],
  whack: ['arcade-games/arcade.css', 'shared/game-responsive.css'],
  breakout: ['arcade-games/arcade.css', 'shared/game-responsive.css'],
  maze: ['arcade-games/arcade.css', 'shared/game-responsive.css'],
  sokoban: ['arcade-games/arcade.css', 'shared/game-responsive.css'],
  memory: ['puzzle-games/puzzle.css', 'shared/game-responsive.css'],
  lights: ['puzzle-games/puzzle.css', 'shared/game-responsive.css'],
  sudoku: ['puzzle-games/puzzle.css', 'shared/game-responsive.css'],
  puzzle15: ['puzzle-games/puzzle.css', 'shared/game-responsive.css'],
  'killer-sudoku': ['puzzle-games/puzzle.css', 'shared/game-responsive.css'],
  nonogram: ['puzzle-games/puzzle.css', 'shared/game-responsive.css'],
  klotski: ['puzzle-games/puzzle.css', 'shared/game-responsive.css'],
  link: ['puzzle-games/puzzle.css', 'shared/game-responsive.css'],
  2048: ['puzzle-games/puzzle.css', 'shared/game-responsive.css'],
  guess: ['puzzle-games/puzzle.css', 'shared/game-responsive.css'],
  simon: ['puzzle-games/puzzle.css', 'shared/game-responsive.css'],
  'water-sort': ['puzzle-games/puzzle.css', 'shared/game-responsive.css'],
  idiom: ['puzzle-games/puzzle.css', 'shared/game-responsive.css'],
  peg: ['puzzle-games/puzzle.css', 'shared/game-responsive.css'],
  dots: ['board-games/board.css', 'shared/game-responsive.css'],
  minesweeper: ['board-games/board.css', 'shared/game-responsive.css'],
  tictactoe: ['board-games/board.css', 'shared/game-responsive.css'],
  reversi: ['board-games/board.css', 'shared/game-responsive.css'],
  xiangqi: ['board-games/board.css', 'shared/game-responsive.css'],
  battleship: ['board-games/board.css', 'shared/game-responsive.css'],
  checkers: ['board-games/board.css', 'shared/game-responsive.css'],
  'chinese-checkers': ['board-games/board.css', 'shared/game-responsive.css'],
  jungle: ['board-games/board.css', 'shared/game-responsive.css'],
  ludo: ['board-games/board.css', 'shared/game-responsive.css'],
  yahtzee: ['dice-games/dice.css'],
  'snakes-ladders': ['dice-games/dice.css']
};

const HEAVY_GAMES = new Set(['sanguosha', 'monopoly', 'guandan']);

const gameModulePromises = new Map();
const gameStylePromises = new Map();

function loadStylesheet(path) {
  const href = assetUrl(path);
  const existing = document.querySelector(`link[data-game-style="${path}"]`);
  if (existing) return Promise.resolve(existing);
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.gameStyle = path;
    link.onload = () => resolve(link);
    link.onerror = () => reject(new Error(`样式加载失败：${path}`));
    document.head.appendChild(link);
  });
}

function loadGameStyles(id) {
  const files = GAME_STYLES[id] || [];
  if (files.length === 0) return Promise.resolve([]);
  if (!gameStylePromises.has(id)) {
    const promise = Promise.all(files.map(loadStylesheet)).catch((error) => {
      gameStylePromises.delete(id);
      throw error;
    });
    gameStylePromises.set(id, promise);
  }
  return gameStylePromises.get(id);
}

function loadGame(id) {
  const entry = GAME_MODULES[id];
  if (!entry) return Promise.resolve(null);
  if (!gameModulePromises.has(id)) {
    const promise = import(assetUrl(entry[0]))
      .then((module) => module[entry[1]])
      .catch((error) => {
        gameModulePromises.delete(id);
        throw error;
      });
    gameModulePromises.set(id, promise);
  }
  return gameModulePromises.get(id);
}

function prefetchGame(id) {
  if (!gameModulePromises.has(id)) {
    loadGame(id).catch(() => {});
  }
  if (!gameStylePromises.has(id)) {
    loadGameStyles(id).catch(() => {});
  }
}


const FAV_KEY = 'lobby:favorites';
const RECENT_KEY = 'lobby:recent';
const CATEGORY_KEY = 'lobby:lastCategory';

const categoryOrder = [
  { key: 'all', label: '全部', icon: '✦' },
  { key: 'favorites', label: '收藏', icon: '★' },
  { key: 'arcade', label: '街机', icon: '🕹️' },
  { key: 'puzzle', label: '益智', icon: '🧩' },
  { key: 'board', label: '棋盘', icon: '♟️' },
  { key: 'dice', label: '骰子', icon: '🎲' },
  { key: 'card', label: '纸牌', icon: '🃏' }
];

const categoryLabelMap = {
  '街机动作': 'arcade',
  '益智谜题': 'puzzle',
  '棋盘策略': 'board',
  '骰子桌游': 'dice',
  '纸牌桌游': 'card'
};

const games = [
  { id: 'snake', name: '经典贪吃蛇', icon: '🐍', tag: '街机', category: '街机动作', keywords: ['蛇', '方向键', '生存', '滑动'], summary: '经典生存吃分，手机上直接滑动操控。' },
  { id: 'reaction', name: '反应挑战', icon: '⚡', tag: '手速', category: '街机动作', keywords: ['点击', '反应', '限时', '连击', '排雷'], summary: '20 秒连击倍率点靶：正中靶心加分，排雷模式还得躲开炸弹。' },
  { id: 'whack', name: '打地鼠', icon: '🔨', tag: '反应', category: '街机动作', keywords: ['点击', '反应', '目标'], summary: '在限时内尽量多击中冒出的目标。' },
  { id: 'breakout', name: '打砖块', icon: '🧱', tag: '街机', category: '街机动作', keywords: ['弹球', '砖块', '挡板', '触屏'], summary: '手指拖动挡板反弹小球，击碎全部砖块通关。' },
  { id: 'maze', name: '迷宫脱出', icon: '🌀', tag: '闯关', category: '街机动作', keywords: ['迷宫', '迷雾', '探索', '方向键'], summary: '迷雾迷宫：只看清周围一格，凭记忆找到出口。' },
  { id: 'sokoban', name: '推箱子', icon: '📦', tag: '闯关', category: '街机动作', keywords: ['箱子', '关卡', '移动', '悔棋'], summary: '把箱子逐个推进目标点，支持键盘和屏幕按钮 + 悔棋。' },
  { id: 'ping-pong', name: '乒乓球', icon: '🏓', tag: '对抗', category: '街机动作', keywords: ['Pong', '乒乓', '球拍', 'AI'], summary: '史上最早电子游戏：左右移动球拍把球打回去。' },
  { id: 'memory', name: '纹章翻牌', icon: '🎴', tag: '益智', category: '益智谜题', keywords: ['配对', '翻牌', '记忆'], summary: '20 张纹章翻牌配对，尽量用更少步数清空牌面。' },
  { id: 'lights', name: '熄灯谜阵', icon: '💡', tag: '逻辑', category: '益智谜题', keywords: ['开关', '逻辑', '点灯'], summary: '点击切换灯阵，把全盘熄灭。' },
  { id: 'sudoku', name: '数独', icon: '9️⃣', tag: '数字', category: '益智谜题', keywords: ['数字', '九宫格', '填数'], summary: '动态生成 + 唯一解校验、3 档难度持久化。' },
  { id: 'puzzle15', name: '数字拼图', icon: '🔢', tag: '滑块', category: '益智谜题', keywords: ['拼图', '15puzzle', '滑块', '数字'], summary: '4×4 滑动数字拼图：合法洗牌 + 错位高亮 + 步数计时。' },
  { id: 'killer-sudoku', name: '杀手数独', icon: '🔪', tag: '数独', category: '益智谜题', keywords: ['杀手', '数独', '虚线笼', '加法'], summary: '数独变体：虚线笼内数字不重复且和等于笼提示。' },
  { id: 'nonogram', name: '数织', icon: '🧩', tag: '逻辑画图', category: '益智谜题', keywords: ['数织', 'Nonogram', '黑白画', '逻辑'], summary: '按行/列提示填涂格子，逐步绘出隐藏的像素画。' },
  { id: 'klotski', name: '华容道', icon: '🧩', tag: '滑块', category: '益智谜题', keywords: ['华容道', '曹操', '滑块', '横刀立马'], summary: '经典「横刀立马」开局，送曹操逃出出口。' },
  { id: 'link', name: '连连看', icon: '🔗', tag: '经典', category: '益智谜题', keywords: ['配对', '消除', '图块'], summary: '10x12 图块阵列，两次转折内连通相同图块即可消除。' },
  { id: '2048', name: '数字合并', icon: '🔢', tag: '合成', category: '益智谜题', keywords: ['2048', '数字', '滑动'], summary: '滑动数字方块，合成更大的数字，手机上滑屏即玩。' },
  { id: 'guess', name: '猜数字', icon: '🎯', tag: '推理', category: '益智谜题', keywords: ['数字', '猜谜', '区间', '二分'], summary: '冷热提示 + 区间可视化逼近答案，教练逐步点评你的每次切割。' },
  { id: 'simon', name: '记忆音序', icon: '🎵', tag: '记忆', category: '益智谜题', keywords: ['记忆', '顺序', '色块'], summary: '5x5 记忆阵列，按系统闪烁顺序逐步复现。' },
  { id: 'water-sort', name: '水排序', icon: '🧪', tag: '休闲', category: '益智谜题', keywords: ['颜色', '试管', '排序'], summary: '把不同颜色液体倒回各自试管，全部归位即可通关。' },
  { id: 'idiom', name: '猜成语', icon: '🀄', tag: '文字', category: '益智谜题', keywords: ['成语', '文字', 'Wordle', '猜词'], summary: '成语版 Wordle：6 次机会，按颜色提示锁定四字答案。' },
  { id: 'peg', name: '孔明棋', icon: '⚪', tag: '单人棋', category: '益智谜题', keywords: ['孔明棋', '独立钻石', '跳棋', '单身贵族'], summary: '十字棋盘跳子吃子，挑战只剩一颗且位居中心。' },
  { id: 'minesweeper', name: '扫雷', icon: '💣', tag: '策略', category: '棋盘策略', keywords: ['雷区', '旗帜', '推理', '长按'], summary: '20x20 雷区，手机长按或插旗模式标记地雷。' },
  { id: 'tictactoe', name: '五子棋', icon: '⚫', tag: '双人', category: '棋盘策略', keywords: ['棋盘', '五连', '对战'], summary: '15x15 标准棋盘，黑白双方轮流落子，先连成 5 子获胜。' },
  { id: 'reversi', name: '黑白棋', icon: '🌓', tag: '策略', category: '棋盘策略', keywords: ['翻转', '棋子', '对战'], summary: '8x8 本地双人对战，alpha-beta 剪枝 AI。' },
  { id: 'sanguosha', name: '三国杀', icon: '🗡️', tag: '桌游', category: '纸牌桌游', keywords: ['三国', '身份', '主公', '反贼', '内奸', '桌游', '杀'], summary: '标准版+风林火山包+一将成名2011-2015，113 将身份局（五人/八人可选），含军争牌，主公忠臣反贼内奸勾心斗角。' },
  { id: 'xiangqi', name: '中国象棋', icon: '🐴', tag: '棋类', category: '棋盘策略', keywords: ['象棋', '楚河汉界', '将帅', 'AI'], summary: '完整规则人机对弈，点子走棋带合法落点提示。' },
  { id: 'chinese-checkers', name: '中国跳棋', icon: '🔺', tag: '跳棋', category: '棋盘策略', keywords: ['中国跳棋', '六角星', '跳棋', '连跳'], summary: '6 角星形棋盘 + 普通走/跳走 + AI 对手，全部归位即胜。' },
  { id: 'jungle', name: '斗兽棋', icon: '🐘', tag: '兽棋', category: '棋盘策略', keywords: ['斗兽棋', '鼠象', '象河', '8x7'], summary: '8x7 横越河界，兽吃兽按等级，鼠可入水/象不可入水。' },
  { id: 'dots', name: '点格棋', icon: '✏️', tag: '对战', category: '棋盘策略', keywords: ['点格', '连线', '占地', '人机'], summary: '连线围格占地盘，支持人机对战和双人同屏。' },
  { id: 'spider', name: '蜘蛛纸牌', icon: '🕷️', tag: '卡牌', category: '纸牌桌游', keywords: ['蜘蛛', '接龙', '纸牌', '牌堆'], summary: '入门单花色起步，带提示与撤销的休闲蜘蛛接龙。' },
  { id: 'freecell', name: '空当接龙', icon: '🃏', tag: '纸牌', category: '纸牌桌游', keywords: ['空当接龙', 'FreeCell', '接龙', '花色堆'], summary: '经典空当接龙：4 个回收格 + 4 个花色堆，自动收集 + 悔棋。' },
  { id: 'domino', name: '多米诺', icon: '🁢', tag: '骨牌', category: '纸牌桌游', keywords: ['多米诺', '接龙', '骨牌', '双6'], summary: '双 6 骨牌经典接龙：人机对战，摸底/过牌/精确拼连。' },
  { id: 'uno', name: 'UNO 牌', icon: '🟥', tag: '聚会', category: '纸牌桌游', keywords: ['UNO', '颜色', '接龙', '功能牌'], summary: '经典 UNO：出牌+反转+跳过+万能，2-4 人 AI 对战。' },
  { id: 'blackjack', name: '二十一点', icon: '🃏', tag: '策略', category: '纸牌桌游', keywords: ['21点', '庄家', '加倍', '分牌'], summary: '筹码下注、加倍、分牌，内置基本策略教练陪你打赢庄家。' },
  { id: 'bridge', name: '五张梭哈', icon: '♣️', tag: '卡牌', category: '纸牌桌游', keywords: ['扑克', '牌型', '开牌'], summary: '发五张牌后可换最多 3 张，按牌型高低开牌决胜。' },
  { id: 'guandan', name: '掼蛋', icon: '🃏', tag: '卡牌', category: '纸牌桌游', keywords: ['掼蛋', '逢人配', '升级', '2v2'], summary: '江苏休闲规则人机 2v2，能压可不压，逢人配变牌、进贡升级。' },
  { id: 'solitaire', name: '纸牌接龙', icon: '♠️', tag: '卡牌', category: '纸牌桌游', keywords: ['扑克', '接龙', '基础堆'], summary: '经典单人接龙，抽牌、移牌并把牌送入基础堆。' },
  { id: 'monopoly', name: '大富翁', icon: '🏘️', tag: '经营', category: '纸牌桌游', keywords: ['大富翁', 'Monopoly', '投骰', '买地', '收租', '建房', '交易', '拍卖', '大亨'], summary: '地产大亨·风云：6 张真实地图各 100 地点（可选 60/40），三圈立体城市与缩略导航，21 类机构、股票、道具，AI 全策略。' },
  { id: 'twenty-four', name: '24 点', icon: '🔢', tag: '计算', category: '益智谜题', keywords: ['24点', '算术', '口算', '凑数'], summary: '4 张牌用 + - × ÷ 凑 24，提示解法、自动换题。' },
  { id: 'ludo', name: '飞行棋', icon: '🛫', tag: '骰子', category: '骰子桌游', keywords: ['飞行棋', 'Ludo', '骰子', '赛跑'], summary: '4 色经典飞行棋：骰出 6 起飞 + 撞飞对手 + 精确归巢。' },
  { id: 'snakes-ladders', name: '蛇梯棋', icon: '🪜', tag: '骰子', category: '骰子桌游', keywords: ['蛇梯棋', '梯子', '赛跑', '骰子'], summary: '掷骰爬梯避蛇，抢先精确抵达第 100 格。' },
  { id: 'yahtzee', name: '快艇骰子', icon: '🎲', tag: '骰子', category: '骰子桌游', keywords: ['骰子', 'Yahtzee', '快艇', '计分'], summary: '13 轮 Yahtzee 规则：锁骰重掷、上半区满 63 分奖 35 分。' },
  { id: 'baseball', name: '9 人棒球', icon: '⚾', tag: '体育', category: '骰子桌游', keywords: ['棒球', '投打', '9 局', '垒包'], summary: '简化 9 局棒球：投打撞撞，3 outs 换边，9 局高者胜。' },
  { id: 'tetris', name: '俄罗斯方块', icon: '🟦', tag: '街机', category: '街机动作', keywords: ['俄罗斯方块', 'Tetris', '消行', '方块'], summary: '经典 7-bag 出牌 + SRS 旋转 + 硬降/软降 + 暂存 + 等级。' }
];

const gameById = new Map(games.map((g) => [g.id, g]));

/* ============ 存储 ============ */

function loadFavorites() {
  try {
    const raw = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((id) => gameById.has(id)) : [];
  } catch {
    return [];
  }
}

function saveFavorites(arr) {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(arr));
  } catch {
    /* 忽略 */
  }
}

function loadRecent() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((entry) => gameById.has(entry.id)) : [];
  } catch {
    return [];
  }
}

function saveRecent(arr) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(arr.slice(0, 5)));
  } catch {
    /* 忽略 */
  }
}

function loadLastCategory() {
  try {
    return localStorage.getItem(CATEGORY_KEY) || 'all';
  } catch {
    return 'all';
  }
}

function saveLastCategory(key) {
  try {
    localStorage.setItem(CATEGORY_KEY, key);
  } catch {
    /* 忽略 */
  }
}

function loadPlayCounts() {
  try {
    const raw = JSON.parse(localStorage.getItem('lobby:play-counts') || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

let playCounts = loadPlayCounts();

/* ============ DOM 元素 ============ */

const sidebar = document.querySelector('#sidebar');
const sidebarBackdrop = document.querySelector('#sidebar-backdrop');
const menuToggle = document.querySelector('#menu-toggle');
const fullscreenToggle = document.querySelector('#fullscreen-toggle');
const gameSearch = document.querySelector('#game-search');
const searchClear = document.querySelector('#search-clear');
const categoryTabs = document.querySelector('#category-tabs');
const favoritesBlock = document.querySelector('#favorites-block');
const favoritesGrid = document.querySelector('#favorites-grid');
const favCountEl = document.querySelector('[data-role="fav-count"]');
const recentBlock = document.querySelector('#recent-block');
const recentList = document.querySelector('#recent-list');
const gameList = document.querySelector('#game-list');
const gameCount = document.querySelector('#game-count');
const gameTitle = document.querySelector('#game-title');
const gameSubtitle = document.querySelector('#game-subtitle');
const gameTag = document.querySelector('#game-tag');
const gameShell = document.querySelector('#game-shell');
const topbarFavorite = document.querySelector('#topbar-favorite');
const fabFavorite = document.querySelector('#fab-favorite');

function initialGameId() {
  const hash = window.location.hash.slice(1);
  if (gameById.has(hash)) return hash;
  try {
    const lastGame = localStorage.getItem('lobby:lastGame');
    if (lastGame && gameById.has(lastGame)) return lastGame;
  } catch {
    /* 忽略 */
  }
  return games[0].id;
}

let activeGameId = initialGameId();
let activeInstance = null;
let activeCategory = loadLastCategory();
let searchText = '';
let favorites = loadFavorites();
let recent = loadRecent();

/* ============ 渲染 ============ */

function updateFavorites() {
  favorites = loadFavorites();
  if (favorites.length === 0) {
    favoritesBlock.hidden = true;
    return;
  }
  favoritesBlock.hidden = false;
  favCountEl.textContent = String(favorites.length);
  favoritesGrid.innerHTML = favorites
    .map((id) => gameById.get(id))
    .filter(Boolean)
    .map(
      (g) => `
      <button class="fav-tile" data-game-id="${g.id}" title="${g.name}">
        <span class="fav-tile-icon">${g.icon}</span>
        <span class="fav-tile-name">${g.name}</span>
        <span class="fav-tile-remove" data-remove-id="${g.id}" title="取消收藏">×</span>
      </button>
    `
    )
    .join('');
}

function updateRecent() {
  // 最近玩 UI 已隐藏，不再渲染
  recentBlock.hidden = true;
}

function formatRelativeTime(ms) {
  if (ms < 60_000) return '刚刚';
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${min} 分钟前`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} 小时前`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d} 天前`;
  return new Date(now - ms).toLocaleDateString();
}

function renderCategoryTabs() {
  // 根据是否收藏决定显示哪些 tab，并直接显示数量，降低扫视成本
  const tabs = categoryOrder.filter((tab) => {
    if (tab.key === 'favorites' && favorites.length === 0) return false;
    if (tab.key === 'recent' && recent.length === 0) return false;
    return true;
  });
  const countFor = (key) => {
    if (key === 'all') return games.length;
    if (key === 'favorites') return favorites.length;
    return games.filter((game) => categoryLabelMap[game.category] === key).length;
  };
  categoryTabs.innerHTML = tabs
    .map((tab) => `
      <button
        type="button"
        role="tab"
        aria-label="${tab.label}，${countFor(tab.key)} 款"
        aria-checked="${tab.key === activeCategory}"
        class="sidebar-tab ${tab.key === activeCategory ? 'active' : ''}"
        data-category="${tab.key}"
      ><span class="sidebar-tab-icon" aria-hidden="true">${tab.icon}</span><span>${tab.label}</span><small>${countFor(tab.key)}</small></button>
    `)
    .join('');
}

function isFavorite(id) {
  return favorites.includes(id);
}

function toggleFavorite(id) {
  if (isFavorite(id)) {
    favorites = favorites.filter((x) => x !== id);
  } else {
    favorites = [id, ...favorites];
  }
  saveFavorites(favorites);
  updateFavorites();
  renderCategoryTabs();
  renderGameList();
  updateTopbarFavorite();
}

function markPlayed(id) {
  // 最近玩记录保留存储，但 UI 上隐藏区块
  recent = [{ id, ts: Date.now() }, ...recent.filter((e) => e.id !== id)].slice(0, 5);
  saveRecent(recent);
}

function matchesGame(game) {
  // 搜索文本：搜索意图优先，跨越分类过滤（否则在纸牌分类下搜"拼图"会永远空手）
  if (searchText) {
    const haystack = [
      game.name, game.summary, game.tag, game.category,
      ...(game.keywords || [])
    ].join(' ').toLowerCase();
    return haystack.includes(searchText);
  }
  // 分类过滤
  if (activeCategory === 'favorites') return isFavorite(game.id);
  if (activeCategory === 'recent') return recent.some((entry) => entry.id === game.id);
  if (activeCategory !== 'all') {
    const expected = categoryLabelMap[game.category];
    if (activeCategory !== expected) return false;
  }
  return true;
}

function sortGames(list) {
  // 排序：收藏 → 最近玩 → 字母
  return [...list].sort((a, b) => {
    const fa = isFavorite(a.id) ? 0 : 1;
    const fb = isFavorite(b.id) ? 0 : 1;
    if (fa !== fb) return fa - fb;
    const ra = recent.find((e) => e.id === a.id)?.ts || 0;
    const rb = recent.find((e) => e.id === b.id)?.ts || 0;
    if (ra !== rb) return rb - ra;
    return a.name.localeCompare(b.name, 'zh');
  });
}

function renderGameList() {
  playCounts = loadPlayCounts();
  const filtered = games.filter(matchesGame);
  if (filtered.length === 0) {
    gameList.innerHTML = `
      <section class="game-nav-empty">
        <strong>没有找到匹配游戏</strong>
        <span>试试更短的关键词，或者切换到其他分类。</span>
      </section>
    `;
    return;
  }
  const sorted = sortGames(filtered);
  // 按分类分组（仅在"全部"视图下分组）
  if (activeCategory === 'all' && !searchText) {
    const groups = categoryOrder
      .filter((c) => c.key !== 'all' && c.key !== 'favorites' && c.key !== 'recent')
      .filter((c) => sorted.some((g) => categoryLabelMap[g.category] === c.key));
    gameList.innerHTML = groups
      .map((cat) => {
        const items = sorted.filter((g) => categoryLabelMap[g.category] === cat.key);
        return `
          <section class="game-nav-group">
            <header class="game-nav-group-title">${cat.label} <small>${items.length}</small></header>
            <div class="game-nav-grid">${items.map(renderNavItem).join('')}</div>
          </section>
        `;
      })
      .join('');
  } else {
    gameList.innerHTML = `<section class="game-nav-group"><div class="game-nav-grid">${sorted.map(renderNavItem).join('')}</div></section>`;
  }
}

function renderNavItem(game) {
  const fav = isFavorite(game.id);
  const plays = playCounts[game.id] || 0;
  const meta = plays >= 3 ? `常玩 ×${plays}` : plays > 0 ? `玩过 ×${plays}` : game.tag;
  return `
    <div class="game-nav-item ${game.id === activeGameId ? 'active' : ''}" data-game-id="${game.id}" role="button" tabindex="0" title="${game.name} · ${game.tag}">
      <button type="button" class="game-fav-pin" data-fav-id="${game.id}" aria-label="收藏" aria-pressed="${fav}">${fav ? '★' : '☆'}</button>
      <span class="game-nav-icon" aria-hidden="true">${game.icon}</span>
      <span class="game-nav-name"><span>${game.name}</span><small>${meta}</small></span>
    </div>
  `;
}

function updateTopbarFavorite() {
  const fav = isFavorite(activeGameId);
  if (topbarFavorite) {
    topbarFavorite.textContent = fav ? '★ 已收藏' : '☆ 收藏';
    topbarFavorite.classList.toggle('is-favorite', fav);
  }
  if (fabFavorite) {
    fabFavorite.textContent = fav ? '★' : '☆';
    fabFavorite.classList.toggle('is-favorite', fav);
    fabFavorite.hidden = !fav; // 仅收藏时显示
  }
}

let mountToken = 0;

function renderGameSkeleton(game) {
  gameShell.innerHTML = `
    <section class="panel game-loading" aria-busy="true" aria-label="${game.name} 正在加载">
      <div class="game-loading-hero">
        <span>${game.icon}</span>
        <div>
          <strong>${game.name}</strong>
          <small>${game.summary}</small>
        </div>
      </div>
      <div class="game-loading-board">
        <i></i><i></i><i></i><i></i>
      </div>
      <p>正在加载游戏模块…</p>
    </section>
  `;
}

async function mountGame(gameId) {
  const nextGame = gameById.get(gameId);
  if (!nextGame || !gameShell) {
    return;
  }
  const token = ++mountToken;

  if (activeInstance && typeof activeInstance.destroy === 'function') {
    try {
      const stats = typeof activeInstance.getResultStats === 'function' ? activeInstance.getResultStats() : {};
      recordResult(activeGameId, { ...stats, won: stats.won ?? false });
    } catch (err) {
      // 静默失败
    }
    activeInstance.destroy();
    activeInstance = null;
  }

  activeGameId = gameId;
  try {
    localStorage.setItem('lobby:lastGame', gameId);
  } catch {
    /* 忽略 */
  }
  history.replaceState(null, '', `#${gameId}`);
  document.body.dataset.status = 'running';
  gameTitle.textContent = `${nextGame.icon} ${nextGame.name}`;
  gameSubtitle.textContent = nextGame.summary;
  gameTag.textContent = nextGame.tag;
  renderGameList();
  updateTopbarFavorite();
  renderGameSkeleton(nextGame);

  try {
    const [mount] = await Promise.all([
      loadGame(gameId),
      loadGameStyles(gameId)
    ]);
    if (token !== mountToken) return;
    if (typeof mount !== 'function') throw new Error(`未找到 ${nextGame.name} 的启动模块`);
    gameShell.innerHTML = '';
    activeInstance = mount(gameShell);
    if (token !== mountToken) {
      activeInstance?.destroy?.();
      return;
    }
    gameShell.classList.remove('game-enter');
    void gameShell.offsetWidth;
    gameShell.classList.add('game-enter');
  } catch (err) {
    if (token !== mountToken) return;
    console.error("[Game Lobby] mount failed:", gameId, err);
    document.body.dataset.status = 'gameover';
    gameShell.innerHTML = `
      <div class="mount-error" style="padding:20px;border-radius:14px;background:rgba(255,90,90,0.12);border:1px solid rgba(255,90,90,0.4);color:#ffd0d0;margin:14px;">
        <h3 style="margin:0 0 8px 0;">⚠️ 游戏加载失败</h3>
        <p style="margin:0 0 8px 0;">${nextGame.name} 启动时出错：<code>${String(err && err.message || err)}</code></p>
        <button data-action="retry" type="button" style="padding:6px 12px;border-radius:8px;background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.2);color:#fff;cursor:pointer;">重试</button>
        <pre style="margin-top:10px;white-space:pre-wrap;font-size:11px;opacity:0.7;max-height:200px;overflow:auto;">${(err && err.stack || String(err)).replace(/</g, '&lt;')}</pre>
      </div>
    `;
    gameShell.querySelector('[data-action="retry"]')?.addEventListener('click', () => void mountGame(gameId));
    return;
  }
  markPlayed(gameId);
  updateRecent();

  if (isSidebarOverlayMode()) {
    setSidebarOpen(false);
  }
  if (window.innerWidth <= 768) {
    requestAnimationFrame(() => {
      gameShell.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
}

function isSidebarOverlayMode() {
  return window.matchMedia('(max-width: 980px)').matches;
}

function setSidebarOpen(open) {
  document.body.classList.toggle('sidebar-open', open);
  menuToggle?.setAttribute('aria-expanded', String(open));
  if (sidebarBackdrop) {
    sidebarBackdrop.hidden = !open;
  }
}

/* ============ 事件绑定 ============ */

gameSearch?.addEventListener('input', () => {
  searchText = gameSearch.value.trim().toLowerCase();
  if (searchClear) searchClear.hidden = !searchText;
  renderGameList();
});

searchClear?.addEventListener('click', () => {
  gameSearch.value = '';
  searchText = '';
  searchClear.hidden = true;
  renderGameList();
  gameSearch.focus();
});

categoryTabs?.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-category]');
  if (!(btn instanceof HTMLElement)) return;
  const cat = btn.dataset.category;
  if (cat === activeCategory) return;
  activeCategory = cat;
  saveLastCategory(cat);
  renderCategoryTabs();
  renderGameList();
});

gameList?.addEventListener('click', (event) => {
  // 收藏角标优先
  const favBtn = event.target.closest('.game-fav-pin');
  if (favBtn instanceof HTMLElement) {
    event.stopPropagation();
    const id = favBtn.dataset.favId;
    if (id) {
      toggleFavorite(id);
      flashHeart();
    }
    return;
  }

  const btn = event.target.closest('.game-nav-item');
  if (!(btn instanceof HTMLElement)) return;
  const id = btn.dataset.gameId;
  if (!id) {
    setSidebarOpen(false);
    return;
  }
  void mountGame(id);
  setSidebarOpen(false);
});

gameList?.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const item = event.target.closest('.game-nav-item');
  if (!(item instanceof HTMLElement)) return;
  // 收藏星自己是 button，交给原生 click
  if (event.target.classList.contains('game-fav-pin')) return;
  event.preventDefault();
  item.click();
});

gameList?.addEventListener('pointerover', (event) => {
  const item = event.target.closest('.game-nav-item');
  if (!(item instanceof HTMLElement) || !item.dataset.gameId) return;
  prefetchGame(item.dataset.gameId);
});

favoritesGrid?.addEventListener('click', (event) => {
  const remove = event.target.closest('.fav-tile-remove');
  if (remove instanceof HTMLElement) {
    event.stopPropagation();
    const id = remove.dataset.removeId;
    if (id) {
      toggleFavorite(id);
      flashHeart();
    }
    return;
  }
  const btn = event.target.closest('[data-game-id]');
  if (!(btn instanceof HTMLElement)) return;
  void mountGame(btn.dataset.gameId);
  setSidebarOpen(false);
});

recentList?.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-game-id]');
  if (!(btn instanceof HTMLElement)) return;
  void mountGame(btn.dataset.gameId);
  setSidebarOpen(false);
});

menuToggle?.addEventListener('click', () => {
  setSidebarOpen(!document.body.classList.contains('sidebar-open'));
});

sidebarBackdrop?.addEventListener('click', () => {
  setSidebarOpen(false);
});

function isTypingTarget(target) {
  return target instanceof HTMLElement && (
    target instanceof HTMLInputElement
    || target instanceof HTMLTextAreaElement
    || target instanceof HTMLSelectElement
    || target.isContentEditable
  );
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (!document.body.classList.contains('sidebar-open')) return;
    setSidebarOpen(false);
    return;
  }
  const wantsSearch = event.key === '/' || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k');
  if (!wantsSearch || isTypingTarget(event.target) || !gameSearch) return;
  event.preventDefault();
  if (isSidebarOverlayMode()) setSidebarOpen(true);
  gameSearch.focus();
  gameSearch.select();
});

topbarFavorite?.addEventListener('click', () => toggleFavorite(activeGameId));
fabFavorite?.addEventListener('click', () => toggleFavorite(activeGameId));

fullscreenToggle?.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await document.documentElement.requestFullscreen();
    }
  } catch {
    /* 部分浏览器不支持全屏，忽略 */
  }
});

window.addEventListener('resize', () => {
  if (activeInstance && typeof activeInstance.resize === 'function') {
    activeInstance.resize();
  }
});

/* ============ 反馈：收藏心形小弹 ============ */

function flashHeart() {
  if (!fabFavorite) return;
  fabFavorite.classList.remove('heartbeat');
  // 强制重排
  void fabFavorite.offsetWidth;
  fabFavorite.classList.add('heartbeat');
  window.setTimeout(() => fabFavorite.classList.remove('heartbeat'), 700);
}

function scheduleIdlePrefetch() {
  const ids = [...new Set([
    ...favorites.slice(0, 3),
    ...recent.slice(0, 2).map((entry) => entry.id)
  ])].filter((id) => id !== activeGameId && gameById.has(id) && !HEAVY_GAMES.has(id));
  if (!ids.length) return;
  const run = () => {
    ids.slice(0, 3).forEach((id, index) => {
      window.setTimeout(() => prefetchGame(id), index * 600);
    });
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 2500 });
  else window.setTimeout(run, 900);
}

/* ============ 启动 ============ */

if (gameCount) {
  gameCount.textContent = `共 ${games.length} 款游戏`;
}

updateFavorites();
updateRecent();
renderCategoryTabs();
renderGameList();
mountAchievementsUi(document);
void mountGame(activeGameId);
scheduleIdlePrefetch();
