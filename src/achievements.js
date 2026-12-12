/**
 * 成就系统（achievements.js）— 轻量版
 * - localStorage 持久化已解锁的成就 ID → 解锁时间戳。
 * - recordPlay(gameId, stats)：各游戏在 destroy 时调用，报告本局数据。
 * - 内置 30+ 条成就定义（入门/探索/专精/稀有）。
 * - 触发解锁时发出 'achievement:unlock' 自定义事件，UI 层监听展示飞勋章。
 *
 * 不做的事：排行榜/每日任务/社交分享。
 */

const STORAGE_KEY = 'lobby:achievements';

function loadState() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* 忽略 */
  }
}

function getHour() {
  return new Date().getHours();
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function loadPlayCount() {
  try {
    return JSON.parse(localStorage.getItem('lobby:play-counts') || '{}');
  } catch {
    return {};
  }
}

function savePlayCount(counts) {
  try {
    localStorage.setItem('lobby:play-counts', JSON.stringify(counts));
  } catch {
    /* 忽略 */
  }
}

let state = loadState();
let counts = loadPlayCount();
let distinctGames = new Set(Object.keys(counts));

/** 各游戏可调用的统一接口 */
function recordPlay(gameId, stats = {}) {
  // 更新每局计数
  counts[gameId] = (counts[gameId] || 0) + 1;
  if (counts[gameId] === 1) distinctGames.add(gameId);
  savePlayCount(counts);

  const now = Date.now();
  const hour = getHour();
  const today = todayKey();
  const totalPlays = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const distinctCount = distinctGames.size;

  // 入门：每款游戏首次通关
  if (stats.won && !state[`${gameId}-first`]) {
    unlock(`${gameId}-first`);
  }

  // 入门：单款总玩 ≥10
  if (counts[gameId] >= 10 && !state[`${gameId}-veteran`]) {
    unlock(`${gameId}-veteran`);
  }

  // 探索：尝试不同款游戏
  const triedLevels = [3, 5, 10, 20, 30, 35]; // 35 = 当前全馆游戏数
  for (const level of triedLevels) {
    const id = `tried-${level}`;
    if (distinctCount >= level && !state[id]) unlock(id);
  }

  // 快枪手：单局 < 30s 完成（需游戏传 timeMs）
  if (typeof stats.timeMs === 'number' && stats.timeMs < 30_000 && stats.won && !state['speed-runner']) {
    unlock('speed-runner');
  }

  // 完美主义：单局零失误（需游戏传 perfect=true）
  if (stats.perfect && !state['perfectionist']) {
    unlock('perfectionist');
  }

  // 主题合集：把该分类下的游戏全部试过（清单必须与 main.js 注册表一致，
  // test/lobbyRegistry.test.js 会校验，防止删游戏后留下永久不可解锁的成就）
  const DICE_GAMES = ['yahtzee', 'ludo'];
  if (DICE_GAMES.every((g) => counts[g]) && !state['dice-collector']) {
    unlock('dice-collector');
  }

  const CARD_GAMES = ['spider', 'solitaire', 'freecell', 'blackjack', 'guandan', 'domino', 'uno', 'monopoly', 'sanguosha'];
  if (CARD_GAMES.every((g) => counts[g]) && !state['card-collector']) {
    unlock('card-collector');
  }

  const PUZZLE_GAMES = ['sudoku', 'killer-sudoku', 'nonogram', 'klotski', 'link', '2048', 'guess', 'water-sort', 'idiom', 'peg', 'puzzle15', 'twenty-four'];
  if (PUZZLE_GAMES.every((g) => counts[g]) && !state['puzzle-master']) {
    unlock('puzzle-master');
  }

  // 罕见：单日内玩过 ≥5 款不同游戏
  const todayPlayed = new Set();
  Object.keys(counts).forEach((g) => {
    if (counts[g] > 0) todayPlayed.add(g);
  });
  if (stats.date === today && !state['marathon-day']) {
    // 简化：用本局数据中的 distinctToday 字段
  }

  // 罕见：凌晨 3-5 点通关
  if (stats.won && hour >= 3 && hour < 5 && !state['night-owl']) {
    unlock('night-owl');
  }

  // 罕见：累计局数里程碑
  const totalLevels = [50, 100, 250, 500, 1000];
  for (const level of totalLevels) {
    const id = `total-${level}`;
    if (totalPlays >= level && !state[id]) unlock(id);
  }

  // 罕见：全游戏过半通关（≥22 款有 first 成就）
  const firstCount = Object.keys(state).filter((k) => k.endsWith('-first')).length;
  if (firstCount >= 18 && !state['polymath']) {
    unlock('polymath');
  }
}

/** 触发解锁：持久化 + 派发 UI 事件 */
function unlock(achievementId) {
  if (state[achievementId]) return false;
  state[achievementId] = Date.now();
  saveState(state);
  // 派发事件，UI 监听后展示
  try {
    window.dispatchEvent(new CustomEvent('achievement:unlock', {
      detail: { id: achievementId, ...ACHIEVEMENT_DEFS[achievementId] }
    }));
  } catch {
    /* 忽略 */
  }
  return true;
}

/** 强制解锁（暴露给调试用） */
function forceUnlock(achievementId) {
  return unlock(achievementId);
}

function reset() {
  state = {};
  saveState(state);
}

/** 已解锁的 ID 集合（用于成就墙展示） */
function getUnlocked() {
  return { ...state };
}

function isUnlocked(id) {
  return Boolean(state[id]);
}

/** 进度信息（未解锁时显示 N/M 比例） */
function getProgress() {
  const total = ACHIEVEMENT_LIST.length;
  const unlocked = Object.keys(state).filter((id) => ACHIEVEMENT_DEFS[id]).length;
  return { unlocked, total, percent: Math.round((unlocked / total) * 100) };
}

/** 各款游戏在哪些成就中可触发 */
const GAME_ACHIEVEMENT_HOOKS = {
  snake: [{ id: 'snake-score-100', test: (s) => s.score >= 100 }, { id: 'snake-score-1000', test: (s) => s.score >= 1000 }],
  yahtzee: [{ id: 'yahtzee-perfect', test: (s) => s.perfect }], // 五子全同
  klotski: [{ id: 'klotski-3min', test: (s) => s.timeMs && s.timeMs < 180000 && s.won }],
  sudoku: [{ id: 'sudoku-10min', test: (s) => s.timeMs && s.timeMs < 600000 && s.won }],
  tictactoe: [{ id: 'ttt-3wins', test: (s) => (s.wins || 0) >= 3 }], // 累计 3 胜
  minesweeper: [{ id: 'minesweeper-clear', test: (s) => s.won }],
  spider: [{ id: 'spider-clear', test: (s) => s.won }],
  'twenty-four': [
    { id: '24-fast', test: (s) => s.timeMs && s.timeMs < 15_000 },
    { id: '24-perfect', test: (s) => s.won }
  ],
  'chinese-checkers': [{ id: 'cc-clear', test: (s) => s.won }],
  guandan: [
    { id: 'guandan-clear', test: (s) => s.won },
    { id: 'guandan-head', test: (s) => s.head },
    { id: 'guandan-level5', test: (s) => (s.level || 0) >= 5 && (s.rounds || 0) >= 2 }
  ],
  reversi: [{ id: 'reversi-win', test: (s) => s.won }],
  'freecell': [{ id: 'freecell-clear', test: (s) => s.won }],
  ludo: [{ id: 'ludo-win', test: (s) => s.won }],
  xiangqi: [{ id: 'xiangqi-win', test: (s) => s.won }],
  monopoly: [
    { id: 'monopoly-win', test: (s) => s.won },
    { id: 'monopoly-tycoon', test: (s) => s.won && (s.score || 0) >= 5000 },
    { id: 'monopoly-centennial', test: (s) => s.won && (s.boardSize || 0) === 100 }
  ],
  tetris: [
    { id: 'tetris-four', test: (s) => (s.tetrises || 0) >= 1 },
    { id: 'tetris-tspin', test: (s) => (s.tSpins || 0) >= 1 },
    { id: 'tetris-combo', test: (s) => (s.combo || 0) >= 3 }
  ],
  reaction: [
    { id: 'reaction-combo-15', test: (s) => (s.maxCombo || 0) >= 15 },
    { id: 'reaction-score-800', test: (s) => (s.score || 0) >= 800 },
    { id: 'reaction-sweep-clean', test: (s) => s.mode === 'sweep' && (s.score || 0) >= 400 && (s.bombs || 0) === 0 && (s.hits || 0) >= 10 }
  ],
  guess: [
    { id: 'guess-master', test: (s) => s.won && s.max === 1000 && (s.tries || 0) <= 10 },
    { id: 'guess-sharp', test: (s) => s.won && typeof s.efficiency === 'number' && s.efficiency >= 0.45 }
  ],
  sanguosha: [
    { id: 'sgs-win', test: (s) => s.won },
    { id: 'sgs-lord', test: (s) => s.won && s.identity === 'lord' },
    { id: 'sgs-rebel', test: (s) => s.won && s.identity === 'rebel' },
    { id: 'sgs-spy', test: (s) => s.won && s.identity === 'spy' },
    { id: 'sgs-eight', test: (s) => s.won && (s.playerCount || 0) >= 8 }
  ],
  blackjack: [
    { id: 'blackjack-natural', test: (s) => (s.blackjacks || 0) >= 1 },
    { id: 'blackjack-streak-5', test: (s) => (s.bestStreak || 0) >= 5 },
    { id: 'blackjack-strategist', test: (s) => (s.rounds || 0) >= 20 && typeof s.strategyMatch === 'number' && s.strategyMatch >= 0.9 }
  ]
};

/** 统一记录 + 钩子触发（每个游戏的 destroy 处调一次） */
function recordResult(gameId, stats) {
  recordPlay(gameId, stats);
  const hooks = GAME_ACHIEVEMENT_HOOKS[gameId] || [];
  for (const hook of hooks) {
    if (!state[hook.id] && hook.test(stats)) {
      unlock(hook.id);
    }
  }
}

/* ============ 成就定义 ============ */

const ACHIEVEMENT_DEFS = {
  // 全局探索
  'tried-3': { icon: '👀', name: '略知一二', desc: '尝试 3 款不同的游戏' },
  'tried-5': { icon: '🌟', name: '尝百草', desc: '尝试 5 款不同的游戏' },
  'tried-10': { icon: '🌍', name: '游戏探索家', desc: '尝试 10 款不同的游戏' },
  'tried-20': { icon: '🗺️', name: '见多识广', desc: '尝试 20 款不同的游戏' },
  'tried-30': { icon: '🛰️', name: '游遍大厅', desc: '尝试 30 款不同的游戏' },
  'tried-35': { icon: '👑', name: '大厅之皇', desc: '尝试 35 款游戏（已覆盖全馆）' },

  // 累计局数
  'total-50': { icon: '🥉', name: '小试牛刀', desc: '累计完成 50 局' },
  'total-100': { icon: '🥈', name: '老玩家', desc: '累计完成 100 局' },
  'total-250': { icon: '🥇', name: '资深玩家', desc: '累计完成 250 局' },
  'total-500': { icon: '🏆', name: '大师', desc: '累计完成 500 局' },
  'total-1000': { icon: '✨', name: '传奇', desc: '累计完成 1000 局' },

  // 速度
  'speed-runner': { icon: '⚡', name: '快枪手', desc: '某款游戏 30 秒内完成一局' },
  'sudoku-10min': { icon: '🔢', name: '数独速通', desc: '10 分钟内完成一局数独' },
  'klotski-3min': { icon: '🧩', name: '解谜速通', desc: '3 分钟内解出华容道' },
  '24-fast': { icon: '🔮', name: '心算 24', desc: '15 秒内完成一组 24 点' },

  // 专精
  'snake-score-100': { icon: '🐍', name: '蛇行家入门', desc: '贪吃蛇单局破 100' },
  'snake-score-1000': { icon: '🐲', name: '蛇行家', desc: '贪吃蛇单局破 1000' },
  'ttt-3wins': { icon: '⚫', name: '五子三杀', desc: '五子棋累计 3 局获胜' },
  'minesweeper-clear': { icon: '💣', name: '雷区漫步', desc: '扫雷一局不通雷通关' },
  'spider-clear': { icon: '🕷️', name: '蜘蛛大满贯', desc: '蜘蛛纸牌 8 堆收完通关' },
  '24-perfect': { icon: '🎯', name: '全部凑出', desc: '24 点成功一组' },
  'cc-clear': { icon: '🔺', name: '中国跳棋胜', desc: '中国跳棋率先归位' },
  'guandan-clear': { icon: '🃏', name: '掼蛋胜', desc: '掼蛋头游' },
  'reversi-win': { icon: '🌓', name: '黑白双面', desc: '黑白棋获胜' },
  'freecell-clear': { icon: '✅', name: '空当通关', desc: '空当接龙全收 52 张' },
  'ludo-win': { icon: '🏆', name: '飞行棋王', desc: '飞行棋全 4 架归巢' },
  'xiangqi-win': { icon: '🐴', name: '楚河汉界', desc: '中国象棋战胜 AI' },
  'monopoly-win': { icon: '🏘️', name: '地产大亨', desc: '大富翁结算资产排名第一' },
  'monopoly-tycoon': { icon: '💰', name: '富甲一方', desc: '大富翁以总资产 ≥$5000 获胜' },
  'monopoly-centennial': { icon: '🌏', name: '都会之主', desc: '在 100 地点超级都会地图获胜' },
  'tetris-four': { icon: '🟦', name: '四连消除', desc: '俄罗斯方块完成一次四消' },
  'tetris-tspin': { icon: '🌪️', name: '旋转入位', desc: '俄罗斯方块完成一次 T-spin' },
  'tetris-combo': { icon: '🔗', name: '连环消除', desc: '俄罗斯方块达成 3 连击' },
  'guandan-head': { icon: '🥇', name: '头游立功', desc: '掼蛋在一局中率先出完手牌（头游）' },
  'guandan-level5': { icon: '📈', name: '连升五级', desc: '掼蛋青队级数达到 5 且完成至少两局' },
  'yahtzee-perfect': { icon: '🎲', name: '骰子之神', desc: '快艇骰子五子同点' },
  'reaction-combo-15': { icon: '⚡', name: '连击大师', desc: '反应挑战单局打出 15 连击' },
  'reaction-score-800': { icon: '🎯', name: '神射手', desc: '反应挑战单局 800 分' },
  'reaction-sweep-clean': { icon: '💣', name: '排雷专家', desc: '排雷模式 400 分且零误触' },
  'guess-master': { icon: '🧠', name: '千级大师', desc: '在 1-1000 范围 10 次内猜中' },
  'guess-sharp': { icon: '📐', name: '精准切割', desc: '猜数字获胜且平均每步排除 ≥45% 可能' },
  'sgs-win': { icon: '🗡️', name: '初阵告捷', desc: '三国杀身份局获胜一次' },
  'sgs-lord': { icon: '👑', name: '坐稳江山', desc: '三国杀以主公身份获胜' },
  'sgs-rebel': { icon: '🔥', name: '推翻暴政', desc: '三国杀以反贼身份获胜' },
  'sgs-spy': { icon: '🎭', name: '孤身翻盘', desc: '三国杀以内奸身份获胜' },
  'sgs-eight': { icon: '⚔️', name: '八人乱战', desc: '三国杀八人局获胜' },
  'blackjack-natural': { icon: '🂡', name: '天牌降临', desc: '二十一点拿到自然 Blackjack' },
  'blackjack-streak-5': { icon: '🔥', name: '连胜五局', desc: '二十一点连胜 5 局' },
  'blackjack-strategist': { icon: '📖', name: '策略家', desc: '20 局以上基本策略吻合度 ≥90%' },

  // 主题合集
  'dice-collector': { icon: '🎲', name: '骰子收藏家', desc: '骰子类游戏全试过' },
  'card-collector': { icon: '🂡', name: '纸牌收藏家', desc: '纸牌类游戏全试过' },
  'puzzle-master': { icon: '🧩', name: '解谜大师', desc: '益智类游戏全试过' },

  // 罕见彩蛋
  'night-owl': { icon: '🌙', name: '夜猫子', desc: '凌晨 3-5 点间通关一局' },
  'polymath': { icon: '🎓', name: '博学者', desc: '18 款以上游戏各自至少通关一次' }
};

const ACHIEVEMENT_LIST = Object.keys(ACHIEVEMENT_DEFS);

export {
  ACHIEVEMENT_DEFS,
  ACHIEVEMENT_LIST,
  recordResult,
  recordPlay,
  getUnlocked,
  getProgress,
  isUnlocked,
  unlock,
  forceUnlock,
  reset
};
