import { create2048Game } from './game2048.js';
import { createBaseballGame } from './baseballGame.js';
import { createBattleshipGame } from './battleshipGame.js';
import { createBlackjackGame } from './blackjackGame.js';
import { createBreakoutGame } from './breakoutGame.js';
import { createBridgeGame } from './bridgeGame.js';
import { createCheckersGame } from './checkersGame.js';
import { createChineseCheckersGame } from './chineseCheckersGame.js';
import { createDominoGame } from './dominoGame.js';
import { createDotsGame } from './dotsGame.js';
import { createFreecellGame } from './freecellGame.js';
import { createGuessNumberGame } from './guessNumberGame.js';
import { createGuandanGame } from './guandanGame.js';
import { createIdiomGame } from './idiomGame.js';
import { createKlotskiGame } from './klotskiGame.js';
import { createLinkGame } from './linkGame.js';
import { createLightsGame } from './lightsGame.js';
import { createLudoGame } from './ludoGame.js';
import { createMazeGame } from './mazeGame.js';
import { createMemoryGame } from './memoryGame.js';
import { createMinesweeperGame } from './minesweeperGame.js';
import { createMonopolyGame } from './monopolyGame.js';
import { createPegSolitaireGame } from './pegSolitaireGame.js';
import { createPuzzle15Game } from './puzzle15Game.js';
import { createReactionGame } from './reactionGame.js';
import { createReversiGame } from './reversiGame.js';
import { createSimonGame } from './simonGame.js';
import { createSnakeGame } from './snakeGame.js';
import { createSnakesLaddersGame } from './snakesLaddersGame.js';
import { createSokobanGame } from './sokobanGame.js';
import { createSolitaireGame } from './solitaireGame.js';
import { createSpiderGame } from './spiderGame.js';
import { createSudokuGame } from './sudokuGame.js';
import { createTetrisGame } from './tetrisGame.js';
import { createTicTacToeGame } from './tictactoeGame.js';
import { createTwentyFourGame } from './twentyFourGame.js';
import { createWaterSortGame } from './waterSortGame.js';
import { createWhackGame } from './whackGame.js';
import { createXiangqiGame } from './xiangqiGame.js';
import { createYahtzeeGame } from './yahtzeeGame.js';
import { recordResult, getProgress, isUnlocked } from './achievements.js';
import { mountAchievementsUi } from './achievementsUi.js';

const gameList = document.querySelector('#game-list');
const gameFilters = document.querySelector('#game-filters');
const gameSearch = document.querySelector('#game-search');
const gameTitle = document.querySelector('#game-title');
const gameSubtitle = document.querySelector('#game-subtitle');
const gameTag = document.querySelector('#game-tag');
const gameShell = document.querySelector('#game-shell');
const gameCount = document.querySelector('#game-count');
const stage = document.querySelector('.stage');
const sidebar = document.querySelector('#sidebar');
const sidebarBackdrop = document.querySelector('#sidebar-backdrop');
const menuToggle = document.querySelector('#menu-toggle');
const fullscreenToggle = document.querySelector('#fullscreen-toggle');

