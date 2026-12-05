Output docs/demo.gif
Source demo/common.tape
Hide
Type 'source "${TMPDIR:-/tmp}/eslint-unstick-demo/env.sh" && clear' Enter
Sleep 500ms
Show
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
