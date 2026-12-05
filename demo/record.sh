#!/usr/bin/env bash
# Re-record every demo clip from a fresh demo project. Needs: vhs, network.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build >/dev/null
for tape in problem fix showcase; do
  demo/setup.sh >/dev/null
  vhs "demo/$tape.tape"
done
