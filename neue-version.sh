#!/bin/zsh
# Setzt im Service Worker eine neue Versionsnummer (Prüfsumme aller App-Dateien).
# Danach laden iPads und Browser beim nächsten Öffnen die neue Fassung von Inkleaf.
cd "${0:A:h}"
sum=$(cat index.html manifest.webmanifest css/*.css js/*.js | shasum | cut -c1-10)
sed -i '' "s/^const VERSION = .*/const VERSION = 'inkleaf-$sum';/" sw.js
echo "Version: inkleaf-$sum"
