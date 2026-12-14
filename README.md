# 游戏大厅 Game Lobby

30 款免安装网页小游戏合集：大富翁 2.0（6 张真实世界/国家地图 · 股票 · 道具 · 住院坐牢）、三国杀（商用级结算演出与 AI）、掼蛋（江苏规则）、蜘蛛纸牌、华容道、扫雷、数独、杀手数独、2048、五子棋、黑白棋、二十一点等。桌面与手机浏览器即点即玩，无需构建、无任何依赖。

> 2026-12 起按「少而精」收敛：移除了 9 款零决策或规则极简的游戏（打地鼠、打砖块、乒乓球、纹章翻牌、熄灯谜阵、记忆音序、五张梭哈、蛇梯棋、9 人棒球），资源集中到有真实决策深度的游戏上。随后再移除反应挑战、猜数字和现版连连看，聚焦中大型游戏与更强的电脑对手。

**线上地址：** https://game.cider-bar.com/ （自部署）

## 部署

纯静态站点：整个项目目录（`index.html`、`src/`、`favicon.svg`、`.nojekyll`）即为发布产物，复制到任意静态文件服务器 / Nginx / 对象存储即可，无需构建。

## 本地运行

```bash
npm run dev        # 默认 5173 端口，可用 PORT=xxxx 指定（本机 5173 被占用，常用 4321）
```

打开 `http://localhost:4321` 即可（端口被占用时换一个）。

## 测试

```bash
npm test           # 各游戏引擎单元测试（贪吃蛇 / 掼蛋 / 三国杀等）
```

## 结构

- `index.html` — 单页外壳（侧栏游戏库 + 舞台）
- `src/main.js` — 游戏注册表与挂载/卸载
- `src/*Game.js` — 各游戏模块，导出 `createXxxGame(root)`，返回 `{ destroy, resize }`
- `src/monopoly/` — 大富翁 2.0 纯逻辑引擎（阶段机/股票/道具/AI/地图包），UI 在 `src/monopolyGame.js`
- `src/sanguosha/` — 三国杀引擎（异步事件管线 + AI），UI 在 `src/sanguoshaGame.js`
- `src/guandan/` — 掼蛋纯函数引擎（牌型/压牌/出牌枚举/单局/整场/AI），UI 在 `src/guandanGame.js`
- `src/touchUtils.js` — 滑动 / 长按手势（移动端支持）
- `src/shared/sfx.js` — WebAudio 合成音效（手势解锁 + 全局静音偏好）
- `src/style.css` — 设计系统与响应式（≤980px 抽屉式导航）
- `scripts/dev-server.mjs` — 零依赖静态服务器
- `scripts/build-monopoly-maps.mjs` — 大富翁地图地理数据生成（Natural Earth 公有领域数据）

## 新增一款游戏

1. 新建 `src/myGame.js`，导出 `createMyGame(root)`；
2. 在 `src/main.js` 的 `GAME_MODULES`（懒加载映射）与 `games` 数组（名称、图标、分类、简介）各加一条；
3. 有专属样式的话在 `GAME_STYLES` 里登记；
4. 跑 `npm test`——`test/lobbyRegistry.test.js` 会校验注册表、样式路径与成就清单是否一致。
