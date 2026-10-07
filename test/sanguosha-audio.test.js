// 音效系统：清单结构 + 缺失兜底（素材由用户授权后放入 src/sanguosha/audio/）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync } from 'node:fs';
import { SOUND_MANIFEST, createAudio, AUDIO_BASE } from '../src/sanguosha/audio.js';

test('音效清单：每个键都有文件名与中文用途说明', () => {
  for (const [key, def] of Object.entries(SOUND_MANIFEST)) {
    assert.ok(Array.isArray(def.files) && def.files.length > 0, `${key} 缺文件名`);
    assert.ok(def.files.every((f) => /\.(mp3|ogg)$/.test(f)), `${key} 文件名须为 mp3/ogg`);
    assert.ok(def.label && def.hint, `${key} 缺说明`);
  }
});

test('音效清单：关键动作键齐全', () => {
  for (const key of ['slash', 'dodge', 'damage', 'heal', 'trick', 'equip', 'judge', 'thunder', 'death', 'win', 'lose', 'click', 'turn']) {
    assert.ok(SOUND_MANIFEST[key], `缺 ${key}`);
  }
});

test('播放器：素材缺失时 play 静默不抛异常', async () => {
  const audio = createAudio({ base: './nonexistent/' });
  await audio.probe(); // 全部探测失败
  assert.equal(audio.availableKeys().length, 0, '无可用键');
  assert.ok(audio.missingKeys().length === Object.keys(SOUND_MANIFEST).length, '全部标记缺失');
  audio.play('slash'); // 不抛异常
  audio.setMuted(true);
  assert.equal(audio.muted, true);
});

test('已放置的素材文件可被探测到（本机无素材时自动跳过）', async () => {
  const dir = new URL('../src/sanguosha/audio/', import.meta.url).pathname;
  if (!existsSync(dir)) return; // 目录都没有：占位状态，跳过
  const files = readdirSync(dir).filter((f) => /\.(mp3|ogg)$/.test(f));
  if (!files.length) return; // 只有 README：跳过
  const audio = createAudio();
  await audio.probe();
  assert.ok(audio.availableKeys().length > 0, '放置了素材却一个都没探测到');
});
