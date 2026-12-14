/**
 * 重搜索 Worker 客户端（无构建原生 ES Module）
 *
 * - 单飞行请求：同一条游戏线程同一时刻只有一个搜索；重启/悔棋/销毁时 cancel()。
 * - epoch 防串局：旧结果（epoch 不匹配或已被 cancel）一律丢弃，绝不落到新局面上。
 * - Worker 创建失败（老浏览器/CSP/文件协议）自动进入永久同步回退，调用方拿 null 走原路径。
 */

export const SEARCH_CANCELLED = Symbol('search-cancelled');

export function createSearchClient(workerUrl, buildPayload) {
  let worker = null;
  let failed = false;
  let destroyed = false;
  let epochCounter = 0;
  let pending = null; // { epoch, resolve }

  function ensureWorker() {
    if (worker || failed) return worker;
    try {
      worker = new Worker(new URL(workerUrl, import.meta.url), { type: 'module' });
      worker.onmessage = (event) => {
        const data = event.data;
        if (!pending || data?.epoch !== pending.epoch) return; // 旧 epoch 的迟到结果：丢弃
        const { resolve } = pending;
        pending = null;
        resolve(data.result ?? null);
      };
      worker.onerror = () => {
        failed = true;
        if (pending) {
          const { resolve } = pending;
          pending = null;
          resolve(null);
        }
      };
    } catch {
      failed = true;
      worker = null;
    }
    return worker;
  }

  return {
    /** 返回 null 表示 worker 不可用/已被取消 → 调用方走同步回退 */
    request(payload) {
      if (failed || destroyed || typeof Worker === 'undefined') return Promise.resolve(null);
      const current = pending;
      const epoch = epochCounter + 1;
      epochCounter = epoch;
      return new Promise((resolve) => {
        if (current) current.resolve(SEARCH_CANCELLED); // 旧请求作废，禁止回退到新局重复执行
        pending = { epoch, resolve };
        const target = ensureWorker();
        if (!target) {
          pending = null;
          resolve(null);
          return;
        }
        target.postMessage({ ...(buildPayload ? buildPayload(payload) : payload), epoch });
      });
    },
    /** 重开/悔棋/换局：作废在途搜索，旧结果永不到达棋盘 */
    cancel() {
      if (pending) {
        const { resolve } = pending;
        pending = null;
        resolve(SEARCH_CANCELLED);
      }
      epochCounter += 1;
    },
    destroy() {
      this.cancel();
      destroyed = true;
      if (worker) {
        worker.terminate();
        worker = null;
      }
    },
    get failed() {
      return failed;
    }
  };
}
