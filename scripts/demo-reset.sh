#!/usr/bin/env bash
# Put the CardDemo demo back to its starting point:
#   one change ("Change CBACT04C") with the ROUNDED interest bug, not yet tested,
#   no run history, no droid runs, only the two standard tests (Nightly batch cycle, Reports).
# Only touches the local, git-ignored .data store (plus the demo change through the wb CLI).
# Production sources under projects/ are never touched. Needs `npm run dev` running.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA="$ROOT/.data"
DEMO_CS="csmxm7wrtztwzt"
KEEP_SUITES="smxm7wgwgrsk2 smxm7wh48wnx4"

[ -d "$DATA" ] || { echo "no .data store at $DATA"; exit 1; }

# droid runs and run history
find "$DATA/droid/carddemo" -maxdepth 1 -type f -name '*.json' -delete 2>/dev/null || true
find "$DATA/runs/carddemo" -mindepth 2 -maxdepth 2 -type f -name '*.json' -delete 2>/dev/null || true

# extra changes and tests created during a demo
for f in "$DATA"/changes/carddemo/*.json; do
  [ -e "$f" ] || continue
  [ "$(basename "$f" .json)" = "$DEMO_CS" ] || rm -f "$f"
done
for f in "$DATA"/suites/carddemo/*.json; do
  [ -e "$f" ] || continue
  case " $KEEP_SUITES " in *" $(basename "$f" .json) "*) ;; *) rm -f "$f" ;; esac
done

# make sure the demo change carries the bug again (a droid may have fixed it)
cd "$ROOT"
if ! npm run -s wb -- read CBACT04C --change "$DEMO_CS" --from 464 --to 464 2>/dev/null | grep -q "WS-MONTHLY-INT ROUNDED"; then
  npm run -s wb -- edit CBACT04C --change "$DEMO_CS" --find "COMPUTE WS-MONTHLY-INT        " --replace "COMPUTE WS-MONTHLY-INT ROUNDED"
fi
echo "Demo reset: change $DEMO_CS has the ROUNDED bug, no runs, no droid history."
