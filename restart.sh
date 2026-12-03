#!/bin/bash
# Start or restart under PM2 with the current environment; no pull or build.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
exec "$ROOT/start.sh"
