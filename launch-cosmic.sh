#!/usr/bin/env bash
set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ -f "$DIR/Cosmic-Browser/launch-cosmic.sh" ]; then
  exec "$DIR/Cosmic-Browser/launch-cosmic.sh" "$@"
fi

echo "Error: Cosmic-Browser/launch-cosmic.sh not found." >&2
exit 1
