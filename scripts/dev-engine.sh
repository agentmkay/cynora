#!/usr/bin/env bash
# Runs the Elementum engine standalone on the wave-1 test port (62220) with an
# isolated data dir under engine/data/. Foreground process: Ctrl-C stops it.
#
# The Cynora app connects to it with:
#   CYNORA_ENGINE_URL=http://127.0.0.1:62220 npm run dev
# (without CYNORA_ENGINE_URL the app spawns its own engine instead).
set -euo pipefail
cd "$(dirname "$0")/../engine"

[ -x bin/elementum ] || { echo "engine binary missing - run: npm run engine:get" >&2; exit 1; }

PORT="${CYNORA_ENGINE_PORT:-62220}"
mkdir -p data/profile data/temp data/torrents data/library data/downloads

# Note: ports must be <= 65535. The engine accepts larger values and then
# panics on listen ("address 66220: invalid port"), exiting with code 0.
exec ./bin/elementum \
  -configPath="$PWD/data/settings.json" \
  -localHost=127.0.0.1 \
  -localPort="$PORT" \
  -profilePath="$PWD/data/profile" \
  -tempPath="$PWD/data/temp" \
  -torrentsPath="$PWD/data/torrents" \
  -libraryPath="$PWD/data/library" \
  -downloadsPath="$PWD/data/downloads" \
  -logPath="$PWD/data/elementum.log"
