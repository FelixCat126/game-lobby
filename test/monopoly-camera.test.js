import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_PRESETS,
  projectPoint,
  unprojectPoint,
  solveCenter,
  fitZoomFor
} from '../src/monopoly/camera.js';

const base = {
  zoom: 0.5,
  cx: 640,
  cy: 400,
  tilt: 30,
  yaw: 0,
  perspective: 2400,
  width: 3200,
  height: 2000,
  ox: 640,
  oy: 420
};

function close(a, b, eps = 1e-6) {
  return Math.abs(a - b) < eps;
}

test('预设：俯视 / 斜角 / 正视', () => {
  assert.deepEqual(CAMERA_PRESETS.map((p) => p.key), ['top', 'iso', 'flat']);
  assert.equal(CAMERA_PRESETS[2].tilt, 0);
  assert.equal(CAMERA_PRESETS[2].yaw, 0);
});

test('正视（无倾角无偏航）退化为等比缩放 + 平移', () => {
  const flat = { ...base, tilt: 0, yaw: 0 };
  const center = projectPoint({ ...flat, bx: 1600, by: 1000 });
  assert.ok(close(center.x, flat.cx) && close(center.y, flat.cy));
  assert.ok(close(center.scale, flat.zoom));
  const corner = projectPoint({ ...flat, bx: 0, by: 0 });
  assert.ok(close(corner.x, flat.cx - 1600 * flat.zoom));
  assert.ok(close(corner.y, flat.cy - 1000 * flat.zoom));
});

test('倾斜后近端放大、远端缩小', () => {
  const near = projectPoint({ ...base, bx: 1600, by: 2000 }); // 棋盘底边离镜头近
  const far = projectPoint({ ...base, bx: 1600, by: 0 });
  assert.ok(near.scale > base.zoom, '近端应被透视放大');
  assert.ok(far.scale < base.zoom, '远端应被透视缩小');
  assert.ok(near.y > far.y, '近端在屏幕下方');
});

test('投影与反投影互逆（含斜角）', () => {
  for (const yaw of [0, -14, 12]) {
    for (const tilt of [0, 30, 36]) {
      const p = { ...base, yaw, tilt };
      for (const [bx, by] of [[0, 0], [3200, 0], [0, 2000], [3200, 2000], [1234, 777], [1600, 1000]]) {
        const s = projectPoint({ ...p, bx, by });
        const back = unprojectPoint({ ...p, sx: s.x, sy: s.y });
        assert.ok(close(back.x, bx, 1e-6) && close(back.y, by, 1e-6), `yaw=${yaw} tilt=${tilt} (${bx},${by}) → (${back.x},${back.y})`);
      }
    }
  }
});

test('solveCenter 让棋盘点落在指定视口点', () => {
  for (const yaw of [0, -14]) {
    for (const tilt of [0, 36]) {
      const p = { ...base, yaw, tilt };
      const { cx, cy } = solveCenter({ ...p, bx: 800, by: 1500, tx: 300, ty: 200 });
      const s = projectPoint({ ...p, cx, cy, bx: 800, by: 1500 });
      assert.ok(close(s.x, 300, 1e-6) && close(s.y, 200, 1e-6));
    }
  }
});

test('以视口点为锚缩放时，锚点下的棋盘位置不动', () => {
  const anchor = { x: 500, y: 320 };
  const before = unprojectPoint({ ...base, sx: anchor.x, sy: anchor.y });
  const zoom = 0.9;
  const { cx, cy } = solveCenter({ ...base, zoom, bx: before.x, by: before.y, tx: anchor.x, ty: anchor.y });
  const after = unprojectPoint({ ...base, zoom, cx, cy, sx: anchor.x, sy: anchor.y });
  assert.ok(close(after.x, before.x, 1e-6) && close(after.y, before.y, 1e-6));
});

