#!/bin/zsh
# Setzt im Service Worker eine neue Versionsnummer (Prüfsumme aller App-Dateien).
# Danach laden iPads und Browser beim nächsten Öffnen die neue Fassung von Inkleaf.
cd "${0:A:h}"
# Prüfsumme des Startskripts in index.html für die Sperre (Content-Security-Policy) neu setzen
python3 - <<'PY'
import re, hashlib, base64
s = open('index.html', encoding='utf-8').read()
code = re.search(r'<script>(.*?)</script>', s, re.S).group(1)
h = base64.b64encode(hashlib.sha256(code.encode()).digest()).decode()
n = re.sub(r"'sha256-[^']*'", "'sha256-" + h + "'", s, count=1)
if n != s: open('index.html', 'w', encoding='utf-8').write(n)
PY
sum=$(cat index.html manifest.webmanifest css/*.css js/*.js | shasum | cut -c1-10)
sed -i '' "s/^const VERSION = .*/const VERSION = 'inkleaf-$sum';/" sw.js
echo "Version: inkleaf-$sum"
