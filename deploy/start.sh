#!/bin/bash
# Starts the public page. The server gets its own network with nothing in it, cannot see the
# Sprite's control socket, and runs without admin rights. A Sprite's network policy alone is
# not enough: it does not cover the connector gateway.
set -euo pipefail
NODE=$(node -p process.execPath)
export WBI_SOCKET=/run/wbi/web.sock
sudo install -d -o lab -g lab -m 755 /run/wbi
sudo unshare --net --mount --pid --fork --kill-child --mount-proc bash -c '
  set -euo pipefail
  mount -t tmpfs -o ro tmpfs /.sprite
  mount -t tmpfs -o ro tmpfs /home
  python3 - <<PY
import fcntl, socket, struct
s = socket.socket(); r = struct.pack("16sH14s", b"lo", 0x1 | 0x40, b"")
fcntl.ioctl(s, 0x8914, r)
PY
  cd /srv/wbi/app
  exec setpriv --reuid=lab --regid=lab --clear-groups --no-new-privs --bounding-set=-all --inh-caps=-all \
    env -i PATH="$(dirname "$1"):/usr/bin:/bin" HOME=/srv/wbi/home LANG=C.UTF-8 WBI_SOCKET="$2" \
    PLAYWRIGHT_BROWSERS_PATH=/srv/wbi/browsers GIT_CONFIG_COUNT=2 \
    GIT_CONFIG_KEY_0=user.name GIT_CONFIG_VALUE_0=lab GIT_CONFIG_KEY_1=user.email GIT_CONFIG_VALUE_1=lab@example.invalid \
    "$1" src/server.js
' sealed "$NODE" "$WBI_SOCKET" &
INSIDE=$!
trap 'sudo kill $INSIDE 2>/dev/null || true' EXIT
node "$(dirname "$0")/relay.js" &
wait -n
