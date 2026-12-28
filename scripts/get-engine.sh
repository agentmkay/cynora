#!/usr/bin/env bash
# Downloads the Elementum engine binary into engine/bin/.
#
# Elementum does not publish standalone release assets: the binary ships inside
# the plugin.video.elementum add-on zips (that is also what elementum-docker
# pulls). This script grabs the latest add-on release and extracts the binary
# for the requested platform. The binary is gitignored; run this once per clone.
#
# Usage: scripts/get-engine.sh [platform]   (default: darwin_arm64)
set -euo pipefail
cd "$(dirname "$0")/.."

PLATFORM="${1:-darwin_arm64}"
BIN="engine/bin/elementum"

if [ -x "$BIN" ]; then
  echo "engine binary already present: $BIN"
  exit 0
fi

# Optional authenticated API call: CI runners share egress IPs, where the
# 60 req/hour anonymous limit is easily exhausted. Set GITHUB_TOKEN to use it.
AUTH_HEADER=()
if [ -n "${GITHUB_TOKEN:-}" ]; then
  AUTH_HEADER=(-H "Authorization: Bearer $GITHUB_TOKEN")
fi

echo "Fetching the latest plugin.video.elementum release..."
JSON=$(curl -fsSL -H "User-Agent: cynora-setup" ${AUTH_HEADER[@]+"${AUTH_HEADER[@]}"} \
  https://api.github.com/repos/elgatito/plugin.video.elementum/releases/latest)

URL=$(printf '%s' "$JSON" | node -e '
  let data = "";
  process.stdin.on("data", (c) => (data += c));
  process.stdin.on("end", () => {
    const release = JSON.parse(data);
    const asset = (release.assets || []).find((a) => a.name.endsWith(process.argv[1] + ".zip"));
    if (!asset) {
      console.error("no asset for platform " + process.argv[1] + " in release " + release.tag_name);
      process.exit(1);
    }
    console.log(asset.browser_download_url);
  });
' "$PLATFORM")

[ -n "${URL:-}" ] || { echo "no release asset for platform $PLATFORM" >&2; exit 1; }

echo "Downloading $URL"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
curl -fsSL "$URL" -o "$TMP/pkg.zip"
unzip -q -o "$TMP/pkg.zip" -d "$TMP/pkg"

SRC=$(find "$TMP/pkg" -path "*${PLATFORM}*" -name elementum -type f | head -1)
[ -n "$SRC" ] || { echo "elementum binary not found in the zip" >&2; exit 1; }

mkdir -p engine/bin
cp "$SRC" "$BIN"
chmod +x "$BIN"
echo "installed: $BIN ($(du -h "$BIN" | cut -f1))"
