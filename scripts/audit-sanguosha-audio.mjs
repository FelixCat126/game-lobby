// Read-only asset audit. Requires ffprobe and ffmpeg on PATH; --remote also checks official bytes.
// Run: node scripts/audit-sanguosha-audio.mjs [--remote]
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import {basename, dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {SOUND_MANIFEST} from '../src/sanguosha/audio.js';

const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('Usage: node scripts/audit-sanguosha-audio.mjs [--remote]\nRead-only SHA/size/format/full-decode audit. --remote compares official source bytes. JSON is written to stdout.');
  process.exit(0);
}
if (args.some(arg => arg !== '--remote')) {
  console.error('Unknown option. Use --help.');
  process.exit(2);
}
const audioDir = join(dirname(fileURLToPath(import.meta.url)), '../src/sanguosha/audio');
const officialBase = 'https://web.sanguosha.com/10/pc/res/assets/runtime/voice/';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const remote = args.includes('--remote');
const report = {scope:'Sanguosha official audio assets',remote,readOnly:true,passed:0,failed:0,bytes:0,assets:[],errors:[]};

function command(program, commandArgs, binary = false) {
  const result = spawnSync(program, commandArgs, {encoding:binary ? undefined : 'utf8',maxBuffer:32*1024*1024,timeout:15000});
  if (result.error) throw new Error(`${program}: ${result.error.message}`);
  const stderr = String(result.stderr || '').trim();
  assert.equal(result.status, 0, `${program} exited ${result.status}: ${stderr}`);
  assert.equal(stderr, '', `${program} reported a decoding/format error: ${stderr}`);
  return result.stdout;
}

async function check(key, def, asset) {
  assert.ok(asset, `${key}: missing source metadata`);
  assert.equal(basename(asset.file), asset.file, `${key}: unsafe local filename`);
  assert.ok(def.files.includes(asset.file), `${key}: source filename is not in SOUND_MANIFEST`);
  assert.equal(asset.file, def.files[0], `${key}: deployed official file must be the preferred runtime file`);
  assert.equal(asset.sourceUrl, new URL(asset.originalFile, officialBase).href, `${key}: source URL does not match original filename`);
  const source = new URL(asset.sourceUrl);
  assert.ok(source.href.startsWith(officialBase), `${key}: source is outside the official voice directory`);
  assert.equal(source.username + source.password + source.search + source.hash, '', `${key}: unexpected source URL components`);
  const file = join(audioDir, asset.file), bytes = await readFile(file);
  assert.equal(bytes.length, asset.bytes, `${key}: file size changed`);
  assert.ok(bytes.length > 0, `${key}: empty file`);
  assert.equal(sha256(bytes), asset.sha256, `${key}: SHA-256 changed`);

  const meta = JSON.parse(command('ffprobe', ['-v','error','-show_format','-show_streams','-of','json',file]));
  const streams = meta.streams.filter(stream => stream.codec_type === 'audio');
  assert.equal(streams.length, 1, `${key}: expected one audio stream`);
  assert.equal(meta.streams.length, 1, `${key}: unexpected non-audio stream`);
  const stream = streams[0], duration = Number(meta.format.duration);
  assert.equal(meta.format.format_name, asset.format, `${key}: container format differs`);
  assert.equal(stream.codec_name, asset.codec, `${key}: codec differs`);
  assert.equal(Number(stream.sample_rate), asset.sampleRateHz, `${key}: sample rate differs`);
  assert.equal(stream.channels, asset.channels, `${key}: channel count differs`);
  assert.ok(Number.isFinite(duration) && duration > 0, `${key}: invalid duration`);
  assert.ok(Math.abs(duration - asset.durationSeconds) < 0.002, `${key}: duration differs`);

  // Decode every sample. Floating-point output lets us reject NaNs and silence without clipping analysis artifacts.
  const pcm = command('ffmpeg', ['-v','error','-xerror','-i',file,'-map','0:a:0','-f','f32le','-ac','1','pipe:1'], true);
  assert.ok(pcm.length > 0 && pcm.length % 4 === 0, `${key}: empty or incomplete PCM output`);
  let peak = 0, energy = 0;
  for (let i = 0; i < pcm.length; i += 4) {
    const sample = pcm.readFloatLE(i);
    assert.ok(Number.isFinite(sample), `${key}: non-finite decoded sample`);
    peak = Math.max(peak, Math.abs(sample)); energy += sample * sample;
  }
  const samples = pcm.length / 4, rms = Math.sqrt(energy / samples);
  assert.ok(peak > 0.01 && rms > 0.00001, `${key}: silent or effectively empty audio`);
  let remoteVerified;
  if (remote) {
    const response = await fetch(asset.sourceUrl, {redirect:'error',signal:AbortSignal.timeout(15000)});
    assert.ok(response.ok, `${key}: official source returned HTTP ${response.status}`);
    const sourceBytes = Buffer.from(await response.arrayBuffer());
    assert.equal(sourceBytes.length, bytes.length, `${key}: official source size differs`);
    assert.equal(sha256(sourceBytes), asset.sha256, `${key}: official source SHA-256 differs`);
    assert.ok(sourceBytes.equals(bytes), `${key}: local bytes differ from official source`);
    remoteVerified = true;
  }
  return {key,file:asset.file,bytes:bytes.length,sha256:asset.sha256,codec:stream.codec_name,durationSeconds:duration,sampleRateHz:Number(stream.sample_rate),channels:stream.channels,decodedMonoSamples:samples,peakLinear:Number(peak.toFixed(6)),rmsDbFS:Number((20*Math.log10(rms)).toFixed(2)),fullDecode:true,...(remote ? {remoteVerified} : {})};
}

try {
  const manifest = JSON.parse(await readFile(join(audioDir, 'official-sources.json'), 'utf8'));
  assert.deepEqual(Object.keys(manifest.assets).sort(), Object.keys(SOUND_MANIFEST).sort(), 'Runtime/source keys differ');
  const files = (await readdir(audioDir)).filter(file => /\.(mp3|ogg)$/i.test(file)).sort();
  assert.deepEqual(files, Object.values(manifest.assets).map(asset => asset.file).sort(), 'Untracked/missing audio files');
  // Serial local decodes keep diagnostics deterministic and limit CPU/network pressure.
  for (const [key, def] of Object.entries(SOUND_MANIFEST)) {
    try {
      const item = await check(key, def, manifest.assets[key]);
      report.assets.push(item); report.passed++; report.bytes += item.bytes;
    } catch (error) {
      report.failed++; report.errors.push({key,message:error.message});
    }
  }
} catch (error) {
  report.failed++; report.errors.push({message:error.message});
}
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.failed ? 1 : 0;
