Output docs/problem.gif
Source demo/common.tape
Hide
Type 'source "${TMPDIR:-/tmp}/eslint-unstick-demo/env.sh" && clear' Enter
Sleep 500ms
Show
Type "# A React app on ESLint 9. Bump ESLint to 10:" Enter
Type "npm install -D eslint@10 2>&1 | tail -3" Enter
Wait+Screen@120s /added|changed|removed/
Sleep 2s
Type "# npm printed peer warnings but finished. Now lint:" Enter
Type "npx eslint . 2>&1 | grep TypeError" Enter
Wait+Screen@60s /getFilename/
Sleep 4s
Type "clear" Enter
Type "# eslint-plugin-react calls context.getFilename(), which ESLint 10 removed." Enter
Type "# And CI, which installs from the lockfile with npm ci, fails too:" Enter
Type "rm -rf node_modules && npm ci 2>&1 | head -6" Enter
Wait+Screen@120s /Found: eslint/
Sleep 6s
