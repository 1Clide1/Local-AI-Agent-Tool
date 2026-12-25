#!/bin/sh
# Starts Local AI Agent on Linux and macOS. Checks for Node.js first, which runs the app.
cd "$(dirname "$0")" || exit 1
if ! node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)" 2>/dev/null; then
  page=https://nodejs.org/en/download
  echo "Local AI Agent needs Node.js 20 or later. Get it from its official website, then run this again:"
  echo "  $page"
  (command -v open >/dev/null && open "$page") || (command -v xdg-open >/dev/null && xdg-open "$page") 2>/dev/null
  exit 1
fi
[ -d node_modules ] || npm install || exit 1
exec npm start
