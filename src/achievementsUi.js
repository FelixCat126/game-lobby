/**
 * 成就墙 UI（achievementsUi.js）
 * - 侧栏底部加 🏆 按钮
 * - 弹模态层显示全部成就 + 进度条
 * - 解锁时飞入小勋章
 */

import { ACHIEVEMENT_DEFS, getProgress, isUnlocked, getUnlocked } from './achievements.js';

const STORAGE_KEY = 'lobby:achievements';

function getUnlockedMap() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

export function mountAchievementsUi(root) {
  // 侧栏底部加按钮
  const sidebar = root.querySelector('.sidebar');
  if (!sidebar) return null;
  const sidebarFoot = sidebar.querySelector('.sidebar-foot');
  if (!sidebarFoot) return null;
  if (sidebarFoot.querySelector('.achievements-trigger')) return null;

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'ghost-button achievements-trigger';
  trigger.textContent = '🏆 成就';
  trigger.setAttribute('aria-label', '查看成就');
  trigger.hidden = false;
  sidebarFoot.appendChild(trigger);

  // 监听解锁事件
  const onUnlock = (event) => {
    showToast(event.detail);
    refreshTrigger();
  };
  window.addEventListener('achievement:unlock', onUnlock);

  function refreshTrigger() {
    const { unlocked, total } = getProgress();
    trigger.textContent = `🏆 成就 (${unlocked}/${total})`;
  }
  refreshTrigger();

  // 模态层
  const modal = document.createElement('div');
  modal.className = 'ach-modal hidden';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-label', '成就墙');
  modal.innerHTML = `
    <div class="ach-modal-panel">
      <header class="ach-modal-header">
        <h2>成就墙</h2>
        <div class="ach-progress">
          <div class="ach-progress-bar"><div class="ach-progress-fill" data-role="fill"></div></div>
          <span data-role="count">0/0</span>
        </div>
        <button class="ach-close ghost-button" type="button" aria-label="关闭">×</button>
      </header>
      <div class="ach-grid" data-role="grid"></div>
    </div>
  `;
  document.body.appendChild(modal);

  const grid = modal.querySelector('[data-role="grid"]');
  const fillEl = modal.querySelector('[data-role="fill"]');
  const countEl = modal.querySelector('[data-role="count"]');

  function openModal() {
    refresh();
    modal.classList.remove('hidden');
  }

  function closeModal() {
    modal.classList.add('hidden');
  }

  function refresh() {
    const { unlocked, total, percent } = getProgress();
    const unlockedMap = getUnlockedMap();
    fillEl.style.width = `${percent}%`;
    countEl.textContent = `${unlocked}/${total}`;

    grid.innerHTML = Object.entries(ACHIEVEMENT_DEFS).map(([id, def]) => {
      const got = unlockedMap[id];
      const status = got ? 'unlocked' : 'locked';
      const time = got ? new Date(got).toLocaleDateString() : '';
      return `
        <div class="ach-card ${status}" data-id="${id}">
          <div class="ach-icon">${def.icon}</div>
          <div class="ach-name">${def.name}</div>
          <div class="ach-desc">${def.desc}</div>
          ${got ? `<div class="ach-time">${time}</div>` : '<div class="ach-time">—</div>'}
        </div>
      `;
    }).join('');
  }

  trigger.addEventListener('click', openModal);
  modal.querySelector('.ach-close').addEventListener('click', closeModal);
  modal.addEventListener('click', (event) => {
    if (event.target === modal) closeModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !modal.classList.contains('hidden')) closeModal();
  });

  function showToast(detail) {
    if (!detail) return;
    const toast = document.createElement('div');
    toast.className = 'ach-toast';
    toast.innerHTML = `
      <div class="ach-toast-icon">${detail.icon}</div>
      <div>
        <div class="ach-toast-title">成就解锁</div>
        <div class="ach-toast-name">${detail.name}</div>
      </div>
    `;
    document.body.appendChild(toast);
    window.setTimeout(() => toast.classList.add('show'), 30);
    window.setTimeout(() => toast.classList.remove('show'), 3500);
    window.setTimeout(() => toast.remove(), 4000);
  }

  // 暴露 openModal 方便后续扩展
  return { openModal, closeModal, showToast };
}
