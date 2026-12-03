#!/usr/bin/env bash
# Smoke test for the tracker API (Day 1 to Day 3 features).
# 1) start the API:  npm run dev:api
# 2) run this:       bash check.sh            (or: API=http://localhost:4000 bash check.sh)
# It creates one test project named "smoke-test-<time>" and prints how to delete it at the end.
set -u

API="${API:-http://localhost:4000}"
BODY="$(mktemp)"
BIG="$(mktemp)"
PASS=0
FAIL=0
STATUS=""

# --- helpers ------------------------------------------------------------------------------
call() { # call METHOD PATH [BODY or @file] [extra header]
  local m="$1" p="$2" b="${3:-}" h="${4:-}"
  local args=(-s -o "$BODY" -w '%{http_code}' -X "$m" "$API$p")
  [ -n "$b" ] && args+=(-H 'Content-Type: application/json' --data-binary "$b")
  [ -n "$h" ] && args+=(-H "$h")
  STATUS="$(curl "${args[@]}" 2>/dev/null)" || STATUS="000"
}

# json <dot.path>  -> reads the last response body, e.g. json data.0.id
json() {
  node -e '
    const fs = require("fs");
    let o; try { o = JSON.parse(fs.readFileSync(process.argv[1], "utf8")); } catch { console.log(""); process.exit(0); }
    for (const k of process.argv[2].split(".")) { if (o == null) break; o = o[k]; }
    console.log(o === undefined || o === null ? "" : (typeof o === "object" ? JSON.stringify(o) : String(o)));
  ' "$BODY" "$1"
}

check() { # check "description" expected actual
  if [ "$2" = "$3" ]; then
    echo "  PASS  $1"
    PASS=$((PASS + 1))
  else
    echo "  FAIL  $1   (expected: $2, got: ${3:-nothing})"
    FAIL=$((FAIL + 1))
  fi
}

uuid() { node -e 'console.log(require("crypto").randomUUID())'; }

# --- 0. is the API up? ---------------------------------------------------------------------
echo "Checking $API"
call GET /health
if [ "$STATUS" = "000" ]; then
  echo "  FAIL  API is not reachable. Start it with: npm run dev:api"
  exit 1
fi

echo ""
echo "1. Health and projects"
check "GET /health returns 200" 200 "$STATUS"
check "health body says ok" ok "$(json status)"

NAME="smoke-test-$(date +%s)"
call POST /projects "{\"name\":\"$NAME\"}"
check "POST /projects returns 201" 201 "$STATUS"
PROJECT_ID="$(json id)"
KEY="$(json projectKey)"
check "project key starts with pk_" pk_ "${KEY:0:3}"

call POST /projects '{"name":""}'
check "empty project name is rejected (400)" 400 "$STATUS"

call GET /projects
check "GET /projects returns 200" 200 "$STATUS"

echo ""
echo "2. Sessions"
SID="smoke-session-$(date +%s)"
call POST /sessions "{\"projectKey\":\"$KEY\",\"sessionId\":\"$SID\",\"url\":\"http://localhost:5174/\",\"userAgent\":\"Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36\"}"
check "POST /sessions returns 201" 201 "$STATUS"

call POST /sessions "{\"projectKey\":\"pk_wrong\",\"sessionId\":\"$SID\"}"
check "unknown project key is rejected (401)" 401 "$STATUS"

