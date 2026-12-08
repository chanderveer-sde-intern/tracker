# Demo script (about 6 minutes)

## Before recording
- Services running: PostgreSQL, `npm run dev:api`, `npm run dev:dashboard`, `npm run dev:site`.
- Delete old test data, or use a fresh project. Close unrelated windows and notifications.
- Have an admin account and the project key ready. Browser zoom 110%.
- Windows: record with **Win + G** (Xbox Game Bar > Capture), or OBS. Record the browser window with your voice.

## Script

| Time | Show | Say |
|---|---|---|
| 0:00 | Dashboard login | "This is a session replay tool, like a security camera for websites. An SDK records visits, an API stores them, and this dashboard replays them." |
| 0:30 | Projects page: create "Demo shop" with allowed origin `http://localhost:5174` | "Each website is a project with its own public key and a list of allowed origins." |
| 1:00 | Put the key into `test-site/.env`, restart the test site | "The test site installs the SDK like a customer would, with just the key and the API address." |
| 1:30 | Open the test site. Type in the email, password and card fields. Click Pricing, Account. Scroll. Press the three screenshot buttons | "While I use the site, the SDK records clicks, scrolling, page changes and the page itself. Typed text and card numbers are masked in the browser, before anything is sent." |
| 2:30 | Console / Network tab: `/events/batch` returns 201 | "Events go out in batches with a unique ID, so retries are safe." |
| 3:00 | Dashboard > Sessions: the new session, duration, pages, browser | "The list shows duration, status, pages and device." |
| 3:30 | Open the session. Press play, pause, drag the seek bar | "The replay is rebuilt from a snapshot plus the changes." |
| 4:15 | Point at the stars in the inputs and the empty blocked box | "Password and card values never reach the server. I can prove it:" run `verify-privacy.mjs` |
| 4:45 | Click a timeline row; open the screenshots and click "Jump to ..." | "The timeline and screenshots are linked to the replay." |
| 5:15 | Offline demo: stop the API, click for 15 s, start it, show the session fills in | "If the connection drops, batches wait in the browser's IndexedDB and are sent when it returns, without duplicates." |
| 5:45 | `npm test` result, then `/docs` | "Automated tests cover the queue, security, isolation and replay order. The API is documented with OpenAPI." |
| 6:00 | Close | "Known limitations are listed in the docs." |
