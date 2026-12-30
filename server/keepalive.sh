#!/bin/bash
# Run by cron at boot and every two minutes: starts the app when it is not running (after a reboot of the server, or when
# the process manager itself was stopped). Cron gives almost no environment, so the path of Node is found here, not by nvm.
cd "$(dirname "$0")" || exit 1
NB=$(cat "$HOME/.erp-node" 2>/dev/null)
[ -x "$NB/node" ] || NB=$(ls -d "$HOME"/.nvm/versions/node/v*/bin 2>/dev/null | sort -V | tail -1)
[ -x "$NB/node" ] || { echo "$(date '+%F %T') no Node found"; exit 1; }
export PATH="$NB:/usr/local/bin:/usr/bin:/bin"
PORT=$(cat "$HOME/.erp-port" 2>/dev/null); PORT=${PORT:-3210}
PM2="$PWD/node_modules/.bin/pm2"
# any answer at all means that it runs (it says "Starting" while it waits for the database)
answers() { curl -s -o /dev/null -m 8 "http://127.0.0.1:$PORT/robots.txt"; }
exec 9> "$HOME/.erp-keepalive.lock"; flock -n 9 || exit 0
answers && exit 0
sleep "${KEEPALIVE_WAIT:-20}" # a deploy stops and starts it within a few seconds
answers && exit 0
[ -x "$PM2" ] || exit 0 # a deploy is putting the packages in place
echo "$(date '+%F %T') not running: starting it"
"$PM2" delete avip-erp >/dev/null 2>&1 9>&-
"$PM2" start index.js --name avip-erp --time >/dev/null 2>&1 9>&- && "$PM2" save >/dev/null 2>&1 9>&-
