import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { GENERALS } from '../src/sanguosha/generals.js';
import { CARD_NAMES, HORSE_NAMES } from '../src/sanguosha/cards.js';
import { OFFICIAL_ART } from '../src/sanguosha/artwork-assets.js';
const root = new URL('../', import.meta.url);
const sources = JSON.parse(readFileSync(new URL('src/sanguosha/artwork/official-sources.json', root)));

test('全部可选武将都有名称匹配的官方图片', () => {
  assert.equal(Object.keys(OFFICIAL_ART.generals).length, GENERALS.length);
  assert.equal(Object.keys(sources.generals).length, GENERALS.length);
  for (const general of GENERALS) {
    assert.equal(OFFICIAL_ART.generals[general.id]?.name, general.name, general.id);
    assert.equal(sources.generals[general.id]?.name, general.name, general.id);
  }
});

test('全部游戏牌类型和六匹坐骑都有官方图', () => {
  // 五谷丰登为后补牌：官方授权卡图待用户自行获取补入（UI 走无图文字卡兜底）
  const PENDING_ART = new Set(['wugu']);
  for (const key of Object.keys(CARD_NAMES)) {
    if (PENDING_ART.has(key)) continue;
    assert.ok(OFFICIAL_ART.cards[key], key);
  }
  for (const name of Object.values(HORSE_NAMES).flat()) {
    assert.ok(Object.values(OFFICIAL_ART.cards).some(art => art.name === name), name);
  }
});

test('官方图片真实存在，运行时映射与来源文件及图片校验值一致', () => {
  for (const [kind, entries] of Object.entries(sources)) {
    for (const [key, source] of Object.entries(entries)) {
      const art = OFFICIAL_ART[kind][key];
      assert.equal(art.path.split('?')[0], `./${source.path}`);
      const bytes = readFileSync(new URL(source.path, root));
      assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256, key);
      if (kind === 'cards' && key === 'guding') {
        assert.equal(new URL(source.url).hostname, 'p3-sdbk2-media.byteimg.com');
        assert.match(source.provenance, /实体卡牌图.*非官网直链/);
        assert.equal(new URL(source.official_reference).hostname, 'www.sanguosha.com');
      } else {
        assert.ok(new URL(source.url).hostname.endsWith('.sanguosha.com'), key);
      }
    }
  }
});
