#!/bin/bash
# PM2 is the only tooling dependency. The app itself has no dependencies.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"

echo "Checking Node.js..."
if ! command -v node >/dev/null 2>&1; then
  echo "Install Node.js 22+ first, then run this script again." >&2
  exit 1
fi
node -e 'if (Number(process.versions.node.split(".")[0]) < 22) { console.error("Node.js 22+ is required."); process.exit(1); }'
echo "Node.js $(node --version) found."

echo "Checking PM2..."
if ! command -v pm2 >/dev/null 2>&1; then
  if ! command -v npm >/dev/null 2>&1; then
    echo "npm is required to install PM2. Install npm with Node.js, then run this script again." >&2
    exit 1
  fi
  echo "Installing PM2..."
  npm install --global pm2
fi
if ! command -v pm2 >/dev/null 2>&1; then
  echo "PM2 is not on PATH. Add npm's global bin directory to PATH, then run this script again." >&2
  exit 1
fi
echo "PM2 found: $(command -v pm2)"

if [[ -e "$ROOT/.env" ]]; then
  echo "Keeping existing .env unchanged."
else
  cp -n "$ROOT/.env.example" "$ROOT/.env"
  echo "Created .env from .env.example."
fi
echo "Set INPUT_URL in .env to your Pob or pico-hid URL; the backend is detected automatically."
echo "Ready. Run ./start.sh to start webctr under PM2."
