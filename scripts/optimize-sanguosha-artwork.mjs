// 三国杀官方原画瘦身：PNG → WebP，并重新生成运行时映射 src/sanguosha/artwork-assets.js。
//
// 官方原图合计 46MB（武将 113 张 40MB、游戏牌 35 张 5.7MB），原样以 PNG 下发是三国杀加载慢的主因之一。
// 这里统一转成 WebP，并按页面上的实际显示尺寸降分辨率（official-sources.json 记录来源与校验值）：
//   页面上原画最大只显示到 86px 宽（选将卡），武将头像 30–70px、手牌 84px；原图却是 574–750px 宽。
//   取显示尺寸的约 3–4 倍出图（武将 320px、卡牌 300px 宽），高清屏依然清晰，体积再降一个档。
//   - sourcePath / sha256：官方原图（下载与校验用，见 sync-sanguosha-artwork.py）
//   - path / webpSha256：实际下发的 WebP
// 用法：node scripts/optimize-sanguosha-artwork.mjs
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIR = `${ROOT}src/sanguosha/artwork`;
const SOURCES = `${DIR}/official-sources.json`;
const ASSETS = `${ROOT}src/sanguosha/artwork-assets.js`;
const QUALITY = 82;
const MAX_WIDTH = { generals: 320, cards: 300 };

const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const sources = JSON.parse(readFileSync(SOURCES, 'utf8'));
const tmp = join(mkdtempSync(join(tmpdir(), 'sg-art-')), 'original.png');
let converted = 0;
let before = 0;
let after = 0;

for (const entries of Object.values(sources)) {
  for (const [key, entry] of Object.entries(entries)) {
    // 只处理 PNG；体积很小的 JPG（基本牌 240×337）保持原样
    const original = entry.sourcePath ?? entry.path;
    if (!original.endsWith('.png')) continue;

    const src = ROOT + original;
    const out = ROOT + entry.path.replace(/\.png$/, '.webp');
    // 原图不入库：本地没有就从 git 历史取；都没有才需要重新下载
    const restore = () => execFileSync('git', ['show', `HEAD:${original}`], { cwd: ROOT, maxBuffer: 64 << 20 });
    const bytes = existsSync(src) ? readFileSync(src) : restore();
    if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256) throw new Error(`官方原图校验失败：${original}`);
    const kind = entries === sources.generals ? 'generals' : 'cards';
    writeFileSync(tmp, bytes);
    try {
      // 只缩不放大：-resize 对更小的原图会撑大，白白多出体积
      const originalWidth = bytes.readUInt32BE(16); // PNG IHDR 宽度
      const resize = originalWidth > MAX_WIDTH[kind] ? ['-resize', String(MAX_WIDTH[kind]), '0'] : [];
      execFileSync('cwebp', ['-quiet', '-q', String(QUALITY), '-alpha_q', '100', '-m', '6', ...resize, tmp, '-o', out]);
    } finally {
      rmSync(tmp, { force: true });
    }
    entry.sourcePath = original;
    entry.path = entry.path.replace(/\.png$/, '.webp');
    entry.webpSha256 = sha(out);
    before += bytes.length;
    after += statSync(out).size;
    converted += 1;
  }
}
if (converted) writeFileSync(SOURCES, JSON.stringify(sources, null, 2) + '\n');

const block = (entries) => Object.entries(entries).map(([id, entry]) => `    ${JSON.stringify(id)}: {\n      "name": ${JSON.stringify(entry.name)},\n      "path": "./${entry.path}?v=${(entry.webpSha256 ?? entry.sha256).slice(0, 12)}"\n    }`).join(',\n');
writeFileSync(ASSETS, `// 游卡原画映射；逐图来源和校验值见 artwork/official-sources.json。
// 由 scripts/optimize-sanguosha-artwork.mjs 生成，请勿手改。
export const OFFICIAL_ART = {
  "generals": {
${block(sources.generals)}
  },
  "cards": {
${block(sources.cards)}
  }
};
`);

console.log(`artwork: converted ${converted} PNG → WebP (q=${QUALITY}, ≤${MAX_WIDTH.generals}/${MAX_WIDTH.cards}px wide), ${Math.round(before / 1024)}KB → ${Math.round(after / 1024)}KB; asset map refreshed (${Object.keys(sources.generals).length} generals, ${Object.keys(sources.cards).length} cards)`);
