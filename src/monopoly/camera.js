/**
 * 大富翁棋盘相机（camera.js）— 纯数学 + DOM 变换，不含游戏逻辑
 *
 * 立体模式下棋盘是一块「带透视的平面」：视口给 perspective，棋盘帧做
 * translate3d → scale → rotateX → rotateZ。建筑与棋子不进 3D 上下文
 * （z-index 产生的层叠上下文会把子树拍平，且大量相交平面会让浏览器做 BSP 分割），
 * 而是由本模块算出它们在屏幕上的落点与缩放，作为 2D「立牌」叠加。
 *
 * 坐标约定：
 *   棋盘坐标 (bx, by) —— 棋盘帧未变换时的像素坐标，左上角为原点
 *   视口坐标 (sx, sy) —— 视口左上角为原点
 *   state.cx/cy       —— 棋盘中心在视口中的位置
 */

export const CAMERA_PRESETS = [
  { key: 'top', label: '俯视', icon: '🧊', tilt: 30, yaw: 0 },
  { key: 'iso', label: '斜角', icon: '📐', tilt: 36, yaw: -14 },
  { key: 'flat', label: '正视', icon: '▱', tilt: 0, yaw: 0 }
];

const DEG = Math.PI / 180;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** 透视原点（视口宽高的比例），与 CSS perspective-origin 保持一致 */
export const ORIGIN_X = 0.5;
export const ORIGIN_Y = 0.42;

/**
 * 正向投影：棋盘坐标 → 视口坐标。
 *
 * 变换链与 CSS 完全一致：translate3d → scale(zoom) → rotateX(tilt) → rotateZ(yaw)，再做透视 f = d/(d − z)。
 * 关键点：CSS 的 scale() 是 scale3d(zoom, zoom, 1)，**不缩放 z**，而 z 来自 rotateX，
 * 所以透视强度取决于「未缩放」的 y：z = y·sinθ（与 zoom 无关）。早期版本把 z 也乘了 zoom，
 * 透视被严重低估——大棋盘上模型与实际渲染能差出 20%，全景永远偏下被裁、立牌落不到地块上。
 */
export function projectPoint({ bx, by, zoom, cx, cy, tilt, yaw, perspective, width, height, ox, oy }) {
  const t = tilt * DEG;
  const p = yaw * DEG;
  const dx = bx - width / 2;
  const dy = by - height / 2;
  const x1 = dx * Math.cos(p) - dy * Math.sin(p);
  const y1 = dx * Math.sin(p) + dy * Math.cos(p);
  const y2 = y1 * Math.cos(t);
  const z = y1 * Math.sin(t);
  const f = perspective / (perspective - z);
  return {
    x: ox + (cx + zoom * x1 - ox) * f,
    y: oy + (cy + zoom * y2 - oy) * f,
    scale: zoom * f,
    depth: z
  };
}

/**
 * 反向投影：视口坐标 → 棋盘坐标。
 * 记 Y' = zoom·y·cosθ、Z = y·sinθ = Y'·tanθ/zoom，则 v = (a + Y')·f、f = d/(d − Z)，
 * 解得 Y' = d·(v − a)/(d + v·tanθ/zoom)。
 */
export function unprojectPoint({ sx, sy, zoom, cx, cy, tilt, yaw, perspective, width, height, ox, oy }) {
  const t = tilt * DEG;
  const p = yaw * DEG;
  const d = perspective;
  const u = sx - ox;
  const v = sy - oy;
  const tanT = Math.tan(t) / zoom;
  const scaledY = (d * (v - (cy - oy))) / (d + v * tanT);
  const f = d / (d - scaledY * tanT);
  const x1 = (u / f - (cx - ox)) / zoom;
  const y1 = scaledY / (zoom * Math.cos(t));
  return {
    x: width / 2 + (x1 * Math.cos(p) + y1 * Math.sin(p)),
    y: height / 2 + (-x1 * Math.sin(p) + y1 * Math.cos(p))
  };
}

