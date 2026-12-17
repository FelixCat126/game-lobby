# 官方原画与自定义美术资源

当前默认使用游卡官方原画：113 名武将、35 类游戏牌（包含五谷丰登），并按具体名称匹配 6 匹坐骑。

- 武将：三国杀一将成名官网经典形象；马良来自三国杀 OL 官网。
- 游戏牌：三国杀国战官网；青龙偃月刀、方天画戟来自官方势备篇专题；古锭刀使用军争篇实体卡牌图的百科镜像，来源清单明确标注，非官网直链。
- 官方图片保存在 `generals/`、`cards/`，逐图来源、尺寸与原图 SHA-256 记录见 `official-sources.json`。
- 下发的是 WebP（质量 82），并按页面上的实际显示尺寸降分辨率（武将 ≤320px 宽、卡牌 ≤300px 宽）：148 张从 39.5MB 降到 3.1MB，由 `scripts/optimize-sanguosha-artwork.mjs` 从原图转出；原图不入库，需要时用 `scripts/sync-sanguosha-artwork.py` 按来源清单重新下载并转换。单个原画不得超过 48KB（`test/sanguosha-artwork.test.js` 守护）。开局后浏览器空闲时会预取全部游戏牌原画。
- `../artwork-assets.js` 为运行时映射。卡面按 240:337 竖版比例等比显示整图，牌名、花色、点数、范围由实际游戏牌渲染，避免国战版印刷规则与身份局规则混淆。
- 官方原画版权归原权利人，下载和来源记录不代表获得再发行授权。
- 官方图加载失败时，继续尝试下方自定义图片及原有自绘素材。


往下面的目录放入同名图片，游戏会自动用图片替换默认的剪纸风素材；缺失的位置自动回退默认素材。

## 人物封面 `generals/`

文件名 = 武将 id，支持 `.png` / `.jpg` / `.webp`，竖图，建议尺寸 ≥ 720×864（等比完整显示）。以下为自定义文件名参考；完整武将列表以 `generals.js` 为准：

| 文件名 | 武将 | 文件名 | 武将 |
|---|---|---|---|
| liubei | 刘备 | caocao | 曹操 |
| guanyu | 关羽 | simayi | 司马懿 |
| zhangfei | 张飞 | xiahou | 夏侯惇 |
| zhugeliang | 诸葛亮 | zhangliao | 张辽 |
| zhaoyun | 赵云 | xuchu | 许褚 |
| machao | 马超 | guojia | 郭嘉 |
| huangyueying | 黄月英 | zhenji | 甄姬 |
| sunquan | 孙权 | ganning | 甘宁 |
| lvmeng | 吕蒙 | huanggai | 黄盖 |
| zhouyu | 周瑜 | daqiao | 大乔 |
| luxun | 陆逊 | sunshangxiang | 孙尚香 |
| lvbu | 吕布 | diaochan | 貂蝉 |
| huatuo | 华佗 | jiaxu | 贾诩 |
| huangzhong | 黄忠 | weiyan | 魏延 |
| jiangwei | 姜维 | pangtong | 庞统 |
| xiahouyuan | 夏侯渊 | caoren | 曹仁 |
| sunce | 孙策 | caopi | 曹丕 |
| xushu | 徐庶 | lusu | 鲁肃 |
| yuanshao | 袁绍 | menghuo | 孟获 |
| lingtong | 凌统 | fazheng | 法正 |
| dianwei | 典韦 | | |

## 牌面整图 `cards/`

文件名 = 牌 id，支持 `.png` / `.jpg` / `.webp`，竖图，建议尺寸 ≥ 360×495。放入后牌面显示整图，
牌名叠在底部渐变遮罩上，左上角保留花色点数：

- 基本牌：`sha`（杀）`shan`（闪）`tao`（桃）
- 锦囊：`wuzhong` `chai` `shunshou` `juedou` `jiedao` `wuxie` `nanman` `wanjian` `taoyuan` `wugu`
- 延时：`lebusishu` `shandian`
- 装备：`gongnu` `cixiong` `qinggang` `qinglong` `zhangba` `guanshi` `fangtian` `qilin` `bagua` `horsePlus` `horseMinus`

## 注意

1. 请自行确保所用图片的版权合规（自绘、已授权、公有领域素材均可）。官方游卡原画受版权保护，
   是否使用由使用者自行判断与承担责任。
2. 放入/更换图片后需要重新部署才会在线上生效（部署打包会包含本目录）。
3. 图片文件不要提交二进制大图超过 1MB，建议压缩为 webp。

## 显示尺寸

手牌宽度：桌面 96px、较矮桌面窗口及平板 84px、手机 72px，高度由 240:337 原图比例计算。手牌不重叠，数量较多时横向滚动。选项、判定牌与牌背使用相同比例。武将立绘框按 574:761 设置，图片使用 contain 保持原始比例。

完整性检查：`node --test test/sanguosha-artwork.test.js`。素材缺失时运行 `python3 scripts/sync-sanguosha-artwork.py` 从已记录的官方地址恢复，校验值不匹配会中止。
