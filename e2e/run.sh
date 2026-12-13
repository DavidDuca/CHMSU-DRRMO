#!/bin/sh
# Browser end-to-end test of the whole hazard lifecycle against the REAL API, database, worker and built frontend.
#   ./e2e/run.sh            cross-origin mode (site on :5173 calls the API on :4000 with CORS + cookies)
#   E2E_PROXY=1 ./e2e/run.sh   same-origin proxy mode (the site forwards /api to the API; the Vercel-rewrite deployment shape)
# Requirements: Node 22, MongoDB (mongod), Firefox + geckodriver, Python 3 with `pip install selenium`.
# Override binaries with MONGOD_BIN, FIREFOX_BIN, GECKODRIVER_BIN. Screenshots land in $E2E_WORK/shots.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(dirname "$HERE")
export E2E_WORK="${E2E_WORK:-/tmp/chmsu-e2e}"
MONGOD="${MONGOD_BIN:-mongod}"
MPORT="${E2E_MONGO_PORT:-27018}"
PIDS=""
# npx starts the real server as a child process, so kill whole process trees or stray servers keep the ports busy
killtree() { for c in $(pgrep -P "$1" 2>/dev/null); do killtree "$c"; done; kill "$1" 2>/dev/null; }
cleanup() { for p in $PIDS; do killtree "$p"; done; }
trap cleanup EXIT INT TERM

# Refuse to run against something that is already listening: results would be meaningless
for port in 4000 5173 "${E2E_MONGO_PORT:-27018}"; do
  if curl -s -m 2 "localhost:$port" >/dev/null 2>&1 || (command -v nc >/dev/null && nc -z localhost "$port" 2>/dev/null); then
    echo "Port $port is already in use. Stop whatever is listening on it and try again."; exit 1
  fi
done

rm -rf "$E2E_WORK/mongo" "$E2E_WORK/shots"; mkdir -p "$E2E_WORK/mongo" "$E2E_WORK/shots"
"$MONGOD" --dbpath "$E2E_WORK/mongo" --bind_ip 127.0.0.1 --port "$MPORT" --nounixsocket > "$E2E_WORK/mongod.log" 2>&1 &
PIDS="$PIDS $!"
sleep 6

export NODE_ENV=development PORT=4000 CLIENT_URL=http://localhost:5173 MONGODB_URI="mongodb://127.0.0.1:$MPORT/chmsu_e2e" \
  JWT_SECRET=e2e-secret-e2e-secret-e2e-secret-e2e-secret EMAIL_PROVIDER=console EMAIL_RATE_PER_SECOND=1000 NOTIFICATION_POLL_INTERVAL_MS=500
cd "$ROOT/server" || exit 1
npx tsx src/scripts/seed.ts 2>&1 | grep -E "Seed complete|rror"
npx tsx "$HERE/harness.ts" > "$E2E_WORK/api.log" 2>&1 &
PIDS="$PIDS $!"

cd "$ROOT/client" || exit 1
if [ "${E2E_PROXY:-0}" = "1" ]; then
  echo "mode: same-origin proxy"
  VITE_API_URL=/ VITE_GOOGLE_CLIENT_ID=e2e.apps.googleusercontent.com npx vite build 2>&1 | grep -E "built in|rror"
  printf "export default { preview: { port: 5173, strictPort: true, proxy: { '/api': 'http://localhost:4000' } } };\n" > "$E2E_WORK/vite.proxy.config.mjs"
  npx vite preview --config "$E2E_WORK/vite.proxy.config.mjs" > "$E2E_WORK/web.log" 2>&1 &
else
  echo "mode: cross-origin (CORS + cookies)"
  VITE_API_URL=http://localhost:4000 VITE_GOOGLE_CLIENT_ID=e2e.apps.googleusercontent.com npx vite build 2>&1 | grep -E "built in|rror"
  npx vite preview --port 5173 --strictPort > "$E2E_WORK/web.log" 2>&1 &
fi
PIDS="$PIDS $!"
for i in $(seq 1 40); do curl -s localhost:4000/api/v1/health >/dev/null && curl -s localhost:5173 >/dev/null && break; sleep 1; done
curl -s localhost:4000/api/v1/health >/dev/null || { echo "API did not start; see $E2E_WORK/api.log"; exit 1; }

MOZ_HEADLESS=1 python3 "$HERE/drive.py"
RC=$?
echo "Screenshots: $E2E_WORK/shots"
exit $RC