const games = [
  {
    id: 'snake',
    name: '经典贪吃蛇',
    icon: '🐍',
    tag: '街机',
    category: '街机动作',
    keywords: ['蛇', '方向键', '生存', '滑动'],
    summary: '经典生存吃分，手机上直接滑动操控。',
    mount: createSnakeGame
  },
  {
    id: 'reaction',
    name: '反应挑战',
    icon: '⚡',
    tag: '手速',
    category: '街机动作',
    keywords: ['点击', '反应', '限时'],
    summary: '20 秒内尽可能多地点击目标。',
    mount: createReactionGame
  },
  {
    id: 'whack',
    name: '打地鼠',
    icon: '🔨',
    tag: '反应',
    category: '街机动作',
    keywords: ['点击', '反应', '目标'],
    summary: '在限时内尽量多击中冒出的目标。',
    mount: createWhackGame
  },
  {
    id: 'breakout',
    name: '打砖块',
    icon: '🧱',
    tag: '街机',
    category: '街机动作',
    keywords: ['弹球', '砖块', '挡板', '触屏'],
    summary: '手指拖动挡板反弹小球，击碎全部砖块通关。',
    mount: createBreakoutGame
  },
  {
    id: 'maze',
    name: '迷宫脱出',
    icon: '🌀',
    tag: '闯关',
    category: '街机动作',
    keywords: ['迷宫', '迷雾', '探索', '方向键'],
    summary: '迷雾迷宫：只看清周围一格，凭记忆找到出口。',
    mount: createMazeGame
  },
  {
    id: 'sokoban',
    name: '推箱子',
    icon: '📦',
    tag: '闯关',
    category: '街机动作',
    keywords: ['箱子', '关卡', '移动'],
    summary: '把箱子逐个推进目标点，支持键盘和屏幕按钮。',
    mount: createSokobanGame
  },
  {
    id: 'memory',
    name: '纹章翻牌',
    icon: '🎴',
    tag: '益智',
    category: '益智谜题',
    keywords: ['配对', '翻牌', '记忆'],
    summary: '20 张纹章翻牌配对，尽量用更少步数清空牌面。',
    mount: createMemoryGame
  },
  {
    id: 'lights',
    name: '熄灯谜阵',
    icon: '💡',
    tag: '逻辑',
    category: '益智谜题',
    keywords: ['开关', '逻辑', '点灯'],
    summary: '点击切换灯阵，把全盘熄灭。',
    mount: createLightsGame
  },
  {
    id: 'sudoku',
    name: '数独',
    icon: '9️⃣',
    tag: '数字',
    category: '益智谜题',
    keywords: ['数字', '九宫格', '填数'],
    summary: '填写 1-9，完成整盘数独。',
    mount: createSudokuGame
  },
  {
    id: 'puzzle15',
    name: '数字华容道',
    icon: '🔀',
    tag: '益智',
    category: '益智谜题',
    keywords: ['滑块', '拼图', '15'],
    summary: '4x4 滑块拼图，把 1 到 15 依次归位。',
    mount: createPuzzle15Game
  },
  {
    id: 'klotski',
    name: '华容道',
    icon: '🧩',
    tag: '滑块',
    category: '益智谜题',
    keywords: ['华容道', '曹操', '滑块', '横刀立马'],
    summary: '经典「横刀立马」开局，送曹操逃出出口。',
    mount: createKlotskiGame,
    isNew: true
  },
  {
    id: 'link',
    name: '连连看',
    icon: '🔗',
    tag: '经典',
    category: '益智谜题',
    keywords: ['配对', '消除', '图块'],
    summary: '10x12 图块阵列，两次转折内连通相同图块即可消除。',
    mount: createLinkGame
  },
  {
    id: '2048',
    name: '数字合并',
    icon: '🔢',
    tag: '合成',
    category: '益智谜题',
    keywords: ['2048', '数字', '滑动'],
    summary: '滑动数字方块，合成更大的数字，手机上滑屏即玩。',
    mount: create2048Game
  },
  {
    id: 'guess',
    name: '猜数字',
    icon: '🎯',
    tag: '轻松',
    category: '益智谜题',
    keywords: ['数字', '猜谜', '区间'],
    summary: '在 1 到 100 之间猜出隐藏数字。',
    mount: createGuessNumberGame
  },
  {
    id: 'simon',
    name: '记忆音序',
    icon: '🎵',
    tag: '记忆',
    category: '益智谜题',
    keywords: ['记忆', '顺序', '色块'],
    summary: '5x5 记忆阵列，按系统闪烁顺序逐步复现。',
    mount: createSimonGame
  },
  {
    id: 'water-sort',
    name: '水排序',
    icon: '🧪',
    tag: '休闲',
    category: '益智谜题',
    keywords: ['颜色', '试管', '排序'],
    summary: '把不同颜色液体倒回各自试管，全部归位即可通关。',
    mount: createWaterSortGame
  },
  {
    id: 'minesweeper',
    name: '扫雷',
    icon: '💣',
    tag: '策略',
    category: '棋盘策略',
    keywords: ['雷区', '旗帜', '推理', '长按'],
    summary: '20x20 雷区，手机长按或插旗模式标记地雷。',
    mount: createMinesweeperGame
  },
  {
    id: 'tictactoe',
    name: '五子棋',
    icon: '⚫',
    tag: '双人',
    category: '棋盘策略',
    keywords: ['棋盘', '五连', '对战'],
    summary: '15x15 标准棋盘，黑白双方先连成 5 子获胜。',
    mount: createTicTacToeGame
  },
  {
    id: 'reversi',
    name: '黑白棋',
    icon: '🌓',
    tag: '策略',
    category: '棋盘策略',
    keywords: ['翻转', '棋子', '对战'],
    summary: '8x8 本地双人对战，翻转更多棋子赢下棋局。',
    mount: createReversiGame
  },
  {
    id: 'xiangqi',
    name: '中国象棋',
    icon: '🐴',
    tag: '棋类',
    category: '棋盘策略',
    keywords: ['象棋', '楚河汉界', '将帅', 'AI'],
    summary: '完整规则人机对弈，点子走棋带合法落点提示。',
    mount: createXiangqiGame,
    isNew: true
  },
  {
    id: 'battleship',
    name: '海战棋',
    icon: '🚢',
    tag: '推理',
    category: '棋盘策略',
    keywords: ['海战', '战舰', 'Battleship', '开火'],
    summary: '布阵开火搜索敌舰，和跳格 AI 来场炮战对决。',
    mount: createBattleshipGame,
    isNew: true
  },
  {
    id: 'dots',
    name: '点格棋',
    icon: '✏️',
    tag: '对战',
    category: '棋盘策略',
    keywords: ['点格', '连线', '占地', '人机'],
    summary: '连线围格占地盘，支持人机对战和双人同屏。',
    mount: createDotsGame
  },
  {
    id: 'idiom',
    name: '猜成语',
    icon: '🀄',
    tag: '文字',
    category: '益智谜题',
    keywords: ['成语', '文字', 'Wordle', '猜词'],
    summary: '成语版 Wordle：6 次机会，按颜色提示锁定四字答案。',
    mount: createIdiomGame,
    isNew: true
  },
  {
    id: 'peg',
    name: '孔明棋',
    icon: '⚪',
    tag: '单人棋',
    category: '益智谜题',
    keywords: ['孔明棋', '独立钻石', '跳棋', '单身贵族'],
    summary: '十字棋盘跳子吃子，挑战只剩一颗且位居中心。',
    mount: createPegSolitaireGame,
    isNew: true
  },
  {
    id: 'yahtzee',
    name: '快艇骰子',
    icon: '🎲',
    tag: '骰子',
    category: '骰子桌游',
    keywords: ['骰子', 'Yahtzee', '快艇', '计分'],
    summary: '13 轮掷骰组牌型，锁骰定计分卡，冲 63 分奖励。',
    mount: createYahtzeeGame,
    isNew: true
  },
  {
    id: 'snakes-ladders',
    name: '蛇梯棋',
    icon: '🪜',
    tag: '骰子',
    category: '骰子桌游',
    keywords: ['蛇梯棋', '梯子', '赛跑', '骰子'],
    summary: '掷骰爬梯避蛇，抢先精确抵达第 100 格。',
    mount: createSnakesLaddersGame,
    isNew: true
  },
  {
    id: 'guandan',
    name: '掼蛋',
    icon: '🃏',
    tag: '卡牌',
    category: '纸牌桌游',
    keywords: ['掼蛋', '逢人配', '升级', '2v2', '江苏'],
    summary: '江苏休闲规则人机 2v2，能压可不压，逢人配变牌、进贡升级。',
    mount: createGuandanGame,
    isNew: true
  },
  {
    id: 'spider',
    name: '蜘蛛纸牌',
    icon: '🕷️',
    tag: '卡牌',
    category: '纸牌桌游',
    keywords: ['蜘蛛', '接龙', '纸牌', '牌堆'],
    summary: '入门单花色起步，带提示与撤销的休闲蜘蛛接龙。',
    mount: createSpiderGame,
    isNew: true
  },
  {
    id: 'tetris',
    name: '俄罗斯方块',
    icon: '🟦',
    tag: '街机',
    category: '街机动作',
    keywords: ['俄罗斯方块', 'Tetris', '消行', '方块'],
    summary: '经典 7-bag 出牌 + SRS 旋转 + 硬降/软降 + 暂存 + 等级。',
    mount: createTetrisGame,
    isNew: true
  },
  {
    id: 'p15-upgrade',
    name: '数字拼图',
    icon: '🔢',
    tag: '滑块',
    category: '益智谜题',
    keywords: ['拼图', '15puzzle', '滑块', '数字'],
    summary: '4×4 滑动数字拼图：合法洗牌 + 错位高亮 + 步数计时。',
    mount: createPuzzle15Game,
    isNew: true
  },
  {
    id: 'chinese-checkers',
    name: '中国跳棋',
    icon: '🔺',
    tag: '跳棋',
    category: '棋盘策略',
    keywords: ['中国跳棋', '六角星', '跳棋', '连跳'],
    summary: '6 角星形棋盘 + 普通走/跳走 + AI 对手，全部归位即胜。',
    mount: createChineseCheckersGame,
    isNew: true
  },
  {
    id: 'memory-upgrade',
    name: '记忆翻牌',
    icon: '🃁',
    tag: '记忆',
    category: '益智谜题',
    keywords: ['记忆', '翻牌', '配对', '3 档难度', '3 种主题'],
    summary: '4×4 / 5×4 / 6×6 三档，emoji/字母/数字 主题，记录最佳步数。',
    mount: createMemoryGame,
    isNew: true
  },
  {
    id: 'freecell',
    name: '空当接龙',
    icon: '🃏',
    tag: '纸牌',
    category: '纸牌桌游',
    keywords: ['空当接龙', 'FreeCell', '接龙', '花色堆'],
    summary: '经典空当接龙：4 个回收格 + 4 个花色堆，自动收集 + 悔棋。',
    mount: createFreecellGame,
    isNew: true
  },
  {
    id: 'domino',
    name: '多米诺',
    icon: '🁢',
    tag: '骨牌',
    category: '纸牌桌游',
    keywords: ['多米诺', '接龙', '骨牌', '双6'],
    summary: '双 6 骨牌经典接龙：人机对战，摸底/过牌/精确拼连。',
    mount: createDominoGame,
    isNew: true
  },
  {
    id: 'checkers',
    name: '跳棋',
    icon: '🔴',
    tag: '跳棋',
    category: '纸牌桌游',
    keywords: ['跳棋', 'checkers', '斜跳', '成王'],
    summary: '8×8 西洋跳棋：斜跳吃子 + 强制连吃 + 到底线升王。',
    mount: createCheckersGame,
    isNew: true
  },
  {
    id: 'twenty-four',
    name: '24 点',
    icon: '🔢',
    tag: '计算',
    category: '益智谜题',
    keywords: ['24点', '算术', '口算', '凑数'],
    summary: '4 张牌用 + - × ÷ 凑 24，提示解法、自动换题。',
    mount: createTwentyFourGame,
    isNew: true
  },
  {
    id: 'ludo',
    name: '飞行棋',
    icon: '🛫',
    tag: '骰子',
    category: '骰子桌游',
    keywords: ['飞行棋', 'Ludo', '骰子', '赛跑'],
    summary: '4 色经典飞行棋：骰出 6 起飞 + 撞飞对手 + 精确归巢。',
    mount: createLudoGame,
    isNew: true
  },
  {
    id: 'baseball',
    name: '9 人棒球',
    icon: '⚾',
    tag: '体育',
    category: '骰子桌游',
    keywords: ['棒球', '投打', '9 局', '垒包'],
    summary: '简化 9 局棒球：投打撞撞，3 outs 换边，9 局高者胜。',
    mount: createBaseballGame,
    isNew: true
  },
  {
    id: 'monopoly',
    name: '大富翁',
    icon: '🏘️',
    tag: '经营',
    category: '纸牌桌游',
    keywords: ['大富翁', 'Monopoly', '投骰', '买地', '收租'],
    summary: '人机 2 人经营：投骰走 16 格跑道，购地收租，破产出局。',
    mount: createMonopolyGame,
    isNew: true
  },
  {
    id: 'blackjack',
    name: '二十一点',
    icon: '🃏',
    tag: '卡牌',
    category: '纸牌桌游',
    keywords: ['21点', '庄家', '要牌'],
    summary: '要牌或停牌，和庄家比谁更接近 21 点。',
    mount: createBlackjackGame
  },
  {
    id: 'bridge',
    name: '五张梭哈',
    icon: '♣️',
    tag: '卡牌',
    category: '纸牌桌游',
    keywords: ['扑克', '牌型', '开牌'],
    summary: '发五张牌后可换最多 3 张，按牌型高低开牌决胜。',
    mount: createBridgeGame
  },
  {
    id: 'solitaire',
    name: '纸牌接龙',
    icon: '♠️',
    tag: '卡牌',
    category: '纸牌桌游',
    keywords: ['扑克', '接龙', '基础堆'],
    summary: '经典单人接龙，抽牌、移牌并把牌送入基础堆。',
    mount: createSolitaireGame
  }
];