echo ""
echo "3. Event ingestion"
T="$(node -e 'console.log(Date.now())')"
BATCH_ID="$(uuid)"
BATCH="{\"batchId\":\"$BATCH_ID\",\"projectKey\":\"$KEY\",\"sessionId\":\"$SID\",\"events\":[
  {\"type\":\"rrweb\",\"timestamp\":$T,\"data\":{\"type\":4,\"timestamp\":$T,\"data\":{\"href\":\"http://localhost:5174/\",\"width\":1000,\"height\":700}}},
  {\"type\":\"rrweb\",\"timestamp\":$T,\"data\":{\"type\":2,\"timestamp\":$T,\"data\":{\"node\":{\"type\":0,\"childNodes\":[]},\"initialOffset\":{\"top\":0,\"left\":0}}}},
  {\"type\":\"navigation\",\"timestamp\":$((T + 1)),\"data\":{\"from\":null,\"to\":\"http://localhost:5174/\",\"trigger\":\"load\",\"title\":\"Test\"}},
  {\"type\":\"click\",\"timestamp\":$((T + 2000)),\"data\":{\"x\":10,\"y\":20,\"target\":\"button#cta\",\"url\":\"http://localhost:5174/\"}}
]}"
call POST /events/batch "$BATCH"
check "POST /events/batch returns 201" 201 "$STATUS"
check "4 events received" 4 "$(json received)"

call POST /events/batch "$BATCH"
check "same batch again returns 200 (idempotent)" 200 "$STATUS"
check "second response says duplicate" duplicate "$(json status)"

call POST /events/batch "{\"batchId\":\"$(uuid)\",\"projectKey\":\"$KEY\",\"sessionId\":\"$SID\",\"events\":[]}"
check "empty events array is rejected (400)" 400 "$STATUS"

call POST /events/batch "{\"batchId\":\"$(uuid)\",\"projectKey\":\"pk_wrong\",\"sessionId\":\"$SID\",\"events\":[{\"type\":\"click\",\"timestamp\":$T,\"data\":{}}]}"
check "batch with wrong project key is rejected (401)" 401 "$STATUS"

# 200 KB body against a route limited to 100 KB
node -e 'process.stdout.write(JSON.stringify({name: "a".repeat(200000)}))' > "$BIG"
call POST /projects "@$BIG"
check "oversized body is rejected (413)" 413 "$STATUS"

echo ""
echo "4. Session list, detail, timeline and replay"
call GET "/sessions?projectId=$PROJECT_ID"
check "GET /sessions returns 200" 200 "$STATUS"
check "project has exactly 1 session" 1 "$(json total)"
check "session event count is 4" 4 "$(json data.0.eventCount)"
check "session page count is 1" 1 "$(json data.0.pageCount)"
check "duration is 2s" 2000 "$(json data.0.durationMs)"
check "browser parsed as Chrome" Chrome "$(json data.0.browser)"
check "OS parsed as Windows" Windows "$(json data.0.os)"
check "status is active right after activity" active "$(json data.0.status)"

call GET "/sessions/$SID"
check "GET /sessions/:id returns 200" 200 "$STATUS"

call GET "/sessions/$SID/events?types=click,navigation"
check "timeline events return 200" 200 "$STATUS"
check "timeline has 2 events (rrweb filtered out)" 2 "$(node -e 'const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(o.data.length)' "$BODY")"
check "timeline is chronological (navigation first)" navigation "$(json data.0.type)"

call GET "/sessions/$SID/replay"
check "GET /sessions/:id/replay returns 200" 200 "$STATUS"
check "replay has a full snapshot" true "$(json meta.hasFullSnapshot)"
check "replay has 2 rrweb events" 2 "$(json meta.eventCount)"
check "replay order: Meta (type 4) comes first" 4 "$(json events.0.type)"
check "replay order: FullSnapshot (type 2) second" 2 "$(json events.1.type)"

call GET "/sessions/does-not-exist/replay"
check "replay of unknown session returns 404" 404 "$STATUS"

echo ""
echo "5. Session end and origin allowlist"
call POST "/sessions/$SID/end" "{\"projectKey\":\"$KEY\"}"
check "POST /sessions/:id/end returns 200" 200 "$STATUS"
call PATCH "/sessions/$SID/end" "{\"projectKey\":\"$KEY\"}"
check "PATCH /sessions/:id/end returns 200" 200 "$STATUS"
call GET "/sessions/$SID"
check "status becomes ended" ended "$(json status)"

call PATCH "/projects/$PROJECT_ID" '{"allowedOrigins":["http://localhost:5174"]}'
check "setting allowed origins returns 200" 200 "$STATUS"

call POST /events/batch "$BATCH"
check "request with no Origin is blocked (403)" 403 "$STATUS"
call POST /events/batch "$BATCH" "Origin: http://evil.example.com"
check "request from another origin is blocked (403)" 403 "$STATUS"
call POST /events/batch "$BATCH" "Origin: http://localhost:5174"
check "request from the allowed origin works (200)" 200 "$STATUS"

# --- summary ------------------------------------------------------------------------------
rm -f "$BODY" "$BIG"
echo ""
echo "Result: $PASS passed, $FAIL failed"
echo "Clean up the test data in pgAdmin with:  DELETE FROM projects WHERE name LIKE 'smoke-test-%';"
[ "$FAIL" -eq 0 ]
