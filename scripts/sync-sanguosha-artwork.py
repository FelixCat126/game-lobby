"""Restore official artwork from the checked-in source manifest, verifying every download,
then rebuild the WebP derivatives that are actually served (see optimize-sanguosha-artwork.mjs)."""
from pathlib import Path
import hashlib
import json
import urllib.request
import subprocess

root = Path(__file__).resolve().parents[1]
sources = json.loads((root / 'src/sanguosha/artwork/official-sources.json').read_text())
for entries in sources.values():
    for key, source in entries.items():
        original = root / source['sourcePath']
        target = root / source['path']
        # 下发的是 WebP（scripts/optimize-sanguosha-artwork.mjs 转出）；原图只用于下载校验
        if target.exists() and 'webpSha256' in source and hashlib.sha256(target.read_bytes()).hexdigest() == source['webpSha256']:
            continue
        data = urllib.request.urlopen(source['url'], timeout=30).read()
        if hashlib.sha256(data).hexdigest() != source['sha256']:
            raise RuntimeError(f'Official image changed: {key}; review it before replacing the asset')
        original.parent.mkdir(parents=True, exist_ok=True)
        original.write_bytes(data)
        print(f'Restored {key}')
print('Verified all official artwork files')
subprocess.run(['node', str(root / 'scripts/optimize-sanguosha-artwork.mjs')], check=True)
for entries in sources.values():
    for source in entries.values():
        original = root / source['sourcePath']
        if original != root / source['path'] and original.exists():
            original.unlink()  # 原图不入库，只留 WebP