const categoryOrder = ['全部', '街机动作', '益智谜题', '棋盘策略', '骰子桌游', '纸牌桌游'];

let activeGameId = games[0].id;
let activeInstance = null;
let activeCategory = '全部';
let searchText = '';

function normalize(text) {
  return text.toLowerCase().trim();
}

function matchesGame(game) {
  if (activeCategory !== '全部' && game.category !== activeCategory) {
    return false;
  }

  if (!searchText) {
    return true;
  }

  const haystack = normalize([
    game.name,
    game.summary,
    game.tag,
    game.category,
    ...(game.keywords || [])
  ].join(' '));

  return haystack.includes(searchText);
}

function getVisibleGames() {
  return games.filter(matchesGame);
}

function ensureActiveGameVisible() {
  const visibleGames = getVisibleGames();
  if (visibleGames.some((game) => game.id === activeGameId)) {
    return;
  }
  if (visibleGames.length > 0) {
    mountGame(visibleGames[0].id);
  }
}

function renderFilters() {
  if (!gameFilters) {
    return;
  }

  const counts = new Map(categoryOrder.map((category) => [category, 0]));
  counts.set('全部', games.length);
  games.forEach((game) => {
    counts.set(game.category, (counts.get(game.category) || 0) + 1);
  });

  gameFilters.innerHTML = categoryOrder.map((category) => `
    <button
      type="button"
      class="game-filter-chip ${category === activeCategory ? 'active' : ''}"
      data-filter="${category}"
    >
      <span>${category}</span>
      <small>${counts.get(category) || 0}</small>
    </button>
  `).join('');
}

