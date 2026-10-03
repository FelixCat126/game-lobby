"""Restore official artwork from the checked-in source manifest, verifying every download."""
from pathlib import Path
import hashlib
import json
import urllib.request

root = Path(__file__).resolve().parents[1]
sources = json.loads((root / 'src/sanguosha/artwork/official-sources.json').read_text())
for entries in sources.values():
    for key, source in entries.items():
        target = root / source['path']
        if target.exists() and hashlib.sha256(target.read_bytes()).hexdigest() == source['sha256']:
            continue
        data = urllib.request.urlopen(source['url'], timeout=30).read()
        if hashlib.sha256(data).hexdigest() != source['sha256']:
            raise RuntimeError(f'Official image changed: {key}; review it before replacing the asset')
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        print(f'Restored {key}')
print('Verified all official artwork files')
