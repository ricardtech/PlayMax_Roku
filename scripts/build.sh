#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
bunx --bun brighterscript --create-package false
rm -rf dist && mkdir -p dist/PlayMax_Roku
cp manifest dist/PlayMax_Roku/manifest
cp -r source components images dist/PlayMax_Roku/
cp -r out/.roku-deploy-staging/. dist/PlayMax_Roku/ 2>/dev/null || true
python3 - <<'PYZIP'
import os, zipfile
root = "dist/PlayMax_Roku"
with zipfile.ZipFile("dist/PlayMax_Roku.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for base, dirs, files in os.walk(root):
        for f in sorted(files):
            full = os.path.join(base, f)
            z.write(full, os.path.relpath(full, root))
PYZIP
echo "[build] dist/PlayMax_Roku.zip gerado ($(du -h dist/PlayMax_Roku.zip | cut -f1))"
