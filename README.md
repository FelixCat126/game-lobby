# 游戏大厅 Game Lobby

32 款免安装网页小游戏合集：贪吃蛇、三国杀、掼蛋、蜘蛛纸牌、华容道、点格棋、扫雷、数独、2048、五子棋、黑白棋、二十一点等。桌面与手机浏览器即点即玩，无需构建、无任何依赖。

**线上地址：** https://game.cider-bar.com/ （自部署）

## 部署

纯静态站点：整个项目目录（`index.html`、`src/`、`favicon.svg`、`.nojekyll`）即为发布产物，复制到任意静态文件服务器 / Nginx / 对象存储即可，无需构建。

## 本地运行

```bash
npm run dev        # 默认 5173 端口，可用 PORT=xxxx 指定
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
- `src/touchUtils.js` — 滑动 / 长按手势（移动端支持）
- `src/style.css` — 设计系统与响应式（≤980px 抽屉式导航）
- `scripts/dev-server.mjs` — 零依赖静态服务器

## 新增一款游戏

1. 新建 `src/myGame.js`，导出 `createMyGame(root)`；
2. 在 `src/main.js` 顶部 import，并加入 `games` 数组（名称、图标、分类、简介）。