function renderGameList() {
  if (!gameList) {
    return;
  }

  const visibleGames = getVisibleGames();

  if (visibleGames.length === 0) {
    gameList.innerHTML = `
      <section class="game-nav-empty">
        <strong>没有找到匹配游戏</strong>
        <span>试试更短的关键词，或者切换到其他分类。</span>
      </section>
    `;
    return;
  }

  const groups = categoryOrder
    .filter((category) => category !== '全部')
    .map((category) => ({
      category,
      items: visibleGames.filter((game) => game.category === category)
    }))
    .filter((group) => group.items.length > 0);

  gameList.innerHTML = groups.map((group) => `
    <section class="game-nav-group">
      <header class="game-nav-group-title">${group.category}</header>
      <div class="game-nav-group-list">
        ${group.items.map((game) => `
          <button type="button" class="game-nav-item ${game.id === activeGameId ? 'active' : ''}" data-game-id="${game.id}">
            <span class="game-nav-icon" aria-hidden="true">${game.icon || '🎮'}</span>
            <span class="game-nav-body">
              <span class="game-nav-head">
                <span class="game-nav-name">${game.name}</span>
                <span class="game-nav-badges">
                  ${game.isNew ? '<span class="game-badge new">新</span>' : ''}
                  <span class="game-badge tag">${game.tag}</span>
                </span>
              </span>
              <span class="game-nav-summary">${game.summary}</span>
            </span>
          </button>
        `).join('')}
      </div>
    </section>
  `).join('');
}

