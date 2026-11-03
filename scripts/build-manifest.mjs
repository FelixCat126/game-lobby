import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';

const ROOT = process.cwd();
const SRC = join(ROOT, 'src');
const INDEX = join(ROOT, 'index.html');
const OUT = join(SRC, 'manifest.js');

function walk(dir, extensions) {
  const entries = [];
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.') || name === 'manifest.js') continue;
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) entries.push(...walk(path, extensions));
    else if (extensions.test(name)) entries.push(path);
  }
  return entries;
}

function fileHash(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 12);
}

function computeHashes() {
  return Object.fromEntries(
    walk(SRC, /\.(?:js|css)$/).sort().map((path) => [relative(SRC, path).replaceAll('\\', '/'), fileHash(path)])
  );
}

function resolveImport(importer, specifier) {
  return normalize(relative(SRC, join(dirname(importer), specifier))).replaceAll('\\', '/');
}

function rewriteVersionedImports(hashes) {
  let rewritten = 0;
  for (const path of walk(SRC, /\.js$/)) {
    const before = readFileSync(path, 'utf8');
    const after = before.replace(/(\.{1,2}\/[^'"`]+?\.js)\?v=[^'"`\s)]+/g, (match, specifier) => {
      const target = resolveImport(path, specifier);
      const hash = hashes[target];
      if (!hash) return match;
      if (match === `${specifier}?v=${hash}`) return match;
      rewritten += 1;
      return `${specifier}?v=${hash}`;
    });
    if (after !== before) writeFileSync(path, after);
  }
  return rewritten;
}

let hashes = computeHashes();
let rewrittenImports = 0;
for (let round = 0; round < 6; round += 1) {
  const rewritten = rewriteVersionedImports(hashes);
  rewrittenImports += rewritten;
  hashes = computeHashes();
  if (rewritten === 0) break;
}

const assetVersion = createHash('sha256')
  .update(JSON.stringify(hashes))
  .digest('hex')
  .slice(0, 12);

const output = `// 此文件由 scripts/build-manifest.mjs 生成，请勿手工编辑。
export const ASSET_VERSION = '${assetVersion}';
export const ASSET_HASHES = ${JSON.stringify(hashes, null, 2)};

export function assetUrl(path) {
  return \`/src/\${path}?v=\${ASSET_HASHES[path] || ASSET_VERSION}\`;
}
`;

writeFileSync(OUT, output);

let index = readFileSync(INDEX, 'utf8');
index = index.replace(/src\/style\.css\?v=[^"']+/, `src/style.css?v=${assetVersion}`);
index = index.replace(/src\/main\.js\?v=[^"']+/, `src/main.js?v=${assetVersion}`);
writeFileSync(INDEX, index);

console.log(`manifest: ${Object.keys(hashes).length} assets, version ${assetVersion}, nested imports refreshed ${rewrittenImports}`);
