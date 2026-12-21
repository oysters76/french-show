#!/usr/bin/env bash
# Render each scene on its own, then the edit that puts them together.
# On the host (Node 22: `nvm use 22`):
#   bash scripts/render-all.sh               # every scene, then the edit
#   bash scripts/render-all.sh farm          # one scene, then the edit
# Or in Docker:  docker compose run --rm render bash scripts/render-all.sh
set -euo pipefail
cd "$(dirname "$0")/.."
# The CLI on PATH (as in Docker), else the pinned version through npx.
if command -v hyperframes >/dev/null; then HF=(hyperframes); else HF=(npx -y hyperframes@0.10.55); fi
mkdir -p renders
scenes=("${@:-hill meeting farm}")
for scene in ${scenes[@]}; do
  echo "== scene: $scene"
  "${HF[@]}" render -c "scenes/$scene.html" -o "renders/$scene.mp4"
done
echo "== edit: index.html"
"${HF[@]}" render --no-browser-gpu -o renders/french-show.mp4
