#!/bin/zsh
# Runs `make dev` for the Courtside login item. While something else serves the UI port (a
# `make dev` in a terminal), wait for it to stop and then take over, so closing that terminal
# never leaves the installed app with nothing to connect to.
set -u
REPO="${0:A:h:h:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
port_busy() { /usr/sbin/lsof -nP -iTCP:5173 -sTCP:LISTEN >/dev/null 2>&1; }
if port_busy; then
  echo "$(date '+%F %T') port 5173 in use; waiting to take over when it frees up"
  while port_busy; do sleep 15; done
  sleep 3  # let the other server's API ports close too
fi
echo "$(date '+%F %T') starting make dev"
cd "$REPO" && exec /usr/bin/make dev