function setSidebarOpen(open) {
  document.body.classList.toggle('sidebar-open', open);
  menuToggle?.setAttribute('aria-expanded', String(open));
  if (sidebarBackdrop) {
    sidebarBackdrop.hidden = !open;
  }
}

function isSidebarOverlayMode() {
  return window.matchMedia('(max-width: 980px)').matches;
}

function mountGame(gameId) {
  const nextGame = games.find((entry) => entry.id === gameId);
  if (!nextGame || !gameShell) {
    return;
  }

  if (activeInstance && typeof activeInstance.destroy === 'function') {
    try {
      if (activeGameId) {
        const stats = activeInstance.getResultStats ? activeInstance.getResultStats() : {};
        recordResult(activeGameId, { ...stats, timeMs: stats.timeMs ?? Date.now() - (window.__lobbyStart || Date.now()), won: stats.won ?? false });
      }
    } catch (err) {
      // 静默失败
    }
    activeInstance.destroy();
  }

  activeGameId = gameId;
  document.body.dataset.status = 'running';
  gameTitle.textContent = `${nextGame.icon || ''} ${nextGame.name}`.trim();
  gameSubtitle.textContent = nextGame.summary;
  gameTag.textContent = nextGame.tag;
  gameShell.innerHTML = '';
  activeInstance = nextGame.mount(gameShell);
  renderGameList();

  if (isSidebarOverlayMode()) {
    setSidebarOpen(false);
  }

  if (window.innerWidth <= 640) {
    requestAnimationFrame(() => {
      stage?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
}

gameList?.addEventListener('click', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }

  const button = target.closest('.game-nav-item');
  if (!(button instanceof HTMLButtonElement)) {
    return;
  }

  const { gameId } = button.dataset;
  if (!gameId || gameId === activeGameId) {
    setSidebarOpen(false);
    return;
  }

  mountGame(gameId);
});

gameFilters?.addEventListener('click', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }

  const button = target.closest('.game-filter-chip');
  if (!(button instanceof HTMLButtonElement)) {
    return;
  }

  const nextCategory = button.dataset.filter;
  if (!nextCategory || nextCategory === activeCategory) {
    return;
  }

  activeCategory = nextCategory;
  renderFilters();
  ensureActiveGameVisible();
  renderGameList();
});

gameSearch?.addEventListener('input', () => {
  searchText = normalize(gameSearch.value);
  ensureActiveGameVisible();
  renderGameList();
});

menuToggle?.addEventListener('click', () => {
  setSidebarOpen(!document.body.classList.contains('sidebar-open'));
});

sidebarBackdrop?.addEventListener('click', () => {
  setSidebarOpen(false);
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    setSidebarOpen(false);
  }
});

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

if (gameCount) {
  gameCount.textContent = `共 ${games.length} 款游戏`;
}

renderFilters();
renderGameList();
mountAchievementsUi(document);
mountGame(activeGameId);
