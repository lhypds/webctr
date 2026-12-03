#!/bin/bash
# Put the webctr command on PATH as a symlink to this checkout's ./webctr.
# Override the target directory with BIN_DIR=/some/bin ./install.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
SOURCE="$ROOT/webctr"

if [[ -z "${BIN_DIR:-}" ]]; then
  if [[ -d /usr/local/bin && -w /usr/local/bin ]]; then BIN_DIR=/usr/local/bin; else BIN_DIR="$HOME/.local/bin"; fi
fi
TARGET="$BIN_DIR/webctr"

chmod +x "$SOURCE"
mkdir -p "$BIN_DIR"
if [[ -e "$TARGET" || -L "$TARGET" ]] && [[ "$(readlink "$TARGET" || true)" != "$SOURCE" ]]; then
  echo "$TARGET already exists and is not this webctr. Remove it first or set BIN_DIR." >&2
  exit 1
fi
ln -sfn "$SOURCE" "$TARGET"
echo "Installed: $TARGET -> $SOURCE"

case ":$PATH:" in
  *":$BIN_DIR:"*) echo "Run 'webctr' to see its commands." ;;
  *) echo "Note: $BIN_DIR is not on PATH. Add this to your shell profile (e.g. ~/.zshrc):"
     echo "  export PATH=\"$BIN_DIR:\$PATH\"" ;;
esac
