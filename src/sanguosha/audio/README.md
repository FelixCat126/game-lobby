# 三国杀官方音效

此目录已补齐 13 个预留音效槽，并增加酒的独立音效 `drink`，共 14 个 MP3、408,082 字节。运行时使用同源文件，不依赖官方 CDN 在线可用性。

素材于 2026-10-07 从三国杀官方网页客户端公开资源下载。每个文件均保留原始字节，只改本地文件名；没有合成、剪辑或以其他武将台词代替通用音效。逐文件 URL、官方原始用途、运行时用途、SHA-256、时长和解码结果记录在 [official-sources.json](official-sources.json)。

## 对应关系

| 本地文件 | 运行时用途 | 官方原文件及用途 |
| --- | --- | --- |
| `click.mp3` | 界面点击 | `buttonSound/TableSeatNormalBtn.mp3` 普通牌桌按钮 |
| `turn.mp3` | 轮到玩家行动 | `tavernChess/effectSound/SelectReady.mp3` 准备提示 |
| `slash.mp3` | 使用杀 | `spell/normal_kill.mp3` 普通杀 |
| `dodge.mp3` | 打出闪 | `spell/normal_dodge.mp3` 闪避 |
| `damage.mp3` | 普通伤害 | `effect/hurtSound.mp3` 受击 |
| `heal.mp3` | 回复体力 | `spell/armor_baiyinshizi_heal.mp3` 回复效果 |
| `trick.mp3` | 使用锦囊，包括五谷丰登 | `towerDefence/SpellCommon.mp3` 通用施法 |
| `equip.mp3` | 穿戴装备 | `spell/armor_equip.mp3` 装备防具 |
| `judge.mp3` | 亮出判定牌 | `tavernChess/effectSound/CardAppear.mp3` 卡牌出现 |
| `thunder.mp3` | 雷电伤害 | `effect/thurderHurtSound.mp3` 雷电受击 |
| `death.mp3` | 角色阵亡 | `effect/game_dead.mp3` 通用阵亡 |
| `win.mp3` | 玩家胜利 | `effect/new_fightlord_win.mp3` 胜利结算 |
| `lose.mp3` | 玩家失败 | `effect/new_fightlord_lose.mp3` 失败结算 |
| `drink.mp3` | 使用酒 | `spell/normal_liquor.mp3` 酒 |

部分声音来自官方其他模式的同类效果，表格和来源清单明确记录这种用途适配，不声称其是官方身份局对该事件的完全相同音轨。此批不含武将台词、卡牌报幕或背景音乐。

## 验证

- 全部 14 个文件为真实 MP3 音频，FFmpeg 全文件解码零错误。
- 时长 0.192–2.430 秒；采样率 44.1 或 48 kHz；全部为双声道。
- 所有解码样本为有限数，峰值和均方根均非零，无空音频或 HTML 错页。
- 本执行环境不支持听觉输入，因此未将主观试听写成已通过；已核对官方命名、原始用途及解码/响度数据。运行时浏览器播放、静音、退出与故障恢复由音效播放器测试覆盖。

MP3 是当前发布格式，`audio.js` 可保留 OGG 回退但无需重复存放两份。替换文件时同时更新来源清单和 SHA-256，确保可追溯；避免把事件含义不同的音效混用。

版权及来源见 [CREDITS.md](CREDITS.md)。
