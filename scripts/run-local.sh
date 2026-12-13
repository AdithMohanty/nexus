#!/usr/bin/env bash
# Compile + run original vs modified locally with GnuCOBOL and diff the outputs.
# Usage: scripts/run-local.sh [sample_dir] [variant]   (variant: modified | correct)
set -euo pipefail
DIR="${1:-cobol/samples/intcalc}"; VARIANT="${2:-modified}"
WORK="$(mktemp -d)"
for v in original "$VARIANT"; do
  mkdir -p "$WORK/$v"; cp "$DIR/$v.cbl" "$WORK/$v/prog.cbl"; cp "$DIR/input.dat" "$WORK/$v/"
  (cd "$WORK/$v" && cobc -x -o prog prog.cbl && ./prog)
done
echo "== original vs $VARIANT =="
if diff "$WORK/original/output.dat" "$WORK/$VARIANT/output.dat"; then echo "VERDICT: PASS"; else echo "VERDICT: FAIL"; fi
