Output docs/showcase.mp4
Source demo/common.tape
Hide
Type 'source "${TMPDIR:-/tmp}/eslint-unstick-demo/env.sh" && clear' Enter
Sleep 500ms
Show
Type "# ESLint 10 is out, but eslint-plugin-react, jsx-a11y and import have not released support." Enter
Type "# This is what happens when you upgrade anyway." Enter
Sleep 3s
Type "clear" Enter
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
Type "clear" Enter
Hide
Type "git checkout -q . && git clean -fdq && npm ci --loglevel=error >/dev/null 2>&1; clear" Enter
Sleep 30s
Show
Type "# Same app, back on ESLint 9. Now with eslint-unstick:" Enter
Sleep 1500ms
Type "clear" Enter
Type "# A React app on ESLint 9. What blocks the upgrade to ESLint 10?" Enter
Type "npx eslint-unstick" Enter
Wait+Screen@60s /to apply this/
Sleep 7s
Type "clear" Enter
Type "# Apply the fix. It lints before and after, then compares the results." Enter
Type "npx eslint-unstick --fix" Enter
Wait+Screen@180s /Review with/
Sleep 6s
Type "clear" Enter
Type "# The only change to the ESLint config: one wrapper around the export." Enter
Type "git -c color.ui=always --no-pager diff eslint.config.mjs" Enter
Sleep 7s
Type "clear" Enter
Type "# eslint-unstick" Enter
Type "#   npx eslint-unstick         check what blocks ESLint 10 (changes nothing)" Enter
Type "#   npx eslint-unstick --fix   apply the fix and prove the lint results match" Enter
Type "# github.com/Raj-json/eslint-unstick" Enter
Sleep 6s
