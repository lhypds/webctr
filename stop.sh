#!/bin/bash
# Stop only this app's PM2 process; retain its entry for later restarts.
set -euo pipefail
NAME="${PM2_NAME:-webctr}"

if ! command -v pm2 >/dev/null 2>&1; then
  echo "PM2 is required. Run ./setup.sh first." >&2
  exit 1
fi
if ! pm2 describe "$NAME" >/dev/null 2>&1; then
  echo "$NAME is not registered with PM2."
  exit 0
fi
exec pm2 stop "$NAME"
