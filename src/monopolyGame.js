import {
  AUCTION_MIN_INCREMENT,
  HOSPITAL_FEE,
  ITEM_CAP,
  JAIL_FINE,
  LOAN_AMOUNT,
  LOAN_INSTALLMENT,
  buildHouse,
  buyCurrent,
  characterOf,
  chooseCardOption,
  createGame,
  declareBankruptcy,
  forceDebtLiquidation,
  endTurn,
  executeTrade,
  getAuctionBidder,
  getGroupProperties,
  getHouseCost,
  getJailFine,
  getMortgageProceeds,
  getPlayerProperties,
  getPurchasePrice,
  getRanking,
  getRedeemCost,
  getRent,
  groupName,
  mortgageProperty,
  netWorth,
  ownsFullGroup,
  buyStock,
  hospitalRest,
  passBid,
  payDischarge,
  payJailFine,
  placeBid,
  roll,
  sellStock,
  stockValue,
  sellHouse,
  skipPurchase,
  takeLoan,
  unmortgageProperty,
  useItem,
  useJailCard
} from './monopoly/engine.js?v=242f30aae59d';
import {
  aiBid,
  aiChooseCardOption,
  aiManage,
  aiResolveDebt,
  aiUseItems,
  createAiToAiTrade,
  createAiTradeProposal,
  evaluateTrade,
  executeAiToAiTrade,
  shouldBuy
} from './monopoly/ai.js?v=92344c3c61d6';
import { hardPropertyAssessment } from './monopoly/ai-strategy.js?v=6487f52dea17';
import { CHARACTERS, GROUPS, ITEMS, STOCKS } from './monopoly/data.js?v=29214fc112a0';
import { MAPS, getMap, hydrateMap } from './monopoly/maps.js?v=40d7b3ba7aa1';
import {
  getDioramaTheme,
  setDioramaStyle,
  renderDioramaBuilding,
  renderDioramaDecor,
  renderDioramaLot,
  renderPawnAvatar
} from './monopoly/diorama.js?v=1a5b4d256cf5';
import { createCamera, CAMERA_PRESETS } from './monopoly/camera.js?v=a4b61af36930';
import { buildRoute, buildScenery, placeBoats, placeLandmarks, routePath } from './monopoly/scenery.js?v=955216a679f5';

/** 棋盘上 1 个布局单位（地块边长的 1/3）对应多少像素 */
const PX_PER_UNIT = 24;

// 地表颗粒：一块 7×7 单位的图案里散点草叶与亮点（固定种子，保证每次渲染一致）
const GRAIN_MARKS = (() => {
  let seed = 20261217;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  return Array.from({ length: 22 }, () => [0.4 + next() * 6.2, 0.4 + next() * 6.2, next() < 0.6 ? 0 : 1]);
})();

const PHASE_LABELS = {
  roll: '等待掷骰',
  purchase: '决定是否购入',
  auction: '全场拍卖中',
  choice: '卡牌抉择',
  end: '回合操作',
  debt: '资金危机',
  gameover: '本局结束'
};

const AI_LEVEL_LABELS = {
  easy: '入门',
  normal: '进阶',
  hard: '大师'
};

function money(value) {
  return `$${Math.round(value)}`;
}

const DICE_PIPS = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8]
};

const DICE_COORDINATES = [
  [18, 18], [32, 18], [46, 18],
  [18, 32], [32, 32], [46, 32],
  [18, 46], [32, 46], [46, 46]
];

function pipSvg(value) {
  const red = value === 1 || value === 4;
  const circles = (DICE_PIPS[value] || []).map((position) => {
    const [cx, cy] = DICE_COORDINATES[position];
    return `<circle class="${red ? 'red' : ''}" cx="${cx}" cy="${cy}" r="5.5"></circle>`;
  }).join('');
  return `<svg viewBox="0 0 64 64" focusable="false" aria-hidden="true">${circles}</svg>`;
}

// 立方体朝向：每个点数朝前时的 (rotateX, rotateY)
const DICE_ORIENT = {
  1: [0, 0],
  2: [-90, 0],
  3: [0, -90],
  4: [0, 90],
  5: [90, 0],
  6: [0, 180]
};

// 静止姿态下每种点数的受光面：[顶面, 侧面]（立方体面号）。骰子整体斜置后，这两个面朝上 / 朝侧，
// 要比正面更亮 / 更暗才看得出是立方体——三面一样白会糊成一块斜方块。
const DICE_LIGHT = {
  a: { 1: [2, 3], 2: [6, 3], 3: [2, 6], 4: [2, 1], 5: [1, 3], 6: [2, 4] },
  b: { 1: [2, 4], 2: [6, 4], 3: [2, 1], 4: [2, 6], 5: [1, 4], 6: [2, 3] }
};
const DICE_THROW_MS = 900;
const DICE_SETTLE_MS = 160;

function tileDescription(tile) {
  const descriptions = {
    go: '经过或抵达这里领取薪水。',
    chance: '抽取机会牌：移动、奖金、抉择或监狱。',
    community: '抽取社区基金牌，收益与支出并存。',
    tax: '落到此处缴纳税金（受角色与事件影响）。',
    jail: '只是路过不算入狱；前往监狱格才会被关押。',
    parking: '医院：探病休整无奖惩；被地雷、飞弹或意外击中会送到这里住院。',
    'go-jail': '立即移动到监狱，不领取经过起点的薪水。'
  };
  const institutions = {
    airport: '搭乘枢纽航线前往最近车站，或选择公务出行。',
    bank: '申请经营贷款、提前还款或办理稳健理财。',
    stock: '九折买入低价股票，或按市价卖出持仓。',
    university: '付费进修获得道具，或领取研究补贴。',
    cityhall: '办理城市维护、财神卡或公共补贴业务。',
    construction: '以优惠价格快速审批升级自己的合规物业。',
    clinic: '购买急救卡或参加健康讲座。',
    court: '申请法律援助获得免狱卡，或接受仲裁调解。',
    park: '选择露营、健身步道等移动路线。',
    port: '选择港口联运前往最近车站，或领取补贴继续前进。',
    customs: '办理通行许可获得路障卡，或领取清关收益。',
    library: '研读档案抽取社区基金卡，或领取文献补贴。',
    museum: '参与文化策展获得免租券，或领取文化补贴。',
    tv: '发布利好或利空报道，影响你的股票道具储备。',
    sports: '选择马拉松前进或健身休整。',
    expo: '举办商业会展获得财神卡，或领取参展补贴。',
    lab: '参与导航或市场实验，获得遥控骰子或股票道具。',
    charity: '参与公益募捐获得均富卡，或参加志愿活动。',
    tradeCenter: '布置地雷或路障，构筑商业防线。',
    taxBureau: '申请查税卡或办理税务减免。',
    mint: '参与纪念币风险投资，或领取铸币分红。'
  };
  return descriptions[tile.type] || institutions[tile.institution] || '';
}

// ---- WebAudio 合成音效（无外部资源） ----

let audioCtx = null;

