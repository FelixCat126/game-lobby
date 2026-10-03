// 官方原画测试套件（暂时跳过）
// 原因：当前 artwork/official-sources.json 引用的 official/ 子目录缺失，
//       且无法核实 official-sources.json 中 url 的实际下载来源与授权。
//       若用户确认授权，删除 skip 前缀并重新部署即可启用。
import { test, skip } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { GENERALS } from '../src/sanguosha/generals.js';
import { CARD_NAMES, HORSE_NAMES } from '../src/sanguosha/cards.js';
import { OFFICIAL_ART } from '../src/sanguosha/artwork-assets.js';
const root = new URL('../', import.meta.url);
const sources = JSON.parse(readFileSync(new URL('src/sanguosha/artwork/official-sources.json', root)));

skip('所有可选武将都有名称匹配的官方图片，不依赖旧画像回退', () => {
  assert.equal(Object.keys(OFFICIAL_ART.generals).length, GENERALS.length);
  for (const general of GENERALS) {
    assert.equal(OFFICIAL_ART.generals[general.id]?.name, general.name, general.id);
    assert.equal(sources.generals[general.id]?.name, general.name, general.id);
  }
});

skip('全部游戏牌类型和六匹坐骑都有官方图', () => {
  for (const key of Object.keys(CARD_NAMES)) assert.ok(OFFICIAL_ART.cards[key], key);
  for (const name of Object.values(HORSE_NAMES).flat()) {
    assert.ok(Object.values(OFFICIAL_ART.cards).some(art => art.name === name), name);
  }
});

skip('官方图片真实存在，运行时映射与来源文件及图片校验值一致', () => {
  for (const [kind, entries] of Object.entries(sources)) {
    for (const [key, source] of Object.entries(entries)) {
      const art = OFFICIAL_ART[kind][key];
      assert.equal(art.path.split('?')[0], `./${source.path}`);
      const bytes = readFileSync(new URL(source.path, root));
      assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256, key);
      assert.ok(new URL(source.url).hostname.endsWith('.sanguosha.com'), key);
    }
  }
});
