// 中国象棋大师搜索 Worker：anytime 迭代加深，只回传上一完整深度结果
import { chooseMasterMove } from '../xiangqiSearch.js?v=32c8aefef52a';

self.onmessage = (event) => {
  const { board, options, epoch } = event.data;
  const started = performance.now();
  const move = chooseMasterMove(board, options ?? {});
  self.postMessage({
    epoch,
    result: move ? { ...move, elapsedMs: performance.now() - started } : null
  });
};