test('fitZoomFor：棋盘越大所需缩放越小，且整块棋盘确实落在视口内', () => {
  const view = { viewWidth: 1100, viewHeight: 700 };
  const small = fitZoomFor({ width: 1600, height: 1000, tilt: 0, yaw: 0, ...view });
  const large = fitZoomFor({ width: 3200, height: 2000, tilt: 0, yaw: 0, ...view });
  assert.ok(small > large);

  for (const tilt of [0, 30, 36]) {
    for (const yaw of [0, -14]) {
      const zoom = fitZoomFor({ width: 3200, height: 2000, tilt, yaw, ...view });
      assert.ok(zoom > 0 && zoom < 1, `tilt=${tilt} yaw=${yaw} zoom=${zoom}`);
      // 该缩放下四角都在视口内
      for (const [bx, by] of [[0, 0], [3200, 0], [0, 2000], [3200, 2000]]) {
        const pt = projectPoint({ ...base, zoom, tilt, yaw, cx: 550, cy: 350, bx, by, ox: 550, oy: 294 });
        assert.ok(pt.x >= -0.5 && pt.x <= 1100.5 && pt.y >= -0.5 && pt.y <= 700.5, `tilt=${tilt} yaw=${yaw} 角(${bx},${by}) → (${pt.x.toFixed(1)},${pt.y.toFixed(1)})`);
      }
      // 再放大一点就会溢出
      const bigger = projectPoint({ ...base, zoom: zoom * 1.2, tilt, yaw, cx: 550, cy: 350, bx: 0, by: 2000, ox: 550, oy: 294 });
      const overflows = bigger.x < 0 || bigger.x > 1100 || bigger.y < 0 || bigger.y > 700
        || projectPoint({ ...base, zoom: zoom * 1.2, tilt, yaw, cx: 550, cy: 350, bx: 3200, by: 2000, ox: 550, oy: 294 }).x > 1100;
      assert.ok(overflows, `tilt=${tilt} yaw=${yaw} 放大 20% 应溢出`);
    }
  }
});

test('缩放倍率与屏幕位移成正比（无倾角）', () => {
  const flat = { ...base, tilt: 0, yaw: 0 };
  const a = projectPoint({ ...flat, bx: 1600, by: 1000 });
  const b = projectPoint({ ...flat, zoom: 1, bx: 1600, by: 1000 });
  assert.ok(close(b.scale / a.scale, 2));
});

test('透视深度不随缩放倍率变化（CSS 的 scale() 不缩放 z）', () => {
  const a = projectPoint({ ...base, bx: 0, by: 2000 });
  const b = projectPoint({ ...base, zoom: 0.25, bx: 0, by: 2000 });
  assert.ok(close(a.depth, b.depth), 'z 来自未缩放的 rotateX，与 zoom 无关');
  assert.ok(close(a.depth, 1000 * Math.sin(base.tilt * Math.PI / 180)));
  // 浏览器实测（1440×900 全屏、3200×1856 棋盘、斜角 36°/-14°、zoom 0.2895、perspective 2400）：
  // 棋盘左上角与右上角分别投影到视口 (246, 232) 与 (995, 103)。早期模型把 z 也乘了 zoom，这里会差出 40px 以上。
  const measured = { zoom: 0.2895, cx: 702, cy: 345, tilt: 36, yaw: -14, perspective: 2400, width: 3200, height: 1856, ox: 702, oy: 289.8 };
  const near = projectPoint({ ...measured, bx: 0, by: 0 });
  const far = projectPoint({ ...measured, bx: 3200, by: 0 });
  assert.ok(Math.abs(near.x - 246) <= 1.5 && Math.abs(near.y - 232) <= 1.5, `左上角 ${near.x.toFixed(1)},${near.y.toFixed(1)}`);
  assert.ok(Math.abs(far.x - 995) <= 1.5 && Math.abs(far.y - 103) <= 1.5, `右上角 ${far.x.toFixed(1)},${far.y.toFixed(1)}`);
});
