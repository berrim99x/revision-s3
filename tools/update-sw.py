#!/usr/bin/env python3
"""يحدّث قائمة الملفات في sw.js ورقم النسخة.

شغّله بعد أي تعديل على المحتوى أو الكود:
    python3 tools/update-sw.py
النسخة = بصمة (hash) لكل الملفات، فيعرف المتصفح أن هناك تحديثاً.
"""
import hashlib
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
SKIP_DIRS = {'tools', '.git', '.github'}
SKIP_FILES = {'sw.js', 'README.md', '.nojekyll'}
EXTS = {'.html', '.css', '.js', '.json', '.webmanifest', '.woff2', '.png', '.jpg', '.svg'}

files = []
for p in sorted(ROOT.rglob('*')):
    rel = p.relative_to(ROOT)
    if not p.is_file() or rel.parts[0] in SKIP_DIRS or rel.name in SKIP_FILES or p.suffix not in EXTS:
        continue
    files.append(rel.as_posix())

h = hashlib.sha256()
for f in files:
    h.update(f.encode())
    h.update((ROOT / f).read_bytes())
version = h.hexdigest()[:10]

sw = (ROOT / 'sw.js').read_text(encoding='utf-8')
listing = '[\n' + ''.join(f"  './{f}',\n" for f in ['', *files]) + ']'
sw = re.sub(r"const VERSION = '[^']*';", f"const VERSION = '{version}';", sw)
sw = re.sub(r"const ASSETS = \[[\s\S]*?\];", f"const ASSETS = {listing};", sw)
(ROOT / 'sw.js').write_text(sw, encoding='utf-8')
print(f'sw.js: {len(files)} files, version {version}')
