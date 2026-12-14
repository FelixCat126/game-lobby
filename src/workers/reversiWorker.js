// 黑白棋搜索 Worker：只做纯函数搜索，不碰 DOM
import { aiMove, REVERSI_DIAGNOSTICS } from '../reversiGame.js?v=93104465e6df';

self.onmessage = (event) => {
  const { board, player, level, epoch } = event.data;
  const started = performance.now();
  const move = aiMove(board, player, level);
  self.postMessage({
    epoch,
    result: move
      ? { row: move.row, col: move.col, diagnostics: { ...REVERSI_DIAGNOSTICS }, elapsedMs: performance.now() - started }
      : null
  });
};
