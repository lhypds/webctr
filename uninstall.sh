#!/bin/bash
# Remove the webctr command symlink created by install.sh. The PM2 process,
# .env and this checkout are left as they are (use 'webctr stop' first if wanted).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
SOURCE="$ROOT/webctr"

removed=0
for dir in ${BIN_DIR:-} /usr/local/bin "$HOME/.local/bin"; do
  target="$dir/webctr"
  if [[ -L "$target" && "$(readlink "$target")" == "$SOURCE" ]]; then
    rm "$target"
    echo "Removed $target"
    removed=1
  elif [[ -e "$target" || -L "$target" ]]; then
    echo "Skipped $target: it does not point to this webctr."
  fi
done
[[ $removed -eq 1 ]] || echo "webctr command was not installed."
