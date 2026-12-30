#!/bin/bash
# Run once on a fresh Sprite, before its network is locked. Puts a read-only copy of the
# app in /srv and creates "lab", a user with no admin rights that the server runs as.
set -euo pipefail
cd "$(dirname "$0")/.."
id lab >/dev/null 2>&1 || sudo useradd --system --no-create-home --shell /usr/sbin/nologin lab
sudo rm -rf /srv/wbi/app && sudo mkdir -p /srv/wbi/app /srv/wbi/browsers /srv/wbi/home
sudo cp -r package.json node_modules src cases public deploy /srv/wbi/app/
sudo cp -rn ~/.cache/ms-playwright/. /srv/wbi/browsers/
sudo mkdir -p /srv/wbi/app/data /srv/wbi/app/work
sudo chown -R root:root /srv/wbi && sudo chmod -R a+rX,go-w /srv/wbi
sudo chown -R lab:lab /srv/wbi/app/data /srv/wbi/app/work /srv/wbi/home
