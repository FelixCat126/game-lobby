// 三国杀 UI 壳：纯 DOM 渲染 + 与 async 引擎的交互桥。
// 引擎通过 io.askHuman(question) 向人类提问，UI 渲染题板并把点击结果 resolve 回去。

import { publicPiles, createActionTimeline, actionDuration } from './sanguosha/presentation.js';
import { createAudio } from './sanguosha/audio.js?v=86ab95023ab7';
import { createAudioCues } from './sanguosha/audio-cues.js?v=48fd0301a2b6';
import { createState, distanceTo, hasSkill } from './sanguosha/state.js';
import { runGame } from './sanguosha/actions.js';
import { cardLabel, CARD_NAMES } from './sanguosha/cards.js';
import { GENERALS, SKILL_INFO, findGeneral } from './sanguosha/generals.js';
import { generalPortraitSvg, cardIconSvg, cardStyleType } from './sanguosha/art.js';
import { OFFICIAL_ART } from './sanguosha/artwork-assets.js?v=3aceb745a119';

// ---------- 自定义美术探测（只加载当前可见武将/卡牌，默认素材先渲染） ----------

const ART_BASE = './src/sanguosha/artwork';
const ART_EXTS = ['png', 'jpg', 'webp'];
const artUrls = { general: new Map(), card: new Map() };
const artPending = { general: new Set(), card: new Set() };
// 原画加载完成后要触发重绘。queueArtwork 是模块级函数，拿不到 createSanguoshaGame 闭包里的
// scheduleRender / destroyed，所以由每个游戏实例注册一个回调（销毁时注销）。
let onArtworkReady = () => {};

// 下载一次后转成本地对象地址：同一张图会同时出现在手牌、出牌区、弃牌堆等多个 <img> 里，
// 共用同一个地址就不会各下一遍（与服务器缓存头无关）。
async function probeImage(url) {
  const response = await fetch(url);
  if (!response.ok) return null;
  const objectUrl = URL.createObjectURL(await response.blob());
  const decoded = await new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = objectUrl;
  });
  if (decoded) return objectUrl;
  URL.revokeObjectURL(objectUrl);
  return null;
}

async function probeFirst(paths) {
  for (const url of paths) {
    const hit = await probeImage(url);
    if (hit) return hit;
  }
  return null;
}

// 开局后在浏览器空闲时把全部游戏牌原画预先取好（共 35 类、几百 KB），
// 这样摸到牌时图已经在缓存里，不会先空一下再冒出来。预取期间不触发重绘，取完统一重绘一次。
function prefetchCardArt() {
  const keys = Object.keys(OFFICIAL_ART.cards);
  let next = 0;
  const idle = (fn) => (window.requestIdleCallback || ((task) => setTimeout(task, 120)))(fn);
  const step = () => {
    for (const end = Math.min(next + 3, keys.length); next < end; next += 1) queueArtwork('card', keys[next], true);
    if (next < keys.length) idle(step);
    else onArtworkReady();
  };
  idle(step);
}

function queueArtwork(kind, id, silent = false) {
  const official = kind === 'general' ? OFFICIAL_ART.generals[id]?.path : OFFICIAL_ART.cards[id]?.path;
  const candidates = [official, ...ART_EXTS.map((ext) => `${ART_BASE}/${kind === 'general' ? 'generals' : 'cards'}/${id}.${ext}`)].filter(Boolean);
  if (!candidates.length || artUrls[kind].has(id) || artPending[kind].has(id)) return;
  artPending[kind].add(id);
  probeFirst(candidates).then((url) => {
    artPending[kind].delete(id);
    if (url) {
      artUrls[kind].set(id, url);
    }
  })
    // 网络错误之外的异常不能被吞掉：重绘失败会让原画下载完了也不显示
    .then(() => { if (!silent) return onArtworkReady(); })
    .catch(() => artPending[kind].delete(id));
}

const IDENTITY_LABEL = { lord: '主公', loyal: '忠臣', rebel: '反贼', spy: '内奸' };
const FACTION_COLOR = { 蜀: '#ff7a6b', 魏: '#5db3ff', 吴: '#3fe0bd', 群: '#b79bff' };
const IDENTITY_COLOR = { lord: '#ffb347', loyal: '#3fe0bd', rebel: '#ff7a6b', spy: '#b79bff' };

const SEAT_AREAS = ['me', 's1', 's2', 's3', 's4', 's5', 's6', 's7'];
// 五人局座位映射：我底中，其余顺时针 右下→右上→左上→左中
const SEAT_AREAS_5 = ['me', 's6', 's5', 's3', 's2'];