/** 求相机位置，使棋盘点 (bx, by) 投影到视口点 (tx, ty) */
export function solveCenter({ bx, by, tx, ty, zoom, tilt, yaw, perspective, width, height, ox, oy }) {
  const t = tilt * DEG;
  const p = yaw * DEG;
  const dx = bx - width / 2;
  const dy = by - height / 2;
  const x1 = dx * Math.cos(p) - dy * Math.sin(p);
  const y1 = dx * Math.sin(p) + dy * Math.cos(p);
  const f = perspective / (perspective - y1 * Math.sin(t));
  return {
    cx: ox + (tx - ox) / f - zoom * x1,
    cy: oy + (ty - oy) / f - zoom * y1 * Math.cos(t)
  };
}

/**
 * 让整块棋盘落在视口内所需的最大缩放。
 * 倾斜时近端被透视放大、远端缩小，解析近似不好用，直接对真实投影包围盒做二分。
 */
export function fitZoomFor({ width, height, tilt, yaw, viewWidth, viewHeight, perspective = 2400, ox = viewWidth * ORIGIN_X, oy = viewHeight * ORIGIN_Y }) {
  const points = [
    [0, 0], [width, 0], [0, height], [width, height],
    [width / 2, 0], [width / 2, height], [0, height / 2], [width, height / 2]
  ];
  const fits = (zoom) => {
    for (const [bx, by] of points) {
      const pt = projectPoint({ bx, by, zoom, cx: viewWidth / 2, cy: viewHeight / 2, tilt, yaw, perspective, width, height, ox, oy });
      if (pt.x < 0 || pt.x > viewWidth || pt.y < 0 || pt.y > viewHeight) return false;
    }
    return true;
  };
  let lo = 0.01;
  let hi = 4;
  for (let i = 0; i < 26; i += 1) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function createCamera({ viewportEl, frameEl, perspective = 2400 }) {
  const state = { preset: 0, zoom: 0.5, cx: 0, cy: 0 };
  // 透视距离可以随棋盘尺寸调整（见 setPerspective），必须与视口的 CSS perspective 保持一致
  let perspectiveDistance = perspective;
  const viewHint = { tilePx: 72, targetPx: 60 };
  const listeners = new Set();
  const box = { left: 0, top: 0, width: 1, height: 1 };
  const view = { width: 1, height: 1, ox: 0.5, oy: 0.42 };
  let animId = 0;

  const preset = () => CAMERA_PRESETS[state.preset] ?? CAMERA_PRESETS[0];

  function measure() {
    box.left = frameEl.offsetLeft;
    box.top = frameEl.offsetTop;
    box.width = frameEl.offsetWidth || 1;
    box.height = frameEl.offsetHeight || 1;
    view.width = viewportEl.clientWidth || 1;
    view.height = viewportEl.clientHeight || 1;
    view.ox = view.width * ORIGIN_X;
    view.oy = view.height * ORIGIN_Y;
  }

  function params(overrides = {}) {
    const { tilt, yaw } = preset();
    return {
      zoom: state.zoom,
      cx: state.cx,
      cy: state.cy,
      tilt,
      yaw,
      perspective: perspectiveDistance,
      width: box.width,
      height: box.height,
      ox: view.ox,
      oy: view.oy,
      ...overrides
    };
  }

  function project(bx, by) {
    return projectPoint({ bx, by, ...params() });
  }

  function unproject(sx, sy) {
    return unprojectPoint({ sx, sy, ...params() });
  }

  function fitZoom() {
    const { tilt, yaw } = preset();
    return fitZoomFor({ width: box.width, height: box.height, tilt, yaw, viewWidth: view.width, viewHeight: view.height, perspective: perspectiveDistance, ox: view.ox, oy: view.oy });
  }

  function zoomLimits() {
    const fit = fitZoom();
    return { min: fit * 0.9, max: Math.max(2.4, fit * 2.2) };
  }

  // 默认缩放按「地块在屏幕上多大」来定，而不是按整块棋盘入镜：大地图默认只显示当前玩家周围
  function defaultZoom() {
    const fit = fitZoom();
    return clamp(viewHint.targetPx / viewHint.tilePx, fit, Math.max(2.4, fit * 2.2));
  }

  /** 棋盘四角 + 边中点投影后的包围盒，用于把棋盘留在视野里 */
  function projectedBounds() {
    const w = box.width;
    const h = box.height;
    const pts = [
      [0, 0], [w, 0], [0, h], [w, h],
      [w / 2, 0], [w / 2, h], [0, h / 2], [w, h / 2]
    ].map(([bx, by]) => project(bx, by));
    return {
      left: Math.min(...pts.map((pt) => pt.x)),
      right: Math.max(...pts.map((pt) => pt.x)),
      top: Math.min(...pts.map((pt) => pt.y)),
      bottom: Math.max(...pts.map((pt) => pt.y))
    };
  }

  function clampPan() {
    const bounds = projectedBounds();
    const marginX = view.width * 0.12;
    const marginY = view.height * 0.12;
    const scaleX = state.zoom;
    const scaleY = state.zoom * Math.cos(preset().tilt * DEG);
    if (bounds.right < marginX) state.cx += (marginX - bounds.right) / scaleX;
    else if (bounds.left > view.width - marginX) state.cx -= (bounds.left - (view.width - marginX)) / scaleX;
    if (bounds.bottom < marginY) state.cy += (marginY - bounds.bottom) / scaleY;
    else if (bounds.top > view.height - marginY) state.cy -= (bounds.top - (view.height - marginY)) / scaleY;
  }

  function emit() {
    listeners.forEach((listener) => listener(state));
  }

  function apply() {
    const { tilt, yaw } = preset();
    const tx = state.cx - (box.left + box.width / 2);
    const ty = state.cy - (box.top + box.height / 2);
    frameEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${state.zoom.toFixed(4)}) rotateX(${tilt}deg) rotateZ(${yaw}deg)`;
    frameEl.style.setProperty('--cam-tilt', `${tilt}deg`);
    frameEl.style.setProperty('--cam-yaw', `${yaw}deg`);
    frameEl.style.setProperty('--cam-zoom', state.zoom.toFixed(4));
    emit();
  }

  function cancelAnimation() {
    if (animId) {
      cancelAnimationFrame(animId);
      animId = 0;
    }
  }

  function animateTo(target, ms = 260) {
    cancelAnimation();
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || ms <= 0) {
      Object.assign(state, target);
      clampPan();
      apply();
      return;
    }
    const from = { zoom: state.zoom, cx: state.cx, cy: state.cy };
    const start = performance.now();
    const step = (now) => {
      const t = clamp((now - start) / ms, 0, 1);
      const ease = 1 - (1 - t) ** 3;
      state.zoom = from.zoom * (target.zoom / from.zoom) ** ease;
      state.cx = from.cx + (target.cx - from.cx) * ease;
      state.cy = from.cy + (target.cy - from.cy) * ease;
      apply();
      if (t < 1) {
        animId = requestAnimationFrame(step);
      } else {
        animId = 0;
      }
    };
    animId = requestAnimationFrame(step);
  }

  return {
    state,
    preset,
    measure,
    apply,
    /** 透视距离（px）。CSS 的 scale() 不缩放 z，棋盘越大透视越强，所以距离要跟着棋盘对角线走 */
    setPerspective(value) {
      perspectiveDistance = Math.max(600, Number(value) || perspectiveDistance);
    },
    /** 默认缩放提示：地块在棋盘上的像素宽度，以及希望它在屏幕上有多大 */
    setViewHint(hint) {
      Object.assign(viewHint, hint);
    },
    project,
    unproject,
    fitZoom,
    zoomLimits,
    defaultZoom,
    projectedBounds,

    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** 切换预设并回到默认视野 */
    setPreset(index, { focus } = {}) {
      state.preset = ((index % CAMERA_PRESETS.length) + CAMERA_PRESETS.length) % CAMERA_PRESETS.length;
      measure();
      state.zoom = defaultZoom();
      const point = focus ?? { x: box.width / 2, y: box.height / 2 };
      const solved = solveCenter({ bx: point.x, by: point.y, tx: view.width / 2, ty: view.height / 2, ...params() });
      state.cx = solved.cx;
      state.cy = solved.cy;
      clampPan();
      apply();
    },

    /** 以视口点为锚缩放：锚点下的棋盘位置保持不动 */
    zoomAt(sx, sy, factor) {
      cancelAnimation();
      const anchor = unproject(sx, sy);
      const { min, max } = zoomLimits();
      state.zoom = clamp(state.zoom * factor, min, max);
      const solved = solveCenter({ bx: anchor.x, by: anchor.y, tx: sx, ty: sy, ...params() });
      state.cx = solved.cx;
      state.cy = solved.cy;
      clampPan();
      apply();
    },

    /** 拖拽：让按下时抓住的棋盘点跟着指针走 */
    grab(sx, sy) {
      cancelAnimation();
      const anchor = unproject(sx, sy);
      return (moveX, moveY) => {
        const solved = solveCenter({ bx: anchor.x, by: anchor.y, tx: moveX, ty: moveY, ...params() });
        state.cx = solved.cx;
        state.cy = solved.cy;
        clampPan();
        apply();
      };
    },

    panBy(dx, dy) {
      cancelAnimation();
      state.cx += dx;
      state.cy += dy;
      clampPan();
      apply();
    },

    /** 把棋盘点移到视口中心（默认）或指定视口点 */
    centerOn(bx, by, { smooth = false, target } = {}) {
      const tx = target?.x ?? view.width / 2;
      const ty = target?.y ?? view.height / 2;
      const solved = solveCenter({ bx, by, tx, ty, ...params() });
      if (smooth) {
        animateTo({ zoom: state.zoom, cx: solved.cx, cy: solved.cy });
      } else {
        cancelAnimation();
        state.cx = solved.cx;
        state.cy = solved.cy;
        clampPan();
        apply();
      }
    },

    /** 缩放到指定倍率，锚点可选 */
    zoomTo(zoom, { smooth = true, anchor } = {}) {
      measure();
      const { min, max } = zoomLimits();
      const next = clamp(zoom, min, max);
      const point = anchor ?? { x: view.width / 2, y: view.height / 2 };
      const boardPoint = unproject(point.x, point.y);
      const solved = solveCenter({ bx: boardPoint.x, by: boardPoint.y, tx: point.x, ty: point.y, ...params({ zoom: next }) });
      if (smooth) {
        animateTo({ zoom: next, cx: solved.cx, cy: solved.cy });
      } else {
        state.zoom = next;
        state.cx = solved.cx;
        state.cy = solved.cy;
        clampPan();
        apply();
      }
    },

    /** 视口四角对应的棋盘坐标（用于缩略图视野框） */
    viewportCorners() {
      return [
        unproject(0, 0),
        unproject(view.width, 0),
        unproject(view.width, view.height),
        unproject(0, view.height)
      ];
    },

    /** 重新量尺寸并保持当前棋盘中心 */
    refresh() {
      const center = unproject(view.width / 2, view.height / 2);
      measure();
      const solved = solveCenter({ bx: center.x, by: center.y, tx: view.width / 2, ty: view.height / 2, ...params() });
      state.cx = solved.cx;
      state.cy = solved.cy;
      clampPan();
      apply();
    },

    destroy() {
      cancelAnimation();
      listeners.clear();
    }
  };
}
