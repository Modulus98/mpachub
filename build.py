"""Build MPAC Hub: one self-contained index.html plus firestore.rules.

JS  = src/js/*.js in filename order (z-boot.js last, it calls boot()).
App files (since 5.0) = src/static/** copied beside index.html (manifest, sw.js, icons; *.b64 decoded).
CSS = src/styles.css + src/css/*.css in filename order.
Rules = src/rules/*.rules in filename order.

python3 build.py          → public/index.html (what Vercel serves) + firebase/firestore.rules (paste into Firebase)
OUT=dist python3 build.py → dist/index.html + dist/firestore.rules (for the tests)
"""
import os, pathlib
src = pathlib.Path('src')
css = (src / 'styles.css').read_text() + ''.join('\n' + p.read_text() for p in sorted((src / 'css').glob('*.css')))
js = '\n'.join(p.read_text() for p in sorted((src / 'js').glob('*.js'), key=lambda p: p.name))
rules = ''.join(p.read_text() for p in sorted((src / 'rules').glob('*.rules'), key=lambda p: p.name))


def page(title, mode):
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#17151F">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png?v=64">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="MPAC Hub">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<title>{title}</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%235B3FD9'/%3E%3Cpath d='M12 23V10l11-2v12' fill='none' stroke='white' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'/%3E%3Ccircle cx='9.5' cy='23' r='2.6' fill='white'/%3E%3Ccircle cx='20.5' cy='20.5' r='2.6' fill='white'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500&display=swap" rel="stylesheet">
<style>
{css}
</style>
</head>
<body>
<div id="app"></div>
<div id="modal-root"></div>
<div id="toast-root" class="toasts" aria-live="polite"></div>
<script>
const APP_MODE = '{mode}';
const OFFLINE_MODE = false;
{js}
</script>
</body>
</html>
'''


html = page('MPAC Hub', 'hub')
if os.environ.get('OUT'):  # OUT=dist-x: both files in one folder (tests, parallel builds)
    web = rul = pathlib.Path(os.environ['OUT'])
else:
    web, rul = pathlib.Path('public'), pathlib.Path('firebase')
for d in (web, rul):
    d.mkdir(exist_ok=True)
(web / 'index.html').write_text(html)
# Since 5.0: the app files beside the page (src/static → public/): manifest, service worker, icons. A file ending in .b64
# holds a picture as base64 text (so the source bundle stays text) and is written out as the picture.
import base64
for f in sorted((src / 'static').rglob('*')):
    if f.is_dir():
        continue
    rel = f.relative_to(src / 'static')
    out = web / (str(rel)[:-4] if f.name.endswith('.b64') else str(rel))
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(base64.b64decode(f.read_text()) if f.name.endswith('.b64') else f.read_bytes())
(rul / 'firestore.rules').write_text(rules)
print(f'index.html {len(html)} chars; firestore.rules {len(rules)} chars')
