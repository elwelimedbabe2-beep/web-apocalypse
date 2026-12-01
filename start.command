#!/bin/bash
# Double-click to play WEB APOCALYPSE on macOS.
# Serves this folder to this computer only, then opens the game in the browser.
# The server stops by itself once the game is closed.
cd "$(dirname "$0")" || exit 1

fail() {
  echo "$1"
  read -r -n 1 -p "Press any key to close."
  exit 1
}

# True when the game answers on the current port.
game_is_up() {
  curl -fs --noproxy '*' --max-time 2 "http://localhost:$port/" | grep -q '<title>WEB APOCALYPSE</title>'
}

# Take the first free port, or reuse a copy of the game that is already running.
port=8000
while lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; do
  if game_is_up; then
    echo "The game is already running at http://localhost:$port/"
    # A launcher server is told to expect the new window.
    if curl -fs --noproxy '*' --max-time 2 "http://localhost:$port/__expect" | grep -q web-apocalypse; then
      open "http://localhost:$port/?launcher"
    else
      open "http://localhost:$port/"
    fi
    exit 0
  fi
  port=$((port + 1))
  [ "$port" -le 8020 ] || fail "No free port between 8000 and 8020."
done

# /usr/bin/python3 is only a placeholder until Apple's developer tools are installed.
python=$(command -v python3)
if [ -n "$python" ] && { [ "$python" != /usr/bin/python3 ] || xcode-select -p >/dev/null 2>&1; }; then
  "$python" tools/serve.py "$port" >/dev/null 2>&1 &
elif command -v ruby >/dev/null; then
  # Ruby needs a UTF-8 locale to serve folders with accented or Arabic names.
  LC_ALL=en_US.UTF-8 ruby tools/serve.rb "$port" >/dev/null 2>&1 &
else
  fail "Python 3 or Ruby is needed. Install Python from https://www.python.org and try again."
fi
server=$!
# Also stop the server if this window is closed first.
trap 'kill "$server" 2>/dev/null' EXIT
trap 'exit 0' INT TERM HUP

for _ in $(seq 50); do
  game_is_up && break
  kill -0 "$server" 2>/dev/null || break
  sleep 0.1
done
game_is_up || fail "The local server did not start."

open "http://localhost:$port/?launcher"
echo "WEB APOCALYPSE is running at http://localhost:$port/"
echo "Keep this window open while playing. The server stops a few seconds after"
echo "you close the game; closing this window or pressing Ctrl+C also stops it."
wait "$server" || fail "The local server stopped unexpectedly."
echo "The game was closed and the server has stopped."