function tone(freq, duration, { type = 'sine', gain = 0.06, delay = 0 } = {}) {
  if (!audioCtx) return;
  const start = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator();
  const amp = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  amp.gain.setValueAtTime(gain, start);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(amp).connect(audioCtx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

const SOUNDS = {
  dice: () => { tone(340, 0.06, { type: 'square', gain: 0.04 }); tone(420, 0.07, { type: 'square', gain: 0.04, delay: 0.09 }); },
  cash: () => { tone(880, 0.09, { type: 'triangle' }); tone(1320, 0.12, { type: 'triangle', delay: 0.08 }); },
  build: () => { tone(180, 0.12, { type: 'square', gain: 0.05 }); tone(120, 0.1, { type: 'square', gain: 0.05, delay: 0.1 }); },
  jail: () => { tone(140, 0.25, { type: 'sawtooth', gain: 0.05 }); tone(98, 0.3, { type: 'sawtooth', gain: 0.05, delay: 0.18 }); },
  event: () => { tone(523, 0.12, { type: 'triangle' }); tone(784, 0.18, { type: 'triangle', delay: 0.12 }); },
  auction: () => { tone(660, 0.07, { type: 'square', gain: 0.04 }); },
  step: () => tone(300, 0.045, { type: 'triangle', gain: 0.022 }),
  trade: () => { tone(520, 0.1, { type: 'triangle' }); tone(660, 0.1, { type: 'triangle', delay: 0.09 }); tone(880, 0.14, { type: 'triangle', delay: 0.18 }); },
  win: () => { [523, 659, 784, 1047].forEach((freq, i) => tone(freq, 0.22, { type: 'triangle', delay: i * 0.13 })); },
  lose: () => { [400, 330, 262, 196].forEach((freq, i) => tone(freq, 0.22, { type: 'sawtooth', gain: 0.04, delay: i * 0.14 })); }
};

export function createMonopolyGame(root) {
  let muted = window.localStorage.getItem('mnp-muted') === '1';
  const savedAiLevel = window.localStorage.getItem('lobby:monopoly-ai');
  let aiLevel = Object.hasOwn(AI_LEVEL_LABELS, savedAiLevel) ? savedAiLevel : 'normal';
  root.innerHTML = `
    <section class="panel monopoly-game">
      <header class="mnp-header">
        <div class="mnp-heading">
          <span class="mnp-logo">🏘️</span>
          <div>
            <strong>地产大亨 · 风云</strong>
            <small data-role="round">第 1 轮</small>
            <small data-role="ai-level">AI 难度：${AI_LEVEL_LABELS[aiLevel]}</small>
          </div>
        </div>
        <div class="mnp-header-actions">
          <button type="button" class="mnp-quiet" data-action="mute" title="音效开关">${muted ? '🔇' : '🔊'}</button>
          <button type="button" class="mnp-quiet" data-action="rules">玩法</button>
          <button type="button" class="mnp-quiet" data-action="new-game">新局</button>
        </div>
      </header>

      <div class="mnp-players" data-role="players"></div>
      <div class="mnp-event-banner" data-role="event-banner"></div>

      <div class="mnp-layout">
        <div class="mnp-main">
          <div class="mnp-board-shell">
            <button type="button" class="mnp-tiltbtn" data-action="tilt" data-role="tilt" title="开关倾斜 3D 镜头" aria-pressed="true">🧊 <span>3D</span></button>
            <button type="button" class="mnp-viewbtn" data-action="view-mode" data-role="view-mode" title="切换微缩景观 / 羊皮纸图纸" aria-pressed="true">🏙️ <span>立体</span></button>
            <button type="button" class="mnp-zoombtn" data-action="zoom" title="放大棋盘（Esc 或再次点击还原）">⛶</button>
            <div class="mnp-camtools" data-role="camtools" hidden>
              <button type="button" data-action="cam-zoom-in" title="拉近镜头" aria-label="拉近镜头">＋</button>
              <button type="button" data-action="cam-zoom-out" title="拉远镜头" aria-label="拉远镜头">－</button>
              <button type="button" data-action="cam-fit" title="全景：整块棋盘入镜" aria-label="全景">▣</button>
              <button type="button" data-action="cam-focus" title="回到当前行动玩家" aria-label="回到当前行动玩家">◎</button>
            </div>
            <div class="mnp-board-viewport" data-role="board-viewport" tabindex="0" aria-label="棋盘：拖动平移，滚轮缩放，方向键移动">
              <svg class="mnp-board-under" data-role="board-under" aria-hidden="true"></svg>
              <div class="mnp-board-frame">
                <div class="mnp-board" data-role="board" aria-label="世界巡回棋盘"></div>
                <div class="mnp-pawns" data-role="pawns" aria-hidden="true"></div>
              </div>
              <div class="mnp-billboards" data-role="billboards" aria-hidden="true"></div>
            </div>
            <div class="mnp-board-hud" data-role="center"></div>
            <div class="mnp-minimap" data-role="minimap" role="button" tabindex="0" aria-label="缩略地图，点击或拖动跳转"></div>
            <div class="mnp-dice-stage" data-role="dice"></div>
            <div class="mnp-actions" data-role="actions"></div>
          </div>
          <div class="mnp-notice" data-role="notice" aria-live="polite"></div>
        </div>

        <aside class="mnp-sidebar">
          <div class="mnp-inspector-handle">
            <button type="button" data-action="toggle-inspector" aria-expanded="false">🏠 资产管理与战局</button>
          </div>
          <section class="mnp-card mnp-selection" data-role="selection"></section>
          <section class="mnp-card mnp-items-card" data-role="items"></section>
          <section class="mnp-card mnp-portfolio" data-role="portfolio"></section>
          <section class="mnp-card mnp-history">
            <header><strong>战局记录</strong><span>最新在上</span></header>
            <div class="mnp-log" data-role="log"></div>
          </section>
        </aside>
      </div>
    </section>
  `;

  const playersEl = root.querySelector('[data-role="players"]');
  const panelEl = root.querySelector('.monopoly-game');
  const inspectorHandleEl = root.querySelector('.mnp-inspector-handle');
  const inspectorButton = inspectorHandleEl?.querySelector('button');
  if (inspectorHandleEl) document.body.appendChild(inspectorHandleEl);
  const boardEl = root.querySelector('[data-role="board"]');
  const actionsEl = root.querySelector('[data-role="actions"]');
  const noticeEl = root.querySelector('[data-role="notice"]');
  const selectionEl = root.querySelector('[data-role="selection"]');
  const portfolioEl = root.querySelector('[data-role="portfolio"]');
  const itemsEl = root.querySelector('[data-role="items"]');
  const logEl = root.querySelector('[data-role="log"]');
  const roundEl = root.querySelector('[data-role="round"]');
  const aiLevelEl = root.querySelector('[data-role="ai-level"]');
  const eventBannerEl = root.querySelector('[data-role="event-banner"]');
  const diceEl = root.querySelector('[data-role="dice"]');
  const pawnsEl = root.querySelector('[data-role="pawns"]');
  const boardViewportEl = root.querySelector('[data-role="board-viewport"]');
  const viewModeButton = root.querySelector('[data-role="view-mode"]');
  const tiltButton = root.querySelector('[data-role="tilt"]');
  const centerEl = root.querySelector('[data-role="center"]');
  const minimapEl = root.querySelector('[data-role="minimap"]');
  const shellEl = root.querySelector('.mnp-board-shell');
  const frameEl = boardViewportEl.querySelector('.mnp-board-frame');
  const underEl = root.querySelector('[data-role="board-under"]');
  const billboardsEl = root.querySelector('[data-role="billboards"]');
  const camToolsEl = root.querySelector('[data-role="camtools"]');
  const camera = createCamera({ viewportEl: boardViewportEl, frameEl });
  let cameraReady = false;
  let cameraFrameKey = '';
  let boardScrollPending = false;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  // 地契浮卡与回合横幅在 render() 前创建（见 renderBoard 区域）
  const modalEl = document.createElement('div');
  modalEl.className = 'mnp-modal-host';
  document.body.appendChild(modalEl);

  let state = createGame({ characters: [] });
  let visualMode = window.localStorage.getItem('mnp-map-style') === 'atlas' ? 'atlas' : 'diorama';
  // 镜头预设：0 俯视 / 1 斜角 / 2 正视（兼容旧的 mnp-camera-tilt 开关）
  let cameraPreset = (() => {
    const saved = Number(window.localStorage.getItem('mnp-camera-preset'));
    if ([0, 1, 2].includes(saved)) return saved;
    return window.localStorage.getItem('mnp-camera-tilt') === '0' ? 2 : 0;
  })();

  /** 立体模式用相机（pan/zoom/tilt/yaw）；图纸模式保持原生布局 */
  function cameraActive() {
    return visualMode === 'diorama';
  }

  // 地图包访问（依赖局部 state）
  function activePack() {
    return getMap(state.mapId);
  }

  function activeCoords() {
    return activePack().coords.slice(0, state.board.length);
  }
  
  function mapPosition(index) {
    const pack = activePack();
    const [x, y] = pack.coords[index];
    const plotZ = `--plot-z:${Math.round(y) + 10}`;
    if (!pack.ring) return `left:${x}%;top:${y}%;${plotZ}`;
    const lx = Math.round(((x - 50) / 40) * 16);
    const ly = Math.round(((y - 51) / 35) * 12);
    return `left:${x}%;top:${y}%;--lx:${lx}px;--ly:${ly}px;${plotZ}`;
  }
  
  // 完整行进路线、地标/帆船落位与地形装饰只取决于 地图/规模，按 key 缓存
  const worldCache = new Map();
  function worldLayer() {
    const pack = activePack();
    const count = state.board.length;
    const key = `${pack.id}:${count}:${pack.land ? 'full' : 'routes'}`;
    if (worldCache.has(key)) return worldCache.get(key);
    const coords = activeCoords();
    const width = pack.width ?? 100;
    const height = width * (pack.aspect ?? 0.625);
    const route = buildRoute(coords, count);
    const [cx, cy] = pack.theme?.cartouche ?? [2, 96];
    const [rx, ry] = pack.theme?.compass ?? [96, 4];
    const landmarks = pack.land
      ? placeLandmarks({ landmarks: pack.landmarks, coords, route: route.road, width, height, land: pack.land })
      : pack.landmarks;
    const boats = pack.land ? placeBoats({ coords, route: route.road, width, height, land: pack.land }) : [];
    const scenery = pack.land
      ? buildScenery({
        mapId: pack.id,
        width,
        height,
        densityCap: boardViewportEl.clientWidth < 700 ? 2.2 : 4,
        land: pack.land,
        coords,
        route: route.road,
        reserve: [[cx, cy, 12, 7], [rx, ry, 6, 6], ...landmarks.map(([, , x, y]) => [x, y, 4, 4])],
        regions: pack.regions ?? []
      })
      : { land: '', villas: '', blocks: '', sprigs: '', islands: '', clouds: '' };
    const world = { route, scenery, landmarks, boats, width, height, rivers: pack.rivers ?? [], lakes: pack.lakes ?? [], regions: pack.regions ?? [] };
    worldCache.set(key, world);
    return world;
  }

  /** 旅行线路：按棋盘顺序把相邻两格连成略微弯曲的虚线，末格回起点单独画成返程航线 */
  function routeSvg(route) {
    const boardW = boardEl.offsetWidth || 1600;
    const boardH = boardEl.offsetHeight || 1000;
    const toPx = ([x, y]) => [(x / 100) * boardW, (y / 100) * boardH];
    const px = boardW / (activePack().width ?? 100);
    const path = routePath(route.road.map(toPx));
    const air = route.hasAir ? routePath(route.air.map(toPx)) : '';
    // 线路只是「旅行顺序」的提示，不能抢地图和地块的戏：细、淡、短虚线
    const line = (px * 0.075).toFixed(1);
    const dash = (px * 0.55).toFixed(1);
    return `
      <svg class="mnp-route-layer" x="0" y="0" width="100" height="100" viewBox="0 0 ${boardW} ${boardH}" preserveAspectRatio="none">
        <path class="mnp-route-casing" d="${path}${air}" style="stroke-width:${(px * 0.2).toFixed(1)}px"/>
        <path class="mnp-route-line" d="${path}" style="stroke-width:${line}px;stroke-dasharray:${dash}px ${dash}px"/>
        ${air ? `<path class="mnp-route-line mnp-route-air" d="${air}" style="stroke-width:${line}px;stroke-dasharray:${(px * 0.3).toFixed(1)}px ${(px * 0.3).toFixed(1)}px"/>` : ''}
      </svg>`;
  }

  function mapSvg() {
    const pack = activePack();
    const coords = activeCoords();
    const diorama = visualMode === 'diorama';
    const theme = diorama ? { ...pack.theme, ...getDioramaTheme(pack.id) } : (pack.theme ?? {});
    const world = worldLayer();
    const route = coords.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x},${y}`).join(' ') + pack.close;
    const graticule = [];
    for (const n of [12.5, 25, 37.5, 50, 62.5, 75, 87.5]) {
      graticule.push(`<path d="M-2,${n} Q50,${n - 5} 102,${n}"/>`);
      graticule.push(`<path d="M${n},-2 Q${n - 5},50 ${n},102"/>`);
    }
    // 1 个布局单位 = 多少个百分点：描边、图案、海浪都按它换算，地图放大后海岸线和浪花不会变成巨型色带
    const unit = 100 / world.width;
    const unitY = 100 / world.height;
    const waves = [];
    for (let row = 0; row * 7 < world.height; row += 1) {
      const wy = 4 + row * 7;
      for (let wx = 3 + (row % 2 ? 0 : 4); wx < world.width - 2; wx += 8) {
        waves.push(`<path d="M${(wx * unit).toFixed(2)},${(wy * unitY).toFixed(2)} q${(1.2 * unit).toFixed(3)},${(-1 * unitY).toFixed(3)} ${(2.4 * unit).toFixed(3)},0"/>`);
      }
    }
    const hatch = [];
    for (let x = -80; x <= 190; x += 3.2) {
      hatch.push(`<line x1="${x}" y1="-8" x2="${x - 46}" y2="108"/>`);
    }
    const hatchGroup = hatch.join('');
    // 海滩描边画在陆地填充之下：只有临海的一侧露出来，与邻国的陆地边界不会出现白边
    const landLayer = (paths, cls) => paths.map((d, i) => {
      if (cls !== 'main') return `<path d="${d}" class="${cls}"/>`;
      if (diorama) return `
        <g clip-path="url(#mnpClip${i})">
          <path d="${d}" fill="url(#mnpLand)"/>
          <path d="${d}" fill="url(#mnpTerrain)"/>
        </g>
        <path d="${d}" class="mnp-continent-rim"/>
      `;
      return `
        <path d="${d}" class="mnp-continent-shadow" transform="translate(0.5, 0.8)"/>
        <g clip-path="url(#mnpClip${i})">
          <path d="${d}" fill="url(#mnpLand)"/>
          <g class="mnp-hatch">${hatchGroup}</g>
        </g>
        <path d="${d}" class="mnp-continent-rim"/>
      `;
    }).join('');
    const beaches = diorama ? `<g class="mnp-beaches">${(pack.land ?? []).map((d) => `<path d="${d}"/>`).join('')}</g>` : '';
    const landmarks = diorama
      ? renderDioramaDecor(pack, world.landmarks, world.boats)
      : pack.landmarks.map(([model, emoji, x, y]) => `<text x="${x}" y="${y}" class="mnp-map-emoji" font-size="${(3.6 * unit).toFixed(3)}">${emoji ?? model}</text>`).join('');
    const routeLayer = diorama
      ? routeSvg(world.route)
      : `
        <path d="${route}" class="mnp-route-bed" vector-effect="non-scaling-stroke"/>
        <path d="${route}" class="mnp-route" vector-effect="non-scaling-stroke"/>
        <g class="mnp-stations">${coords.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${(0.32 * unit).toFixed(3)}"/>`).join('')}</g>
        <text x="94" y="90" class="mnp-map-start" font-size="${(3 * unit).toFixed(3)}">✈</text>
      `;
    const scenery = diorama ? world.scenery : null;
    // 水系：河流线宽要各向同性，所以画在按棋盘像素建坐标系的嵌套 SVG 里，再靠 non-scaling-stroke 固定线宽
    const boardW = boardEl.offsetWidth || 1600;
    const boardH = boardEl.offsetHeight || 1000;
    const water = scenery && world.rivers.length ? `
      <svg class="mnp-water-layer" x="0" y="0" width="100" height="100" viewBox="0 0 ${boardW} ${boardH}" preserveAspectRatio="none">
        <g transform="scale(${(boardW / 100).toFixed(3)} ${(boardH / 100).toFixed(3)})">${world.rivers.map((river) => `<path class="mnp-river mnp-river-${river.rank}" d="${river.d}" vector-effect="non-scaling-stroke"/>`).join('')}</g>
      </svg>` : '';
    const regions = scenery && world.regions.length
      ? `<g class="mnp-regions" clip-path="url(#mnpLandClip)">${world.regions.map((region) => `<path class="mnp-region-${region.kind}" d="${region.d}"/>`).join('')}</g>`
      : '';
    const lakes = scenery && world.lakes.length ? `<g class="mnp-lakes">${world.lakes.map((d) => `<path d="${d}"/>`).join('')}</g>` : '';
    return `<svg class="mnp-map" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="mnpPaper" x1="0" y1="0" x2="0.7" y2="1">
          <stop offset="0%" stop-color="${diorama ? theme.oceanA : (theme.paperA ?? '#eadcbd')}"/>
          <stop offset="100%" stop-color="${diorama ? theme.oceanB : (theme.paperB ?? '#d3c096')}"/>
        </linearGradient>
        <linearGradient id="mnpLand" x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0%" stop-color="${theme.landA ?? '#d9c49a'}"/>
          <stop offset="100%" stop-color="${theme.landB ?? '#b39a68'}"/>
        </linearGradient>
        <radialGradient id="mnpHill" cx="38%" cy="32%" r="75%">
          <stop offset="0%" stop-color="#d6eba8"/>
          <stop offset="55%" stop-color="#a9cf86"/>
          <stop offset="100%" stop-color="#6f9d5c"/>
        </radialGradient>
        <linearGradient id="mnpRock" x1="0" y1="0" x2="1" y2="0.25">
          <stop offset="0%" stop-color="#c3c6b2"/>
          <stop offset="45%" stop-color="#9a9e8a"/>
          <stop offset="100%" stop-color="#5d655a"/>
        </linearGradient>
        <linearGradient id="mnpRidge" x1="0" y1="0" x2="1" y2="0.25">
          <stop offset="0%" stop-color="#bcc493"/>
          <stop offset="45%" stop-color="#8f9a6b"/>
          <stop offset="100%" stop-color="#556747"/>
        </linearGradient>
        <pattern id="mnpGrain" width="${(7 * unit).toFixed(3)}" height="${(7 * unitY).toFixed(3)}" patternUnits="userSpaceOnUse">
          ${GRAIN_MARKS.map(([gx, gy, kind]) => (kind === 0
    ? `<path d="M${(gx * unit).toFixed(3)} ${(gy * unitY).toFixed(3)} l${(0.22 * unit).toFixed(3)} ${(-0.2 * unitY).toFixed(3)}" stroke="rgba(52,92,48,.2)" stroke-width="${(0.07 * unit).toFixed(3)}" stroke-linecap="round"/>`
    : `<circle cx="${(gx * unit).toFixed(3)}" cy="${(gy * unitY).toFixed(3)}" r="${(0.09 * unit).toFixed(3)}" fill="rgba(255,255,255,.22)"/>`)).join('')}
        </pattern>
        <pattern id="mnpTerrain" width="${(3.5 * unit).toFixed(3)}" height="${(3.5 * unitY).toFixed(3)}" patternUnits="userSpaceOnUse">
          <circle cx="${(0.7 * unit).toFixed(3)}" cy="${(0.7 * unitY).toFixed(3)}" r="${(0.16 * unit).toFixed(3)}" fill="rgba(255,255,255,0.28)"/>
          <path d="M${(2.1 * unit).toFixed(3)} ${(2.8 * unitY).toFixed(3)} l${(0.7 * unit).toFixed(3)} ${(-0.7 * unitY).toFixed(3)} M${(2.8 * unit).toFixed(3)} ${(3.15 * unitY).toFixed(3)} l${(0.7 * unit).toFixed(3)} ${(-0.7 * unitY).toFixed(3)}" stroke="rgba(45,91,61,.12)" stroke-width="${(0.16 * unit).toFixed(3)}"/>
        </pattern>
        <radialGradient id="mnpVignette" cx="50%" cy="50%" r="72%">
          <stop offset="58%" stop-color="${diorama ? 'rgba(8,61,76,0)' : 'rgba(59,47,35,0)'}"/>
          <stop offset="100%" stop-color="${diorama ? 'rgba(8,61,76,.24)' : 'rgba(59,47,35,.28)'}"/>
        </radialGradient>
        ${(pack.land ?? []).map((d, i) => `<clipPath id="mnpClip${i}"><path d="${d}"/></clipPath>`).join('')}
        ${diorama ? `<clipPath id="mnpLandClip">${(pack.land ?? []).map((d) => `<path d="${d}"/>`).join('')}</clipPath>` : ''}
      </defs>
      <rect x="0" y="0" width="100" height="100" fill="url(#mnpPaper)"/>
      ${diorama ? '' : `<g class="mnp-map-grid">${graticule.join('')}</g>`}
      <g class="mnp-waves">${waves.join('')}</g>
      ${landLayer(pack.context ?? [], 'mnp-continent-context')}
      ${diorama ? `<g class="mnp-shallows">${(pack.land ?? []).map((d) => `<path d="${d}"/>`).join('')}</g>` : ''}
      ${landLayer(pack.land ?? [], 'main')}
      ${diorama ? '<rect x="0" y="0" width="100" height="100" fill="url(#mnpGrain)" clip-path="url(#mnpLandClip)"/>' : ''}
      ${regions}
      ${scenery ? `<g class="mnp-scenery" clip-path="url(#mnpLandClip)">${scenery.land}</g>` : ''}
      ${lakes}${water}
      ${scenery ? `<g class="mnp-sprigs">${scenery.sprigs ?? ''}</g><g class="mnp-islands">${scenery.islands}</g><g class="mnp-villas">${scenery.villas}</g><g class="mnp-blocks">${scenery.blocks ?? ''}</g>` : ''}
      ${landmarks}
      ${routeLayer}
      ${scenery ? `<g class="mnp-clouds" aria-hidden="true">${scenery.clouds}</g>` : ''}
      <rect x="0" y="0" width="100" height="100" fill="url(#mnpVignette)" pointer-events="none"/>
    </svg>`;
  }

  // 真·地图家具：图题框 + 罗盘玫瑰（HTML 层，避免 SVG 非等比缩放压字）
  function mapFurniture() {
    const pack = activePack();
    const theme = pack.theme ?? {};
    const [cx, cy] = theme.cartouche ?? [3, 88];
    const [rx, ry] = theme.compass ?? [91, 4];
    return `
      <div class="mnp-cartouche" style="left:${cx}%;top:${cy}%">
        <strong>${pack.icon} ${pack.name}</strong>
        <span>${state.board.length === 40 ? '经典四十格 · 原城区航线' : state.board.length === 60 ? (theme.subtitle ?? '') : `${pack.name} · 三圈百点超级都会`}</span>
      </div>
      <div class="mnp-compass" style="left:${rx}%;top:${ry}%">
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="17" class="cmp-ring"/>
          <path d="M20,4 L24,20 L20,36 L16,20 Z" class="cmp-needle-n"/>
          <path d="M4,20 L20,16 L36,20 L20,24 Z" class="cmp-needle-e"/>
          <circle cx="20" cy="20" r="2.6" class="cmp-dot"/>
          <text x="20" y="10" class="cmp-n">N</text>
        </svg>
      </div>
    `;
  }

  let selectedTile = 1;
  let inspectorOpen = false;
  let notice = '掷骰出发。集齐同色街道后，点击地皮就能建房。';
  let busy = false;
  let diceRolling = false;
  let diceLanded = false;
  let diceVisual = { a: 0, b: 0, mode: '' };
  let visualPositions = null;
  let modal = null;
  let destroyed = false;
  let startedAt = performance.now();
  let gameoverShown = false;
  let lastEventId = null;
  let lastCardKey = '';
  let tilePickItem = null;
  let prevCurrent = -1;
  const prevHouses = new Map(); // 建房弹跳检测
  const prevStatus = new Map(); // 入狱/住院转换检测
  const prevFullGroups = new Set(); // 成套脉冲检测
  let boardIntroPlayed = false;
  let introMapId = null;
  const turnBannerEl = document.createElement('div');
  turnBannerEl.className = 'mnp-turn-banner';
  turnBannerEl.hidden = true;
  document.querySelector('.mnp-board-shell').appendChild(turnBannerEl);
  const timers = new Set();
  const aiOfferRound = new Map();

  function play(name) {
    if (muted) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      SOUNDS[name]?.();
    } catch {
      // 无音频环境时静默
    }
  }

  function schedule(fn, delay) {
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      if (!destroyed) fn();
    }, delay);
    timers.add(timer);
    return timer;
  }

  function toggleInspector() {
    inspectorOpen = !inspectorOpen;
    panelEl.classList.toggle('inspector-open', inspectorOpen);
    inspectorButton?.setAttribute('aria-expanded', String(inspectorOpen));
    if (inspectorButton) inspectorButton.textContent = inspectorOpen ? '收起资产面板' : '🏠 资产管理与战局';
  }
  inspectorButton?.addEventListener('click', toggleInspector);

  function current() {
    return state.players[state.current];
  }

  function humanTurn() {
    return state.current === 0 && !current().bankrupt && state.phase !== 'gameover';
  }

  function phaseText() {
    if (state.phase === 'gameover') return state.winner === 0 ? '你赢下了这场经营战' : `${state.players[state.winner].name} 获胜`;
    if (state.phase === 'debt') return `${current().name} 需要清算资产`;
    if (state.phase === 'auction') {
      const bidder = state.players[getAuctionBidder(state)];
      return `拍卖 ${state.board[state.auction.tile].name} · 等待 ${bidder.name} 出价`;
    }
    if (state.rollAgain && state.phase === 'roll') return `${current().name} 双骰奖励：再掷一次`;
    return `${current().name} · ${PHASE_LABELS[state.phase]}`;
  }

  const prevCash = new Map(); // 现金变化反馈（闪烁 + 浮动增减）
  function cashDeltaHtml(player) {
    const prev = prevCash.get(player.id);
    prevCash.set(player.id, player.cash);
    if (prev === undefined || prev === player.cash || player.bankrupt) return '';
    const delta = player.cash - prev;
    const cls = delta > 0 ? 'up' : 'down';
    return `<span class="mnp-cash-delta ${cls}">${delta > 0 ? '+' : '−'}$${Math.abs(delta)}</span>`;
  }
  function renderPlayers() {
    playersEl.innerHTML = state.players.map((player) => {
      const properties = getPlayerProperties(state, player.id);
      const character = characterOf(state, player.id);
      const classes = [
        'mnp-player',
        state.current === player.id && state.phase !== 'gameover' ? 'current' : '',
        player.bankrupt ? 'bankrupt' : '',
        player.id !== 0 && !player.bankrupt ? 'clickable' : ''
      ].filter(Boolean).join(' ');
      const badges = [
        player.inJail ? '<span class="mnp-mini-badge jail">狱中</span>' : '',
        player.hospitalTurns > 0 ? `<span class="mnp-mini-badge hosp">住院×${player.hospitalTurns}</span>` : '',
        player.fortuneRounds > 0 ? '<span class="mnp-mini-badge fortune">财神</span>' : '',
        (player.items?.length ?? 0) > 0 ? `<span class="mnp-mini-badge">道具×${player.items.length}</span>` : '',
        player.jailCards > 0 ? `<span class="mnp-mini-badge">免狱×${player.jailCards}</span>` : '',
        player.loan > 0 ? `<span class="mnp-mini-badge loan">贷款×${player.loan}</span>` : '',
        player.rerolls > 0 ? `<span class="mnp-mini-badge">保险×${player.rerolls}</span>` : '',
        player.bankrupt ? '<span class="mnp-mini-badge jail">出局</span>' : ''
      ].join('');
      return `
        <article class="${classes}" style="--player-color:${player.color}" ${player.id !== 0 ? `data-player="${player.id}" title="${character ? `${character.name} · ${character.title}：${character.skill}` : player.name}"` : `title="${character ? `${character.name} · ${character.title}：${character.skill}` : ''}"`}>
          <div class="mnp-player-top">
            <span class="mnp-player-dot"></span>
            ${character ? `<span class="mnp-char-icon">${character.icon}</span>` : ''}
            <strong>${player.name}</strong>
            ${badges}
          </div>
          <div class="mnp-player-money">${player.bankrupt ? '—' : money(player.cash)}${cashDeltaHtml(player)}</div>
          <div class="mnp-player-meta">
            <span>资产 ${player.bankrupt ? '0' : money(netWorth(state, player.id))}</span>
            <span>物业 ${properties.length}</span>
          </div>
          ${character ? `<div class="mnp-player-char">${character.name} · ${character.title}</div>` : ''}
        </article>
      `;
    }).join('');
  }

  function renderEventBanner() {
    if (!state.event) {
      eventBannerEl.innerHTML = '<span class="mnp-event-calm">🌤️ 市场平稳 · 暂无风云事件</span>';
      eventBannerEl.classList.remove('active');
      return;
    }
    eventBannerEl.classList.add('active');
    eventBannerEl.innerHTML = `
      <span class="mnp-event-icon">${state.event.icon}</span>
      <strong>${state.event.name}</strong>
      <span>${state.event.text}</span>
      <small>剩余 ${state.event.remaining} 轮</small>
    `;
  }

  // 棋子持久层：沿航线滑动（CSS transition），同格 2×2 散开
  const pawnEls = new Map(); // playerId → 棋子元素
  const mapLayer = { key: null, html: '' }; // 地图静态层缓存（SVG + 图题罗盘）
  let minimapKey = null;
  let minimapFrameEl = null;
  let minimapPolyEl = null;
  let minimapScrollRaf = 0;
  let minimapPointer = null;
  const minimapPawnEls = new Map();

  function boardScrollLimits(scroller) {
    const contentWidth = boardEl.offsetWidth;
    const contentHeight = boardEl.offsetHeight;
    return {
      contentWidth,
      contentHeight,
      maxLeft: Math.max(0, contentWidth - scroller.clientWidth),
      maxTop: Math.max(0, contentHeight - scroller.clientHeight)
    };
  }

  function constrainBoardScroll(scroller) {
    const limits = boardScrollLimits(scroller);
    if (scroller.scrollLeft > limits.maxLeft) scroller.scrollLeft = limits.maxLeft;
    if (scroller.scrollTop > limits.maxTop) scroller.scrollTop = limits.maxTop;
    return limits;
  }

  function updateMinimapViewport() {
    if (cameraActive()) {
      if (!minimapPolyEl) return;
      const width = boardEl.offsetWidth;
      const height = boardEl.offsetHeight;
      const points = camera.viewportCorners()
        .map((corner) => `${clamp(corner.x / width * 100, -40, 140).toFixed(1)},${clamp(corner.y / height * 100, -40, 140).toFixed(1)}`)
        .join(' ');
      minimapPolyEl.setAttribute('points', points);
      return;
    }
    if (!minimapFrameEl) return;
    const scroller = zoomStage ? zoomScroller : boardViewportEl;
    if (!scroller) return;
    const { contentWidth, contentHeight } = constrainBoardScroll(scroller);
    if (!contentWidth || !contentHeight) return;
    minimapFrameEl.style.left = `${Math.min(100, scroller.scrollLeft / contentWidth * 100)}%`;
    minimapFrameEl.style.top = `${Math.min(100, scroller.scrollTop / contentHeight * 100)}%`;
    minimapFrameEl.style.width = `${Math.min(100, scroller.clientWidth / contentWidth * 100)}%`;
    minimapFrameEl.style.height = `${Math.min(100, scroller.clientHeight / contentHeight * 100)}%`;
  }

  function renderMinimap() {
    const pack = activePack();
    const key = `${pack.id}:${visualMode}:${state.board.length}:${state.players.length}:${pack.land ? 'full' : 'routes'}`;
    if (minimapKey !== key) {
      minimapKey = key;
      const coords = activeCoords();
      const route = coords.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x},${y}`).join(' ');
      const air = coords.length > 1
        ? `<path class="mnp-mini-route mnp-mini-air" d="M${coords[coords.length - 1]} L${coords[0]}"/>`
        : '';
      const theme = getDioramaTheme(pack.id);
      const land = visualMode === 'diorama'
        ? (pack.land ?? []).map((d) => `<path d="${d}" fill="${theme.landB}"/>`).join('')
        : '';
      const dots = state.board.map((tile, index) => {
        const [x, y] = coords[index];
        const fill = tile.type === 'street' ? (GROUPS[tile.group]?.color ?? '#fff') : tile.type === 'institution' ? '#ffd166' : '#f6f0dc';
        return `<circle cx="${x}" cy="${y}" r="${tile.type === 'street' ? 0.85 : 1.15}" fill="${fill}"/>`;
      }).join('');
      minimapEl.innerHTML = `
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <g class="mnp-mini-land">${land}</g>
          <path class="mnp-mini-route" d="${route}" vector-effect="non-scaling-stroke"/>${air}
          <g class="mnp-mini-dots">${dots}</g>
          <polygon class="mnp-mini-view" points=""/>
        </svg>
        <span class="mnp-minimap-view"></span>
        <div class="mnp-minimap-pawns">${state.players.map((player) => `<i data-mini-pawn="${player.id}" style="--player-color:${player.color}" title="${player.name}"></i>`).join('')}</div>
        <small>${state.board.length} 地点</small>
      `;
      minimapFrameEl = minimapEl.querySelector('.mnp-minimap-view');
      minimapPolyEl = minimapEl.querySelector('.mnp-mini-view');
      minimapPawnEls.clear();
      minimapEl.querySelectorAll('[data-mini-pawn]').forEach((el) => minimapPawnEls.set(Number(el.dataset.miniPawn), el));
      minimapEl.title = `${pack.name} · 点击或拖动跳转，白框为当前视野`;
    }
    const coords = activeCoords();
    for (const player of state.players) {
      const el = minimapPawnEls.get(player.id);
      if (!el) continue;
      const tile = visualPositions?.[player.id] ?? player.position;
      const [x, y] = coords[tile];
      el.style.left = `${x}%`;
      el.style.top = `${y}%`;
      el.hidden = player.bankrupt;
      el.classList.toggle('current', state.current === player.id && state.phase !== 'gameover');
    }
    updateMinimapViewport();
  }

  function onMinimapScroll() {
    if (minimapScrollRaf) return;
    minimapScrollRaf = requestAnimationFrame(() => {
      minimapScrollRaf = 0;
      updateMinimapViewport();
    });
  }

  function navigateMinimap(event) {
    event.preventDefault();
    event.stopPropagation();
    const rect = minimapEl.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    if (cameraActive()) {
      camera.centerOn(x * boardEl.offsetWidth, y * boardEl.offsetHeight, { smooth: false });
      return;
    }
    const scroller = zoomStage ? zoomScroller : boardViewportEl;
    if (!scroller) return;
    const { contentWidth, contentHeight, maxLeft, maxTop } = boardScrollLimits(scroller);
    scroller.scrollTo({
      left: Math.max(0, Math.min(maxLeft, x * contentWidth - scroller.clientWidth / 2)),
      top: Math.max(0, Math.min(maxTop, y * contentHeight - scroller.clientHeight / 2)),
      behavior: 'auto'
    });
    updateMinimapViewport();
  }

  function onMinimapPointerDown(event) {
    minimapPointer = event.pointerId;
    minimapEl.setPointerCapture?.(event.pointerId);
    navigateMinimap(event);
  }
  function onMinimapPointerMove(event) {
    if (minimapPointer === event.pointerId) navigateMinimap(event);
  }
  function onMinimapPointerUp(event) {
    if (minimapPointer !== event.pointerId) return;
    minimapPointer = null;
    if (minimapEl.hasPointerCapture?.(event.pointerId)) minimapEl.releasePointerCapture(event.pointerId);
  }
  function onMinimapKeydown(event) {
    if (!['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    followPawn(state.current, true);
  }

  function pawnOffset(playerId, tile) {
    const sharers = state.players.filter((p) => !p.bankrupt && (visualPositions?.[p.id] ?? p.position) === tile);
    const order = sharers.findIndex((p) => p.id === playerId);
    const spread = visualMode === 'diorama' ? 15 : 8;
    const cells = [[-spread, -7], [spread, -7], [-spread, 8], [spread, 8]];
    return cells[Math.max(0, order) % 4];
  }
  function pawnContent(player) {
    const character = characterOf(state, player.id);
    const tag = `<i class="mnp-pawn-tag">${player.id === 0 ? '你' : player.id + 1}</i>`;
    if (visualMode === 'diorama') {
      return `<span class="mnp-pawn-body">${renderPawnAvatar(character?.id)}${tag}</span>`;
    }
    return `<span class="mnp-pawn-body"><span class="mnp-avatar-char">${character?.icon ?? '🎩'}</span><svg class="mnp-avatar-svg" viewBox="0 0 40 48" aria-hidden="true">
      <ellipse cx="20" cy="44" rx="9" ry="2.6" class="av-shadow"/>
      <path d="M11 20 Q11 9 20 9 Q29 9 29 20 L29 35 Q29 43 20 43 Q11 43 11 35 Z" class="av-body"/>
      <path d="M11 30 L29 30 L29 35 Q29 43 20 43 Q11 43 11 35 Z" class="av-belly"/>
      <circle cx="16" cy="21.5" r="2.5" class="av-eye"/><circle cx="16.4" cy="21.9" r="1.2" class="av-pupil"/>
      <circle cx="24" cy="21.5" r="2.5" class="av-eye"/><circle cx="23.6" cy="21.9" r="1.2" class="av-pupil"/>
      <path d="M16 27.5 Q20 31 24 27.5" class="av-smile"/>
    </svg>${tag}</span>`;
  }
  function renderPawns() {
    for (const player of state.players) {
      let el = pawnEls.get(player.id);
      if (player.bankrupt) {
        if (el) { el.remove(); pawnEls.delete(player.id); }
        continue;
      }
      if (!el) {
        el = document.createElement('span');
        el.className = 'mnp-pawn';
        el.style.setProperty('--player-color', player.color);
        const character = characterOf(state, player.id);
        el.title = `${player.name}${character ? ` · ${character.name}` : ''}`;
        pawnsEl.appendChild(el);
        pawnEls.set(player.id, el);
        const [x0, y0] = activePack().coords[player.position];
        el.style.left = `${x0}%`;
        el.style.top = `${y0}%`;
      }
      if (el.dataset.visualMode !== visualMode) {
        el.dataset.visualMode = visualMode;
        el.innerHTML = pawnContent(player);
      }
      const tile = visualPositions?.[player.id] ?? player.position;
      const [x, y] = activePack().coords[tile];
      const [dx, dy] = pawnOffset(player.id, tile);
      el.classList.toggle('current', state.current === player.id && state.phase !== 'gameover');
      if (cameraActive()) {
        const pt = camera.project(x / 100 * boardEl.offsetWidth, y / 100 * boardEl.offsetHeight);
        el.style.left = '0';
        el.style.top = '0';
        el.style.zIndex = String(Math.round(y) + 10);
        el.style.transform = `translate3d(${(pt.x + dx * pt.scale).toFixed(1)}px, ${(pt.y + dy * pt.scale).toFixed(1)}px, 0) translate(-50%, -94%) scale(${pt.scale.toFixed(4)})`;
        continue;
      }
      const anchorY = visualMode === 'diorama' ? -94 : -50;
      el.style.zIndex = '';
      el.style.transform = `translate(calc(-50% + ${dx}px), calc(${anchorY}% + ${dy}px))`;
      if (el.style.left !== `${x}%`) el.style.left = `${x}%`;
      if (el.style.top !== `${y}%`) el.style.top = `${y}%`;
    }
    renderMinimap();
  }
  function pawnHop(playerId) {
    const body = pawnEls.get(playerId)?.firstElementChild;
    if (!body) return;
    body.classList.remove('mnp-hop');
    void body.offsetWidth; // 重触发动画
    body.classList.add('mnp-hop');
  }

  function renderDice() {
    const mode = diceRolling ? 'rolling' : diceLanded ? 'landed' : 'idle';
    const [a, b] = state.dice;
    if (diceVisual.a === a && diceVisual.b === b && diceVisual.mode === mode) return;
    diceVisual = { a, b, mode };
    diceEl.className = `mnp-dice-stage${mode === 'idle' ? '' : ` ${mode}`}`;
    diceEl.setAttribute('aria-label', `骰子 ${a} 和 ${b}`);
    diceEl.innerHTML = [a, b].filter((value) => value >= 1).map((value, index) => {
      const [rx, ry] = DICE_ORIENT[value] || [0, 0];
      const lit = (DICE_LIGHT[index === 1 ? 'b' : 'a'] || {})[value] || [];
      return `<span class="mnp-die-col"><span class="mnp-die3d-wrap ${index === 1 ? 'die-b' : 'die-a'}" style="--rx:${rx}deg;--ry:${ry}deg"><span class="mnp-die3d">${[1, 2, 3, 4, 5, 6].map((face) => `<span class="mnp-face f${face}${face === lit[0] ? ' lit-top' : face === lit[1] ? ' lit-side' : ''}">${pipSvg(face)}</span>`).join('')}</span></span><span class="mnp-die-shadow"></span></span>`;
    }).join('');
  }

  function renderCenter() {
    const tile = state.board[current().position];
    const rent = getRent(state, current().position, state.dice[0] + state.dice[1]);
    const cardKey = state.lastCard ? `${state.lastCard.id}:${state.lastCard.kind}:${state.logId}` : '';
    const flipFresh = cardKey && cardKey !== lastCardKey;
    if (cardKey) lastCardKey = cardKey;
    const card = state.lastCard ? `
      <div class="mnp-last-card ${state.lastCard.kind} ${flipFresh ? 'mnp-flip' : ''}">
        <span>${state.lastCard.kind === 'chance' ? '机会' : '社区基金'}</span>
        <strong>${state.lastCard.text}</strong>
      </div>
    ` : '';
    const gameover = state.phase === 'gameover' ? `
      <div class="mnp-winner">
        <span>🏆</span>
        <strong>${state.players[state.winner].name} 获胜</strong>
        <small>你的总资产 ${money(netWorth(state, 0))}</small>
      </div>
    ` : '';
    return `
      <div class="mnp-center">
        ${gameover || `
          <div class="mnp-phase">${phaseText()}</div>
          <div class="mnp-current-tile"><strong>${tile.name}</strong><span>${tile.owner !== null && tile.owner !== undefined && tile.owner !== current().id ? `租金 ${money(rent)}` : tileDescription(tile) || (tile.price ? `售价 ${money(getPurchasePrice(state, tile, 0))}` : '')}</span></div>
          ${card}
        `}
      </div>
    `;
  }

  function markerIcon(tile) {
    if (tile.icon) return tile.icon;
    if (tile.type === 'station') return '⚓';
    if (tile.type === 'utility') return '⚙️';
    return '';
  }

  // 悬停地契卡：桌面悬停显示物业详情浮卡（coarse 触屏跳过）
  let deedTileIndex = -1;
  const deedEl = document.createElement('div');
  deedEl.className = 'mnp-deed';
  deedEl.hidden = true;
  document.querySelector('.mnp-board-frame').appendChild(deedEl);
  function showDeed(index, tileEl) {
    if (window.matchMedia('(pointer: coarse)').matches) return;
    const tile = state.board[index];
    if (!tile) return;
    deedTileIndex = index;
    const group = GROUPS[tile.group];
    const owner = tile.owner !== null && tile.owner !== undefined ? state.players[tile.owner] : null;
    deedEl.innerHTML = `
      <header style="--group-color:${group?.color ?? '#7d93b5'}"><strong>${tile.name}</strong><small>${group ? groupName(state, tile.group) : ''}</small></header>
      ${tile.price ? `
        <div class="mnp-deed-meta"><span>售价 ${money(tile.price)}</span><span>${owner ? `业主 ${owner.name}` : '待售'}</span></div>
        ${rentTable(tile)}
        ${tile.mortgaged ? '<p class="mnp-deed-note">抵押中 · 免租</p>' : ''}
      ` : `<p class="mnp-deed-note">${tileDescription(tile)}</p>`}
    `;
    const rect = tileEl.getBoundingClientRect();
    if (cameraActive()) {
      // 相机模式：浮卡挂在视口层（屏幕空间），按地块的屏幕位置摆放
      const view = boardViewportEl.getBoundingClientRect();
      const cardWidth = deedEl.offsetWidth || 200;
      const x = rect.left + rect.width / 2 - view.left;
      const y = rect.top - view.top;
      deedEl.style.left = `${clamp(x - cardWidth / 2, 8, Math.max(8, view.width - cardWidth - 8))}px`;
      if (y > view.height * 0.6) {
        deedEl.style.top = 'auto';
        deedEl.style.bottom = `${Math.max(8, view.height - y + 16)}px`;
      } else {
        deedEl.style.bottom = 'auto';
        deedEl.style.top = `${Math.max(8, y + 16)}px`;
      }
      deedEl.hidden = false;
      return;
    }
    const frame = boardEl.getBoundingClientRect();
    const tileX = ((rect.left + rect.width / 2) - frame.left) / frame.width * 100;
    const tileY = ((rect.top) - frame.top) / frame.height * 100;
    deedEl.style.left = `${Math.min(78, Math.max(2, tileX - 9))}%`;
    deedEl.style.top = tileY > 62 ? 'auto' : `${tileY + 4}%`;
    deedEl.style.bottom = tileY > 62 ? `${100 - tileY + 4}%` : 'auto';
    deedEl.hidden = false;
  }
  function hideDeed() { deedEl.hidden = true; }

  // ----- 渲染底座 -----
  // 地图层（SVG 轮廓 + 道路 + 图题罗盘）只在 地图/模式/规模 变化时重建；
  // 地块按「签名」增量更新，只有业主/房屋/抵押/道具/选中/占位 变化的格子才重写 DOM。
  // 旧实现每次状态变化都整盘 innerHTML 重写（100 格约 3000–6000 节点），是所有卡顿的根源。
  const mapLayerEl = document.createElement('div');
  mapLayerEl.className = 'mnp-map-layer';
  mapLayerEl.setAttribute('aria-hidden', 'true');
  const dynLayerEl = document.createElement('div');
  dynLayerEl.className = 'mnp-dyn-layer';
  let tilesKey = null;
  let tileEls = [];
  const tileSigs = [];

  function tileOccupied(index) {
    return state.players.some((p) => !p.bankrupt && (visualPositions?.[p.id] ?? p.position) === index);
  }

  function tileSignature(tile, index) {
    return `${tile.owner ?? '-'}|${tile.houses || 0}|${tile.mortgaged ? 1 : 0}|${tile.mine !== undefined ? 1 : 0}|${tile.roadblock ? 1 : 0}|${selectedTile === index ? 1 : 0}|${tileOccupied(index) ? 1 : 0}`;
  }

  // 立体模式：地块是印在棋盘上的「格位卡」，建筑与棋子交给 billboard 层立起来
  function tileCardMarkup(tile, index) {
    const group = GROUPS[tile.group];
    const owner = tile.owner !== null && tile.owner !== undefined ? state.players[tile.owner] : null;
    const isCorner = [0, 10, 20, 30].includes(index);
    const classes = [
      'mnp-tile',
      'mnp-card',
      tileOccupied(index) ? 'mnp-occupied' : '',
      `mnp-${tile.type}`,
      selectedTile === index ? 'selected' : '',
      tile.mortgaged ? 'mortgaged' : '',
      owner ? 'owned' : '',
      isCorner ? 'corner' : '',
      tile.icon && !isCorner ? 'special' : ''
    ].filter(Boolean).join(' ');
    const tileTitle = tile.price
      ? `${tile.name} · ${money(tile.price)} · ${owner ? `业主：${owner.name}` : '待售'}${tile.mortgaged ? ' · 抵押中' : ''}`
      : `${tile.name} · ${tileDescription(tile)}`;
    return `
        <div class="${classes}" data-tile="${index}" ${tile.group ? `data-group="${tile.group}"` : ''} style="${mapPosition(index)};--group-color:${group?.color || '#7d93b5'};--owner-color:${owner?.color || 'transparent'};--intro-order:${index}" title="${tileTitle}">
          <span class="mnp-card-band"></span>
          <span class="mnp-marker">${markerIcon(tile)}</span>
          <span class="mnp-tile-name">${tile.name}</span>
          ${tile.price ? `<span class="mnp-tile-price">${money(tile.price)}</span>` : ''}
          ${tile.mortgaged ? '<span class="mnp-mortgage">抵</span>' : ''}
          ${tile.mine !== undefined ? '<span class="mnp-trap">💣</span>' : ''}
          ${tile.roadblock ? '<span class="mnp-trap">🚧</span>' : ''}
          ${owner ? '<span class="mnp-card-owner"></span>' : ''}
        </div>
      `;
  }

  function tileMarkup(tile, index, diorama) {
    if (cameraActive()) return tileCardMarkup(tile, index);
    const group = GROUPS[tile.group];
    const owner = tile.owner !== null && tile.owner !== undefined ? state.players[tile.owner] : null;
    const isCorner = [0, 10, 20, 30].includes(index);
    const occupied = tileOccupied(index);
    const classes = [
      'mnp-tile',
      occupied ? 'mnp-occupied' : '',
      `mnp-${tile.type}`,
      selectedTile === index ? 'selected' : '',
      tile.mortgaged ? 'mortgaged' : '',
      owner ? 'owned' : '',
      isCorner ? 'corner' : '',
      tile.icon && !isCorner ? 'special' : ''
    ].filter(Boolean).join(' ');
    const buildings = diorama
      ? `<span class="mnp-buildings">${renderDioramaBuilding(tile)}</span>`
      : (tile.houses > 0 ? `<span class="mnp-buildings">${tile.houses === 5 ? '🏨' : '▰'.repeat(tile.houses)}</span>` : '');
    const lot = diorama ? renderDioramaLot(Boolean(owner), tile.mortgaged) : '';
    const tileTitle = tile.price
      ? `${tile.name} · ${money(tile.price)} · ${owner ? `业主：${owner.name}` : '待售'}${tile.mortgaged ? ' · 抵押中' : ''}`
      : `${tile.name} · ${tileDescription(tile)}`;
    return `
        <div class="${classes}" data-tile="${index}" ${tile.group ? `data-group="${tile.group}"` : ''} style="${mapPosition(index)};--group-color:${group?.color || '#7d93b5'};--owner-color:${owner?.color || 'transparent'};--intro-order:${index}" title="${tileTitle}">
          <span class="mnp-marker">${markerIcon(tile)}</span>
          ${lot}
          ${diorama ? buildings : ''}
          <span class="mnp-tile-name">${tile.name}</span>
          ${tile.price ? `<span class="mnp-tile-price">${money(tile.price)}</span>` : ''}
          ${diorama ? '' : buildings}
          ${tile.mortgaged ? '<span class="mnp-mortgage">抵</span>' : ''}
          ${tile.mine !== undefined ? '<span class="mnp-trap">💣</span>' : ''}
          ${tile.roadblock ? '<span class="mnp-trap">🚧</span>' : ''}
        </div>
      `;
  }

  // ----- 立牌层：建筑立在格位卡上，位置与缩放由相机投影给出 -----
  const bbEls = [];
  const bbSigs = [];
  let bbKey = null;

  /** 地块边长（棋盘像素）：与地图大小无关，地图越大只是地块之间越稀疏 */
  function tileWidthPx() {
    return (activePack().tileSize ?? 3) * PX_PER_UNIT;
  }

  function billboardMarkup(tile) {
    const owner = tile.owner !== null && tile.owner !== undefined ? state.players[tile.owner] : null;
    return `<span class="mnp-bb-shadow"></span><span class="mnp-buildings">${renderDioramaBuilding(tile)}</span>${owner ? `<span class="mnp-bb-flag" style="--owner-color:${owner.color}"></span>` : ''}`;
  }

  function syncBillboards() {
    const key = `${activePack().id}:${state.board.length}`;
    if (bbKey !== key) {
      bbKey = key;
      billboardsEl.replaceChildren();
      bbEls.length = 0;
      bbSigs.length = 0;
      for (let index = 0; index < state.board.length; index += 1) {
        const el = document.createElement('div');
        el.className = 'mnp-bb';
        el.dataset.tile = String(index);
        billboardsEl.appendChild(el);
        bbEls[index] = el;
        bbSigs[index] = '';
      }
      const width = tileWidthPx();
      billboardsEl.style.setProperty('--bb-w', `${Math.round(width * 1.25)}px`);
      billboardsEl.style.setProperty('--bb-h', `${Math.round(width * 1.3)}px`);
      boardEl.style.setProperty('--tile-font', `${Math.max(10, Math.round(width * 0.17))}px`);
    }
    for (let index = 0; index < state.board.length; index += 1) {
      const tile = state.board[index];
      const sig = `${tile.houses || 0}|${tile.owner ?? '-'}|${tile.mortgaged ? 1 : 0}`;
      if (bbSigs[index] === sig) continue;
      bbSigs[index] = sig;
      bbEls[index].innerHTML = billboardMarkup(tile);
      bbEls[index].classList.toggle('mortgaged', Boolean(tile.mortgaged));
    }
  }

  function layoutBillboards() {
    if (!cameraActive()) return;
    const coords = activeCoords();
    const width = boardEl.offsetWidth;
    const height = boardEl.offsetHeight;
    const half = tileWidthPx() / 2;
    for (let index = 0; index < coords.length; index += 1) {
      const el = bbEls[index];
      if (!el) continue;
      const [x, y] = coords[index];
      // 建筑立在地块中央的草坪上，路名留在地块下半部
      const pt = camera.project(x / 100 * width, y / 100 * height);
      el.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0) translate(-50%, -76%) scale(${pt.scale.toFixed(4)})`;
      el.style.zIndex = String(Math.round(y) + 10);
    }
  }

  /** 棋盘在桌面上的投影 + 四条侧壁（画在棋盘下面，棋盘自身会盖住看不见的那几条） */
  function layoutBoardUnder() {
    if (!cameraActive()) return;
    const width = boardEl.offsetWidth;
    const height = boardEl.offsetHeight;
    const viewWidth = boardViewportEl.clientWidth;
    const viewHeight = boardViewportEl.clientHeight;
    const corners = [[0, 0], [width, 0], [width, height], [0, height]].map(([bx, by]) => camera.project(bx, by));
    const scale = camera.project(width / 2, height / 2).scale;
    const thickness = Math.max(3, 15 * scale);
    const points = (list) => list.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
    const walls = [0, 1, 2, 3].map((edge) => {
      const a = corners[edge];
      const b = corners[(edge + 1) % 4];
      return `<polygon class="mnp-wall" points="${points([a, b, { x: b.x, y: b.y + thickness }, { x: a.x, y: a.y + thickness }])}"/>`;
    }).join('');
    const shadow = points(corners.map((pt) => ({ x: pt.x + 9 * scale, y: pt.y + thickness + 20 * scale })));
    underEl.setAttribute('viewBox', `0 0 ${viewWidth} ${viewHeight}`);
    underEl.setAttribute('preserveAspectRatio', 'none');
    underEl.innerHTML = `
      <defs><filter id="mnpUnderBlur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${(13 * scale).toFixed(1)}"/></filter></defs>
      <polygon class="mnp-board-cast" points="${shadow}" filter="url(#mnpUnderBlur)"/>
      ${walls}`;
  }

  /** 全景：先把棋盘中心对到视口中央，再缩放到整块棋盘刚好入镜 */
  function fitWholeBoard() {
    // 先重新量一次：棋盘比例/舞台尺寸可能刚变过，沿用旧尺寸会把画面算偏
    camera.measure();
    camera.centerOn(boardEl.offsetWidth / 2, boardEl.offsetHeight / 2, { smooth: false });
    camera.zoomTo(camera.fitZoom() * 0.98, { smooth: true });
  }

  /** 相机模式把棋子/地契浮卡移到视口层（屏幕空间），图纸模式放回棋盘帧 */
  function syncLayers(cam) {
    if (cam) {
      if (pawnsEl.parentNode !== billboardsEl) billboardsEl.appendChild(pawnsEl);
      if (deedEl.parentNode !== boardViewportEl) boardViewportEl.appendChild(deedEl);
    } else {
      if (pawnsEl.parentNode !== frameEl) frameEl.appendChild(pawnsEl);
      if (deedEl.parentNode !== frameEl) frameEl.appendChild(deedEl);
      frameEl.style.transform = '';
      underEl.replaceChildren();
    }
  }

  function renderBoard() {
    const diorama = visualMode === 'diorama';
    const packTheme = activePack().theme ?? {};
    const theme = diorama ? { ...packTheme, ...getDioramaTheme(activePack().id) } : packTheme;
    const cam = cameraActive();
    boardEl.classList.toggle('mnp-diorama', diorama);
    boardEl.classList.toggle('mnp-atlas', !diorama);
    boardEl.classList.toggle('mnp-cam-board', cam);
    boardViewportEl.classList.remove('mnp-diorama-viewport', 'mnp-tilt-view');
    boardViewportEl.classList.toggle('mnp-cam-view', cam);
    boardViewportEl.parentElement.classList.toggle('mnp-diorama-mode', diorama);
    shellEl.classList.toggle('mnp-cam-shell', cam);
    // 先重建立牌层再挂棋子：syncBillboards 换地图时会 replaceChildren，棋子容器要是先挂进去会被一起清掉
    if (cam) syncBillboards();
    syncLayers(cam);
    boardViewportEl.dataset.boardSize = String(state.board.length);
    if (zoomStage) zoomStage.dataset.boardSize = String(state.board.length);
    boardEl.setAttribute('aria-label', `${activePack().name}棋盘 · ${diorama ? '微缩立体景观' : '羊皮纸图纸'}`);
    boardEl.dataset.mapId = state.mapId;
    // 棋盘长宽比跟着陆地的自然比例走，地图在屏幕上不变形；棋盘宽度按布局单位换算成像素（大地图需要拖动浏览）
    const packWidth = activePack().width ?? 100;
    boardEl.style.aspectRatio = `1 / ${activePack().aspect ?? 0.625}`;
    // 图纸模式按 16px/单位排版（比立体模式小一号），同样靠滚动浏览
    frameEl.style.width = `${Math.round(packWidth * (diorama ? PX_PER_UNIT : 16))}px`;
    boardEl.style.setProperty('--tile-px', `${tileWidthPx()}px`);
    // 1 个布局单位在地图 SVG（viewBox 0-100）里占多少，描边宽度用 calc(var(--u) * n) 写成布局单位
    boardEl.style.setProperty('--u', `${(100 / packWidth).toFixed(4)}`);
    boardEl.style.setProperty('--atlas-tile', `${((activePack().tileSize ?? 3) / packWidth * 100 * 1.6).toFixed(3)}%`);
    camera.setViewHint({ tilePx: tileWidthPx(), targetPx: boardViewportEl.clientWidth < 700 ? 42 : 50 });
    setDioramaStyle(state.mapId);
    boardEl.style.setProperty('--paper-a', theme.paperA ?? '#eadcbd');
    boardEl.style.setProperty('--paper-b', theme.paperB ?? '#d3c096');
    boardEl.style.setProperty('--ocean-a', theme.oceanA ?? '#8bd9dc');
    boardEl.style.setProperty('--ocean-b', theme.oceanB ?? '#2c8da8');
    boardEl.style.setProperty('--land-rim', theme.rim ?? 'rgba(59, 47, 35, 0.85)');
    boardEl.style.setProperty('--map-accent', theme.accent ?? '#ffd166');
    viewModeButton.innerHTML = diorama ? '🏙️ <span>立体</span>' : '🗺️ <span>图纸</span>';
    viewModeButton.setAttribute('aria-pressed', String(diorama));
    viewModeButton.title = diorama ? '当前：微缩立体景观。点击切换羊皮纸图纸' : '当前：羊皮纸图纸。点击切换微缩立体景观';
    const preset = CAMERA_PRESETS[cameraPreset];
    tiltButton.innerHTML = `${preset.icon} <span>${preset.label}</span>`;
    tiltButton.setAttribute('aria-pressed', String(cameraPreset !== 2));
    tiltButton.title = `镜头：${preset.label}（点击在 俯视 / 斜角 / 正视 间切换）`;
    tiltButton.disabled = !diorama;
    // 图纸模式没有镜头，但「回到当前行动玩家」和缩略地图仍然有用
    camToolsEl.hidden = false;
    camToolsEl.classList.toggle('mnp-camtools-atlas', !cam);
    if (!mapLayerEl.parentNode) {
      boardEl.replaceChildren(mapLayerEl, dynLayerEl);
    }
    const staticKey = `${activePack().id}:${visualMode}:${state.board.length}:${activePack().land ? 'full' : 'routes'}:${boardEl.offsetWidth}x${boardEl.offsetHeight}`;
    if (mapLayer.key !== staticKey) {
      mapLayer.key = staticKey;
      mapLayerEl.innerHTML = mapSvg() + mapFurniture();
    }
    const nextTilesKey = `${activePack().id}:${state.board.length}:${visualMode}`;
    if (tilesKey !== nextTilesKey) {
      tilesKey = nextTilesKey;
      cameraReady = false; // 地图/规模/模式变了，相机重新取景
      dynLayerEl.innerHTML = state.board.map((tile, index) => tileMarkup(tile, index, diorama)).join('');
      tileEls = [...dynLayerEl.children];
      tileSigs.length = state.board.length;
      for (let index = 0; index < state.board.length; index += 1) {
        tileSigs[index] = tileSignature(state.board[index], index);
      }
    } else {
      for (let index = 0; index < state.board.length; index += 1) {
        const tile = state.board[index];
        const sig = tileSignature(tile, index);
        if (sig === tileSigs[index]) continue;
        tileSigs[index] = sig;
        const el = tileEls[index];
        if (!el) continue;
        el.insertAdjacentHTML('beforebegin', tileMarkup(tile, index, diorama));
        el.remove();
        tileEls[index] = dynLayerEl.children[index];
      }
    }
    if (!cam && boardScrollPending) {
      // 图纸模式刚换过帧宽：立刻对准当前玩家，布局稳定后再补两次（视口尺寸此时才可信）
      boardScrollPending = false;
      scrollBoardToPlayer(state.current, true);
      schedule(() => scrollBoardToPlayer(state.current, true), 120);
      schedule(() => scrollBoardToPlayer(state.current, true), 400);
    }
    if (cam) {
      // 透视距离跟着棋盘对角线走（约 4.2 倍半对角线）：CSS 的 scale() 不缩放 z，
      // 固定 2400px 时 3200px 宽的棋盘近边会被放大 1.3 倍、远边缩到 0.8 倍，全景永远偏小
      const perspective = Math.round(2.1 * Math.hypot(boardEl.offsetWidth, boardEl.offsetHeight));
      const frameKey = `${boardEl.offsetWidth}x${boardEl.offsetHeight}:${perspective}`;
      camera.setPerspective(perspective);
      boardViewportEl.style.perspective = `${perspective}px`;
      if (!cameraReady || cameraFrameKey !== frameKey) {
        cameraReady = true;
        cameraFrameKey = frameKey;
        camera.setPreset(cameraPreset);
        // 棋盘远大于视口（手机、窄窗口）时，开局先把镜头对准当前玩家，否则只看到一片田野
        if (boardEl.offsetWidth * camera.state.zoom > boardViewportEl.clientWidth * 1.25) {
          const player = state.players.find((p) => p.id === state.current);
          const [px, py] = activePack().coords[player?.position ?? 0] ?? [50, 50];
          camera.centerOn(px / 100 * boardEl.offsetWidth, py / 100 * boardEl.offsetHeight, { smooth: false });
        }
      } else {
        camera.measure();
        camera.apply();
      }
    }
    centerEl.innerHTML = renderCenter();

    if (!activePack().land) {
      hydrateMap(activePack().id).then((pack) => {
        if (!destroyed && activePack().id === pack.id) renderBoard();
      }).catch(() => {
        notice = '地图轮廓加载失败，但航线和站点仍可正常使用。';
      });
    }

    const introNeeded = !boardIntroPlayed || introMapId !== activePack().id;
    if (introNeeded) {
      boardIntroPlayed = true;
      introMapId = activePack().id;
      boardEl.classList.remove('mnp-board-intro');
      void boardEl.offsetWidth;
      boardEl.classList.add('mnp-board-intro');
      schedule(() => boardEl.classList.remove('mnp-board-intro'), 1100);
    }

    const completedGroups = new Set();
    for (const player of state.players) {
      if (player.bankrupt) continue;
      for (const group of Object.keys(GROUPS)) {
        if (['station', 'utility'].includes(group)) continue;
        if (ownsFullGroup(state, player.id, group)) completedGroups.add(group);
      }
    }
    for (const group of completedGroups) {
      if (prevFullGroups.has(group)) continue;
      boardEl.querySelectorAll(`[data-group="${group}"]`).forEach((tileEl) => {
        tileEl.classList.remove('mnp-group-complete');
        void tileEl.offsetWidth;
        tileEl.classList.add('mnp-group-complete');
      });
    }
    prevFullGroups.clear();
    for (const group of completedGroups) prevFullGroups.add(group);

    renderDice();
    // 轮到玩家掷骰时，骰子盘才给出「可以点」的反馈
    diceEl.classList.toggle('can-roll', !!root.querySelector('[data-action="roll"]:not([disabled])'));
    renderPawns();
    if (!deedEl.hidden && deedTileIndex >= 0) {
      const tileEl = boardEl.querySelector(`[data-tile="${deedTileIndex}"]`);
      if (tileEl) showDeed(deedTileIndex, tileEl);
      else deedEl.hidden = true;
    }
    // 建房弹跳：房屋数增加的格子播弹跳动画
    for (const tile of state.board) {
      const index = state.board.indexOf(tile);
      const prev = prevHouses.get(index) ?? 0;
      if (tile.houses > prev) {
        const host = cam ? bbEls[index] : boardEl.querySelector(`[data-tile="${index}"]`);
        const tileEl = host?.querySelector('.mnp-buildings');
        if (tileEl) {
          tileEl.classList.remove(tile.houses === 5 ? 'mnp-pop-hotel' : 'mnp-pop');
          void tileEl.offsetWidth;
          tileEl.classList.add(tile.houses === 5 ? 'mnp-pop-hotel' : 'mnp-pop');
        }
      }
      prevHouses.set(index, tile.houses);
    }
  }

  function actionButton(action, label, options = {}) {
    const classes = options.primary ? 'mnp-primary' : options.danger ? 'mnp-danger' : '';
    return `<button type="button" class="${classes}" data-action="${action}" ${options.disabled ? 'disabled' : ''}>${label}</button>`;
  }

  function renderAuction() {
    const auction = state.auction;
    const tile = state.board[auction.tile];
    const bidderId = getAuctionBidder(state);
    const bidder = bidderId !== null ? state.players[bidderId] : null;
    if (!bidder) {
      return `
        <div class="mnp-auction">
          <div class="mnp-auction-info">
            <strong>🔨 拍卖：${tile.name}</strong>
            <span>等待出价…</span>
          </div>
        </div>
      `;
    }
    const minBid = Math.max(10, auction.currentBid + AUCTION_MIN_INCREMENT);
    const leader = auction.leader !== null ? state.players[auction.leader] : null;
    if (bidder.id === 0) {
      const assessment = hardPropertyAssessment(state, 0, auction.tile);
      const cap = assessment.cap;
      const capAfterCash = state.players[0].cash - cap;
      const capDisabled = cap < minBid || capAfterCash < 0;
      return `
        <div class="mnp-auction">
          <div class="mnp-auction-info">
            <strong>🔨 拍卖：${tile.name}</strong>
            <span>${leader ? `${leader.name} 出价 ${money(auction.currentBid)}` : `起拍价 ${money(minBid)}`} · 市值 ${money(tile.price)}</span>
            <small class="mnp-auction-risk">安全上限 ${money(cap)} · 拍后现金 ${money(capAfterCash)} · 建议准备金 ${money(assessment.reserve)}</small>
          </div>
          <div class="mnp-auction-actions">
            ${actionButton('bid', `出价 ${money(minBid)}`, { primary: true, disabled: state.players[0].cash < minBid })}
            ${actionButton('bid-50', `+50 (${money(auction.currentBid + 50 || 50)})`, { disabled: state.players[0].cash < (auction.currentBid ? auction.currentBid + 50 : 50) })}
            ${actionButton('bid-cap', `封顶 ${money(cap)}`, { disabled: capDisabled })}
            ${actionButton('bid-pass', '放弃', { danger: true })}
          </div>
        </div>
      `;
    }
    return `
      <div class="mnp-auction">
        <div class="mnp-auction-info">
          <strong>🔨 拍卖：${tile.name}</strong>
          <span>${leader ? `${leader.name} 领先 ${money(auction.currentBid)}` : '尚无出价'} · 等待 ${bidder.name}…</span>
        </div>
      </div>
    `;
  }

  function renderActions() {
    if (state.phase === 'gameover') {
      actionsEl.innerHTML = `${actionButton('show-gameover', '查看结算面板', { primary: true })}${actionButton('new-game', '再开一局')}`;
      return;
    }
    if (state.phase === 'auction') {
      actionsEl.innerHTML = renderAuction();
      return;
    }
    if (!humanTurn()) {
      if (state.current === 0 && current().bankrupt && state.phase === 'end') {
        actionsEl.innerHTML = actionButton('end', '继续观战', { primary: true, disabled: busy });
        return;
      }
      actionsEl.innerHTML = `<span class="mnp-thinking"><i></i>${busy ? '棋子移动中…' : `${current().name} 正在经营…`}</span>`;
      return;
    }
    if (busy) {
      actionsEl.innerHTML = actionButton('roll', '移动中…', { disabled: true });
      return;
    }

    const buttons = [];
    if (state.phase === 'roll') {
      if (current().hospitalTurns > 0) {
        buttons.push(actionButton('hospital-rest', `🏥 静养（还需 ${current().hospitalTurns} 回合）`, { primary: true }));
        buttons.push(actionButton('pay-discharge', `缴费出院 ${money(HOSPITAL_FEE)}`));
      } else if (current().remoteDice) {
        buttons.push('<span class="mnp-debt-tip">🎛️ 遥控骰子：选择步数</span>');
        for (let steps = 1; steps <= 6; steps += 1) {
          buttons.push(actionButton(`remote-${steps}`, `${steps} 步`, { primary: steps === 6 }));
        }
      } else {
        buttons.push(actionButton('roll', current().inJail ? '🎲 掷骰求双' : '🎲 掷骰子', { primary: true }));
        if (current().inJail) {
          const fine = getJailFine(state, 0);
          buttons.push(actionButton('pay-jail', `${money(fine)} 出狱`));
          if (current().jailCards > 0) buttons.push(actionButton('use-jail-card', `使用免狱卡 (${current().jailCards})`));
        }
      }
    } else if (state.phase === 'purchase') {
      const tile = state.board[state.pendingPurchase];
      const price = getPurchasePrice(state, tile);
      buttons.push(actionButton('buy', `购入 ${money(price)}`, { primary: true, disabled: current().cash < price }));
      buttons.push(actionButton('skip', '放弃并拍卖'));
    } else if (state.phase === 'end') {
      buttons.push(actionButton('end', state.rollAgain ? '继续' : '结束回合', { primary: true }));
    } else if (state.phase === 'debt') {
      buttons.push(`<span class="mnp-debt-tip">还差 <strong>${money(state.debt.remaining)}</strong>，请在右侧卖房或抵押</span>`);
      buttons.push(actionButton('bankrupt', '宣布破产', { danger: true }));
    } else if (state.phase === 'choice') {
      buttons.push('<span class="mnp-debt-tip">请在弹窗中做出抉择</span>');
    }
    if (['roll', 'end'].includes(state.phase)) {
      buttons.push(actionButton('trade', '发起交易'));
      buttons.push(actionButton('stock', '📊 股票'));
      if (current().loan === 0) buttons.push(actionButton('loan', `银行贷款 +${money(LOAN_AMOUNT)}`));
    }
    if (state.phase === 'debt' && state.debt?.player === 0 && stockValue(state, 0) > 0) {
      buttons.push(actionButton('stock', '📊 卖股偿债'));
    }
    actionsEl.innerHTML = buttons.join('');
  }

  function rentTable(tile) {
    if (tile.type === 'street') {
      const labels = ['空地', '1 房', '2 房', '3 房', '4 房', '酒店'];
      return `<div class="mnp-rent-table">${tile.rents.map((rent, index) => `
        <span class="${tile.houses === index ? 'active' : ''}"><small>${labels[index]}</small><strong>${money(rent)}</strong></span>
      `).join('')}</div>`;
    }
    if (tile.type === 'station') {
      return `<div class="mnp-rent-table stations">${tile.rents.map((rent, index) => `
        <span><small>${index + 1} 站</small><strong>${money(rent)}</strong></span>
      `).join('')}</div>`;
    }
    return '<div class="mnp-utility-rent">1 家：骰子点数 × 4<br>2 家：骰子点数 × 10</div>';
  }

  function renderSelection() {
    const tile = state.board[selectedTile];
    if (!tile) {
      selectionEl.innerHTML = '<header><strong>物业详情</strong></header><p>点击棋盘上的格子查看。</p>';
      return;
    }
    const group = GROUPS[tile.group];
    const owner = tile.owner !== null && tile.owner !== undefined ? state.players[tile.owner] : null;
    const ownCurrent = owner?.id === 0 && state.current === 0 && !current().bankrupt;
    const canNormalManage = ownCurrent && ['roll', 'end'].includes(state.phase) && !busy;
    const canDebtManage = ownCurrent && (canNormalManage || state.debt?.player === 0) && !busy;
    const controls = [];
    if (ownCurrent && tile.type === 'street') {
      controls.push(actionButton('build', tile.houses === 5 ? '已是酒店' : `建房 ${money(getHouseCost(state, 0, tile))}`, { disabled: !canNormalManage || tile.houses >= 5 }));
      controls.push(actionButton('sell', `售房 +${money(Math.floor(tile.houseCost / 2))}`, { disabled: !canDebtManage || tile.houses <= 0 }));
    }
    if (ownCurrent && tile.price) {
      controls.push(tile.mortgaged
        ? actionButton('unmortgage', `赎回 ${money(getRedeemCost(state, 0, tile))}`, { disabled: !canNormalManage })
        : actionButton('mortgage', `抵押 +${money(getMortgageProceeds(state, 0, tile))}`, { disabled: !canDebtManage }));
    }
    const groupStatus = group && tile.type === 'street'
      ? ownsFullGroup(state, tile.owner, tile.group) ? '已成套，可均衡建房' : `同区 ${getGroupProperties(state, tile.group).filter((item) => item.owner === tile.owner).length}/${getGroupProperties(state, tile.group).length}`
      : '';

    selectionEl.innerHTML = `
      <header class="mnp-selection-head">
        <div><small>物业详情</small><strong>${tile.name}</strong></div>
        ${group ? `<span class="mnp-group-chip" style="--group-color:${group.color}">${groupName(state, tile.group)}</span>` : ''}
      </header>
      ${tile.price ? `
        <div class="mnp-property-meta">
          <span>售价 <strong>${money(tile.owner === null || tile.owner === undefined ? getPurchasePrice(state, tile, 0) : tile.price)}</strong></span>
          <span>业主 <strong>${owner ? owner.name : '银行'}</strong></span>
          ${groupStatus && owner ? `<span>${groupStatus}</span>` : ''}
          ${tile.mortgaged ? '<span class="mnp-warning">抵押中，免租</span>' : ''}
        </div>
        ${rentTable(tile)}
      ` : `<p class="mnp-tile-description">${tileDescription(tile)}</p>`}
      ${controls.length ? `<div class="mnp-property-actions">${controls.join('')}</div>` : ''}
      ${state.debt?.player === 0 && ownCurrent ? '<p class="mnp-debt-note">清算期间只能售房或抵押，回款会优先偿还债务。</p>' : ''}
    `;
  }

  function renderItems() {
    const me = state.players[0];
    const items = me.items ?? [];
    const usablePhase = state.current === 0 && ['roll', 'end'].includes(state.phase) && !busy && !me.bankrupt;
    itemsEl.innerHTML = `
      <header><strong>我的道具</strong><span>${items.length}/${ITEM_CAP}</span></header>
      ${items.length ? `<div class="mnp-item-chips">${items.map((itemId, index) => {
        const meta = ITEMS.find((entry) => entry.id === itemId);
        const blocked = !usablePhase
          || (itemId === 'heal' && me.hospitalTurns <= 0)
          || (itemId === 'remoteDice' && (me.inJail || me.hospitalTurns > 0));
        return `<button type="button" class="mnp-item-chip" data-item="${itemId}" data-item-index="${index}" ${blocked ? 'disabled' : ''} title="${meta.desc}">
          <i>${meta.icon}</i><span>${meta.name}</span>
        </button>`;
      }).join('')}</div>` : '<p class="mnp-empty">还没有道具，经过起点可获得一张。</p>'}
      ${tilePickItem ? `<p class="mnp-item-picking">正在放置「${ITEMS.find((entry) => entry.id === tilePickItem).name}」：点击棋盘选择位置 <button type="button" data-action="cancel-item-pick">取消</button></p>` : ''}
    `;
  }

  function renderPortfolio() {
    const properties = getPlayerProperties(state, 0);
    portfolioEl.innerHTML = `
      <header><strong>我的物业</strong><span>${properties.length} 处</span></header>
      ${properties.length ? `<div class="mnp-property-chips">${properties.map((tile) => {
        const index = state.board.indexOf(tile);
        return `<button type="button" data-tile="${index}" class="mnp-property-chip ${selectedTile === index ? 'active' : ''}" style="--group-color:${GROUPS[tile.group].color}">
          <i></i><span>${tile.name}</span><small>${tile.mortgaged ? '抵' : tile.houses === 5 ? '酒店' : tile.houses > 0 ? `${tile.houses}房` : ''}</small>
        </button>`;
      }).join('')}</div>` : '<p class="mnp-empty">还没有物业，落到无主地皮时可以购入。</p>'}
    `;
  }

  let lastLogSeen = 0; // 飞钱只对新日志触发
  function flyMoneyBetween(fromEl, toEl) {
    if (!fromEl || !toEl) return;
    const a = fromEl.getBoundingClientRect();
    const b = toEl.getBoundingClientRect();
    const coin = document.createElement('div');
    coin.className = 'mnp-coinfly';
    coin.textContent = '💰';
    coin.style.left = `${a.left + a.width / 2}px`;
    coin.style.top = `${a.top + a.height / 2}px`;
    document.body.appendChild(coin);
    requestAnimationFrame(() => {
      coin.style.transform = `translate(${b.left - a.left + (b.width - a.width) / 2}px, ${b.top - a.top + (b.height - a.height) / 2}px)`;
      coin.style.opacity = '0.2';
    });
    window.setTimeout(() => coin.remove(), 750);
  }
  function maybeFlyMoney() {
    const fresh = state.log.filter((entry) => entry.id > lastLogSeen && entry.tone === 'money');
    for (const entry of fresh) {
      lastLogSeen = Math.max(lastLogSeen, entry.id);
      const rent = entry.text.match(/^(.+?) 在 .+ 向 (.+?) 支付租金/);
      const salary = entry.text.match(/^(.+?) 经过起点/);
      let fromEl = null;
      let toEl = null;
      if (rent) {
        const payer = state.players.find((p) => p.name === rent[1]);
        const payee = state.players.find((p) => p.name === rent[2]);
        if (payer && payee) {
          fromEl = playersEl.children[payer.id];
          toEl = playersEl.children[payee.id];
        }
      } else if (salary) {
        const player = state.players.find((p) => p.name === salary[1]);
        if (player) {
          fromEl = boardEl;
          toEl = playersEl.children[player.id];
        }
      }
      if (fromEl && toEl) flyMoneyBetween(fromEl, toEl);
    }
  }
  function renderLog() {
    maybeFlyMoney();
    logEl.innerHTML = state.log.slice(-10).reverse().map((entry) => `
      <div class="mnp-log-entry ${entry.tone}"><span>R${entry.round}</span><p>${entry.text}</p></div>
    `).join('');
  }

  function render() {
    document.body.dataset.status = state.phase === 'gameover' ? 'gameover' : 'running';
    // 入狱/住院转换：对应格子震动或脉冲 + 音效
    for (const player of state.players) {
      const prev = prevStatus.get(player.id) ?? { inJail: false, hospitalTurns: 0 };
      if (player.inJail && !prev.inJail) {
        play('jail');
        const tileEl = boardEl.querySelector('[data-tile="10"] .mnp-marker');
        if (tileEl) { tileEl.classList.remove('mnp-shake'); void tileEl.offsetWidth; tileEl.classList.add('mnp-shake'); }
      }
      if (player.hospitalTurns > 0 && prev.hospitalTurns === 0) {
        play('jail');
        const tileEl = boardEl.querySelector('[data-tile="20"] .mnp-marker');
        if (tileEl) { tileEl.classList.remove('mnp-pulse-red'); void tileEl.offsetWidth; tileEl.classList.add('mnp-pulse-red'); }
      }
      prevStatus.set(player.id, { inJail: player.inJail, hospitalTurns: player.hospitalTurns });
    }
    // 回合横幅：换人时滑过提示
    if (state.current !== prevCurrent && state.phase !== 'gameover') {
      const isMe = state.current === 0;
      turnBannerEl.textContent = isMe ? '✦ 你的回合' : `${state.players[state.current].name} 行动中`;
      turnBannerEl.classList.toggle('mine', isMe);
      turnBannerEl.hidden = false;
      turnBannerEl.classList.remove('mnp-banner-sweep');
      void turnBannerEl.offsetWidth;
      turnBannerEl.classList.add('mnp-banner-sweep');
      schedule(() => followPawn(state.current, true), 120);
    }
    prevCurrent = state.current;
    roundEl.textContent = state.phase === 'gameover' ? '本局已结算' : `第 ${state.round} / ${state.maxRounds} 轮 · ${phaseText()}`;
    aiLevelEl.textContent = `AI 难度：${AI_LEVEL_LABELS[aiLevel]}`;
    noticeEl.textContent = notice;
    renderPlayers();
    renderEventBanner();
    renderBoard();
    renderActions();
    renderSelection();
    renderItems();
    renderPortfolio();
    renderLog();
    if (state.event?.id !== lastEventId) {
      lastEventId = state.event?.id ?? null;
      if (state.event) play('event');
    }
    if (state.phase === 'choice' && humanTurn() && !modal) openModal({ type: 'choice' });
    if (state.phase === 'gameover' && !gameoverShown) {
      gameoverShown = true;
      play(state.winner === 0 ? 'win' : 'lose');
      openModal({ type: 'gameover' });
    }
  }

  function offerSummary(offer, perspective = 0) {
    const outgoing = perspective === offer.from ? offer.give : offer.receive;
    const incoming = perspective === offer.from ? offer.receive : offer.give;
    const describe = (side) => {
      const parts = [];
      if (side.cash) parts.push(money(side.cash));
      if (side.jailCards) parts.push(`免狱卡×${side.jailCards}`);
      for (const index of side.tiles) parts.push(state.board[index].name);
      return parts.length ? parts.join(' + ') : '无';
    };
    return { outgoing: describe(outgoing), incoming: describe(incoming) };
  }

  function propertyCheckboxes(playerId, side, checkedIds = new Set()) {
    const properties = getPlayerProperties(state, playerId);
    if (!properties.length) return '<p class="mnp-empty">暂无可交易物业</p>';
    return properties.map((tile) => {
      const index = state.board.indexOf(tile);
      return `<label class="mnp-trade-property" style="--group-color:${GROUPS[tile.group].color}">
        <input type="checkbox" data-trade-${side}="${index}" ${checkedIds.has(index) ? 'checked' : ''}>
        <i></i><span>${tile.name}${tile.mortgaged ? '（抵押）' : ''}</span><small>${money(tile.price)}</small>
      </label>`;
    }).join('');
  }

  function renderModal() {
    if (!modal) {
      modalEl.innerHTML = '';
      return;
    }
    let content = '';
    if (modal.type === 'rules') {
      content = `
        <header><div><small>HOW TO PLAY</small><h2>经营规则</h2></div><button type="button" data-action="close-modal">×</button></header>
        <div class="mnp-rules">
          <section><strong>目标</strong><p>让对手破产，或在轮数耗尽时以最高总资产获胜。总资产 = 现金 + 物业价值 + 房屋价值。</p></section>
          <section><strong>大亨角色</strong><p>开局选择一位大亨，技能全场生效：抵押融资、建房折扣、租金加成、旅途加薪、税务减免、保险重抽、低价扩张、社区加倍。</p></section>
          <section><strong>市场风云</strong><p>每圈结束可能触发全场事件（繁荣/萧条/基建热/加息/旅游旺季/加税/消费刺激/地价飙升），持续 2–3 轮，择时建房与囤现金是关键。</p></section>
          <section><strong>拍卖</strong><p>放弃购买的无主物业立即进入全场拍卖，每次加价至少 $10。捡漏与抬价都是武器。</p></section>
          <section><strong>银行贷款</strong><p>自己回合可借 $300（限持一笔），之后 5 个自己回合各还 $70。桥接资金抢建，但还不上会进入清算。</p></section>
          <section><strong>掷骰与监狱</strong><p>双骰可再行动一次，连续三次双骰直接入狱。狱中可掷双骰、付罚金或使用免狱卡；第三次失败必须付罚金。</p></section>
          <section><strong>成套与建设</strong><p>集齐同色街道后空地租金翻倍。点击自己的街道均衡建房，第 5 级为酒店；同组有抵押时不能建设。</p></section>
          <section><strong>抵押与清算</strong><p>抵押获得现金且免租，赎回需付利息。现金不足时先售房、再抵押，仍无法偿债则破产。</p></section>
          <section><strong>交易</strong><p>自己回合可用现金、物业和免狱卡报价。AI 会计算成套、卡位和租金价值；差距不大时会给出还价。</p></section>
          <section><strong>股票</strong><p>自己回合可买卖 3 支股票，股价每圈波动并回归基准，繁荣/萧条带偏向。利好/利空道具可直接操纵，市值计入总资产，欠债时可卖出偿债。</p></section>
          <section><strong>道具卡</strong><p>经过起点得一张（上限 5 张）。利己：遥控骰子、免租券、财神、均富、天使、急救；坑人：路障、地雷、飞弹、恶魔、查税、抢夺、利空。目标型道具按提示选择格子/对手/股票/街区。</p></section>
          <section><strong>住院</strong><p>踩中地雷、被飞弹击中或意外卡会住院 2 回合。住院期间不能行动但也不承担租金风险；可缴费 $100 或用急救卡提前出院。</p></section>
        </div>
        <footer><button type="button" class="mnp-primary" data-action="close-modal">明白了</button></footer>
      `;
    } else if (modal.type === 'new-game') {
      const picked = modal.character ?? state.players[0]?.character ?? 'banker';
      const pickedMap = modal.mapId ?? state.mapId ?? 'world';
      const pickedSize = modal.boardSize ?? state.board.length ?? 100;
      const pickedLevel = Object.hasOwn(AI_LEVEL_LABELS, modal.aiLevel) ? modal.aiLevel : aiLevel;
      content = `
        <header><div><small>NEW GAME</small><h2>新开一局</h2></div><button type="button" data-action="close-modal">×</button></header>
        <div class="mnp-setup">
          <div class="mnp-setup-label">选择地图</div>
          <div class="mnp-map-grid">
            ${MAPS.map((pack) => `
              <button type="button" class="mnp-map-card ${pickedMap === pack.id ? 'picked' : ''}" data-map="${pack.id}">
                <span class="mnp-map-icon">${pack.icon}</span>
                <strong>${pack.name}</strong>
                <small>${pack.desc}</small>
              </button>
            `).join('')}
          </div>
          <div class="mnp-setup-label">选择你的大亨</div>
          <div class="mnp-char-grid">
            ${CHARACTERS.map((character) => `
              <button type="button" class="mnp-char-card ${picked === character.id ? 'picked' : ''}" data-char="${character.id}">
                <span class="mnp-char-avatar">${character.icon}</span>
                <strong>${character.name} · ${character.title}</strong>
                <small>${character.skill}</small>
              </button>
            `).join('')}
          </div>
          <label><span>玩家人数</span><select data-role="setup-players">
            <option value="2">2 人 · 你对 1 个 AI</option>
            <option value="3">3 人 · 你对 2 个 AI</option>
            <option value="4">4 人 · 你对 3 个 AI</option>
          </select></label>
          <label><span>AI 难度</span><select data-role="setup-ai">
            <option value="easy" ${pickedLevel === 'easy' ? 'selected' : ''}>入门 · 更保守，偶有合理失误</option>
            <option value="normal" ${pickedLevel === 'normal' ? 'selected' : ''}>进阶 · 经典启发式</option>
            <option value="hard" ${pickedLevel === 'hard' ? 'selected' : ''}>大师 · 概率风险与组合估值</option>
          </select></label>
          <label><span>局长</span><select data-role="setup-rounds">
            <option value="20">20 轮 · 快速局</option>
            <option value="30" selected>30 轮 · 标准局</option>
            <option value="45">45 轮 · 经营局</option>
          </select></label>
          <label><span>地图规模</span><select data-role="setup-size">
            <option value="100" ${pickedSize === 100 ? 'selected' : ''}>超级都会 · 100 地点（三圈城区）</option>
            <option value="60" ${pickedSize === 60 ? 'selected' : ''}>大都会 · 60 地点（双圈城区）</option>
            <option value="40" ${pickedSize === 40 ? 'selected' : ''}>经典 · 40 地点</option>
          </select></label>
          <p>AI 会从剩余大亨中随机抽取。每位玩家初始现金 $1500。</p>
        </div>
        <footer><button type="button" data-action="close-modal">取消</button><button type="button" class="mnp-primary" data-action="confirm-new-game">开始新局</button></footer>
      `;
    } else if (modal.type === 'trade') {
      const partner = state.players[modal.partner];
      // modal.draft 是报价唯一数据源：现金/免狱卡/物业勾选在重绘后全部恢复
      const draft = tradeDraft();
      content = `
        <header><div><small>PROPERTY TRADE</small><h2>与 ${partner.name} 交易</h2></div><button type="button" data-action="close-modal">×</button></header>
        <div class="mnp-trade-partner"><span>选择交易对象</span><select data-role="trade-partner">${state.players.filter((player) => player.id !== 0 && !player.bankrupt).map((player) => `<option value="${player.id}" ${player.id === modal.partner ? 'selected' : ''}>${player.name}</option>`).join('')}</select></div>
        <div class="mnp-trade-grid">
          <section><header><strong>你付出</strong><span>现金 + 物业 + 免狱卡</span></header><label class="mnp-trade-cash">现金 <input type="number" min="0" step="10" value="${draft.give.cash}" data-role="trade-give-cash"></label><label class="mnp-trade-cash">免狱卡 <input type="number" min="0" max="${state.players[0].jailCards}" step="1" value="${draft.give.jailCards}" data-role="trade-give-cards"></label><div class="mnp-trade-list">${propertyCheckboxes(0, 'give', new Set(draft.give.tiles))}</div></section>
          <section><header><strong>你获得</strong><span>现金 + 物业 + 免狱卡</span></header><label class="mnp-trade-cash">现金 <input type="number" min="0" step="10" value="${draft.receive.cash}" data-role="trade-receive-cash"></label><label class="mnp-trade-cash">免狱卡 <input type="number" min="0" max="${partner.jailCards}" step="1" value="${draft.receive.jailCards}" data-role="trade-receive-cards"></label><div class="mnp-trade-list">${propertyCheckboxes(modal.partner, 'receive', new Set(draft.receive.tiles))}</div></section>
        </div>
        ${modal.counter ? `
          <div class="mnp-counter-offer">
            <p>💬 ${partner.name} 还价：你再追加 <strong>${money(modal.counter.extraCash)}</strong> 现金即可成交。</p>
            <button type="button" class="mnp-primary" data-action="accept-counter" ${state.players[0].cash < draft.give.cash + modal.counter.extraCash ? 'disabled' : ''}>接受还价（共付 ${money(draft.give.cash + modal.counter.extraCash)}）</button>
          </div>
        ` : ''}
        ${modal.message ? `<p class="mnp-modal-message">${modal.message}</p>` : '<p class="mnp-modal-hint">AI 会按自己的成套价值评估；差距不大时它会主动还价。</p>'}
        <footer><button type="button" data-action="close-modal">取消</button><button type="button" class="mnp-primary" data-action="submit-trade">提交报价</button></footer>
      `;
    } else if (modal.type === 'ai-trade') {
      const offer = modal.offer;
      const summary = offerSummary(offer, 0);
      content = `
        <header><div><small>TRADE OFFER</small><h2>${state.players[offer.from].name} 向你报价</h2></div></header>
        <div class="mnp-ai-offer">
          <div><small>你付出</small><strong>${summary.outgoing}</strong></div>
          <span>⇄</span>
          <div><small>你获得</small><strong>${summary.incoming}</strong></div>
        </div>
        <p class="mnp-modal-hint">交易后对方可能完成同色成套，接受前请留意租金变化。</p>
        <footer><button type="button" data-action="reject-ai-trade">拒绝</button><button type="button" class="mnp-primary" data-action="accept-ai-trade">接受交易</button></footer>
      `;
    } else if (modal.type === 'choice') {
      const pending = state.pendingChoice;
      if (!pending) {
        content = '';
      } else if (pending.type === 'reroll') {
        content = `
          <header><div><small>INSURANCE</small><h2>动用保险重抽？</h2></div></header>
          <div class="mnp-choice-card">
            <p class="mnp-choice-text">「${pending.card.text}」</p>
            <p class="mnp-modal-hint">安如山的保单可以重抽这张${pending.kind === 'chance' ? '机会' : '社区基金'}卡（本局剩余 ${state.players[0].rerolls} 次）。</p>
            <div class="mnp-choice-options">
              <button type="button" class="mnp-primary" data-action="choice-reroll">🛡️ 重抽一张</button>
              <button type="button" data-action="choice-keep">接受这张卡</button>
            </div>
          </div>
        `;
      } else {
        content = `
          <header><div><small>${pending.kind === 'chance' ? 'CHANCE' : pending.kind === 'community' ? 'COMMUNITY' : 'CITY SERVICES'}</small><h2>${pending.card.text}</h2></div></header>
          <div class="mnp-choice-card">
            <div class="mnp-choice-options">
              ${pending.card.options.map((option, index) => `
                <button type="button" class="${index === 0 ? 'mnp-primary' : ''}" data-action="choice-option" data-index="${index}" ${(option.cost ?? 0) > state.players[0].cash ? 'disabled' : ''}>${option.label}</button>
              `).join('')}
            </div>
          </div>
        `;
      }
    } else if (modal.type === 'inspect') {
      const player = state.players[modal.player];
      const character = characterOf(state, modal.player);
      const properties = getPlayerProperties(state, modal.player);
      const canTrade = state.current === 0 && ['roll', 'end'].includes(state.phase) && !state.debt && !player.bankrupt;
      content = `
        <header><div><small>PORTFOLIO</small><h2>${character ? `${character.icon} ` : ''}${player.name} 的资产</h2></div><button type="button" data-action="close-modal">×</button></header>
        <div class="mnp-inspect">
          ${character ? `<p class="mnp-inspect-skill">${character.name} · ${character.title} —— ${character.skill}</p>` : ''}
          <div class="mnp-inspect-stats">
            <span>现金 <strong>${money(player.cash)}</strong></span>
            <span>总资产 <strong>${money(netWorth(state, player.id))}</strong></span>
            <span>免狱卡 <strong>${player.jailCards}</strong></span>
            <span>道具 <strong>${player.items.length} 张</strong></span>
            <span>持股 <strong>${money(stockValue(state, player.id))}</strong></span>
            ${player.hospitalTurns > 0 ? `<span class="mnp-warning">住院 ${player.hospitalTurns} 回合</span>` : ''}
            ${player.loan > 0 ? `<span>贷款剩 <strong>${player.loan} 期</strong></span>` : ''}
          </div>
          ${properties.length ? `<div class="mnp-property-chips">${properties.map((tile) => {
            const index = state.board.indexOf(tile);
            return `<button type="button" data-tile="${index}" class="mnp-property-chip" style="--group-color:${GROUPS[tile.group].color}"><i></i><span>${tile.name}</span><small>${tile.mortgaged ? '抵' : tile.houses === 5 ? '酒店' : tile.houses > 0 ? `${tile.houses}房` : ''}</small></button>`;
          }).join('')}</div>` : '<p class="mnp-empty">TA 还没有物业。</p>'}
        </div>
        <footer><button type="button" data-action="close-modal">关闭</button><button type="button" class="mnp-primary" data-action="inspect-trade" ${canTrade ? '' : 'disabled'}>与 TA 交易</button></footer>
      `;
    } else if (modal.type === 'stock') {
      const me = state.players[0];
      const canBuy = ['roll', 'end'].includes(state.phase) && state.current === 0 && !state.debt;
      const rows = state.stocks.map((stock) => {
        const holding = me.holdings[stock.id];
        const shares = holding?.shares ?? 0;
        const avg = shares > 0 ? Math.round(holding.cost / shares) : 0;
        const delta = stock.price - stock.prev;
        const trend = delta > 0 ? `<em class="up">▲ ${delta}</em>` : delta < 0 ? `<em class="down">▼ ${Math.abs(delta)}</em>` : '<em class="flat">—</em>';
        const pl = shares > 0 ? stock.price * shares - holding.cost : 0;
        return `
          <div class="mnp-stock-row">
            <div class="mnp-stock-head">
              <span class="mnp-stock-icon">${stock.icon}</span>
              <div><strong>${stock.name}</strong><small>现价 $${stock.price} / 基准 $${stock.anchor}</small></div>
              ${trend}
            </div>
            <div class="mnp-stock-body">
              <span>持股 <strong>${shares}</strong></span>
              ${shares > 0 ? `<span>成本 $${avg} · 市值 $${stock.price * shares} · <strong class="${pl >= 0 ? 'up-text' : 'down-text'}">${pl >= 0 ? '+' : ''}$${pl}</strong></span>` : '<span>未持股</span>'}
            </div>
            <div class="mnp-stock-actions">
              <button type="button" data-action="stock-buy" data-stock="${stock.id}" data-count="1" ${!canBuy || me.cash < stock.price ? 'disabled' : ''}>买 1</button>
              <button type="button" data-action="stock-buy" data-stock="${stock.id}" data-count="5" ${!canBuy || me.cash < stock.price * 5 ? 'disabled' : ''}>买 5</button>
              <button type="button" data-action="stock-sell" data-stock="${stock.id}" data-count="1" ${shares < 1 ? 'disabled' : ''}>卖 1</button>
              <button type="button" data-action="stock-sell" data-stock="${stock.id}" data-count="5" ${shares < 5 ? 'disabled' : ''}>卖 5</button>
            </div>
          </div>
        `;
      }).join('');
      content = `
        <header><div><small>STOCK MARKET</small><h2>📊 证券交易所</h2></div><button type="button" data-action="close-modal">×</button></header>
        <div class="mnp-stock-list">${rows}</div>
        <p class="mnp-modal-hint">股价每圈波动并回归基准；繁荣/萧条事件带偏向。利好/利空道具可直接操纵，股票市值计入总资产。${canBuy ? '' : '清算期间只能卖出。'}</p>
        <footer><button type="button" class="mnp-primary" data-action="close-modal">完成</button></footer>
      `;
    } else if (modal.type === 'item-target') {
      const meta = ITEMS.find((entry) => entry.id === modal.item);
      let options = '';
      if (meta.target === 'player') {
        options = state.players.filter((player) => player.id !== 0 && !player.bankrupt).map((player) => `
          <button type="button" data-action="item-target-pick" data-value="${player.id}">
            <strong>${player.name}</strong><small>现金 ${money(player.cash)} · 道具 ${player.items.length} 张${player.hospitalTurns > 0 ? ' · 住院中' : ''}</small>
          </button>
        `).join('');
      } else if (meta.target === 'stock') {
        options = state.stocks.map((stock) => `
          <button type="button" data-action="item-target-pick" data-value="${stock.id}">
            <strong>${stock.icon} ${stock.name}</strong><small>现价 $${stock.price}${modal.item === 'stockPump' ? ' → $' + Math.round(stock.price * 1.15) : ' → $' + Math.round(stock.price * 0.85)}</small>
          </button>
        `).join('');
      } else if (meta.target === 'group') {
        const groups = Object.keys(GROUPS).filter((key) => {
          if (key === 'station' || key === 'utility') return false;
          const tiles = getGroupProperties(state, key);
          return ownsFullGroup(state, 0, key) && tiles.some((tile) => tile.houses < 5);
        });
        options = groups.length ? groups.map((key) => `
          <button type="button" data-action="item-target-pick" data-value="${key}">
            <strong>${groupName(state, key)}</strong><small>${getGroupProperties(state, key).map((tile) => `${tile.name} ${tile.houses === 5 ? '酒店' : `${tile.houses}房`}`).join('、')}</small>
          </button>
        `).join('') : '<p class="mnp-empty">没有可升级的成套街区（需成套且未满酒店）。</p>';
      } else if (meta.target === 'demon') {
        const targets = state.board.filter((tile) => tile.type === 'street' && tile.owner !== null && tile.owner !== undefined && tile.owner !== 0 && tile.houses > 0);
        options = targets.length ? targets.map((tile) => `
          <button type="button" data-action="item-target-pick" data-value="${state.board.indexOf(tile)}">
            <strong>${tile.name}</strong><small>${state.players[tile.owner].name} · ${tile.houses === 5 ? '酒店' : `${tile.houses} 间房`}</small>
          </button>
        `).join('') : '<p class="mnp-empty">对手目前没有可拆除的房屋。</p>';
      }
      content = `
        <header><div><small>USE ITEM</small><h2>${meta.icon} ${meta.name}</h2></div><button type="button" data-action="close-modal">×</button></header>
        <p class="mnp-modal-hint">${meta.desc}</p>
        <div class="mnp-item-targets">${options}</div>
        <footer><button type="button" data-action="close-modal">取消</button></footer>
      `;
    } else if (modal.type === 'gameover') {
      const ranking = getRanking(state);
      content = `
        <header><div><small>GAME OVER</small><h2>🏆 ${state.players[state.winner].name} 获胜</h2></div><button type="button" data-action="close-modal">×</button></header>
        <div class="mnp-final-table">
          <div class="mnp-final-row head"><span>排名</span><span>现金</span><span>物业</span><span>房屋</span><span>股票</span><span>总资产</span></div>
          ${ranking.map((player, rank) => {
            const properties = getPlayerProperties(state, player.id);
            const propertyValue = properties.reduce((total, tile) => total + (tile.mortgaged ? Math.floor(tile.price / 2) : tile.price), 0);
            const buildingValue = properties.reduce((total, tile) => total + (tile.type === 'street' ? tile.houses * tile.houseCost : 0), 0);
            const character = characterOf(state, player.id);
            return `<div class="mnp-final-row ${player.id === state.winner ? 'winner' : ''} ${player.bankrupt ? 'out' : ''}">
              <span>${rank + 1}. ${character ? `${character.icon} ` : ''}${player.name}${player.bankrupt ? '（破产）' : ''}</span>
              <span>${money(player.cash)}</span><span>${money(propertyValue)}</span><span>${money(buildingValue)}</span><span>${money(stockValue(state, player.id))}</span>
              <strong data-count="${Math.round(netWorth(state, player.id))}">$0</strong>
            </div>`;
          }).join('')}
        </div>
        <footer><button type="button" data-action="close-modal">再看看棋盘</button><button type="button" class="mnp-primary" data-action="new-game">再开一局</button></footer>
      `;
    }
    modalEl.innerHTML = `<div class="mnp-backdrop"><section class="mnp-modal" role="dialog" aria-modal="true">${content}</section></div>`;
  }

  let gameoverFxRan = false;
  function openModal(next) {
    if (next?.type !== 'gameover') gameoverFxRan = false;
    modal = next;
    renderModal();
    if (modal?.type === 'gameover' && !gameoverFxRan) {
      gameoverFxRan = true;
      // 数字滚动
      const els = modalEl.querySelectorAll('[data-count]');
      for (const el of els) {
        const target = Number(el.dataset.count);
        const t0 = performance.now();
        const tick = (now) => {
          const t = Math.min(1, (now - t0) / 900);
          el.textContent = `$${Math.round(target * (1 - (1 - t) ** 3))}`;
          if (t < 1 && !destroyed) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }
      // 胜利彩带（你赢了才有）
      if (state.winner === 0) {
        const confetti = document.createElement('div');
        confetti.className = 'mnp-confetti';
        const colors = ['#35e2c5', '#ffd166', '#ff7a7a', '#b18cff', '#f2a35f'];
        for (let i = 0; i < 44; i += 1) {
          const piece = document.createElement('i');
          piece.style.left = `${(i * 97) % 100}%`;
          piece.style.background = colors[i % colors.length];
          piece.style.animationDelay = `${(i * 53) % 700}ms`;
          piece.style.animationDuration = `${1400 + (i * 61) % 900}ms`;
          piece.style.transform = `rotate(${(i * 37) % 360}deg)`;
          confetti.appendChild(piece);
        }
        modalEl.querySelector('.mnp-backdrop')?.appendChild(confetti);
      }
    }
  }

  function closeModal() {
    modal = null;
    modalEl.innerHTML = '';
  }

  function showResult(result, success) {
    notice = result.ok ? success : result.error;
    render();
    return result.ok;
  }

  function animateRoll(result, done) {
    busy = true;
    diceRolling = true;
    diceLanded = false;
    play('dice');
    const playerId = state.current;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    render();
    schedule(() => {
      diceRolling = false;
      diceLanded = true;
      // 先真正渲染落停状态，再让棋子出发，避免翻滚与行走叠在一起。
      renderDice();
      const path = result.path || [];
      const destTile = path.length ? boardEl.querySelector(`[data-tile="${result.tileIndex}"]`) : null;
      destTile?.classList.add('mnp-dest');
      schedule(() => {
        if (path.length === 0) {
          busy = false;
          render();
          schedule(done, reducedMotion ? 0 : 140);
          return;
        }
        let step = 0;
        const pawnEl = pawnEls.get(playerId);
        pawnEl?.classList.add('walking');
        const advance = () => {
          visualPositions = { [playerId]: path[step] };
          renderPawns();
          pawnHop(playerId);
          followPawn(playerId);
          play('step');
          step += 1;
          if (step < path.length) schedule(advance, 175);
          else schedule(() => {
            visualPositions = null;
            pawnEl?.classList.remove('walking');
            destTile?.classList.remove('mnp-dest');
            busy = false;
            render();
            done();
          }, 200);
        };
        advance();
      }, reducedMotion ? 0 : DICE_SETTLE_MS);
    }, reducedMotion ? 0 : DICE_THROW_MS);
  }

  function afterAiStep(delay = 450) {
    render();
    if (destroyed || state.phase === 'gameover') {
      busy = false;
      render();
      return;
    }
    if (state.phase === 'auction' && getAuctionBidder(state) !== null && !state.players[getAuctionBidder(state)].isHuman) {
      schedule(aiStep, delay);
      return;
    }
    if (state.phase === 'auction') {
      busy = false;
      render();
      return;
    }
    if (current().isHuman) {
      busy = false;
      notice = state.phase === 'debt' ? '现金不足，请清算资产偿债。' : '轮到你了。';
      render();
      return;
    }
    schedule(aiStep, delay);
  }

  function maybeOfferTrade(playerId) {
    const lastRound = aiOfferRound.get(playerId) ?? -99;
    if (state.round - lastRound < 3) return false;
    const offer = createAiTradeProposal(state, playerId, aiLevel);
    if (!offer) return false;
    aiOfferRound.set(playerId, state.round);
    openModal({ type: 'ai-trade', offer });
    return true;
  }

  function maybeAiToAiTrade(playerId) {
    const lastRound = aiOfferRound.get(-playerId - 1) ?? -99;
    if (state.round - lastRound < 2) return false;
    const offer = createAiToAiTrade(state, playerId, aiLevel);
    if (!offer) return false;
    const result = executeAiToAiTrade(state, offer, aiLevel);
    if (result.ok) {
      aiOfferRound.set(-playerId - 1, state.round);
      play('trade');
      notice = `${state.players[offer.from].name} 与 ${state.players[offer.to].name} 完成了一笔私下交易。`;
    }
    return result.ok;
  }

  function aiStep() {
    if (destroyed || state.phase === 'gameover') return;
    if (modal) {
      schedule(aiStep, 250);
      return;
    }
    if (state.phase === 'auction') {
      const bidderId = getAuctionBidder(state);
      if (bidderId === null) {
        busy = false;
        render();
        return;
      }
      const bidder = state.players[bidderId];
      if (bidder.isHuman) {
        busy = false;
        render();
        return;
      }
      busy = true;
      const decision = aiBid(state, bidderId, aiLevel);
      if (decision.pass) passBid(state, bidderId);
      else {
        placeBid(state, bidderId, decision.bid);
        play('auction');
      }
      afterAiStep(520);
      return;
    }
    const player = current();
    if (player.isHuman) {
      busy = false;
      render();
      return;
    }
    busy = true;

    if (state.phase === 'debt') {
      aiResolveDebt(state, player.id, aiLevel);
      afterAiStep(350);
      return;
    }
    if (state.phase === 'choice') {
      chooseCardOption(state, aiChooseCardOption(state, player.id, aiLevel));
      afterAiStep(400);
      return;
    }
    if (state.phase === 'roll') {
      aiManage(state, player.id, aiLevel);
      if (player.hospitalTurns > 0) {
        if (player.items.includes('heal')) useItem(state, player.id, 'heal');
        else if (player.cash > 600 && state.round <= state.maxRounds - 3) payDischarge(state);
        else hospitalRest(state);
        afterAiStep(400);
        return;
      }
      if (player.inJail) {
        if (player.jailCards > 0) useJailCard(state);
        else if (player.cash >= 220 || player.jailAttempts >= 2) payJailFine(state);
      }
      if (state.phase === 'debt') {
        afterAiStep(300);
        return;
      }
      if (maybeOfferTrade(player.id)) {
        render();
        return;
      }
      if (maybeAiToAiTrade(player.id)) {
        afterAiStep(500);
        return;
      }
      const fixedSteps = aiUseItems(state, player.id, aiLevel);
      const result = roll(state, fixedSteps ? { fixedSteps } : undefined);
      if (!result.ok) {
        afterAiStep(200);
        return;
      }
      selectedTile = current().position;
      animateRoll(result, () => afterAiStep(420));
      return;
    }
    if (state.phase === 'purchase') {
      const tileIndex = state.pendingPurchase;
      if (shouldBuy(state, player.id, tileIndex, aiLevel)) {
        buyCurrent(state);
        play('cash');
      } else {
        skipPurchase(state);
      }
      afterAiStep(380);
      return;
    }
    if (state.phase === 'end') {
      aiManage(state, player.id, aiLevel);
      endTurn(state);
      afterAiStep(350);
    }
  }

  function pumpAi(delay = 450) {
    if (destroyed || state.phase === 'gameover') return;
    if (state.phase !== 'auction' && current().isHuman) return;
    busy = true;
    render();
    schedule(aiStep, delay);
  }

  function startNewGame(playerCount, maxRounds, character, mapId, boardSize = state.board.length ?? 100, level = aiLevel) {
    for (const timer of timers) window.clearTimeout(timer);
    timers.clear();
    aiLevel = Object.hasOwn(AI_LEVEL_LABELS, level) ? level : 'normal';
    window.localStorage.setItem('lobby:monopoly-ai', aiLevel);
    state = createGame({ playerCount, maxRounds, characters: [character], mapId, boardSize });
    selectedTile = 1;
    notice = '新一局开始。先扩张地皮，再用成套建设放大租金。';
    busy = false;
    diceRolling = false;
    diceLanded = false;
    diceVisual = { a: 0, b: 0, mode: '' };
    visualPositions = null;
    gameoverShown = false;
    lastEventId = null;
    lastCardKey = '';
    prevHouses.clear();
    prevStatus.clear();
    prevFullGroups.clear();
    boardIntroPlayed = false;
    cameraReady = false; // 新局（可能换了地图/规模）让相机重新按预设取景
    boardScrollPending = true;
    aiOfferRound.clear();
    for (const el of pawnEls.values()) el.remove();
    pawnEls.clear();
    startedAt = performance.now();
    inspectorOpen = false;
    panelEl.classList.remove('inspector-open');
    if (inspectorButton) {
      inspectorButton.setAttribute('aria-expanded', 'false');
      inspectorButton.textContent = '🏠 资产管理与战局';
    }
    closeModal();
    render();
  }

  // 交易草稿：modal.draft 是唯一数据源。读 DOM 前必须先确保草稿存在；
  // 拒绝/还价/重绘都以 draft 为准，勾选与现金不会被重置吞掉。
  function emptyTradeDraft() {
    return {
      give: { cash: 0, jailCards: 0, tiles: [] },
      receive: { cash: 0, jailCards: 0, tiles: [] }
    };
  }

  function tradeDraft() {
    if (!modal.draft) modal.draft = emptyTradeDraft();
    return modal.draft;
  }

  /** 读取 DOM 当前输入并写回 modal.draft，返回完整报价。 */
  function syncTradeDraft() {
    const draft = tradeDraft();
    const giveCash = modalEl.querySelector('[data-role="trade-give-cash"]');
    const giveCards = modalEl.querySelector('[data-role="trade-give-cards"]');
    const receiveCash = modalEl.querySelector('[data-role="trade-receive-cash"]');
    const receiveCards = modalEl.querySelector('[data-role="trade-receive-cards"]');
    draft.give.cash = Math.max(0, Number(giveCash?.value) || 0);
    draft.give.jailCards = Math.max(0, Number(giveCards?.value) || 0);
    draft.give.tiles = [...modalEl.querySelectorAll('[data-trade-give]:checked')].map((input) => Number(input.dataset.tradeGive));
    draft.receive.cash = Math.max(0, Number(receiveCash?.value) || 0);
    draft.receive.jailCards = Math.max(0, Number(receiveCards?.value) || 0);
    draft.receive.tiles = [...modalEl.querySelectorAll('[data-trade-receive]:checked')].map((input) => Number(input.dataset.tradeReceive));
    return { from: 0, to: modal.partner, give: { ...draft.give, tiles: [...draft.give.tiles] }, receive: { ...draft.receive, tiles: [...draft.receive.tiles] } };
  }

  function submitTrade(extraCash = 0) {
    const offer = syncTradeDraft();
    offer.give.cash += extraCash;
    if (!offer.give.cash && !offer.receive.cash && !offer.give.tiles.length && !offer.receive.tiles.length && !offer.give.jailCards && !offer.receive.jailCards) {
      modal.message = '空报价没有意义，请选择现金、物业或免狱卡。';
      modal.counter = null;
      return renderModal();
    }
    const evaluation = evaluateTrade(state, offer, offer.to, aiLevel);
    if (!evaluation.accept) {
      modal.message = evaluation.reason;
      modal.counter = evaluation.counter ?? null;
      return renderModal();
    }
    const result = executeTrade(state, offer);
    if (!result.ok) {
      modal.message = result.error;
      modal.counter = null;
      return renderModal();
    }
    closeModal();
    play('trade');
    notice = '交易完成。新的成套关系已经生效。';
    render();
  }

  function onClick(event) {
    const charEl = event.target.closest('[data-char]');
    if (charEl && modal?.type === 'new-game') {
      modal.character = charEl.dataset.char;
      renderModal();
      return;
    }
    const mapEl = event.target.closest('[data-map]');
    if (mapEl && modal?.type === 'new-game') {
      modal.mapId = mapEl.dataset.map;
      renderModal();
      return;
    }
    const tileEl = event.target.closest('[data-tile]');
    if (tileEl) {
      const index = Number(tileEl.dataset.tile);
      if (tilePickItem) {
        const meta = ITEMS.find((entry) => entry.id === tilePickItem);
        const result = useItem(state, 0, tilePickItem, { tile: index });
        tilePickItem = null;
        notice = result.ok ? `${meta.name} 已就位。` : result.error;
        if (result.ok) play('build');
        render();
        return;
      }
      selectedTile = index;
      renderSelection();
      renderPortfolio();
      renderBoard();
      return;
    }
    const itemEl = event.target.closest('[data-item]');
    if (itemEl && !itemEl.disabled) {
      const itemId = itemEl.dataset.item;
      const meta = ITEMS.find((entry) => entry.id === itemId);
      if (meta.target === 'tile') {
        tilePickItem = itemId;
        notice = `放置「${meta.name}」：点击棋盘上的非角落格。`;
        render();
        return;
      }
      if (meta.target !== 'none') {
        openModal({ type: 'item-target', item: itemId });
        return;
      }
      const result = useItem(state, 0, itemId);
      if (result.ok) play('trade');
      showResult(result, `已使用 ${meta.icon} ${meta.name}。`);
      return;
    }
    const playerEl = event.target.closest('[data-player]');
    if (playerEl && !modal) {
      openModal({ type: 'inspect', player: Number(playerEl.dataset.player) });
      return;
    }
    // 点击骰子盘等同于按「掷骰子」
    if (event.target.closest('.mnp-dice-stage')) {
      document.querySelector('[data-action="roll"]:not([disabled])')?.click();
      return;
    }
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.action;
    const index = selectedTile;

    if (action === 'mute') {
      muted = !muted;
      window.localStorage.setItem('mnp-muted', muted ? '1' : '0');
      button.textContent = muted ? '🔇' : '🔊';
      if (!muted) play('cash');
      return;
    }
    if (action === 'tilt') {
      cameraPreset = (cameraPreset + 1) % CAMERA_PRESETS.length;
      window.localStorage.setItem('mnp-camera-preset', String(cameraPreset));
      hideDeed();
      camera.setPreset(cameraPreset);
      boardScrollPending = true;
      renderBoard();
      return;
    }
    if (action === 'cam-zoom-in') {
      camera.zoomTo(camera.state.zoom * 1.35, { smooth: true });
      return;
    }
    if (action === 'cam-zoom-out') {
      camera.zoomTo(camera.state.zoom / 1.35, { smooth: true });
      return;
    }
    if (action === 'cam-fit') {
      if (cameraActive()) fitWholeBoard();
      return;
    }
    if (action === 'cam-focus') {
      followPawn(state.current, true);
      return;
    }
    if (action === 'view-mode') {
      visualMode = visualMode === 'diorama' ? 'atlas' : 'diorama';
      window.localStorage.setItem('mnp-map-style', visualMode);
      zoomStage?.classList.toggle('mnp-diorama-mode', visualMode === 'diorama');
      zoomStage?.classList.toggle('mnp-cam-stage', cameraActive());
      mapLayer.key = null;
      hideDeed();
      boardScrollPending = true;
      renderBoard();
      return;
    }
    if (action === 'zoom') return toggleZoom();
    if (action === 'toggle-inspector') return toggleInspector();
    if (action === 'rules') return openModal({ type: 'rules' });
    if (action === 'new-game') return openModal({ type: 'new-game', character: state.players[0]?.character ?? 'banker', mapId: state.mapId ?? 'world', boardSize: state.board.length ?? 100, aiLevel });
    if (action === 'show-gameover') return openModal({ type: 'gameover' });
    if (action === 'close-modal') {
      const wasAiOffer = modal?.type === 'ai-trade';
      closeModal();
      if (wasAiOffer) pumpAi(150);
      return;
    }
    if (action === 'confirm-new-game') {
      const playerCount = Number(modalEl.querySelector('[data-role="setup-players"]').value);
      const maxRounds = Number(modalEl.querySelector('[data-role="setup-rounds"]').value);
      const boardSize = Number(modalEl.querySelector('[data-role="setup-size"]').value);
      const level = modalEl.querySelector('[data-role="setup-ai"]').value;
      return startNewGame(playerCount, maxRounds, modal.character ?? 'banker', modal.mapId ?? state.mapId ?? 'world', boardSize, level);
    }
    if (action === 'trade') {
      const partner = state.players.find((player) => player.id !== 0 && !player.bankrupt)?.id;
      if (partner === undefined) return;
      return openModal({ type: 'trade', partner, draft: emptyTradeDraft(), message: '', counter: null });
    }
    if (action === 'inspect-trade') {
      const partner = modal.player;
      if (state.players[partner].bankrupt) return closeModal();
      return openModal({ type: 'trade', partner, draft: emptyTradeDraft(), message: '', counter: null });
    }
    if (action === 'submit-trade') return submitTrade(0);
    if (action === 'cancel-item-pick') {
      tilePickItem = null;
      notice = '已取消放置。';
      render();
      return;
    }
    if (action === 'stock') return openModal({ type: 'stock' });
    if (action === 'stock-buy' || action === 'stock-sell') {
      const stockId = button.dataset.stock;
      const count = Number(button.dataset.count);
      const result = action === 'stock-buy' ? buyStock(state, 0, stockId, count) : sellStock(state, 0, stockId, count);
      if (result.ok) play('cash');
      notice = result.ok ? (action === 'stock-buy' ? '买入成功。' : '卖出成功。') : result.error;
      renderModal();
      render();
      return;
    }
    if (action === 'item-target-pick') {
      const itemId = modal.item;
      const meta = ITEMS.find((entry) => entry.id === itemId);
      const value = button.dataset.value;
      const target = meta.target === 'player' ? { player: Number(value) }
        : meta.target === 'stock' ? { stock: value }
        : meta.target === 'group' ? { group: value }
        : { tile: Number(value) };
      const result = useItem(state, 0, itemId, target);
      if (result.ok) {
        closeModal();
        play('trade');
        notice = `${meta.icon} ${meta.name} 已生效。`;
        render();
        return;
      }
      notice = result.error;
      render();
      return;
    }
    if (action === 'hospital-rest') return showResult(hospitalRest(state), '静养中……住院期间不用担心租金。');
    if (action === 'pay-discharge') {
      const result = payDischarge(state);
      return showResult(result, state.phase === 'debt' ? '医药费不足，请先清算资产。' : '已出院，可以掷骰。');
    }
    if (action === 'accept-counter') {
      const extra = modal.counter?.extraCash ?? 0;
      return submitTrade(extra);
    }
    if (action === 'accept-ai-trade' || action === 'reject-ai-trade') {
      if (action === 'accept-ai-trade') {
        const result = executeTrade(state, modal.offer);
        notice = result.ok ? '你接受了交易。' : result.error;
        if (result.ok) play('trade');
      } else {
        notice = '你拒绝了电脑的报价。';
      }
      closeModal();
      render();
      pumpAi(250);
      return;
    }
    if (action === 'choice-reroll') {
      const result = chooseCardOption(state, 0);
      closeModal();
      notice = result.ok ? '保险生效，重抽了一张卡。' : result.error;
      render();
      return;
    }
    if (action === 'choice-keep') {
      const result = chooseCardOption(state, 1);
      closeModal();
      notice = result.ok ? '你接受了这张卡。' : result.error;
      render();
      return;
    }
    if (action === 'choice-option') {
      const result = chooseCardOption(state, Number(button.dataset.index));
      closeModal();
      notice = result.ok ? '抉择已执行。' : result.error;
      if (result.ok) play('cash');
      render();
      if (result.ok && state.phase === 'auction') pumpAi(300);
      return;
    }

    if (busy) return;
    if ((action === 'roll' || action.startsWith('remote-')) && humanTurn() && state.phase === 'roll') {
      const fixed = action.startsWith('remote-') ? Number(action.slice(7)) : undefined;
      const result = roll(state, fixed !== undefined ? { fixedSteps: fixed } : undefined);
      if (!result.ok) return showResult(result, '');
      selectedTile = current().position;
      notice = result.tripleDouble ? '连续三次双骰，直接入狱。'
        : fixed !== undefined ? `遥控前进 ${fixed} 步，来到 ${state.board[result.tileIndex].name}。`
        : `掷出 ${result.dice[0]} + ${result.dice[1]}，前往 ${state.board[result.tileIndex].name}。`;
      animateRoll(result, () => {
        if (state.phase === 'debt') notice = '现金不足，请在右侧售房或抵押。';
        else if (state.phase === 'purchase') notice = '可以购入，也可以放弃进入全场拍卖。';
        else if (state.phase === 'auction') notice = '拍卖开始，轮到出价时请选择。';
        else if (state.rollAgain) notice = '双骰奖励，再掷一次！';
        render();
        if (state.phase === 'auction') pumpAi(400);
      });
      return;
    }
    if (action === 'buy') {
      const result = buyCurrent(state);
      if (result.ok) play('cash');
      return showResult(result, '购入成功。点击自己的物业可以继续建设。');
    }
    if (action === 'skip') {
      const result = skipPurchase(state);
      showResult(result, '已放弃购买，全场拍卖开始。');
      pumpAi(500);
      return;
    }
    if (action === 'bid' || action === 'bid-50' || action === 'bid-cap') {
      const auction = state.auction;
      if (!auction) return;
      const minBid = Math.max(10, auction.currentBid + AUCTION_MIN_INCREMENT);
      let amount = minBid;
      if (action === 'bid-50') amount = auction.currentBid ? auction.currentBid + 50 : 50;
      if (action === 'bid-cap') amount = hardPropertyAssessment(state, 0, auction.tile).cap;
      const result = placeBid(state, 0, amount);
      if (result.ok) play('auction');
      showResult(result, `你出价 ${money(amount)}。`);
      if (result.ok && state.phase === 'auction') pumpAi(420);
      return;
    }
    if (action === 'bid-pass') {
      const result = passBid(state, 0);
      showResult(result, '你放弃了本轮拍卖。');
      if (result.ok && state.phase === 'auction') pumpAi(420);
      return;
    }
    if (action === 'loan') {
      const result = takeLoan(state, 0);
      if (result.ok) play('cash');
      return showResult(result, `贷款到账 $${LOAN_AMOUNT}，之后 5 个回合各还 $${LOAN_INSTALLMENT}。`);
    }
    if (action === 'end') {
      const result = endTurn(state);
      if (!result.ok) return showResult(result, '');
      notice = state.phase === 'gameover' ? '本局已按总资产结算。' : '回合结束。';
      render();
      pumpAi();
      return;
    }
    if (action === 'build') {
      const result = buildHouse(state, 0, index);
      if (result.ok) play('build');
      return showResult(result, '建设完成，租金已提升。');
    }
    if (action === 'sell') return showResult(sellHouse(state, 0, index), '房屋已按半价出售。');
    if (action === 'mortgage') return showResult(mortgageProperty(state, 0, index), '抵押完成，该物业抵押期间免租。');
    if (action === 'unmortgage') return showResult(unmortgageProperty(state, 0, index), '赎回完成，物业恢复收租。');
    if (action === 'pay-jail') {
      const result = payJailFine(state);
      return showResult(result, state.phase === 'debt' ? '罚金仍不足，请先清算资产。' : '已缴纳罚金，可以掷骰。');
    }
    if (action === 'use-jail-card') return showResult(useJailCard(state), '已使用免狱卡，可以掷骰。');
    if (action === 'bankrupt') {
      const liquidation = forceDebtLiquidation(state, 0);
      if (!liquidation.ok && liquidation.error !== '当前没有债务') {
        notice = liquidation.error || '仍有可清算资产，请先卖房或抵押。';
      } else {
        declareBankruptcy(state, 0);
        notice = '你已破产，本局由其他玩家继续。';
      }
      render();
    }
  }

  function onChange(event) {
    if (event.target.matches('[data-role="setup-ai"]') && modal?.type === 'new-game') {
      modal.aiLevel = event.target.value;
      return;
    }
    if (event.target.matches('[data-role="trade-partner"]') && modal?.type === 'trade') {
      // 换交易对象：先同步草稿（保留我方报价），对方一侧清零重填
      const offer = syncTradeDraft();
      modal = {
        type: 'trade',
        partner: Number(event.target.value),
        draft: {
          give: offer.give,
          receive: { cash: 0, jailCards: 0, tiles: [] }
        },
        message: '',
        counter: null
      };
      renderModal();
    }
  }

  // 全屏舞台：把玩家条/事件横幅/棋盘壳/提示条搬进大屏覆盖层
  let zoomStage = null;
  let zoomScroller = null;
  let followTimer = 0;
  /**
   * 图纸模式：把滚动视口对准某个玩家。按坐标算而不是读棋子元素的 offset，
   * 因为大棋盘刚改过帧宽时布局还没稳定，读出来的视口尺寸可能是旧值。
   */
  function scrollBoardToPlayer(playerId = state.current, instant = false) {
    if (cameraActive()) return;
    const { maxLeft, maxTop } = boardScrollLimits(boardViewportEl);
    if (maxLeft <= 0 && maxTop <= 0) return;
    const player = state.players.find((p) => p.id === playerId);
    const tile = visualPositions?.[playerId] ?? player?.position ?? 0;
    const [x, y] = activePack().coords[tile] ?? [50, 50];
    const targetLeft = Math.max(0, Math.min(maxLeft, (x / 100) * boardEl.offsetWidth - boardViewportEl.clientWidth / 2));
    const targetTop = Math.max(0, Math.min(maxTop, (y / 100) * boardEl.offsetHeight - boardViewportEl.clientHeight / 2));
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    boardViewportEl.scrollTo({ left: targetLeft, top: targetTop, behavior: instant || reduced ? 'auto' : 'smooth' });
  }

  function followPawn(playerId, instant = false) {
    const pawn = pawnEls.get(playerId);
    if (!pawn) return;
    if (!instant) {
      const now = performance.now();
      if (now - followTimer < 160) return;
      followTimer = now;
    }
    if (cameraActive()) {
      const player = state.players.find((p) => p.id === playerId);
      const tile = visualPositions?.[playerId] ?? player?.position ?? 0;
      const [x, y] = activePack().coords[tile] ?? [50, 50];
      camera.centerOn(x / 100 * boardEl.offsetWidth, y / 100 * boardEl.offsetHeight, { smooth: !instant });
      return;
    }
    if (!zoomStage || !zoomScroller) {
      scrollBoardToPlayer(playerId, instant);
      return;
    }
    // scrollIntoView 由浏览器处理嵌套滚动的坐标数学，比手算稳
    pawn.scrollIntoView({ block: 'center', inline: 'center', behavior: instant ? 'auto' : 'smooth' });
  }
  let zoomRestore = null;
  function overlayCleanup() {
    if (!zoomStage) return;
    zoomStage.removeEventListener('click', onClick);
    zoomStage.removeEventListener('change', onChange);
    zoomScroller?.removeEventListener('scroll', onMinimapScroll);
  }
  function toggleZoom() {
    const shell = root.querySelector('.mnp-board-shell');
    const playersBar = playersEl;
    const banner = eventBannerEl;
    const notice = noticeEl;
    if (zoomStage) {
      for (const { node, parent, next } of zoomRestore.nodes) {
        parent.insertBefore(node, next?.parentNode === parent ? next : null);
      }
      zoomStage.remove();
      overlayCleanup();
      document.body.classList.remove('mnp-zooming');
      zoomStage = null;
      zoomScroller = null;
      zoomRestore = null;
      render();
      return;
    }
    const overlay = document.createElement('div');
    overlay.className = `mnp-zoomstage ${visualMode === 'diorama' ? 'mnp-diorama-mode' : ''} ${cameraActive() ? 'mnp-cam-stage' : ''}`;
    overlay.innerHTML = `
      <button type="button" class="mnp-zoombtn zoomed" data-action="zoom" title="还原（Esc）">⛶</button>
      <div class="mnp-zoom-col" data-slot="players"></div>
      <div data-slot="banner"></div>
      <div class="mnp-zoom-scroll" data-slot="scroll"><div class="mnp-zoom-board" data-slot="shell"></div></div>
      <div class="mnp-zoom-hud" data-slot="hud"></div>
      <div class="mnp-zoom-dice-tray" data-slot="dice"></div>
      <div class="mnp-zoom-minimap" data-slot="minimap"></div>
      <div class="mnp-zoom-bottombar"><div class="mnp-zoom-actions" data-slot="actions"></div><div class="mnp-zoom-notice" data-slot="notice"></div></div>
    `;
    const actionsEl = shell.querySelector('.mnp-actions');
    zoomRestore = {
      nodes: [
        { node: playersBar, parent: playersBar.parentNode, next: playersBar.nextSibling },
        { node: banner, parent: banner.parentNode, next: banner.nextSibling },
        { node: shell, parent: shell.parentNode, next: shell.nextSibling },
        { node: notice, parent: notice.parentNode, next: notice.nextSibling },
        { node: actionsEl, parent: actionsEl.parentNode, next: actionsEl.nextSibling },
        { node: diceEl, parent: diceEl.parentNode, next: diceEl.nextSibling },
        { node: minimapEl, parent: minimapEl.parentNode, next: minimapEl.nextSibling },
        { node: centerEl, parent: centerEl.parentNode, next: centerEl.nextSibling }
      ]
    };
    overlay.querySelector('[data-slot="players"]').appendChild(playersBar);
    overlay.querySelector('[data-slot="banner"]').appendChild(banner);
    overlay.querySelector('[data-slot="shell"]').appendChild(shell);
    overlay.querySelector('[data-slot="notice"]').appendChild(notice);
    overlay.querySelector('[data-slot="actions"]').appendChild(actionsEl);
    overlay.querySelector('[data-slot="hud"]').appendChild(centerEl);
    overlay.querySelector('[data-slot="dice"]').appendChild(diceEl);
    overlay.querySelector('[data-slot="minimap"]').appendChild(minimapEl);
    document.body.appendChild(overlay);
    // 覆盖层不在 root 内：事件委托同样挂上，否则舞台上的按钮全哑
    overlay.addEventListener('click', onClick);
    overlay.addEventListener('change', onChange);
    document.body.classList.add('mnp-zooming');
    zoomStage = overlay;
    zoomScroller = overlay.querySelector('[data-slot="scroll"]');
    zoomScroller.addEventListener('scroll', onMinimapScroll, { passive: true });
    render();
    // 打开时镜头瞬时对准当前玩家（布局稳定后兜底一次平滑校准）
    schedule(() => followPawn(state.current, true), 120);
    schedule(() => followPawn(state.current, true), 480);
  }

  function onKeydown(event) {
    const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target?.tagName);
    if (event.key === 'Escape' && zoomStage) {
      toggleZoom();
      return;
    }
    if (event.key === 'Escape' && modal) {
      const wasAiOffer = modal.type === 'ai-trade';
      closeModal();
      if (wasAiOffer) pumpAi(150);
      return;
    }
    if (typing || busy) return;
    if (event.key === ' ' && !modal && humanTurn() && state.phase === 'roll') {
      event.preventDefault();
      root.querySelector('[data-action="roll"]')?.click();
      return;
    }
    if (event.key === 'Enter') {
      if (modal) {
        modalEl.querySelector('.mnp-primary:not([disabled])')?.click();
        return;
      }
      if (humanTurn() && state.phase === 'end') {
        event.preventDefault();
        root.querySelector('[data-action="end"]')?.click();
      }
    }
  }

  // ----- 相机交互：拖拽平移、滚轮缩放、双指捏合、方向键 -----
  const camPointers = new Map();
  let camDrag = null;
  let camPinch = null;
  let camSuppressClick = false;
  let camSuppressTimer = 0;

  function viewportPoint(event) {
    const rect = boardViewportEl.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function onViewportPointerDown(event) {
    if (!cameraActive()) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const pt = viewportPoint(event);
    camPointers.set(event.pointerId, pt);
    boardViewportEl.setPointerCapture?.(event.pointerId);
    if (camPointers.size === 1) {
      camDrag = { id: event.pointerId, startX: pt.x, startY: pt.y, moved: false, grab: null };
    } else if (camPointers.size === 2) {
      const [a, b] = [...camPointers.values()];
      camPinch = { distance: Math.hypot(a.x - b.x, a.y - b.y) };
      camDrag = null;
    }
  }

  function onViewportPointerMove(event) {
    if (!cameraActive() || !camPointers.has(event.pointerId)) return;
    const pt = viewportPoint(event);
    camPointers.set(event.pointerId, pt);
    if (camPinch && camPointers.size === 2) {
      const [a, b] = [...camPointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (camPinch.distance > 0 && distance > 0) {
        camera.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, distance / camPinch.distance);
      }
      camPinch.distance = distance;
      return;
    }
    if (camDrag && camDrag.id === event.pointerId) {
      if (!camDrag.moved && Math.hypot(pt.x - camDrag.startX, pt.y - camDrag.startY) < 6) return;
      if (!camDrag.moved) {
        camDrag.moved = true;
        camDrag.grab = camera.grab(camDrag.startX, camDrag.startY);
        boardViewportEl.classList.add('mnp-dragging');
      }
      camDrag.grab(pt.x, pt.y);
    }
  }

  function onViewportPointerUp(event) {
    if (!camPointers.has(event.pointerId)) return;
    camPointers.delete(event.pointerId);
    if (boardViewportEl.hasPointerCapture?.(event.pointerId)) boardViewportEl.releasePointerCapture(event.pointerId);
    if (camDrag && camDrag.id === event.pointerId) {
      if (camDrag.moved) {
        // 拖拽结束后紧跟的 click 属于拖拽而非点选，吞掉它
        camSuppressClick = true;
        window.clearTimeout(camSuppressTimer);
        camSuppressTimer = window.setTimeout(() => { camSuppressClick = false; }, 0);
      }
      camDrag = null;
      boardViewportEl.classList.remove('mnp-dragging');
    }
    if (camPointers.size < 2) camPinch = null;
  }

  function onViewportClickCapture(event) {
    if (!camSuppressClick) return;
    camSuppressClick = false;
    event.stopPropagation();
    event.preventDefault();
  }

  function onViewportWheel(event) {
    if (!cameraActive()) return;
    event.preventDefault();
    const pt = viewportPoint(event);
    const step = event.deltaMode === 1 ? 0.05 : 0.0016;
    camera.zoomAt(pt.x, pt.y, Math.exp(-event.deltaY * step));
  }

  function onViewportKeydown(event) {
    if (!cameraActive()) return;
    const moves = { ArrowLeft: [90, 0], ArrowRight: [-90, 0], ArrowUp: [0, 90], ArrowDown: [0, -90] };
    if (moves[event.key]) {
      event.preventDefault();
      camera.panBy(moves[event.key][0], moves[event.key][1]);
      return;
    }
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      camera.zoomTo(camera.state.zoom * 1.25, { smooth: true });
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      camera.zoomTo(camera.state.zoom / 1.25, { smooth: true });
    } else if (event.key === '0') {
      event.preventDefault();
      fitWholeBoard();
    }
  }

  camera.onChange(() => {
    if (!cameraActive()) return;
    layoutBillboards();
    layoutBoardUnder();
    renderPawns();
  });

  function onHover(event) {
    const tileEl = event.target.closest?.('[data-tile]');
    if (tileEl && boardEl.contains(tileEl)) showDeed(Number(tileEl.dataset.tile), tileEl);
  }
  function onHoverOut(event) {
    if (event.target.closest?.('[data-tile]')) hideDeed();
  }
  boardEl.addEventListener('mouseover', onHover);
  boardEl.addEventListener('mouseout', onHoverOut);
  boardViewportEl.addEventListener('scroll', onMinimapScroll, { passive: true });
  boardViewportEl.addEventListener('pointerdown', onViewportPointerDown);
  boardViewportEl.addEventListener('pointermove', onViewportPointerMove);
  boardViewportEl.addEventListener('pointerup', onViewportPointerUp);
  boardViewportEl.addEventListener('pointercancel', onViewportPointerUp);
  boardViewportEl.addEventListener('click', onViewportClickCapture, true);
  boardViewportEl.addEventListener('wheel', onViewportWheel, { passive: false });
  boardViewportEl.addEventListener('keydown', onViewportKeydown);
  minimapEl.addEventListener('pointerdown', onMinimapPointerDown);
  minimapEl.addEventListener('pointermove', onMinimapPointerMove);
  minimapEl.addEventListener('pointerup', onMinimapPointerUp);
  minimapEl.addEventListener('pointercancel', onMinimapPointerUp);
  minimapEl.addEventListener('keydown', onMinimapKeydown);
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  modalEl.addEventListener('click', onClick);
  modalEl.addEventListener('change', onChange);
  document.addEventListener('keydown', onKeydown);
  render();
  openModal({ type: 'new-game', character: state.players[0]?.character ?? 'banker', aiLevel });

  return {
    destroy() {
      destroyed = true;
      for (const timer of timers) window.clearTimeout(timer);
      timers.clear();
      root.removeEventListener('click', onClick);
      root.removeEventListener('change', onChange);
      modalEl.removeEventListener('click', onClick);
      modalEl.removeEventListener('change', onChange);
      document.removeEventListener('keydown', onKeydown);
      if (zoomStage) toggleZoom();
      boardEl.removeEventListener('mouseover', onHover);
      boardEl.removeEventListener('mouseout', onHoverOut);
      boardViewportEl.removeEventListener('scroll', onMinimapScroll);
      boardViewportEl.removeEventListener('pointerdown', onViewportPointerDown);
      boardViewportEl.removeEventListener('pointermove', onViewportPointerMove);
      boardViewportEl.removeEventListener('pointerup', onViewportPointerUp);
      boardViewportEl.removeEventListener('pointercancel', onViewportPointerUp);
      boardViewportEl.removeEventListener('click', onViewportClickCapture, true);
      boardViewportEl.removeEventListener('wheel', onViewportWheel);
      boardViewportEl.removeEventListener('keydown', onViewportKeydown);
      window.clearTimeout(camSuppressTimer);
      camera.destroy();
      minimapEl.removeEventListener('pointerdown', onMinimapPointerDown);
      minimapEl.removeEventListener('pointermove', onMinimapPointerMove);
      minimapEl.removeEventListener('pointerup', onMinimapPointerUp);
      minimapEl.removeEventListener('pointercancel', onMinimapPointerUp);
      minimapEl.removeEventListener('keydown', onMinimapKeydown);
      if (minimapScrollRaf) cancelAnimationFrame(minimapScrollRaf);
      minimapScrollRaf = 0;
      inspectorButton?.removeEventListener('click', toggleInspector);
      inspectorHandleEl?.remove();
      deedEl.remove();
      modalEl.remove();
      root.innerHTML = '';
      if (audioCtx) {
        audioCtx.close().catch(() => {});
        audioCtx = null;
      }
    },
    resize() {
      schedule(() => {
        if (cameraActive()) camera.refresh();
        followPawn(state.current, true);
        updateMinimapViewport();
      }, 60);
    },
    getResultStats() {
      return {
        won: state.phase === 'gameover' && state.winner === 0,
        score: netWorth(state, 0),
        mapId: state.mapId,
        boardSize: state.board.length,
        timeMs: performance.now() - startedAt
      };
    }
  };
}
