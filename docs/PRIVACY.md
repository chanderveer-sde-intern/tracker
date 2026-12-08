# Privacy, consent, retention and deletion

These are working notes for the team, not legal advice. Have your privacy or legal contact review them
before recording real users.

## 1. What is collected

| Data | Detail |
|---|---|
| Page recording (rrweb) | A copy of the page structure and every change to it, so the visit can be replayed |
| Interactions | Clicks (position and a short element path), scroll depth, page changes |
| Page URLs | Without the `?query` part by default (the `#hash` is kept) |
| Technical info | Browser and OS text (user agent), time stamps, a random session ID |
| Screenshots | Only when the website's code calls `captureScreenshot()` |

Not collected: names, email addresses, IP addresses (the API uses the IP in memory for rate limiting; request logs may contain it), cookies, localStorage, network traffic.

## 2. What is masked or blocked (in the visitor's browser, before sending)

- Everything typed into inputs, textareas and selects is replaced with `***` (`maskAllInputs`, default on).
- Password fields are masked even when the website turns other masking off.
- Inputs with `autocomplete` values `cc-*`, `one-time-code`, `new-password` and `current-password` are blocked completely.
- Any element with `data-tracker-block` is hidden (an empty grey box in the replay, left out of screenshots).
- Any element with `data-tracker-mask` has its text replaced with `***`. `privacy: { maskAllText: true }` does this for the whole page.
- Screenshots are taken from a copy of the page with the same rules applied.

Website owners must add `data-tracker-block` or `data-tracker-mask` to anything sensitive that is not an input, for example chat messages, personal details shown as text, and payment summaries.

Verify the setup after every change: `node scripts/verify-privacy.mjs <sessionId> "<value you typed>" ...`

## 3. Consent and notice

The SDK records nothing until `initTracker` runs, so start it only after consent where the law or your policy requires it:

```ts
if (userAgreedToRecording) {
  const tracker = initTracker({ projectKey, endpoint });
  // user withdraws consent later:
  // tracker.stop();
}
```

Suggested notice text for website owners (adapt it):

> We record how you use this site (clicks, scrolling and page views) to find and fix problems and improve the product.
> Text you type into forms, passwords and payment details are not recorded. Recordings are kept for 30 days and are only
> visible to our staff. [Accept] [Decline] — Contact: privacy@yourcompany.example

Also add a line to the privacy policy: what is recorded, why, how long it is kept, who can see it, and how to request deletion.

## 4. Retention

- Sessions with no activity for `RETENTION_DAYS` (default 30) are removed together with their events and screenshot files.
- Preview: `npm run purge -- --dry-run`  (from the `api` folder). Delete: `npm run purge`.
- Run it daily. Windows: Task Scheduler running `npm run purge` in the api folder. Linux: a daily cron entry.

## 5. Deletion on request

- One visit: open the session in the dashboard and press Delete session. It removes the session, its events, its batches and the screenshot files.
- By API: `DELETE /sessions/:id` with the admin token.
- Because sessions are anonymous (random IDs), the person must tell you roughly when they visited, or give you the session ID, so you can find the recording.

## 6. Access control

- The dashboard and all read, delete and project-management endpoints require an admin login (JWT, expires after `JWT_EXPIRES_IN`, default 8 hours).
- Admin accounts are created from the command line: `npm run create-admin -- <email> "<password>"` (password at least 10 characters). Passwords are stored as scrypt hashes.
- SDK endpoints only accept requests that carry a valid project key from an allowed origin. In production a project with no allowed origins is rejected.
- Admin endpoints only send CORS headers to origins listed in `DASHBOARD_ORIGINS`.

## 7. Known limits

- Masking protects what the rules cover. Text on the page that is not marked and is not an input is recorded.
- The project key is public (it sits in the website's code). The origin allowlist reduces misuse but cannot stop a script that fakes headers.
- The login token is kept in the browser's sessionStorage, so a script injected into the dashboard could read it. Keep the dashboard free of third-party scripts.
- Recordings made before masking was added are not changed. Delete them.
- Screenshot files are stored on the API server's disk (`STORAGE_DIR`). Back them up and protect that folder like the database.

## 8. Screenshot storage with ImageKit (optional)

With `STORAGE_DRIVER=imagekit` the screenshot files are stored by a third party (ImageKit) instead of on the API server.
- Masking is applied in the visitor's browser before the screenshot is uploaded, exactly as for local storage.
- Files are uploaded as **private**. A plain link to them does not work. Only the API can read them (through short-lived signed links), and the dashboard receives them from the API after the admin login.
- Deleting a session (button, API or `npm run purge`) deletes the file from ImageKit too.
- Cached copies can remain on ImageKit's delivery network for a short time after deletion.
- ImageKit is now a data processor. Check where it stores data, review its terms, and mention it in your privacy notice if your users' region requires that.
- The ImageKit private key lives only in `api/.env` on the server. Rotate it if it is ever exposed.
