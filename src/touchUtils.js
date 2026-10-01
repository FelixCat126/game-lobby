/**
 * 轻量手势工具：为各游戏提供统一的滑动与长按识别。
 * 仅依赖 Pointer Events，桌面鼠标同样生效。
 */

const SWIPE_THRESHOLD = 28; // px，触发滑动所需的最短位移
const TAP_SLOP = 12; // px，位移小于该值视为点击而非滑动
const LONG_PRESS_MS = 420;

export function detectDirection(dx, dy) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_THRESHOLD) {
    return null;
  }
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx > 0 ? 'right' : 'left';
  }
  return dy > 0 ? 'down' : 'up';
}

/**
 * 在元素上监听滑动手势。
 * @param {HTMLElement} element
 * @param {(direction: 'up'|'down'|'left'|'right') => void} handler
 * @returns {() => void} 解绑函数
 */
export function onSwipe(element, handler) {
  if (!element) {
    return () => {};
  }

  let startX = 0;
  let startY = 0;
  let tracking = false;
  let fired = false;

  const onPointerDown = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    tracking = true;
    fired = false;
    startX = event.clientX;
    startY = event.clientY;
  };

  const onPointerMove = (event) => {
    if (!tracking || fired) {
      return;
    }
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    // 手指按下后未抬起时即可触发，手感更跟手
    const direction = detectDirection(dx, dy);
    if (direction && Math.max(Math.abs(dx), Math.abs(dy)) > TAP_SLOP) {
      fired = true;
      handler(direction);
    }
  };

  const onPointerUp = (event) => {
    if (!tracking) {
      return;
    }
    tracking = false;
    if (fired) {
      return;
    }
    const direction = detectDirection(event.clientX - startX, event.clientY - startY);
    if (direction) {
      handler(direction);
    }
  };

  element.addEventListener('pointerdown', onPointerDown);
  element.addEventListener('pointermove', onPointerMove);
  element.addEventListener('pointerup', onPointerUp);
  element.addEventListener('pointercancel', onPointerUp);

  return () => {
    element.removeEventListener('pointerdown', onPointerDown);
    element.removeEventListener('pointermove', onPointerMove);
    element.removeEventListener('pointerup', onPointerUp);
    element.removeEventListener('pointercancel', onPointerUp);
  };
}

/**
 * 长按手势（例如扫雷插旗）。
 * @param {HTMLElement} element 事件委托容器
 * @param {(event: PointerEvent, target: HTMLElement) => boolean} matcher 命中目标时返回 true
 * @param {(event: PointerEvent, target: HTMLElement) => void} callback 长按触发
 * @returns {() => void} 解绑函数
 */
export function onLongPress(element, matcher, callback) {
  if (!element) {
    return () => {};
  }

  let timerId = 0;
  let activeTarget = null;
  let startX = 0;
  let startY = 0;

  const clear = () => {
    if (timerId) {
      clearTimeout(timerId);
      timerId = 0;
    }
    activeTarget = null;
  };

  const onPointerDown = (event) => {
    if (event.pointerType === 'mouse' && event.button === 2) {
      return; // 鼠标右键走 contextmenu，不做长按
    }
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (!target || !matcher(event, target)) {
      return;
    }
    activeTarget = target;
    startX = event.clientX;
    startY = event.clientY;
    timerId = window.setTimeout(() => {
      if (activeTarget) {
        callback(event, activeTarget);
        activeTarget.classList.add('long-pressed');
        window.setTimeout(() => activeTarget?.classList.remove('long-pressed'), 260);
      }
      timerId = 0;
    }, LONG_PRESS_MS);
  };

  const onPointerMove = (event) => {
    if (!timerId) {
      return;
    }
    if (Math.hypot(event.clientX - startX, event.clientY - startY) > TAP_SLOP) {
      clear();
    }
  };

  element.addEventListener('pointerdown', onPointerDown);
  element.addEventListener('pointermove', onPointerMove);
  element.addEventListener('pointerup', clear);
  element.addEventListener('pointercancel', clear);
  element.addEventListener('pointerleave', clear);
  element.addEventListener('contextmenu', (event) => {
    // 长按在移动端会弹出系统菜单，统一拦截由游戏自行处理
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (target && matcher(event, target)) {
      event.preventDefault();
    }
  });

  return () => {
    clear();
    element.removeEventListener('pointerdown', onPointerDown);
    element.removeEventListener('pointermove', onPointerMove);
    element.removeEventListener('pointerup', clear);
    element.removeEventListener('pointercancel', clear);
    element.removeEventListener('pointerleave', clear);
  };
}

export function isCoarsePointer() {
  return window.matchMedia('(pointer: coarse)').matches;
}
