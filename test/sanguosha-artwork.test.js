import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { GENERALS } from '../src/sanguosha/generals.js';
import { CARD_NAMES, HORSE_NAMES } from '../src/sanguosha/cards.js';
import { OFFICIAL_ART } from '../src/sanguosha/artwork-assets.js';
const root = new URL('../', import.meta.url);
// WebP 的位图宽高：VP8 有损在 0x1a 起 14 字节，VP8L 无损在 0x15 起 14 字节
const widthOf = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return bytes.toString('latin1', 12, 16) === 'VP8 ' ? view.getUint16(0x1a, true) & 0x3fff : 1 + (view.getUint32(0x15 + 1, true) & 0x3fff);
};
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
  for (const [key, name] of Object.entries(CARD_NAMES)) {
    assert.equal(OFFICIAL_ART.cards[key]?.name, name, key);
    assert.equal(sources.cards[key]?.name, name, key);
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
      // 转成 WebP 的图校验 webpSha256；体积很小的基本牌 JPG 原样下发，校验原图 sha256
      const servedHash = source.webpSha256 ?? source.sha256;
      assert.equal(art.path.split('?v=')[1], servedHash.slice(0, 12), key);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), servedHash, key);
      if (source.path.endsWith('.webp')) {
        assert.equal(bytes.toString('latin1', 8, 12), 'WEBP', `${key} 不是 WebP`);
        assert.ok(statSync(new URL(source.path, root)).size <= 48 * 1024, `${key} 的原画超过 48KB，加载会变慢`);
        assert.ok(widthOf(bytes) <= 320, `${key} 的原画宽度超过 320px，页面上最大只显示 86px`);
      }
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