export function createSanguoshaGame(root, options = {}) {
  root.innerHTML = `
    <div class="sg-wrap">
      <div class="sg-top">
        <div class="sg-top-info">
          <span class="sg-me-badge" data-ref="meBadge"></span>
          <span class="sg-top-stat" data-ref="roundStat"></span>
          <span class="sg-top-stat" data-ref="pileStat"></span>
        </div>
        <div class="sg-top-actions">
          <label class="sg-pace-label">节奏 <select data-ref="pace" aria-label="对局节奏"><option value="0.55">快速</option><option value="1" selected>标准</option><option value="1.6">从容</option></select></label>
          <button class="ghost-button sg-small-btn" data-ref="audioBtn" data-act="audio-toggle" title="开启或关闭游戏音效" aria-pressed="true">音效 开</button>
          <button class="ghost-button sg-small-btn" data-ref="restartBtn">重开一局</button>
        </div>
      </div>
      <div class="sg-main">
        <div class="sg-table">
          ${SEAT_AREAS.map((a) => `<div class="sg-seat-slot sg-area-${a}" data-area="${a}"></div>`).join('')}
          <div class="sg-center sg-area-center">
            <div class="sg-phasebar">
              <span class="sg-turnname" data-ref="turnName"></span>
              <div class="sg-phasestrip" data-ref="phaseStrip" aria-label="回合阶段">
                <span data-phase="prepare">准备</span><span data-phase="judge">判定</span><span data-phase="draw">摸牌</span><span data-phase="play">出牌</span><span data-phase="discard">弃牌</span><span data-phase="finish">结束</span>
              </div>
            </div>
            <div class="sg-stage" data-ref="stage" aria-label="中央出示区"><span class="sg-stage-empty">出牌 · 响应 · 判定</span></div>
            <div class="sg-center-play" data-ref="centerPlay" aria-live="polite"></div>
          </div>
        </div>
        <div class="sg-side">
          <div class="sg-log-head">
            <span>战报</span>
            <select class="sg-log-filter" data-act="log-filter" data-ref="logFilter" aria-label="战报筛选">
              <option value="all">全部</option>
              <option value="combat">战斗</option>
              <option value="skill">技能</option>
              <option value="identity">身份</option>
              <option value="system">系统</option>
            </select>
            <button class="ghost-button sg-small-btn" data-act="copy-log" title="复制完整战报（含复盘 seed）">复制</button>
            <button class="ghost-button sg-small-btn" data-act="hand-sort" data-ref="handSortBtn" title="切换手牌排序">排序</button>
          </div>
          <div class="sg-log-meta" data-ref="logMeta"></div>
          <div class="sg-log" data-ref="log" tabindex="0" aria-label="对局记录"></div><button class="sg-log-latest ghost-button" data-ref="logLatest" data-log-latest hidden>回到最新 ↓</button>
        </div>
      </div>
      <div class="sg-bottom">
        <div class="sg-prompt" data-ref="prompt" aria-live="polite"></div>
        <div class="sg-guidance" data-ref="guidance"></div>
        <div class="sg-skillbar" data-ref="skillbar"></div>
        <div class="sg-hand" data-ref="hand"></div>
      </div>
      <div class="sg-overlay" data-ref="overlay"></div>
      <div class="sg-inspector" data-ref="inspector" hidden></div>
    </div>
  `;

  const refs = {};
  root.querySelectorAll('[data-ref]').forEach((el) => { refs[el.dataset.ref] = el; });
  const seatSlots = {};
  root.querySelectorAll('.sg-seat-slot').forEach((el) => { seatSlots[el.dataset.area] = el; });
  // 五人局/八人局：座位→槽位映射 + 未用槽位隐藏
  let gameMode = 8;
  const seatAreas = () => (state && state.players.length === 5 ? SEAT_AREAS_5 : SEAT_AREAS);
  const seatSlotOf = (seat) => seatSlots[seatAreas()[seat]];

  // ----- 运行时状态 -----
  let destroyed = false;
  let state = null;
  let pending = null;          // { question, resolve }
  let renderQueued = false;
  onArtworkReady = scheduleArtworkRender;
  let cardArtPrefetched = false;
  const sel = { cards: [], targets: [], skill: null, respondOpt: null };
  let logLines = [];
  let inspectSeat = null;
  let contextOnMe = null; // 最近一次指向我的出牌 { source, card }，用于响应提示
  let followLog = true;
  let endConfirmation = false;
  sel.aiLevel = (() => {
    const saved = Number(localStorage.getItem('sanguosha:ai-level'));
    return [1, 2, 3].includes(saved) ? saved : 2;
  })();
  let handSortMode = false; // 手牌按类型/花色排序（默认获得顺序）
  try { handSortMode = localStorage.getItem('sanguosha:handSort') === '1'; } catch {}

  // ----- io 桥 -----

  let pace = 1;
  let spectateBoost = false; // 阵亡旁观加速：等待时长缩到 ~2%
  const presentedDead = new Set(); // 已在演出队列播出的死亡（座位灰化以播出为准，不跟引擎即时状态）
  const presentedHp = new Map(); // 座位体力显示以演出为准：播到伤害/治疗动作时才刷新
  function deadShown(p) { return !p.alive && (presentedDead.has(p.seat) || !timeline.busy); }
  function hpShown(p) { return presentedHp.get(p.seat) ?? p.hp; }
  let endSoundPlayed = false; // 结算音效只播一次
  let spectateChoice = null;  // 'fast' 已选加速观看（不重复弹横幅）
  // 官方动作音效随展示队列播放，开关本机持久化。
  let audio;
  let audioOn = true;
  try { audioOn = localStorage.getItem('sanguosha:audio') !== '0'; } catch {}
  function renderAudioButton() {
    if (destroyed || !audio) return;
    refs.audioBtn.textContent = !audioOn ? '音效 关' : audio.blocked ? '启用音效' : '音效 开';
    refs.audioBtn.setAttribute('aria-pressed', String(audioOn));
    refs.audioBtn.title = !audioOn ? '点击开启游戏音效'
      : audio.blocked ? '浏览器暂停了音效，点击重新启用'
      : audio.probing ? '音效加载中，可随时关闭'
      : audio.ready ? '点击关闭游戏音效' : '音效暂未就绪，可关闭后重新开启';
  }
  audio = (options.createAudio || createAudio)({ volume: 0.65, onChange: renderAudioButton });
  audio.setMuted(!audioOn);
  renderAudioButton();
  function probeAudio() {
    if (!audioOn || audio.ready || audio.probing) return;
    audio.unlock();
    audio.probe().then(renderAudioButton);
  }
  function playCue(key) {
    if (destroyed || document.hidden || (spectateBoost && !['win', 'lose'].includes(key))) return;
    audio.play(key);
  }
  const audioCues = createAudioCues(playCue);
  const onAudioGesture = (e) => {
    if (!destroyed && audioOn && e.isTrusted && (!('key' in e) || ['Enter', ' '].includes(e.key))) probeAudio();
  };
  const onAudioVisibility = () => { if (document.hidden) audio.stopAll(); };
  root.addEventListener('pointerdown', onAudioGesture, true);
  root.addEventListener('keydown', onAudioGesture, true);
  document.addEventListener('visibilitychange', onAudioVisibility);
  try { const saved=Number(localStorage.getItem('sanguosha:pace')); if([0.55,1,1.6].includes(saved))pace=saved; } catch {}
  refs.pace.value=String(pace);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let animationTimers = new Map();
  function later(fn, ms) {
    const id=setTimeout(()=>{animationTimers.delete(id);if(!destroyed)fn();},ms);
    animationTimers.set(id,()=>clearTimeout(id));return id;
  }
  function wait(ms) {
    return new Promise(resolve=>{const id=setTimeout(()=>{animationTimers.delete(id);resolve();},ms);
      animationTimers.set(id,()=>{clearTimeout(id);resolve();});});
  }
  function clearAnimationTimers(){for(const cancel of animationTimers.values())cancel();animationTimers.clear();window.clearTimeout(fxGroupTimer);if(fxGroup){fxGroup.remove();fxGroup=null;}}
  const timeline=createActionTimeline({present:handleAction,wait:action=>wait(actionDuration(action,spectateBoost?0.05:pace,reducedMotion)),onIdle:scheduleRender});
  refs.pace.addEventListener('change',()=>{pace=Number(refs.pace.value)||1;try{localStorage.setItem('sanguosha:pace',String(pace));}catch{}});
  refs.log.addEventListener('scroll',()=>{followLog=refs.log.scrollHeight-refs.log.scrollTop-refs.log.clientHeight<24;refs.logLatest.hidden=followLog;});

  const io = {
    log(text, kind) {
      if (!text) return;
      logLines.push({ text, kind });
      if (logLines.length > 120) logLines.splice(0, logLines.length - 120);
      scheduleRender();
    },
    onState() { scheduleRender(); },
    onAction(action) { timeline.enqueue(action); },
    async wait(ms) { const current=state; await timeline.flush(); if(current!==state||destroyed)return; await wait(Math.min(ms, 400) * pace * (spectateBoost ? 0.02 : 1)); },
    isAborted: () => destroyed,
    async askHuman(question, questionState=state) {
      await timeline.flush();
      if(destroyed || questionState!==state || questionState.aborted)return null;
      if (question.kind === 'play') audioCues.turn(state.turnCount, state.turnSeat);
      return new Promise((resolve) => {
        // 关闭上一次问询的 overlay（避免旧 keep 标记残留 + 旧浮层阻挡新浮层）
        if (refs.overlay) {
          delete refs.overlay.dataset.keep;
          refs.overlay.classList.remove('sg-show');
          refs.overlay.innerHTML = '';
        }
        // 防止新 ask 覆盖旧 pending 导致死锁：先丢弃旧问题
        if (pending) {
          const old = pending;
          pending = null;
          try { old.resolve(null); } catch (e) { /* ignore */ }
        }
        pending = { question, resolve };
        resetSel();
        scheduleRender();
      });
    }
  };

  function resetSel() {
    endConfirmation=false;
    sel.cards = [];
    sel.targets = [];
    sel.skill = null;
    sel.respondOpt = null;
    sel.needTargets = false;
    sel.allowedTargets = [];
    sel.currentHint = null;
    sel.guanxingTop = null;
  }

  function answerHuman(answer) {
    if (!pending) return;
    const { resolve } = pending;
    pending = null;
    // 引擎可能立即发出下一道问题，作答时先关闭当前浮层。
    delete refs.overlay.dataset.keep;
    refs.overlay.classList.remove('sg-show');
    refs.overlay.innerHTML = '';
    resetSel();
    try { resolve(answer); } catch (e) { /* ignore */ }
    scheduleRender();
  }

  // ----- 渲染 -----

  function scheduleArtworkRender() {
    if (destroyed) return;
    scheduleRender();
  }

  function scheduleRender() {
    if (renderQueued || destroyed) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; if (!destroyed) render(); });
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function playerName(p) {
    return p.isHuman ? '你' : (p.generalName || p.name);
  }

  function hpHtml(p) {
    const hp = hpShown(p);
    let html = '';
    for (let i = 0; i < p.maxHp; i++) {
      html += `<span class="sg-hp ${i < hp ? 'on' : 'off'}">${i < hp ? '❤️' : '🖤'}</span>`;
    }
    return `<span class="sg-hps">${html}</span>`;
  }

  function identityBadge(p) {
    if (p.isHuman || (p.identityRevealed && (p.alive || deadShown(p)))) {
      return `<span class="sg-seal sg-seal-${p.identity}">${IDENTITY_LABEL[p.identity]}</span>`;
    }
    // 表象身份：行为读出的阵营（虚框＝可能是在装的，阵亡才翻真身）
    if (p.apparentIdentity) {
      return `<span class="sg-seal sg-seal-${p.apparentIdentity} sg-seal-apparent" title="行为表象，未必是真身">${IDENTITY_LABEL[p.apparentIdentity]}</span>`;
    }
    return `<span class="sg-seal sg-seal-unknown">?</span>`;
  }

  function seatHtml(p, area) {
    const isTurn = state.turnSeat === p.seat && state.phase === 'running';
    const targetable = isSeatTargetable(p);
    const targeted = sel.targets.includes(p.seat);
    const equipIcons = [
      p.equips.weapon ? `<span title="${esc(p.equips.weapon.name)}">⚔️${esc(p.equips.weapon.name)}</span>` : '',
      p.equips.armor ? `<span title="${esc(p.equips.armor.name)}">🛡️${esc(p.equips.armor.name)}</span>` : '',
      p.equips.horsePlus ? `<span>🐎+1</span>` : '',
      p.equips.horseMinus ? `<span>🐎-1</span>` : ''
    ].filter(Boolean).join(' ');
    const judgeChips = p.judgement.map(c=>`<span class="sg-judge">${esc(c.name)}</span>`).join('');
    const classes = ['sg-seat'];
    if (isTurn) classes.push('sg-turn');
    if (targetable) classes.push('sg-targetable');
    if (targeted) classes.push('sg-targeted');
    if (deadShown(p)) classes.push('sg-dead');
    const faction = findGeneral(p.general)?.faction || '';
    return `
      <div class="${classes.join(' ')}" data-seat="${p.seat}" ${targetable?`role="button" tabindex="0" aria-label="选择目标 ${esc(p.generalName||p.name)}" aria-pressed="${targeted}"`: ''} style="--faction-ring: var(--sg-${faction || '群'});">
        <div class="sg-seat-portrait">${p.general ? generalArtHtml(p.general) : `<div class="sg-portrait-empty">?</div>`}</div>
        <div class="sg-seat-body">
          <div class="sg-seat-head">
            ${p.identity === 'lord' ? '<span class="sg-lord-crown">👑</span>' : ''}
            <span class="sg-seat-name">${esc(p.generalName || p.name)}</span>
            ${identityBadge(p)}
            ${p.general?`<button class="sg-inspect-btn" data-inspect="${p.seat}" aria-label="查看${esc(p.generalName)}的技能与牌区">ⓘ</button>`:''}
          </div>
          <div class="sg-seat-sub">${p.isHuman ? '<span class="sg-me-tag">你</span> · ' : ''}${hpHtml(p)}</div>
          <div class="sg-seat-meta">
            <span class="sg-handcount">🎴${p.hand.length}</span>
            ${equipIcons ? `<span class="sg-equipchips">${equipIcons}</span>` : ''}
          </div>
          ${judgeChips ? `<div class="sg-seat-judge">${judgeChips}</div>` : ''}
          ${pileHtml(p)}
        </div>
        ${deadShown(p) ? `<div class="sg-dead-mask">阵亡 · ${IDENTITY_LABEL[p.identity]}</div>` : ''}
      </div>
    `;
  }

  const PILE_ICONS = { fields: '🌾', quan: '⚖️', chun: '🍶', ni: '🗡️', buquPile: '🩹', huashenPool: '🎭' };

  function pileHtml(p) {
    return publicPiles(p).map(pile=>`<button class="sg-pile" data-inspect="${p.seat}" data-pile="${pile.key}" aria-label="查看${esc(p.generalName)}的${esc(pile.label)} ${pile.count} 张">
      <span class="sg-pile-count sg-pile-count-${pile.key}">${PILE_ICONS[pile.key] || ''}${pile.label}<b>${pile.count}</b></span>
      <span class="sg-pile-ranks">${pile.cards.map(c=>`<span class="${['♥','♦'].includes(c.suit)?'sg-pile-red':''}" title="${esc(cardLabel(c))}">${esc(c.suit)}${esc(rankText(c))}</span>`).join('')}${pile.active?esc(findGeneral(pile.active)?.name||''):''}</span>
    </button>`).join('');
  }

  const seatSigs = new Map();

  /** 座位 HTML 依赖的全部状态；签名不变就不重写 */
  function seatSignature(p, area) {
    return [
      area, p.seat, p.general ?? '', p.generalName ?? '', p.name, p.isHuman ? 1 : 0,
      p.identity ?? '', p.identityRevealed ? 1 : 0, p.apparentIdentity ?? '',
      hpShown(p), p.maxHp, p.alive ? 1 : 0, deadShown(p) ? 1 : 0, p.chained ? 1 : 0, p.faceDown ? 1 : 0,
      p.hand.length,
      p.equips.weapon?.id ?? p.equips.weapon?.name ?? '', p.equips.armor?.id ?? p.equips.armor?.name ?? '',
      p.equips.horsePlus?.id ?? p.equips.horsePlus?.name ?? '', p.equips.horseMinus?.id ?? p.equips.horseMinus?.name ?? '',
      p.judgement.map((c) => c.id ?? c.name).join(','),
      publicPiles(p).map((pile) => `${pile.key}:${pile.count}:${pile.cards.length}:${pile.active ?? ''}`).join('|'),
      state.turnSeat === p.seat && state.phase === 'running' ? 1 : 0,
      isSeatTargetable(p) ? 1 : 0, sel.targets.includes(p.seat) ? 1 : 0,
      artUrls.general.get(p.general) ? 1 : 0,
      p.huashenActive?.skillId ?? '', (p.awakenedSkills || []).length, p.turnFlags?.fuhun ? 1 : 0
    ].join('~');
  }

  function isSeatTargetable(p) {
    if (!pending || !p.alive) return false;
    const q = pending.question;
    if (q.kind === 'play') {
      return sel.needTargets && sel.allowedTargets.includes(p.seat);
    }
    if (q.kind === 'targets' || q.kind === 'target') {
      return q.candidates.includes(p.seat);
    }
    return false;
  }

  function rankText(card) {
    return card.rank === 1 ? 'A' : card.rank === 11 ? 'J' : card.rank === 12 ? 'Q' : card.rank === 13 ? 'K' : String(card.rank);
  }

  function generalArtHtml(generalId) {
    const art = generalId ? artUrls.general.get(generalId) : null;
    if (art) return `<img class="sg-art-img" src="${art}" alt="" draggable="false" decoding="async">`;
    if (generalId) queueArtwork('general', generalId);
    return generalId ? generalPortraitSvg(generalId) : `<div class="sg-portrait-empty">?</div>`;
  }

  function cardArtworkKey(card) {
    const horses = { '爪黄飞电': 'horsePlus-0', '绝影': 'horsePlus-1', '的卢': 'horsePlus-2',
      '赤兔': 'horseMinus-0', '紫骍': 'horseMinus-1', '大宛': 'horseMinus-2' };
    return horses[card.horseName] || card.sub;
  }

  function cardFaceClass(card) {
    return artUrls.card.get(cardArtworkKey(card)) ? `sg-fullart sg-fullart-${card.type}` : `sg-ct-${cardStyleType(card)}`;
  }

  function cardFaceInner(card) {
    const red = card.suit === '♥' || card.suit === '♦';
    const art = artUrls.card.get(cardArtworkKey(card));
    if (art) {
      const picture = `<img src="${art}" alt="" draggable="false" decoding="async">`;
      return `
        <span class="sg-cf-corner sg-over-art ${red ? 'sg-red' : 'sg-black'}">${card.suit}${rankText(card)}</span>
        <span class="sg-cf-art">${picture}</span>
        <span class="sg-cf-name sg-cf-name-over">${esc(card.horseName || card.name)}</span>
        ${card.type === 'equip' && card.range ? `<span class="sg-cf-range">范围${card.range}</span>` : ''}
      `;
    }
    queueArtwork('card', cardArtworkKey(card));
    return `
      <span class="sg-cf-corner ${red ? 'sg-red' : 'sg-black'}">${card.suit}${rankText(card)}</span>
      <span class="sg-cf-icon">${cardIconSvg(card.sub)}</span>
      <span class="sg-cf-name">${esc(card.horseName || card.name)}</span>
      ${card.type === 'equip' && card.range ? `<span class="sg-cf-range">范围${card.range}</span>` : ''}
      <span class="sg-cf-typetag">${card.type === 'basic' ? '基本' : card.type === 'trick' ? '锦囊' : card.type === 'delay' ? '延时' : '装备'}</span>
    `;
  }

  function cardMiniHtml(card, extra = '') {
    return `<span class="sg-cardface sg-mini ${cardFaceClass(card)} ${extra}">${cardFaceInner(card)}</span>`;
  }

  function handCardHtml(card) {
    const q = pending?.question;
    const response=(q?.kind==='respond'||q?.kind==='wuxie')?(q.options||[]).find(o=>o.cardIds?.length===1&&o.cardIds[0]===card.id&&!o.special):null;
    const judgeAllowed=q?.kind==='guicai'&&q.hand.some(c=>c.id===card.id);
    const selectable = q && (q.kind === 'play' || q.kind === 'cards' || judgeAllowed || response || (q.kind === 'respond' && sel.respondOpt?.special === 'zhangba'));
    const unavailable=q?.kind==='play'&&!sel.skill&&q.hints.find(h=>h.cardId===card.id)?.ok===false;
    const picked = sel.cards.includes(card.id);
    const classes = ['sg-handcard'];
    if (picked) classes.push('sg-picked');
    if (selectable) classes.push('sg-selectable');
    if(unavailable)classes.push('sg-unavailable');
    let badge = '';
    if (q?.kind === 'play') {
      const hint = q.hints.find((h) => h.cardId === card.id);
      if (hint && !hint.ok) badge = `<span class="sg-hint-bad">${esc(hint.reason || '不可用')}</span>`;
    }
    return `<div class="${classes.join(' ')}" data-card="${card.id}" role="button" tabindex="${selectable?0:-1}" aria-label="${esc(cardLabel(card))}" aria-pressed="${picked}" aria-disabled="${!selectable}">
      <span class="sg-cardface ${cardFaceClass(card)}">${cardFaceInner(card)}</span>
      ${badge}
    </div>`;
  }

  function render() {
    if (state && !timeline.busy) {
      for (const p of state.players) presentedHp.set(p.seat, p.hp);
    }
    if (!state) return;
    if (!cardArtPrefetched) {
      cardArtPrefetched = true;
      prefetchCardArt();
    }
    const me = state.players[0];

    // 无待答问题时清掉覆盖层保留标记
    if (!pending && refs.overlay.dataset.keep) {
      delete refs.overlay.dataset.keep;
      refs.overlay.classList.remove('sg-show');
      refs.overlay.innerHTML = '';
    }

    // 顶栏
    refs.meBadge.innerHTML = `${me.general ? `<span class="sg-top-portrait">${generalArtHtml(me.general)}</span>` : ''}<span class="sg-top-name">${esc(me.generalName || '…')}</span> <span class="sg-seal sg-seal-${me.identity}" style="${me.identity ? '' : 'display:none'}">${me.identity ? IDENTITY_LABEL[me.identity] : ''}</span>`;
    refs.roundStat.textContent = `第 ${state.turnCount} 回合 · ${state.turnSeat != null ? `行动：${esc(playerName(state.players[state.turnSeat]))}` : ''}`;
    refs.pileStat.textContent = `牌堆 ${state.drawPile.length} · 弃牌 ${state.discardPile.length}`;

    // 五谷亮牌面板随渲染刷新可点态（轮到我选时卡片亮起）
    if (wuguPanel) renderWuguPanel();

    // 座位（五人局隐藏未用槽位）
    const usedAreas = new Set(seatAreas().slice(0, state.players.length));
    for (const [area, slot] of Object.entries(seatSlots)) {
      slot.style.display = usedAreas.has(area) ? '' : 'none';
    }
    for (const p of state.players) {
      const slot = seatSlotOf(p.seat);
      const area = seatAreas()[p.seat];
      const sig = seatSignature(p, area);
      if (seatSigs.get(p.seat) === sig) continue; // 状态没变就不重写，保留 CSS 过渡与 hover
      seatSigs.set(p.seat, sig);
      slot.innerHTML = seatHtml(p, area);
    }

    // 中央：回合归属 + 阶段条（替代原来 10px 的 centerPhase 与被 CSS 隐藏的 centerHint）
    refs.turnName.textContent = state.phase === 'gameOver'
      ? '游戏结束'
      : state.phase === 'chooseGeneral' ? '选将中…'
        : state.turnSeat != null ? `${playerName(state.players[state.turnSeat])} 的回合` : '准备中…';
    const activePhase = state.phase === 'running' ? state.activePhase : null;
    refs.phaseStrip.querySelectorAll('span').forEach((el) => {
      el.classList.toggle('on', el.dataset.phase === activePhase);
    });
    refs.phaseStrip.classList.toggle('idle', !activePhase);
    const lastUse = [...state.log].reverse().find((l) => l.kind === 'use' || l.kind === 'damage');
    if(!refs.stage.querySelector('.sg-stage-card'))refs.centerPlay.textContent = lastUse ? lastUse.text : '';
    refs.stage.classList.toggle('sg-stage-busy',timeline.busy);

    // 手牌
    renderHand();

    // 日志：过滤只影响渲染，完整 logLines 始终保留供复制与复盘
    const oldLogTop=refs.log.scrollTop;
    refs.logLatest.hidden=followLog;
    const filter = refs.logFilter?.value || 'all';
    const kindGroups = {
      combat: new Set(['use', 'damage', 'heal', 'lose', 'judge', 'duel', 'play']),
      skill: new Set(['skill', 'reveal']),
      identity: new Set(['death', 'reveal', 'reward', 'gameover']),
      system: new Set(['turn', 'info', 'system', 'warn', 'danger'])
    };
    const visibleLines = filter === 'all' ? logLines : logLines.filter((l) => kindGroups[filter]?.has(l.kind));
    refs.logMeta.textContent = `${state.seed != null ? `seed ${state.seed}` : '随机开局'} · ${state.players.length} 人 · ${visibleLines.length}/${logLines.length} 条`;
    refs.log.innerHTML = visibleLines.slice(-60).map((l) => `<div class="sg-logline sg-log-${esc(l.kind || 'info')}">${esc(l.text)}</div>`).join('');
    refs.log.scrollTop = followLog ? refs.log.scrollHeight : oldLogTop;

    renderPrompt();
    renderInspector();

    // 结束覆盖层
    if (state.phase === 'gameOver' && !timeline.busy) {
      if (!endSoundPlayed) {
        endSoundPlayed = true;
        const me = state.players[0];
        const myCampWon = state.winner === 'lord' ? (me.identity === 'lord' || me.identity === 'loyal')
          : state.winner === 'rebel' ? me.identity === 'rebel'
          : state.winner === 'spy' ? me.identity === 'spy' : false;
        audio.stopAll();
        if (['lord', 'rebel', 'spy'].includes(state.winner)) playCue(myCampWon ? 'win' : 'lose');
      }
      const winIds = state.winner === 'lord' ? ['lord', 'loyal'] : state.winner === 'rebel' ? ['rebel'] : state.winner === 'spy' ? ['spy'] : [];
      const label = state.winner === 'lord' ? '主公与忠臣获胜' : state.winner === 'rebel' ? '反贼获胜' : state.winner === 'spy' ? '内奸获胜' : '平局';
      const isWinRow = (p) => winIds.includes(p.identity);
      const overRow = (p) => {
        const who = playerName(p);
        const whoPart = who === p.generalName ? esc(who) : `${esc(who)} · ${esc(p.generalName)}`;
        return `<div class="sg-over-row ${p.alive ? '' : 'sg-over-dead'} ${isWinRow(p) ? 'sg-over-win' : ''}"><span class="sg-over-portrait">${p.general ? generalArtHtml(p.general) : ''}</span><span>${whoPart} · <span class="sg-seal sg-seal-${p.identity}">${IDENTITY_LABEL[p.identity]}</span> · ${p.alive ? '存活' : '阵亡'}</span></div>`;
      };
      const winners = state.players.filter(isWinRow);
      const losers = state.players.filter((p) => !isWinRow(p));
      refs.overlay.innerHTML = `
        <div class="sg-over sg-over-${state.winner || 'draw'}">
          <div class="sg-over-crown">${state.winner ? '🏆' : '🤝'}</div>
          <div class="sg-over-title">${esc(label)}</div>
          <div class="sg-over-stats">共 ${state.turnCount} 回合 · 阵亡 ${state.players.filter((p) => !p.alive).length} 人 · 存活 ${state.players.filter((p) => p.alive).length} 人</div>
          <div class="sg-over-group sg-over-group-win">
            ${winners.map(overRow).join('')}
          </div>
          ${losers.length ? `<div class="sg-over-group sg-over-group-lose">${losers.map(overRow).join('')}</div>` : ''}
          <button class="sg-primary-btn" data-act="restart">再来一局</button>
        </div>`;
      refs.overlay.classList.add('sg-show');
    } else if (!refs.overlay.dataset.keep) {
      refs.overlay.classList.remove('sg-show');
      refs.overlay.innerHTML = '';
    }

    // 特殊题型的覆盖层（开局设置 / 选将 / 观星 / 反间抽牌）
    // 鬼才不走浮层：判定牌显示在底部操作条，手牌保持可点
    const q = pending?.question;
    if (q?.kind === 'setup') renderSetupOverlay(q);
    if (q?.kind === 'general') renderGeneralOverlay(q);
    if (q?.kind === 'guanxing') renderGuanxingOverlay(q);
    if (q?.kind === 'cards' && q.from === 'fanjian') renderFanjianOverlay(q);
  }

  function renderSetupOverlay(q) {
    if (sel.setupIdentity == null) sel.setupIdentity = 'random';
    const modes = [
      [8, '八人局', '1 主公 · 2 忠臣 · 4 反贼 · 1 内奸'],
      [5, '五人局', '1 主公 · 1 忠臣 · 2 反贼 · 1 内奸']
    ];
    const options = [
      ['random', '随机分配', '身份随机发放（经典玩法）'],
      ['lord', '主公', '明置身份，体力上限 +1，先手行动'],
      ['loyal', '忠臣', '辅佐主公，阵亡时亮明身份'],
      ['rebel', '反贼', '合力击杀主公'],
      ['spy', '内奸', '先除反贼，最后与主公单挑']
    ];
    refs.overlay.innerHTML = `
      <div class="sg-over sg-setup">
        <div class="sg-over-title">开局设置</div>
        <div class="sg-setup-modes">
          ${modes.map(([value, label, desc]) => `
            <button class="sg-gen-card sg-setup-card ${gameMode === value ? 'sg-active' : ''}" data-mode="${value}">
              <span class="sg-setup-label">${esc(label)}</span>
              <span class="sg-gen-meta">${esc(desc)}</span>
            </button>`).join('')}
        </div>
        <p class="sg-muted">电脑强度</p>
        <div class="sg-setup-modes">
          ${[[1, '入门', '保留更多随机与失误'], [2, '进阶', '当前标准策略'], [3, '大师', '集火、净收益与关键资源管理']].map(([value, label, desc]) => `
            <button class="sg-gen-card sg-setup-card ${sel.aiLevel === value ? 'sg-active' : ''}" data-ai-level="${value}">
              <span class="sg-setup-label">${label}</span><span class="sg-gen-meta">${desc}</span>
            </button>`).join('')}
        </div>
        <p class="sg-muted">选择你的身份（其余身份由 AI 分配，全场配比不变）</p>
        <div class="sg-setup-list">
          ${options.map(([value, label, desc]) => `
            <button class="sg-gen-card sg-setup-card ${sel.setupIdentity === value ? 'sg-active' : ''}" data-setup="${value}">
              <span class="sg-setup-label">${esc(label)}</span>
              <span class="sg-gen-meta">${esc(desc)}</span>
            </button>`).join('')}
        </div>
        <button class="sg-primary-btn" data-act="setup-start">开始选将</button>
      </div>`;
    refs.overlay.classList.add('sg-show');
    refs.overlay.dataset.keep = '1';
  }

  function renderFanjianOverlay(q) {
    refs.overlay.innerHTML = `
      <div class="sg-over sg-fanjian">
        <div class="sg-over-title">反间 · 抽一张手牌</div>
        <div class="sg-fj-cards">
          ${(q.cards || []).map((id) => `<button class="sg-fj-back" data-card="${id}">🀄</button>`).join('')}
        </div>
        <p class="sg-muted">点选一张背面朝上的手牌</p>
      </div>`;
    refs.overlay.classList.add('sg-show');
    refs.overlay.dataset.keep = '1';
  }

  function renderHand() {
    const q = pending?.question;
    const me = state.players[0];
    if (!me.hand.length && (!q || q.kind !== 'guanxing')) {
      refs.hand.innerHTML = '<div class="sg-hand-empty">（没有手牌）</div>';
      return;
    }
    const handScroll=refs.hand.scrollLeft;
    const cards = handSortMode
      ? me.hand.slice().sort((a, b) => {
          const typeRank = { basic: 0, equip: 1, trick: 2, delay: 3 };
          return (typeRank[a.type] - typeRank[b.type]) || String(a.suit).localeCompare(String(b.suit)) || ((a.rank || 0) - (b.rank || 0));
        })
      : me.hand;
    refs.hand.innerHTML = cards.map((c) => handCardHtml(c)).join('');
    refs.hand.scrollLeft=handScroll;
  }

  function renderPrompt() {
    const q = pending?.question;
    const prompt = refs.prompt;
    const skillbar = refs.skillbar;
    if (!q) {
      const meDead = state && deadShown(state.players[0]) && state.phase === 'running';
      if (meDead && !spectateChoice && !spectateBoost) {
        // 阵亡旁观：给两个选择——加速观看或直接快进到结局
        prompt.innerHTML = `<span class="sg-prompt-text">你已阵亡</span>`;
        skillbar.innerHTML = `<button class="sg-primary-btn" data-act="spectate-fast">加速观看</button>`
          + `<button class="ghost-button" data-act="spectate-skip">跳过旁观，直接看结果</button>`;
        refs.guidance.textContent = '';
        return;
      }
      prompt.textContent = state?.phase === 'gameOver' ? '本局已结束' : timeline.busy?'正在结算场上行动…':`${state.turnSeat!=null?playerName(state.players[state.turnSeat]):'其他角色'}正在行动…`;
      refs.guidance.textContent='';
      skillbar.innerHTML = '';
      return;
    }
    if (q.kind !== 'respond' && q.kind !== 'wuxie') contextOnMe = null;
    let promptText = q.prompt || '';
    if ((q.kind === 'respond' || q.kind === 'wuxie') && contextOnMe) {
      promptText = `${contextOnMe.source} 对你使用【${contextOnMe.card}】——${promptText}`;
    }
    prompt.innerHTML = `<span class="sg-prompt-text">${esc(promptText)}</span>${renderPromptExtras(q)}`;
    skillbar.innerHTML = renderSkillbar(q);
    renderGuidance(q);
  }

  function renderGuidance(q) {
    let text='';
    if(q.kind==='play'){
      const {def,info,first,hint}=playContext();
      const label=sel.skill?(def?.label||SKILL_INFO[sel.skill]?.name||sel.skill):first?(first.horseName||first.name):'';
      const names=sel.targets.map(seat=>state.players[seat]?.generalName||playerName(state.players[seat]));
      if(endConfirmation)text='仍有选择未出示。确认结束后将放弃当前选择。';
      else if(label){
        if(!sel.skill&&!hint?.ok)text=`【${label}】${hint?.reason||'当前无法使用'}`;
        else if(hint?.victims)text=sel.targets.length===0?`【${label}】先选择持有武器的角色`:sel.targets.length===1?`持械者：${names[0]} · 再点击被杀的目标；或直接出牌只收武器`:`持械者：${names[0]} → 杀的目标：${names[1]} · 点击出牌`;
        else {
          const min=sel.skill?(info?.min||0):(hint?.min||0), max=sel.skill?(info?.max||0):(hint?.max||0);
          text=`【${label}】`;
          if(sel.skill&&info?.cards&&sel.cards.length<(typeof info.cards==='number'?info.cards:1))text+=`请选择${info.cards==='any'?'至少一':info.cards}张手牌 · `;
          if(max&&sel.targets.length<min)text+=`请选择${min===max?min:`${min}–${max}`}名目标（发光的武将）`;
          else if(max)text+=`目标：${names.join('、')||'未选择'} · ${canConfirmPlay()?'可以确认，可再次点击取消目标':'继续选择'}`;
          else text+=canConfirmPlay()?'可以确认出示':'继续选择';
        }
      }else text='先选择手牌或技能，再选择发光的目标。';
    }else if(q.kind==='respond'||q.kind==='wuxie')text=sel.respondOpt?.special==='zhangba'?`请选择两张手牌：${sel.cards.length}/2`:'点击下方可用手牌或响应按钮即可打出。';
    else if(q.kind==='cards')text=`请选择 ${q.count??1} 张牌，选完后点击确定。`;
    else if(q.kind==='targets')text='点击发光的武将选择目标，再点击确定。';
    refs.guidance.textContent=text;
    refs.guidance.classList.toggle('sg-guidance-alert',endConfirmation||!!(q.kind==='play'&&sel.cards.length&&!sel.skill&&!playContext().hint?.ok));
  }

  function renderInspector(){
    refs.inspector.hidden=inspectSeat==null;
    if(inspectSeat==null)return;
    const p=state.players[inspectSeat];if(!p)return;
    const g=findGeneral(p.general), piles=publicPiles(p), equips=Object.values(p.equips).filter(Boolean);
    const skills=(g?.skills||[]).concat(p.awakenedSkills||[],p.huashenActive?.skillId?[p.huashenActive.skillId]:[],p.turnFlags.fuhun?['wusheng','paoxiao']:[]).filter((id,i,a)=>a.indexOf(id)===i);
    refs.inspector.innerHTML=`<section class="sg-inspect-panel" role="dialog" aria-label="${esc(p.generalName)}的技能与牌区">
      <div class="sg-inspect-heading"><strong>${esc(p.generalName)} · 技能与牌区</strong><button class="ghost-button" data-inspect-close aria-label="关闭牌区详情">关闭</button></div>
      <p class="sg-inspect-summary">体力 ${p.hp}/${p.maxHp} · 手牌 ${p.hand.length} 张${p.seat!==0&&p.alive&&state.players[0].alive?` · 你到其距离 ${distanceTo(state,0,p.seat)}`:''}${p.chained?' · 横置':''}${p.faceDown?' · 翻面':''}</p>
      <div class="sg-inspect-skills">${skills.map(id=>`<p><b>${esc(SKILL_INFO[id]?.name||id)}</b> ${esc(SKILL_INFO[id]?.desc||'')}${hasSkill(p,id)?'':'（技能已失去）'}</p>`).join('')}</div>
      ${equips.length?`<h4>装备区</h4><div class="sg-inspect-cards">${equips.map(c=>cardMiniHtml(c)).join('')}</div>`:''}
      ${p.judgement.length?`<h4>判定区</h4><div class="sg-inspect-cards">${p.judgement.map(c=>cardMiniHtml(c)).join('')}</div>`:''}
      ${piles.map(pile=>`<h4>${esc(pile.label)} · ${pile.count} 张${pile.active?` · 当前${esc(findGeneral(pile.active)?.name||'')}`:''}</h4><div class="sg-inspect-cards">${pile.cards.length?pile.cards.map(c=>cardMiniHtml(c)).join(''):`<span class="sg-muted">${pile.count?'候选武将未公开':'尚未积累'}</span>`}</div>`).join('')}
    </section>`;
  }

  function renderPromptExtras(q) {
    if (q.kind === 'guicai') {
      return `<span class="sg-prompt-state">点选手牌替换判定牌</span>`;
    }
    if (q.kind === 'play') {
      if (sel.skill) {
        const def = (q.skills || []).find((s) => s.skill === sel.skill);
        const info = q.skillInfo?.[sel.skill] || {};
        const label = def?.label || SKILL_INFO[sel.skill]?.name || sel.skill;
        return `<span class="sg-prompt-state">技能【${esc(label)}】已选牌 ${sel.cards.length}${info.cards === 2 ? '/2' : ''} · 目标 ${sel.targets.length}</span>`;
      }
      if (sel.cards.length || sel.targets.length) {
        return `<span class="sg-prompt-state">已选牌 ${sel.cards.length} · 目标 ${sel.targets.length}</span>`;
      }
    }
    if (q.kind === 'respond' && sel.respondOpt?.special === 'zhangba') {
      return `<span class="sg-prompt-state">丈八蛇矛：已选 ${sel.cards.length}/2 张手牌</span>`;
    }
    if (q.kind === 'cards') {
      return `<span class="sg-prompt-state">已选 ${sel.cards.length}/${q.count}</span>`;
    }
    if (q.kind === 'targets' || q.kind === 'target') {
      return `<span class="sg-prompt-state">已选目标 ${sel.targets.length}</span>`;
    }
    return '';
  }

  // 技能提示框：悬停或聚焦技能按钮时显示描述（按钮 title 作为兜底）
  const tipEl = document.createElement('div');
  tipEl.className = 'sg-tip';
  tipEl.hidden = true;
  root.querySelector('.sg-bottom').appendChild(tipEl);
  function showSkillTip(target) {
    const info = SKILL_INFO[target.dataset.skill];
    if (!info) return;
    tipEl.innerHTML = `<b>${esc(info.name || target.dataset.skill)}</b><span>${esc(info.desc || '')}</span>`;
    tipEl.hidden = false;
    const host = root.querySelector('.sg-bottom').getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    const width = tipEl.offsetWidth;
    tipEl.style.left = `${Math.max(8, Math.min(host.width - width - 8, rect.left - host.left + rect.width / 2 - width / 2))}px`;
    tipEl.style.top = `${rect.top - host.top - tipEl.offsetHeight - 8}px`;
  }
  function hideSkillTip() {
    tipEl.hidden = true;
  }
  const onSkillOver = (event) => {
    const target = event.target instanceof Element ? event.target.closest('.sg-skill-btn') : null;
    if (target) showSkillTip(target);
  };
  const onSkillOut = (event) => {
    const target = event.target instanceof Element ? event.target.closest('.sg-skill-btn') : null;
    if (target) hideSkillTip();
  };
  refs.skillbar.addEventListener('pointerover', onSkillOver);
  refs.skillbar.addEventListener('pointerout', onSkillOut);
  refs.skillbar.addEventListener('focusin', onSkillOver);
  refs.skillbar.addEventListener('focusout', onSkillOut);

  function renderSkillbar(q) {
    hideSkillTip(); // 按钮即将重建，旧提示框先收掉
    if (q.kind === 'play') {
      const buttons = [];
      buttons.push(`<button class="sg-primary-btn" data-act="confirm" ${canConfirmPlay() ? '' : 'disabled'}>${sel.skill ? '发动技能' : '出牌'}</button>`);
      // 选中的牌可重铸（铁索连环；庞统连环可重铸梅花手牌）→ 卡先选也给直发按钮
      const firstCard = sel.cards.length === 1 ? state.cardMap.get(sel.cards[0]) : null;
      const me = state.players[0];
      if (firstCard && !sel.skill
        && (firstCard.sub === 'tiesuo' || (firstCard.suit === '♣' && hasSkill(me, 'lianhuan')))) {
        buttons.push(`<button class="ghost-button" data-act="recast">重铸「${esc(firstCard.name)}」摸一张</button>`);
      }
      if (sel.cards.length || sel.targets.length || sel.skill) {
        buttons.push('<button class="ghost-button" data-act="cancel">取消选择</button>');
      }
      buttons.push(endConfirmation?'<button class="ghost-button sg-end-confirm" data-act="end-confirm">确认结束出牌</button><button class="ghost-button" data-act="end-cancel">继续选择</button>':'<button class="ghost-button" data-act="end">结束出牌</button>');
      for (const s of q.skills || []) {
        if (s.skill === 'chongzhu') continue; // 重铸由「选中铁索/梅花牌后的直发按钮」承担，不再单独占位
        const active = sel.skill === s.skill;
        const info = SKILL_INFO[s.skill];
        buttons.push(`<button class="ghost-button sg-skill-btn ${active ? 'sg-active' : ''}" data-skill="${esc(s.skill)}" title="${esc(info ? `${info.name}：${info.desc}` : s.label)}">${esc(s.label)}</button>`);
      }
      return buttons.join('');
    }
    if (q.kind === 'respond' || q.kind === 'wuxie') {
      const chips = (q.options || []).map((o, i) => {
        const label = o.via ? `${o.via}·${o.as}` : o.as;
        const cards = o.cardIds.map((id) => state.cardMap.get(id)).filter(Boolean);
        const cardTxt = o.special === 'zhangba' ? '（任选2张手牌）'
          : o.special ? `（${o.via}）`
            : '';
        const minis = o.special ? '' : cards.map((c) => cardMiniHtml(c)).join('');
        return `<button class="sg-opt-chip" data-opt="${i}">${minis}<span class="sg-opt-label">${esc(label)}${cardTxt ? `<small>${esc(cardTxt)}</small>` : ''}</span></button>`;
      }).join('');
      const decline = q.optional === false ? '' : `<button class="ghost-button" data-act="decline">${q.kind==='wuxie'?'不使用无懈':'不响应'}</button>`;
      const cancelZb = sel.respondOpt?.special === 'zhangba' ? '<button class="ghost-button" data-act="cancel-zb">重选</button>' : '';
      const confirmZb = sel.respondOpt?.special === 'zhangba' && sel.cards.length === 2 ? '<button class="sg-primary-btn" data-act="confirm-zb">打出</button>' : '';
      return `${chips}${decline}${cancelZb}${confirmZb}`;
    }
    if (q.kind === 'choice') {
      return (q.options || []).map((o) => `<button class="sg-opt-chip" data-choice="${esc(o.value)}">${esc(o.label)}</button>`).join('');
    }
    if (q.kind === 'targets' || q.kind === 'target') {
      const min = q.kind === 'target' ? 1 : (q.min ?? 1);
      const ok = q.kind === 'target' ? sel.targets.length >= 1 : sel.targets.length >= min;
      return `${ok ? '<button class="sg-primary-btn" data-act="confirm-targets">确定</button>' : ''}<button class="ghost-button" data-act="cancel-targets">取消</button>`;
    }
    if (q.kind === 'cards') {
      const n = sel.cards.length;
      const ok = q.from === 'fanjian' ? n >= 1 : n >= (q.count ?? 1);
      return `${ok || q.optional ? `<button class="sg-primary-btn" data-act="confirm-cards" ${ok ? '' : 'disabled'}>确定</button>` : ''}`;
    }
    if (q.kind === 'guicai') {
      return `${cardMiniHtml(q.currentCard)}<span class="sg-gc-arrow">➜</span><button class="ghost-button" data-act="decline">保持判定</button>`;
    }
    if (q.kind === 'fanjianSuit') {
      return ['♠', '♥', '♣', '♦'].map((s) => `<button class="sg-opt-chip" data-suit="${s}">${s}</button>`).join('');
    }
    return '';
  }

  // ----- play 模式确认逻辑 -----

  function playContext() {
    const q = pending.question;
    const me = state.players[0];
    if (sel.skill) {
      const def = (q.skills || []).find((s) => s.skill === sel.skill);
      const info = q.skillInfo?.[sel.skill] || {};
      return { q, me, def, info };
    }
    const first = sel.cards.length ? state.cardMap.get(sel.cards[0]) : null;
    const hint = first ? q.hints.find((h) => h.cardId === first.id) : null;
    return { q, me, def: null, info: null, first, hint };
  }

  function canConfirmPlay() {
    if (!pending || pending.question.kind !== 'play') return false;
    const { q, def, info, first, hint, me } = playContext();
    if (sel.skill) {
      if (!def) return false;
      if (def.mode === 'official') return true;
      if (def.mode === 'convert') {
        if (!sel.cards.length || !sel.targets.length) return false;
        const need = info || {};
        return sel.targets.length >= (need.min || 1) && sel.targets.length <= (need.max || 1);
      }
      if (sel.skill === 'zhiheng') return sel.cards.length >= 1;
      if (sel.skill === 'kurou') return true;
      if (sel.skill === 'rende') return sel.cards.length >= 1 && sel.targets.length === 1;
      if (sel.skill === 'qingnang') return sel.cards.length === 1 && sel.targets.length === 1;
      if (sel.skill === 'jieyin') return sel.cards.length === 2 && sel.targets.length === 1;
      if (sel.skill === 'zhangba') return sel.cards.length === 2 && sel.targets.length === 1;
      if (sel.skill === 'fanjian') return sel.targets.length === 1;
      if (sel.skill === 'lijian') return sel.cards.length === 1 && sel.targets.length === 2;
      // 通用兜底：按 skillInfo 的卡数/目标数判定（重铸/排异/急袭/驱虎/乱武/蛊惑等不再被白名单卡死）
      {
        const needCards = info.cards === 'any' ? 1 : (typeof info.cards === 'number' ? info.cards : 0);
        if (sel.cards.length < needCards) return false;
        const tMin = info.min || 0, tMax = info.max || 0;
        if (tMax > 0) {
          return sel.targets.length >= tMin && sel.targets.length <= tMax
            && sel.targets.every((t) => (info.targets || []).includes(t));
        }
        return true;
      }
    }
    // 丈八蛇矛双牌当杀：2 张手牌 + 杀射程内 1 目标（牌本身是否可单出不重要）
    if (sel.cards.length === 2 && me.equips.weapon?.sub === 'zhangba') {
      return sel.targets.length === 1 && sel.allowedTargets.includes(sel.targets[0]);
    }
    if (sel.cards.length === 2) return false; // 非丈八不能双选
    if (!first || !hint || !hint.ok) return false;
    const needMax = hint.max || 0;
    const needMin = hint.min || 0;
    if (needMax === 0) return sel.cards.length >= 1 && sel.targets.length === 0;
    if (hint.victims) {
      // 借刀：目标 = [持械者]（对方交出武器）或 [持械者, 受害者]（出杀）
      if (!sel.targets.length || !hint.targets.includes(sel.targets[0])) return false;
      if (sel.targets.length === 1) return true;
      if (sel.targets.length === 2) return (hint.victims[sel.targets[0]] || []).includes(sel.targets[1]);
      return false;
    }
    return sel.targets.length >= needMin && sel.targets.length <= needMax
      && sel.targets.every((t) => hint.targets.includes(t));
  }

  // ----- 事件处理 -----

  function onClickSeat(e) {
    const seatEl = e.target.closest('.sg-seat');
    if (!seatEl || !pending) return;
    const seat = Number(seatEl.dataset.seat);
    const q = pending.question;
    if (q.kind === 'play' && sel.needTargets) {
      if (!sel.allowedTargets.includes(seat)) {
        refs.guidance.textContent = '该武将不是这张牌的合法目标。';
        refs.guidance.classList.add('sg-guidance-alert');
        refs.guidance.classList.remove('sg-guidance-shake');
        void refs.guidance.offsetWidth;
        refs.guidance.classList.add('sg-guidance-shake');
        return;
      }
      if (sel.currentHint?.victims) {
        // 借刀两段目标
        if(sel.targets[0]===seat){sel.targets=[];sel.allowedTargets=sel.currentHint.targets.slice();}
        else if(!sel.targets.length){sel.targets=[seat];sel.allowedTargets=[seat,...(sel.currentHint.victims[seat]||[])];}
        else if(sel.targets[1]===seat)sel.targets=[sel.targets[0]];
        else sel.targets=[sel.targets[0],seat];
      } else {
        const max = sel.currentHint?.max || 1;
        if (sel.targets.includes(seat)) sel.targets = sel.targets.filter((t) => t !== seat);
        else if (sel.targets.length < max) sel.targets.push(seat);
        // 多目标先完整预览，再由出牌按钮确认。
      }
      scheduleRender();
      return;
    }
    if (q.kind === 'target') {
      if (q.candidates.includes(seat)) answerHuman(seat);
      return;
    }
    if (q.kind === 'targets') {
      if (!q.candidates.includes(seat)) return;
      if (sel.targets.includes(seat)) sel.targets = sel.targets.filter((t) => t !== seat);
      else if (sel.targets.length < (q.max || 1)) sel.targets.push(seat);
      // 保留选择，允许取消或更换目标后再确认。
      scheduleRender();
    }
  }

  function onClickHand(e) {
    const el = e.target.closest('.sg-handcard');
    if (!el || !pending) return;
    const cardId = el.dataset.card;
    const q = pending.question;
    const card = state.cardMap.get(cardId);
    if (q.kind === 'guicai') {
      if(!q.hand.some(c=>c.id===cardId))return;
      answerHuman({ cardId });
      return;
    }
    if(q.kind==='wuxie'||(q.kind==='respond'&&!sel.respondOpt?.special)){
      const opt=(q.options||[]).find(o=>!o.special&&o.cardIds?.length===1&&o.cardIds[0]===cardId);
      if(opt)answerHuman({cardIds:opt.cardIds.slice(),as:opt.as,via:opt.via});
      return;
    }
    if (q.kind === 'respond' && sel.respondOpt?.special === 'zhangba') {
      if (sel.cards.includes(cardId)) sel.cards = sel.cards.filter((c) => c !== cardId);
      else if (sel.cards.length < 2) sel.cards.push(cardId);
      scheduleRender();
      return;
    }
    if (q.kind === 'cards') {
      if (q.from === 'fanjian') {
        answerHuman([cardId]);
        return;
      }
      const max = q.count ?? 1;
      if (sel.cards.includes(cardId)) sel.cards = sel.cards.filter((c) => c !== cardId);
      else if (sel.cards.length < max) sel.cards.push(cardId);
      scheduleRender();
      return;
    }
    if (q.kind !== 'play') return;
    // play 模式
    if (sel.skill) {
      if (sel.skill === 'zhangba') {
        // 丈八蛇矛：任意 2 张手牌
        if (sel.cards.includes(cardId)) sel.cards = sel.cards.filter((c) => c !== cardId);
        else if (sel.cards.length < 2) sel.cards.push(cardId);
        scheduleRender();
        return;
      }
      const { def } = playContext();
      if (def?.mode === 'convert' && def.filter && !def.filter(card)) return;
      const info = q.skillInfo?.[sel.skill] || {};
      if (info.cards === 0) return; // 该技能不需要选牌（如反间）
      const maxCards = info.cards === 2 ? 2 : (info.cards === 'any' ? 99 : info.cards || 1);
      if (sel.cards.includes(cardId)) sel.cards = sel.cards.filter((c) => c !== cardId);
      else if (sel.cards.length < maxCards) sel.cards.push(cardId);
      scheduleRender();
      return;
    }
    const hint = q.hints.find((h) => h.cardId === cardId);
    if (!hint) return;
    const me = state.players[0];
    const zb = me.equips.weapon?.sub === 'zhangba' && me.hand.length >= 2;
    if (zb) {
      // 丈八蛇矛：可双选任意手牌当杀；点已选=取消该张
      if (sel.cards.includes(cardId)) {
        sel.cards = sel.cards.filter((c) => c !== cardId);
      } else if (sel.cards.length < 2) {
        sel.cards.push(cardId);
      }
      if (sel.cards.length === 2) {
        // 双牌齐 → 目标切换为杀射程（武器范围 3），出牌按钮转为可用
        const range = me.equips.weapon?.range || 3;
        sel.needTargets = true;
        sel.allowedTargets = state.players
          .filter((t) => t.alive && t.seat !== me.seat && distanceTo(state, me.seat, t.seat) <= range)
          .map((t) => t.seat);
      } else {
        sel.targets = [];
        sel.needTargets = hint.ok && (hint.max || 0) > 0;
        sel.allowedTargets = hint.targets.slice();
      }
      scheduleRender();
      return;
    }
    if (sel.cards[0] === cardId) {
      sel.cards = []; sel.targets = []; sel.needTargets = false;
    } else {
      sel.cards = [cardId];
      sel.targets = [];
      sel.currentHint = hint;
      sel.needTargets = hint.ok && (hint.max || 0) > 0;
      sel.allowedTargets = hint.targets.slice();
    }
    scheduleRender();
  }

  function confirmPlay() {
    const { q, def, info, me } = playContext();
    if (!canConfirmPlay()) return;
    if (sel.skill === 'zhangba') {
      // 引擎 validatePlayAnswer 的丈八双牌路径：type card + 2 张牌 + 1 目标
      answerHuman({ type: 'card', cardIds: sel.cards.slice(0, 2), targets: sel.targets.slice(0, 1) });
      return;
    }
    if (sel.skill) {
      if (def.mode === 'convert') {
        answerHuman({ type: 'skill', skill: sel.skill, cardIds: sel.cards.slice(), targets: sel.targets.slice() });
      } else {
        answerHuman({ type: 'skill', skill: sel.skill, cardIds: sel.cards.slice(), targets: sel.targets.slice() });
      }
      return;
    }
    const first = state.cardMap.get(sel.cards[0]);
    if (sel.cards.length === 2 && me.equips.weapon?.sub === 'zhangba') {
      // 引擎丈八双牌路径：type card + 2 张 + 1 目标（引擎内部按杀结算）
      answerHuman({ type: 'card', cardIds: sel.cards.slice(0, 2), targets: sel.targets.slice(0, 1) });
      return;
    }
    const as = sel.skill ? (q.skillInfo?.[sel.skill]?.as || null) : null;
    answerHuman({ type: 'card', cardIds: sel.cards.slice(), as, targets: sel.targets.slice() });
  }

  function onClickSkill(e) {
    const btn = e.target.closest('[data-skill]');
    if (!btn || !pending) return;
    const skill = btn.dataset.skill;
    if (sel.skill === skill) resetSel();
    else if (skill === 'zhangba') {
      // 丈八蛇矛：选 2 张手牌当杀，目标=攻击范围（武器范围 3）内存活角色
      sel.skill = 'zhangba';
      sel.cards = [];
      sel.targets = [];
      sel.needTargets = true;
      {
        const me = state.players[0];
        const range = me.equips.weapon?.range || 3;
        sel.allowedTargets = state.players
          .filter((t) => t.alive && t.seat !== me.seat && distanceTo(state, me.seat, t.seat) <= range)
          .map((t) => t.seat);
      }
      sel.currentHint = { targets: sel.allowedTargets, min: 1, max: 1 };
    } else {
      sel.skill = skill;
      sel.cards = [];
      sel.targets = [];
      const info = pending.question.skillInfo?.[skill] || {};
      // 技能需要选目标 → 进入目标选择模式（否则点座位无响应）
      if ((info.max || 0) > 0) {
        sel.needTargets = true;
        sel.allowedTargets = (info.targets || []).slice();
        sel.currentHint = { targets: info.targets, min: info.min, max: info.max };
      } else {
        sel.needTargets = false;
        sel.allowedTargets = [];
        sel.currentHint = null;
      }
    }
    scheduleRender();
  }

  function onClickAction(e) {
    const aiLevelButton = e.target.closest('[data-ai-level]');
    if (aiLevelButton) {
      sel.aiLevel = Number(aiLevelButton.dataset.aiLevel);
      localStorage.setItem('sanguosha:ai-level', String(sel.aiLevel));
      if (pending?.question.kind === 'setup') renderSetupOverlay(pending.question);
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act) e.preventDefault();
    const q = pending?.question;
    if (!q && !['restart', 'audio-toggle', 'copy-log', 'hand-sort', 'log-filter', 'spectate-fast', 'spectate-skip'].includes(act)) return;
    switch (act) {
      case 'restart': startGame(); return;
      case 'setup-start': answerHuman({ identity: sel.setupIdentity || 'random' }); return;
      case 'redeal': answerHuman({ redeal: true }); return;
      case 'confirm': confirmPlay(); return;
      case 'cancel': resetSel(); scheduleRender(); return;
      case 'end': if(sel.cards.length||sel.targets.length||sel.skill){endConfirmation=true;scheduleRender();}else answerHuman({type:'end'});return;
      case 'end-confirm': answerHuman({type:'end'});return;
      case 'end-cancel': endConfirmation=false;scheduleRender();return;
      case 'decline': answerHuman(null); return;
      case 'recast': {
        if (sel.cards.length === 1) {
          answerHuman({ type: 'skill', skill: 'chongzhu', cardIds: [sel.cards[0]], targets: [] });
        }
        return;
      }
      case 'audio-toggle': {
        if (audioOn && audio.blocked) {
          audio.unlock();
          if (!audio.ready) audio.probe().then(renderAudioButton);
        } else {
          audioOn = !audioOn;
          audio.setMuted(!audioOn);
          if (audioOn) {
            audio.unlock(); playCue('click');
            if (!audio.ready && !audio.probing) audio.probe().then(renderAudioButton);
          }
          try { localStorage.setItem('sanguosha:audio', audioOn ? '1' : '0'); } catch {}
        }
        renderAudioButton();
        return;
      }
      case 'copy-log': {
        const header = `三国杀复盘 · seed ${state.seed ?? 'random'} · ${state.players.length} 人`;
        const text = [header, ...logLines.map((l) => l.text)].join('\n');
        navigator.clipboard?.writeText(text).then(() => {
          logLines.push({ text: '完整战报已复制到剪贴板', kind: 'info' });
          scheduleRender();
        }).catch(() => {});
        return;
      }
      case 'log-filter':
        scheduleRender();
        return;
      case 'hand-sort': {
        handSortMode = !handSortMode;
        try { localStorage.setItem('sanguosha:handSort', handSortMode ? '1' : '0'); } catch {}
        if (refs.handSortBtn) refs.handSortBtn.classList.toggle('sg-active', handSortMode);
        scheduleRender();
        return;
      }
      case 'spectate-fast': {
        spectateChoice = 'fast';
        pace = 0.55;
        refs.pace.value = '0.55';
        try { localStorage.setItem('sanguosha:pace', '0.55'); } catch {}
        scheduleRender();
        return;
      }
      case 'spectate-skip': {
        spectateBoost = true;
        audio.stopAll();
        scheduleRender();
        return;
      }
      case 'cancel-zb': sel.respondOpt = null; sel.cards = []; scheduleRender(); return;
      case 'confirm-zb': answerHuman({ special: 'zhangba', cardIds: sel.cards.slice(), via: '丈八蛇矛', as: '杀' }); return;
      case 'confirm-targets':
        answerHuman(q.kind === 'target' ? sel.targets[0] : sel.targets.slice());
        return;
      case 'cancel-targets':
        if (q.kind === 'targets') answerHuman([]);
        else { sel.targets = []; scheduleRender(); }
        return;
      case 'confirm-cards': answerHuman(sel.cards.slice()); return;
      default: return;
    }
  }

  function onClickOpt(e) {
    const btn = e.target.closest('[data-opt]');
    if (!btn || !pending) return;
    const q = pending.question;
    const opt = q.options[Number(btn.dataset.opt)];
    if (!opt) return;
    if (opt.special === 'zhangba') {
      sel.respondOpt = opt;
      sel.cards = [];
      scheduleRender();
      return;
    }
    if (opt.special) {
      answerHuman({ special: opt.special, cardIds: [] });
      return;
    }
    answerHuman({ cardIds: opt.cardIds.slice(), as: opt.as, via: opt.via });
  }

  function onClickMisc(e) {
    const choiceBtn = e.target.closest('[data-choice]');
    if (choiceBtn) { answerHuman(choiceBtn.dataset.choice); return; }
    const suitBtn = e.target.closest('[data-suit]');
    if (suitBtn) { answerHuman(suitBtn.dataset.suit); return; }
    const genBtn = e.target.closest('[data-general]');
    if (genBtn) { answerHuman({ general: genBtn.dataset.general }); return; }
    const setupBtn = e.target.closest('[data-setup]');
    if (setupBtn) {
      sel.setupIdentity = setupBtn.dataset.setup;
      scheduleRender();
      return;
    }
    // 人数模式切换（开局设置浮层）：中止当前引擎，按新模式重开
    const modeBtn = e.target.closest('[data-mode]');
    if (modeBtn) {
      const m = Number(modeBtn.dataset.mode);
      if (m !== gameMode && (m === 5 || m === 8)) startGame(m);
      return;
    }
    // 五谷丰登亮牌点选
    const wgBtn = e.target.closest('[data-wugu]');
    if (wgBtn && pending?.question?.tag === 'wugu-pick') { answerHuman(wgBtn.dataset.wugu); return; }
    // 反间抽牌（覆盖层里的牌背）
    const fjBtn = e.target.closest('.sg-fj-back[data-card]');
    if (fjBtn) { answerHuman([fjBtn.dataset.card]); return; }
  }

  // ----- 特殊题型覆盖层 -----

  function renderGeneralOverlay(q) {
    const me = state.players[0];
    refs.overlay.innerHTML = `
      <div class="sg-over sg-choose">
        <div class="sg-over-title">选择武将</div>
        <div class="sg-setup-me">你的身份：<span class="sg-seal sg-seal-${me.identity}">${me.identity ? IDENTITY_LABEL[me.identity] : '?'}</span></div>
        <div class="sg-gen-list">
          ${q.options.map((id) => {
            const g = findGeneral(id);
            const skills = g.skills.map((s) => `<b>${esc(SKILL_INFO[s]?.name || s)}</b>：${esc(SKILL_INFO[s]?.desc || '')}`).join('<br>');
            return `<button class="sg-gen-card" data-general="${esc(g.id)}" style="--faction-ring: var(--sg-${g.faction});">
              <span class="sg-gen-portrait">${generalArtHtml(g.id)}</span>
              <span class="sg-gen-info">
                <span class="sg-gen-name">${esc(g.name)}</span>
                <span class="sg-gen-meta">${esc(g.faction)} · ${'❤️'.repeat(g.hp)}</span>
                <span class="sg-gen-skills">${skills}</span>
              </span>
            </button>`;
          }).join('')}
        </div>
        <button class="ghost-button" data-act="redeal">换一批武将（不限次数）</button>
      </div>`;
    refs.overlay.classList.add('sg-show');
    refs.overlay.dataset.keep = '1';
  }

  function renderGuanxingOverlay(q) {
    const topCards = sel.guanxingTop || [];
    const rest = q.cards.filter((c) => !topCards.includes(c.id));
    refs.overlay.innerHTML = `
      <div class="sg-over sg-guanxing">
        <div class="sg-over-title">观星：点牌加入牌堆顶（先点在上）</div>
        <div class="sg-gx-top">
          ${topCards.map((id, i) => {
            const c = state.cardMap.get(id);
            return `<span class="sg-gx-card">${i + 1}. ${cardMiniHtml(c)}</span>
              <button class="ghost-button sg-gx-btn" data-gx-up="${i}" ${i === 0 ? 'disabled' : ''}>↑</button>
              <button class="ghost-button sg-gx-btn" data-gx-remove="${i}">✕</button>`;
          }).join('') || '<span class="sg-muted">（未选择）</span>'}
        </div>
        <div class="sg-gx-rest">
          ${rest.map((c) => `<button class="sg-gx-pick" data-gx-add="${c.id}">${cardMiniHtml(c)}</button>`).join('')}
        </div>
        <button class="sg-primary-btn" data-act="gx-confirm">确定</button>
      </div>`;
    refs.overlay.classList.add('sg-show');
    refs.overlay.dataset.keep = '1';
  }

  // guanxing 内部交互
  const onClickGuanxing = (e) => {
    if (!pending || pending.question.kind !== 'guanxing') return;
    const add = e.target.closest('[data-gx-add]')?.dataset.gxAdd;
    const up = e.target.closest('[data-gx-up]')?.dataset.gxUp;
    const rm = e.target.closest('[data-gx-remove]')?.dataset.gxRemove;
    const confirm = e.target.closest('[data-act="gx-confirm"]');
    sel.guanxingTop = sel.guanxingTop || [];
    if (add) {
      if (!sel.guanxingTop.includes(add)) sel.guanxingTop.push(add);
      scheduleRender();
    } else if (up != null) {
      const i = Number(up);
      [sel.guanxingTop[i - 1], sel.guanxingTop[i]] = [sel.guanxingTop[i], sel.guanxingTop[i - 1]];
      scheduleRender();
    } else if (rm != null) {
      sel.guanxingTop.splice(Number(rm), 1);
      scheduleRender();
    } else if (confirm) {
      const top = sel.guanxingTop.slice();
      const bottom = pending.question.cards.map((c) => c.id).filter((id) => !top.includes(id));
      answerHuman({ top, bottom });
    }
  };
  root.addEventListener('click', onClickGuanxing);

  // ----- 开局 -----

  // ----- 动效系统：指向箭头 + 动作气泡 + 判定翻面 -----

  const ACTION_COLORS = {
    sha: '#ff5c5c', juedou: '#ff7a45', jiedao: '#ff9c2a', huogong: '#ff6a3d',
    nanman: '#c0392b', wanjian: '#c0392b', taoyuan: '#ff8fb3', jiu: '#f2b05e',
    wuxie: '#7a6bff', chai: '#c9a76a', shunshou: '#c9a76a', tiesuo: '#9aa7b8',
    lebusishu: '#d98a3f', bingliang: '#b8a15e', shandian: '#f5c542', wuzhong: '#8fa8ff',
    jijiang: '#d98a3f', hujia: '#6fa2e0',
    tao: '#3fe0bd', heal: '#3fe0bd', damage: '#ff5c5c', dodge: '#3fe0bd', dying: '#ff5c5c',
    judge: '#f5c542', skill: '#b79bff', reveal: '#ffcf70'
  };

  function seatCenter(seat) {
    const slot = seatSlotOf(seat);
    if (!slot) return null;
    const r = slot.getBoundingClientRect();
    const tableR = slot.closest('.sg-table')?.getBoundingClientRect() || r;
    return { x: r.left + r.width / 2 - tableR.left, y: r.top + r.height / 2 - tableR.top };
  }

  // 座位顶缘中心（桌面坐标系）：气泡/判定牌的锚点
  function seatTopCenter(seat) {
    const slot = seatSlotOf(seat);
    if (!slot) return null;
    const r = slot.getBoundingClientRect();
    const tableR = slot.closest('.sg-table')?.getBoundingClientRect() || r;
    return { x: r.left + r.width / 2 - tableR.left, y: r.top - tableR.top };
  }

  // 动效挂点：每个动作一个 .sg-fx-group，下一个动作开始时整体清掉，
  // 避免上一步的箭头/气泡（原来固定存活 1600ms）和下一步的特效同屏叠加。
  let fxGroup = null;
  let fxGroupTimer = 0;
  let fxLife = 1200;

  function beginFxGroup(life) {
    const table = root.querySelector('.sg-table');
    if (!table) return null;
    if (fxGroup) fxGroup.remove();
    window.clearTimeout(fxGroupTimer);
    const group = document.createElement('div');
    group.className = 'sg-fx-group';
    table.appendChild(group);
    fxGroup = group;
    fxLife = life;
    fxGroupTimer = window.setTimeout(() => {
      if (fxGroup === group) fxGroup = null;
      group.remove();
    }, life);
    return group;
  }

  function fxLayer(seat) {
    return fxGroup || seatSlotOf(seat)?.closest('.sg-table') || null;
  }

  function actionBubble(seat, text, color, extraClass = '') {
    const table = fxLayer(seat);
    const pos = seatTopCenter(seat);
    if (!table || !pos) return;
    const el = document.createElement('div');
    el.className = `sg-fx-bubble ${extraClass}`;
    el.style.color = color;
    el.textContent = text;
    el.style.left = pos.x + 'px';
    el.style.top = (pos.y - 4) + 'px';
    layer.appendChild(el);
    later(() => { el.classList.add('sg-fx-out'); }, Math.max(200, fxLife - 450));
  }

  function actionArrow(fromSeat, toSeat, color, cardName) {
    const from = seatCenter(fromSeat);
    const to = toSeat != null ? seatCenter(toSeat) : null;
    if (!from || !to) return;
    const table = fxLayer(fromSeat);
    if (!table) return;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const angle = Math.atan2(dy, dx) * 180 / Math.PI;
    const el = document.createElement('div');
    el.className = 'sg-fx-arrow';
    el.style.width = dist + 'px';
    el.style.left = from.x + 'px';
    el.style.top = from.y + 'px';
    el.style.setProperty('--fx-angle', angle + 'deg');
    el.style.background = color;
    table.appendChild(el);
    if (cardName) {
      const chip = document.createElement('span');
      chip.className = 'sg-fx-card-chip';
      chip.textContent = cardName;
      chip.style.background = color;
      chip.style.left = (from.x + to.x) / 2 + 'px';
      chip.style.top = (from.y + to.y) / 2 + 'px';
      table.appendChild(chip);
      later(() => { chip.classList.add('sg-fx-out'); }, Math.max(200, fxLife - 450));
    }
    later(() => { el.classList.add('sg-fx-out'); }, Math.max(200, fxLife - 450));
  }

  function actionHpPulse(seat, delta) {
    const slot = seatSlotOf(seat);
    if (!slot) return;
    slot.classList.remove('sg-fx-hp-dmg', 'sg-fx-hp-heal');
    void slot.offsetWidth; // 强制重排触发动画
    slot.classList.add(delta < 0 ? 'sg-fx-hp-dmg' : 'sg-fx-hp-heal');
    later(() => { slot.classList.remove('sg-fx-hp-dmg', 'sg-fx-hp-heal'); }, 800);
  }

  // 座位附加一个临时动效 class（红闪/绿闪/濒死脉冲等）
  function seatFx(seat, cls, ms = 800) {
    const slot = seatSlotOf(seat);
    if (!slot) return;
    slot.classList.remove(cls);
    void slot.offsetWidth;
    slot.classList.add(cls);
    later(() => { slot.classList.remove(cls); }, ms);
  }

  let stageSeq=0;
  // 五谷丰登亮牌面板状态：{cards, picked:{cardId: 选者名}}
  let wuguPanel = null;
  function showStage(action) {
    const src=action.sourceSeat!=null?state.players[action.sourceSeat]:null;
    const sourceName=src?playerName(src):'牌堆';
    const targets=(action.targetSeats||[action.targetSeat]).filter(seat=>seat!=null).map(seat=>playerName(state.players[seat]));
    const verb=action.type==='judge'?'判定':action.type==='show'?'展示':action.response?'响应':'出牌';
    const title=`${sourceName} · ${verb}【${action.cardName||''}】${targets.length?' → '+targets.join('、'):''}`;
    const cards=action.cards?.length?action.cards:[{name:action.cardName,sub:action.cardSub,type:'basic',suit:'',rank:'',virtual:true}];
    refs.stage.querySelector('.sg-stage-empty')?.remove();
    refs.stage.querySelectorAll('.sg-stage-current').forEach(el=>el.classList.remove('sg-stage-current'));
    const group=action.presentationId;
    if(group)refs.stage.querySelectorAll('.sg-stage-card').forEach(el=>{if(el.dataset.group===group)el.remove();});
    // 飞牌起点：来源座位中心相对中央展示区的偏移
    let flyX = 0;
    let flyY = -18;
    const fromPos = action.sourceSeat != null ? seatCenter(action.sourceSeat) : null;
    const stageRect = refs.stage.getBoundingClientRect();
    const tableRect = root.querySelector('.sg-table')?.getBoundingClientRect();
    if (fromPos && stageRect.width && tableRect) {
      flyX = Math.round(fromPos.x - (stageRect.left - tableRect.left + stageRect.width / 2));
      flyY = Math.round(fromPos.y - (stageRect.top - tableRect.top + stageRect.height / 2));
    }
    for(const card of cards){
      const el=document.createElement('figure');el.className='sg-stage-card sg-stage-current';el.dataset.event=String(++stageSeq);if(group)el.dataset.group=group;
      el.style.setProperty('--fly-x', `${flyX}px`);
      el.style.setProperty('--fly-y', `${flyY}px`);
      el.setAttribute('aria-label',`${title} ${cardLabel(card)}`);
      el.innerHTML=`<span class="sg-cardface ${cardFaceClass(card)}">${cardFaceInner(card)}</span><figcaption>${esc(sourceName)} · ${verb}</figcaption>`;
      if(action.type==='judge')el.classList.add(action.ok===true?'sg-stage-ok':action.ok===false?'sg-stage-no':'sg-stage-judging');
      refs.stage.appendChild(el);
    }
    while(refs.stage.children.length>4)refs.stage.firstElementChild.remove();
    refs.centerPlay.textContent=title+(action.type==='judge'?` · ${action.reason||''}${action.pending?'（判定中）':action.ok===true?'：生效':action.ok===false?'：未生效':''}`:'');
    refs.stage.scrollLeft=refs.stage.scrollWidth;
  }

  // 闪电移动：电弧从当前判定者跳到下家（外层飞行 + 内层摆动）
  function actionShandianMove(fromSeat, toSeat) {
    const table = fxLayer(fromSeat);
    const from = seatCenter(fromSeat);
    const to = seatCenter(toSeat);
    if (!table || !from || !to) return;
    const el = document.createElement('div');
    el.className = 'sg-fx-bolt-hop';
    el.style.left = from.x + 'px';
    el.style.top = from.y + 'px';
    el.innerHTML = '<span class="sg-fx-bolt-hop-in">⚡</span>';
    table.appendChild(el);
    requestAnimationFrame(() => {
      el.style.transform = `translate(${to.x - from.x}px, ${to.y - from.y}px)`;
    });
    setTimeout(() => { el.remove(); }, 800);
  }

  // 五谷丰登亮牌面板：中央展示区，点选 + 标记谁选了哪张
  function renderWuguPanel() {
    const table = document.querySelector('.sg-table');
    let panel = table?.querySelector('.sg-wugu-panel');
    if (!wuguPanel) { panel?.remove(); return; }
    if (!panel) {
      panel = document.createElement('div');
      panel.className = 'sg-wugu-panel';
      table.appendChild(panel);
    }
    const myPick = pending?.question?.kind === 'choice' && pending.question.tag === 'wugu-pick' ? pending.question : null;
    panel.innerHTML = wuguPanel.cards.map((c) => {
      const pickedBy = wuguPanel.picked[c.id];
      const clickable = !!(myPick && myPick.cards?.includes(c.id) && !pickedBy);
      return `<button class="sg-wugu-card ${pickedBy ? 'sg-wugu-taken' : ''} ${clickable ? 'sg-wugu-pickable' : ''}" data-wugu="${c.id}" ${clickable ? '' : 'disabled'}>
        <span class="sg-cardface ${cardFaceClass(c)}">${cardFaceInner(c)}</span>
        ${pickedBy ? `<span class="sg-wugu-who">${esc(pickedBy)}</span>` : ''}
      </button>`;
    }).join('');
  }

  // 闪电命中：雷劈落在受击者座位 + 全桌白闪
  function actionLightningStrike(seat) {
    const table = fxLayer(seat);
    const pos = seatCenter(seat);
    if (!table || !pos) return;
    const bolt = document.createElement('div');
    bolt.className = 'sg-fx-bolt';
    bolt.textContent = '⚡';
    bolt.style.left = pos.x + 'px';
    bolt.style.top = pos.y + 'px';
    table.appendChild(bolt);
    const flash = document.createElement('div');
    flash.className = 'sg-fx-flash-overlay';
    table.appendChild(flash);
    later(() => { bolt.remove(); flash.remove(); }, 950);
  }

  function handleAction(action) {
    if (destroyed || !state) return;
    audioCues.action(action);
    try {
      // 特效寿命跟着这一步的时长走：下一步开始时整体清掉，不会与下一步叠加
      const stepMs = actionDuration(action, spectateBoost ? 0.05 : pace, reducedMotion);
      beginFxGroup(Math.round(stepMs * 1.05) + 260);
      contextOnMe = null;
      const color = ACTION_COLORS[action.cardSub || action.type] || ACTION_COLORS[action.type] || '#8ba3c7';
      const target = action.targetSeat != null ? state.players[action.targetSeat] : null;
      const source = action.sourceSeat != null ? state.players[action.sourceSeat] : null;

      switch (action.type) {
        case 'use': {
          const names = { sha: '杀', shan: '闪', tao: '桃', juedou: '决斗', chai: '拆', shunshou: '顺', wuxie: '无懈',
            nanman: '南蛮', wanjian: '万箭', taoyuan: '桃园', wugu: '五谷', lebusishu: '乐', shandian: '闪电', wuzhong: '无中', jiedao: '借刀',
            huogong: '火攻', tiesuo: '铁索', bingliang: '兵粮', jiu: '酒',
            gongnu: '连弩', cixiong: '雌雄', qinggang: '青釭', qinglong: '青龙', zhangba: '丈八', guanshi: '贯石',
            fangtian: '方天', qilin: '麒麟', bagua: '八卦', zhuque: '朱雀', guding: '古锭', tengjia: '藤甲', baiyin: '白银',
            horsePlus: '+1马', horseMinus: '-1马' };
          const cardName = names[action.cardSub] || action.cardName || '';
          // 打出的牌统一飞到桌面中央（响应牌 闪/杀/无懈/桃 也会走到这里）
          showStage(action);
          const seats = Array.isArray(action.targetSeats) && action.targetSeats.length
            ? action.targetSeats
            : (action.targetSeat != null ? [action.targetSeat] : []);
          // 多目标（南蛮/万箭/桃园/铁索）：向每个目标各发一支箭 + 一张飞牌
          seats.forEach((seat, i) => {
            later(() => actionArrow(action.sourceSeat, seat, color, seats.length === 1 && cardName ? `【${cardName}】` : ''), i * 70);
          });
          if (seats.includes(0) && cardName) {
            contextOnMe = { source: source ? playerName(source) : '牌堆', card: cardName };
          }
          if (!seats.length && action.sourceSeat != null && cardName && !action.targetSeats) {
            // 无目标（装备/桃/酒/无中生有）：自己头上冒个气泡（响应牌不重复冒）
            actionBubble(action.sourceSeat, cardName, color);
          }
          if (seats.length === 1 && target && !['shan', 'tao'].includes(action.cardSub)) {
            actionBubble(action.targetSeat, `被【${cardName}】指定`, color);
          }
          break;
        }
        case 'damage': {
          if (action.targetSeat != null && state?.players[action.targetSeat]) {
            presentedHp.set(action.targetSeat, Math.max(0, state.players[action.targetSeat].hp));
            scheduleRender();
          }
          actionArrow(action.sourceSeat, action.targetSeat, '#ff5c5c');
          actionBubble(action.targetSeat, `-${action.amount}`, '#ff5c5c', 'sg-fx-bignum');
          actionHpPulse(action.targetSeat, -action.amount);
          // 1 点伤害只红闪不震屏；2 点以上或闪电才震，避免每次掉血都在抖
          const heavy = (action.amount || 1) >= 2 || action.cardSub === 'shandian';
          seatFx(action.targetSeat, heavy ? 'sg-fx-hit' : 'sg-fx-hit-soft', heavy ? 550 : 450);
          if (action.cardSub === 'shandian') actionLightningStrike(action.targetSeat); // 闪电：雷劈 + 白闪
          break;
        }
        case 'heal': {
          if (action.targetSeat != null && state?.players[action.targetSeat]) {
            presentedHp.set(action.targetSeat, state.players[action.targetSeat].hp);
            scheduleRender();
          }
          actionBubble(action.targetSeat, `+${action.amount}`, '#3fe0bd', 'sg-fx-bignum');
          actionHpPulse(action.targetSeat, action.amount);
          seatFx(action.targetSeat, 'sg-fx-heal-flash', 700);
          break;
        }
        case 'show': { showStage(action); break; }
        case 'judge': {
          showStage(action);
          break;
        }
        case 'dodge': {
          actionBubble(action.sourceSeat, '闪！', '#3fe0bd', 'sg-fx-dodge-pop');
          break;
        }
        case 'shandian-move': {
          actionShandianMove(action.sourceSeat, action.targetSeat);
          break;
        }
        case 'heal-link': {
          // 桃救命指向线：救命者 → 濒死者
          if (action.sourceSeat != null && action.sourceSeat !== action.targetSeat) {
            actionArrow(action.sourceSeat, action.targetSeat, '#3fe0bd');
          }
          actionBubble(action.targetSeat, `❤+${action.amount || 1}`, '#3fe0bd', 'sg-fx-bignum');
          break;
        }
        case 'wugu-show': {
          wuguPanel = { cards: action.cards || [], picked: {} };
          renderWuguPanel();
          break;
        }
        case 'wugu-pick': {
          if (wuguPanel && action.cardId != null) {
            wuguPanel.picked[action.cardId] = action.sourceSeat != null ? playerName(state.players[action.sourceSeat]) : '';
            renderWuguPanel();
          }
          break;
        }
        case 'wugu-end': {
          wuguPanel = null;
          renderWuguPanel();
          break;
        }
        case 'dying': {
          actionBubble(action.targetSeat, '濒死！', '#ff5c5c', 'sg-fx-bignum');
          seatFx(action.targetSeat, 'sg-fx-dying', 2600);
          break;
        }
        case 'death': {
          presentedDead.add(action.targetSeat);
          scheduleRender();
          actionBubble(action.targetSeat, `阵亡·${action.cardName || ''}`, '#ff5c5c', 'sg-fx-death');
          seatFx(action.targetSeat, 'sg-fx-death-fade', 1500);
          seatFx(action.targetSeat, 'sg-fx-death-flip', 900); // 身份牌翻转揭晓
          break;
        }
        case 'reveal': {
          actionBubble(action.sourceSeat, `亮出【${action.cardName || '身份'}】`, '#ffcf70');
          seatFx(action.sourceSeat, 'sg-fx-reveal-flash', 900);
          break;
        }
        case 'skill': {
          if (action.sourceSeat != null) {
            // 技能飘字带一句说明（取描述第一句），不再只有名字
            const info = SKILL_INFO[action.cardSub];
            const brief = info?.desc ? info.desc.split(/[。；]/)[0].slice(0, 18) : '';
            actionBubble(action.sourceSeat, `【${action.cardName || '技能'}】${brief ? ` ${brief}` : ''}`, color, 'sg-fx-skill-pop');
            seatFx(action.sourceSeat, 'sg-fx-skill-flash', 600);
          }
          break;
        }
        default:
          break;
      }
    } catch (e) { console.warn('三国杀动作展示失败',e); }
  }

  function startGame(mode) {
    if (destroyed) return;
    if (mode != null) gameMode = mode; // 五/八人局切换（重开保持当前模式）
    spectateBoost = false; spectateChoice = null; endSoundPlayed = false; wuguPanel = null; renderWuguPanel();
    audio.stopAll(); audioCues.reset();
    if (state) state.aborted = true;
    if(pending){pending.resolve(null);pending=null;}
    timeline.reset();clearAnimationTimers();presentedDead.clear();presentedHp.clear();inspectSeat=null;followLog=true;resetSel();refs.inspector.hidden=true;
    root.querySelectorAll('[class*="sg-fx-"]').forEach(el=>{if(el.closest('.sg-seat-slot'))return;el.remove();});
    refs.stage.innerHTML='<span class="sg-stage-empty">出牌 · 响应 · 判定</span>';refs.centerPlay.textContent='';
    const nextSeed = (Date.now() % 100000) + Math.floor(Math.random() * 1000);
    state = options.createInitialState ? options.createInitialState() : createState({ seed: nextSeed, playerCount: gameMode });
    state.aiLevel = sel.aiLevel;
    if (refs.logFilter) refs.logFilter.value = 'all';
    const thisGame=state;
    const scopedIo={...io,isAborted:()=>destroyed||thisGame!==state||thisGame.aborted};
    for(const key of ['log','onState','onAction','wait'])scopedIo[key]=(...args)=>thisGame===state&&!destroyed?io[key](...args):Promise.resolve(null);
    scopedIo.askHuman=question=>thisGame===state&&!destroyed?io.askHuman(question,thisGame):Promise.resolve(null);
    logLines = [];
    pending = null;
    delete refs.overlay.dataset.keep;
    refs.overlay.classList.remove('sg-show');
    refs.overlay.innerHTML = '';
    scheduleRender();
    (options.run || runGame)(thisGame, scopedIo).then(async (result) => {
      if (destroyed || thisGame!==state) return;
      await timeline.flush();
      scheduleRender();
      return result;
    }).catch((err) => {
      if (!destroyed && thisGame===state) {
        logLines.push({ text: `引擎异常：${err?.message || err}`, kind: 'warn' });
        scheduleRender();
      }
    });
  }

  const onRootClick = (e) => {
    if (destroyed) return;
    if (e.target.closest('button:not(:disabled),.sg-handcard,[role=button]') && !e.target.closest('[data-act=audio-toggle]')) playCue('click');
    if(e.target.closest('[data-log-latest]')){followLog=true;refs.log.scrollTop=refs.log.scrollHeight;refs.logLatest.hidden=true;return;}
    const inspect=e.target.closest('[data-inspect]');
    if(inspect){inspectSeat=Number(inspect.dataset.inspect);scheduleRender();return;}
    if(e.target.closest('[data-inspect-close]')||e.target===refs.inspector){inspectSeat=null;scheduleRender();return;}
    if(e.target.closest('.sg-inspector'))return;
    onClickSeat(e);
    onClickHand(e);
    onClickSkill(e);
    onClickOpt(e);
    onClickAction(e);
    onClickMisc(e);
  };
  root.addEventListener('click', onRootClick);
  const onKeyDown=e=>{
    if(e.repeat||e.target.closest('input,select,textarea'))return;
    if(e.key==='Escape'){if(inspectSeat!=null){inspectSeat=null;scheduleRender();}else if(pending?.question.kind==='play'){resetSel();scheduleRender();}return;}
    if((e.key==='Enter'||e.key===' ')&&e.target.matches('.sg-handcard,.sg-seat[role=button]')){e.preventDefault();e.target.click();}
  };
  root.addEventListener('keydown',onKeyDown);
  const onRestart = () => startGame();
  refs.restartBtn.addEventListener('click', onRestart);

  // 美术资源不再开局全量预取；武将/卡牌首次可见时由 queueArtwork 后台补图。

  startGame();

  return {
    getResultStats() {
      if (!state) return { won: false };
      const me = state.players[0];
      const winner = state.winner;
      const won = state.phase === 'gameOver' && (
        winner === 'lord' ? (me.identity === 'lord' || me.identity === 'loyal')
          : winner === 'rebel' ? me.identity === 'rebel'
            : winner === 'spy' ? me.identity === 'spy' : false);
      return {
        won,
        identity: me.identity ?? null,
        winner: winner ?? null,
        turns: state.turnCount ?? 0,
        playerCount: state.players.length,
        aiLevel: state.aiLevel ?? 2
      };
    },
    destroy() {
      destroyed = true;
      if (state) state.aborted = true;
      if (pending) {
        const { resolve } = pending;
        pending = null;
        try { resolve(null); } catch (e) { /* ignore */ }
      }
      timeline.reset();clearAnimationTimers();
      audio.destroy();
      root.removeEventListener('pointerdown', onAudioGesture, true);
      root.removeEventListener('keydown', onAudioGesture, true);
      document.removeEventListener('visibilitychange', onAudioVisibility);
      root.removeEventListener('click', onRootClick);
      root.removeEventListener('keydown',onKeyDown);
      root.removeEventListener('click', onClickGuanxing);
      refs.restartBtn.removeEventListener('click', onRestart);
      root.innerHTML = '';
    },
    resize() { /* 纯 CSS 布局 */ }
  };
}
