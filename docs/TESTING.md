# Testing

## Automated

| Command | What it covers | Needs |
|---|---|---|
| `npm run test:sdk` | Delivery queue (batching, retry, beacon, outbox), privacy rules, helpers | Nothing. The browser is faked. |
| `npm run test:api` | Login protection, invalid key, disallowed origin, oversized payloads, data isolation between two projects, idempotency, replay order and the no-snapshot case, a 2700 event session, screenshots | A running API in development mode and an admin account |
| `npm test` | Both | Same |
| `bash check.sh` | A quick smoke test with PASS/FAIL lines (also covers CORS and deletion) | Same as above |
| `npm run typecheck` | TypeScript type checks of the API, SDK and dashboard | Nothing |

Running the API tests:

```bash
# Git Bash
ADMIN_EMAIL=you@company.com ADMIN_PASSWORD='your-password' npm run test:api
```
```powershell
# PowerShell
$env:ADMIN_EMAIL='you@company.com'; $env:ADMIN_PASSWORD='your-password'; npm run test:api
```

Test data is called `e2e-...`. Sessions are deleted at the end. Remove the leftover projects with
`DELETE FROM projects WHERE name LIKE 'e2e-%';`.

The API tests expect development mode. In production, projects without allowed origins are refused on purpose.

## Manual drills (what automated tests cannot do)

### API downtime and recovery
1. Open the test site in a new tab with the console open.
2. Stop the API (`Ctrl+C` in its window). Click and scroll for about 30 seconds.
   The Network tab shows failed `/events/batch` requests. In Application > IndexedDB > `tracker-outbox` you see batches waiting.
3. Start the API again. Within about a minute (or immediately on a browser `online` event) the batches are sent and the outbox empties.
4. Check: `SELECT count(*) FROM event_batches WHERE session_id = '<id>';` and replay the session. Nothing is missing and nothing is duplicated.

### Network loss without stopping the API
In the browser DevTools Network tab set throttling to **Offline**, click around, then set it back to **No throttling**. The outbox drains the same way.

### Closing the tab
Click once, close the tab immediately, then check that `sessions.ended_at` is set and the last events arrived.

### Replay acceptance checklist
Record a session on the test site (click, scroll, type in fields, use the Pricing and Account buttons, take the three screenshots), then in the dashboard:
- [ ] The session appears in the list with plausible duration, pages and browser.
- [ ] The player plays, pauses and seeks; the page looks like the test site.
- [ ] Typed text shows as stars, the blocked box is empty, the masked sentence shows stars.
- [ ] Clicking a timeline row jumps the player to that moment.
- [ ] The three screenshots appear on this session and on no other.
- [ ] The timeline URL for the Account page has no `?token=...`.
- [ ] `node scripts/verify-privacy.mjs <sessionId> "<what you typed>"` says `absent` for everything.

## What is not tested automatically
- Visual correctness of the replay inside a real browser (use the checklist above).
- Behaviour on mobile browsers.
- Load testing.
