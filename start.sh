#!/bin/bash
# Start or restart this app under PM2, applying the current environment.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"

if ! command -v node >/dev/null 2>&1 || ! command -v pm2 >/dev/null 2>&1; then
  echo "Node.js 22+ and PM2 are required. Run ./setup.sh first." >&2
  exit 1
fi
node -e 'if (Number(process.versions.node.split(".")[0]) < 22) { console.error("Node.js 22+ is required."); process.exit(1); }'

exec pm2 startOrRestart "$ROOT/ecosystem.config.cjs" --only "${PM2_NAME:-webctr}" --update-env
