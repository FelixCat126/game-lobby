// Offline checks for the real shipped assets; playback behavior is covered in sanguosha-audio.test.js.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {SOUND_MANIFEST} from '../src/sanguosha/audio.js';

const directory = new URL('../src/sanguosha/audio/', import.meta.url);
const sources = JSON.parse(readFileSync(new URL('official-sources.json', directory), 'utf8'));
// These source identities protect event meaning as well as byte integrity. Intentional replacements update this reviewable mapping.
const expectedSources = {
  click:'buttonSound/TableSeatNormalBtn.mp3',
  turn:'tavernChess/effectSound/SelectReady.mp3',
  slash:'spell/normal_kill.mp3',
  dodge:'spell/normal_dodge.mp3',
  damage:'effect/hurtSound.mp3',
  heal:'spell/armor_baiyinshizi_heal.mp3',
  drink:'spell/normal_liquor.mp3',
  trick:'towerDefence/SpellCommon.mp3',
  equip:'spell/armor_equip.mp3',
  judge:'tavernChess/effectSound/CardAppear.mp3',
  thunder:'effect/thurderHurtSound.mp3',
  death:'effect/game_dead.mp3',
  win:'effect/new_fightlord_win.mp3',
  lose:'effect/new_fightlord_lose.mp3'
};

test('every runtime slot has exactly one shipped, traceable official asset', () => {
  const keys = Object.keys(SOUND_MANIFEST).sort();
  assert.equal(keys.length, 14);
  assert.deepEqual(keys, Object.keys(expectedSources).sort());
  assert.deepEqual(Object.keys(sources.assets).sort(), keys);
  assert.deepEqual(readdirSync(directory).filter(file => /\.(mp3|ogg)$/i.test(file)).sort(), keys.map(key => `${key}.mp3`).sort());
  assert.equal(sources.sourceIndexUrl, 'https://web.sanguosha.com/10/pc/version.json');
  assert.match(sources.sourceIndexSha256, /^[a-f0-9]{64}$/);
});

for (const [key, definition] of Object.entries(SOUND_MANIFEST)) {
  test(`${key}: official source, preferred filename and shipped bytes match`, () => {
    const asset = sources.assets[key];
    assert.ok(asset, `Missing ${key} source metadata`);
    assert.equal(asset.file, `${key}.mp3`);
    assert.equal(definition.files[0], asset.file, 'A stale preferred file must not shadow the verified asset');
    assert.equal(asset.originalFile, expectedSources[key]);
    const url = new URL(asset.sourceUrl);
    assert.equal(url.protocol, 'https:');
    assert.equal(url.hostname, 'web.sanguosha.com');
    assert.equal(url.port + url.username + url.password + url.search + url.hash, '');
    assert.equal(url.pathname, `/10/pc/res/assets/runtime/voice/${expectedSources[key]}`);
    assert.ok(asset.sourcePurpose && asset.usageNotes && asset.sourceVersion);
    assert.match(asset.sha256, /^[a-f0-9]{64}$/);
    const bytes = readFileSync(new URL(asset.file, directory));
    assert.ok(bytes.length > 0);
    assert.equal(bytes.length, asset.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256);
    const mp3Signature = bytes.subarray(0, 3).toString() === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
    assert.ok(mp3Signature, 'Not an MP3 header/frame; reject HTML fallback responses');
    assert.equal(asset.format, 'mp3');
    assert.equal(asset.codec, 'mp3');
    assert.ok(asset.durationSeconds > 0 && asset.durationSeconds < 10);
    assert.equal(asset.validation.silent, false);
  });
}
