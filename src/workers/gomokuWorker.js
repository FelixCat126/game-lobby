// 五子棋搜索 Worker：只做纯函数搜索，不碰 DOM
import { chooseMove, AI_DIAGNOSTICS } from '../gomokuAi.js?v=2dfc7852ac85';

self.onmessage = (event) => {
  const { board, player, level, epoch } = event.data;
  const started = performance.now();
  const move = chooseMove(board, player, level, Math.random);
  self.postMessage({
    epoch,
    result: move
      ? { row: move.row, col: move.col, diagnostics: { ...AI_DIAGNOSTICS }, elapsedMs: performance.now() - started }
      : null
  });
};
