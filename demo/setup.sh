#!/usr/bin/env bash
# Builds a fresh demo project (a copy of test/fixtures/npm-react-mjs on ESLint 9)
# and a shell env for the VHS tapes. Usage: demo/setup.sh
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
BASE="${TMPDIR:-/tmp}/eslint-unstick-demo"
APP="$BASE/my-app"
rm -rf "$BASE" && mkdir -p "$BASE"
cp -R "$REPO/test/fixtures/npm-react-mjs" "$APP"
cd "$APP"
node -e 'const f="package.json",p=require("./"+f);p.name="my-app";require("fs").writeFileSync(f,JSON.stringify(p,null,2)+"\n")'
npm install --no-audit --no-fund --loglevel=error >/dev/null
git init -q && git add -A && git -c user.name=demo -c user.email=demo@example.com commit -qm "ESLint 9"

# `npx eslint-unstick` runs this checkout's build (identical to the published package).
cat > "$BASE/env.sh" <<ENV
export PS1='\[\e[1;35m\]my-app\[\e[0m\] \$ '
export NO_UPDATE_NOTIFIER=1 npm_config_update_notifier=false npm_config_fund=false npm_config_audit=false
npx() { if [ "\$1" = eslint-unstick ]; then shift; node "$REPO/dist/cli.js" "\$@"; else command npx "\$@"; fi; }
cd "$APP"
ENV
echo "$BASE/env.sh"
