#!/usr/bin/env bash
set -e
# One-step initialize & push to https://github.com/Harzva/MotionArena
git init -b main
git add .
git commit -m "feat: initial release of MotionArena (111+ AI games, Fair-Lock protocol, llms.txt & open traces)"
git remote add origin https://github.com/Harzva/MotionArena.git
echo "Ready! Create empty repo https://github.com/new (name: MotionArena, owner: Harzva) then run: git push -u origin main"
