# Known limitations

## Recording
- **Masking covers only what the rules cover.** Text that is not an input and not marked with `data-tracker-mask` or `data-tracker-block` is recorded.
- **Events not yet batched live in memory.** A browser crash can lose up to about 5 seconds of events.
- **A permanently rejected batch is dropped** (wrong key, blocked origin, too large). The SDK only warns in debug mode.
- **The beacon on tab close is capped at about 64 KB.** A larger final batch is kept and sent on the next visit of that browser.
- **Canvas, cross-origin iframes and shadow DOM** are not recorded faithfully by rrweb in every case. The SDK does not record video or audio.
- **rrweb 2.x is a pre-release** (`2.0.0-alpha.18`). Upgrade carefully and re-test replay.
- **No plain `<script>` tag build.** The SDK needs a bundler.
- **Sessions are per browser tab** and anonymous. There is no `identify()` for users or roles yet.
- **Screenshots** are redrawn by html2canvas, so some CSS or cross-origin images may look different, and `<select>` values are not masked in them.

## Replay
- A replay needs a full page snapshot. If the first batch of a session is rejected, that session cannot be replayed.
- Replays are limited to 100,000 events.
- `active` / `ended` status is approximate: a session counts as active if it sent data in the last 90 seconds.
- Duration uses the visitor's clock. A visitor with a wrong clock shows a wrong duration.

## Security
- The project key is public. The origin allowlist only reduces misuse; a script that fakes headers can still send data to a project whose key it knows.
- The login token lives in `sessionStorage`, so a script injected into the dashboard could read it.
- There is one admin role. No per-project permissions and no password reset flow.
- Rate limits are counted in memory per API process, so they reset on restart and are not shared between several API instances.
- Screenshot files are stored in a local folder by default, or in ImageKit when `STORAGE_DRIVER=imagekit`. Other cloud providers (S3) are not implemented; `api/src/services/storage.ts` is the place to add them. ImageKit's free plan has monthly bandwidth and storage limits, so check them against your usage.

## Operations
- No automatic test for the replay in a real browser (see the checklist in `docs/TESTING.md`).
- Retention (`npm run purge`) must be scheduled by hand.
- Event tables will grow quickly. Plan for archiving or partitioning if traffic is high.
- Deployment is documented for a plain Node server. Docker files are not included.
