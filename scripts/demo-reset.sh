#!/usr/bin/env bash
# Put the CardDemo demo back to its starting point:
#   - "Change CBACT04C": one program, the ROUNDED interest bug
#   - "Modernize interest, posting and xref listing": a 3-program refactor with three regressions
#     (restored from scripts/demo/refactor-change.json)
#   - tests: Nightly batch cycle, Reports, Transaction posting, Interest calculation, Master file listings
#   - no run history, no live droid runs (recorded runs under projects/carddemo/droid-runs stay)
# Only touches the local, git-ignored .data store (plus the demo change through the wb CLI).
# Production sources under projects/ are never touched. Needs `npm run dev` running.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA="$ROOT/.data"
DEMO_CS="csmxm7wrtztwzt"
MULTI_CS="csmxmjrpzvnexe"
KEEP_SUITES="smxm7wgwgrsk2 smxm7wh48wnx4 smxmjryt4eycw smxmjrytp4zo0 smxmju71rl4mt"

[ -d "$DATA" ] || { echo "no .data store at $DATA"; exit 1; }

# droid runs and run history
find "$DATA/droid/carddemo" -maxdepth 1 -type f -name '*.json' -delete 2>/dev/null || true
find "$DATA/runs/carddemo" -mindepth 2 -maxdepth 2 -type f -name '*.json' -delete 2>/dev/null || true

# extra changes and tests created during a demo
for f in "$DATA"/changes/carddemo/*.json; do
  [ -e "$f" ] || continue
  case "$(basename "$f" .json)" in "$DEMO_CS"|"$MULTI_CS") ;; *) rm -f "$f" ;; esac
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
# put the three-program refactor back with its regressions (a droid will have fixed them)
cp "$ROOT/scripts/demo/refactor-change.json" "$DATA/changes/carddemo/$MULTI_CS.json"

echo "Demo reset: $DEMO_CS has the ROUNDED bug; $MULTI_CS has 3 regressions in CBACT04C, CBTRN02C, CBACT03C. No runs, no live droid history."
