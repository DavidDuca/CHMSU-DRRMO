# Production Readiness Checklist

**Legend:** ✅ verified in this build (with how) · ☐ you must do it (needs your accounts, domain or decisions).

## A. Code quality gates (re-run before each release)

| | Check | Command / evidence |
|---|---|---|
| ✅ | No type errors in server or client | `npm run typecheck` |
| ✅ | ESLint clean with zero warnings | `npm run lint` |
| ✅ | Production builds succeed from a clean checkout using the exact Render/Vercel commands | tested in a clean copy with `NODE_ENV=production` |
| ✅ | Lockfile matches `package.json` | `npm ci` from a clean copy |
| ✅ | 0 known vulnerabilities in all dependencies | `npm audit` |
| ✅ | One copy of React (a duplicate would crash in the browser) | `npm ls react react-dom` shows only 18.3.1 (`overrides` in root `package.json`) |
| ✅ | Server tests incl. real MongoDB (workflows, permissions, notifications, worker, analytics, retention, erasure) | `RUN_DB_TESTS=true … npm test --workspace server` |
| ✅ | Client tests | `npm test --workspace client` |
| ✅ | Documentation matches the code (routes, schema, environment variables) | enforced by `docs.test.ts` |
| ✅ | Whole lifecycle in a real browser, desktop and mobile, in both cross-origin and same-origin-proxy modes | `./e2e/run.sh` and `E2E_PROXY=1 ./e2e/run.sh`: 27/27 steps |
| ☐ | Re-run all of the above on your machine/CI before the first deployment | `TESTING_GUIDE.md` |

## B. Functional acceptance (the 23 steps in the specification)

| | |
|---|---|
| ✅ | Steps 1–23 (sign-in → Student ID → report with building/floor/room and photos → both timestamps → stored in MongoDB → images in Cloudinary → DRRMO email → review → verify → severity → publish → campus-wide email → Campus Hazards → reporter updates → response → in progress → resolved → closed → full history) pass in the browser test, with Google sign-in and Cloudinary replaced by fakes |
| ☐ | The same 23 steps pass on your **deployed** system with real Google, Cloudinary and Resend (`DEPLOYMENT_GUIDE.md` §9), **including on an iPhone in Safari** |

## C. Security

| | Item |
|---|---|
| ✅ | Roles enforced on the server for every endpoint; students cannot reach admin endpoints, change statuses, or read others' unpublished reports; nobody can grant themselves a role; the last admin cannot be removed |
| ✅ | httpOnly signed session cookie; role/status re-read per request; CSRF header; strict CORS; helmet headers incl. HSTS; three rate limits |
| ✅ | Input validation and HTML stripping; uploads checked by real file signature, type, size and count; no files written to the server disk |
| ✅ | Email templates escape all user text; reports of other people never appear in the public feed |
| ✅ | The server refuses to start with: weak `JWT_SECRET`, insecure cross-site cookie settings, no Google client id in production, the silent `console` email provider in production, Resend without a key |
| ✅ | The frontend build fails without `VITE_API_URL`; the production bundle contains no `localhost` address |
| ✅ | No secrets in the repository: `.env` files are git-ignored and only `.env.example` placeholders are committed |
| ☐ | Strong, unique `JWT_SECRET`; strong Atlas password; Atlas network access restricted to Render's outbound IPs if possible |
| ☐ | `ALLOWED_EMAIL_DOMAINS` set to your institutional domain |
| ☐ | Review who holds the administrator role; enable 2-step verification on those Google accounts and on the Atlas, Render, Vercel, Cloudinary, Resend and DNS accounts |
| ☐ | Optional: Content-Security-Policy header on the frontend once URLs are final (`DEPLOYMENT_GUIDE.md` §7) |

## D. Configuration and integrations

| | Item |
|---|---|
| ☐ | Domains decided (`DEPLOYMENT_GUIDE.md` §0): same-site subdomains or proxy mode; **not** unrelated default domains |
| ☐ | Atlas: dedicated app user, tier **M10+ with backups** for production, region near Render |
| ☐ | Google: OAuth client with the exact site origin; consent screen published (External) with privacy-policy link |
| ☐ | Cloudinary credentials work (`npm run test-storage`) |
| ☐ | Selected email provider (Resend or SMTP): credentials configured, test email delivered (`npm run send-test-email`), and campus alert not landing in spam (SPF/DKIM for the configured sending domain) |
| ☐ | Render: paid instance (no sleeping), health check path set, dedicated worker if you want mail delivery independent of web restarts |
| ☐ | `CLIENT_URL` equals the real website origin; `COOKIE_SECURE=true`; `COOKIE_SAMESITE` matches your option |
| ☐ | Replace the **placeholder** buildings/rooms and review categories and responsible units |
| ☐ | Import the authorized student roster (or accept that every new student needs manual approval) |
| ☐ | First administrator created; DRRMO staff accounts created |

## E. Data protection and operations

| | Item |
|---|---|
| ✅ | Image retention command with dry run, retry of failures and audit trail; erasure/anonymization command; create-admin recovery command, all tested against a real database |
| ✅ | Audit log records sign-ins, every report action, role/status changes, catalog and settings changes, email retries, retention runs |
| ☐ | Backups enabled and **one restore tested** (`OPERATIONS.md` §1) |
| ☐ | Retention period chosen with your records officer and scheduled (`OPERATIONS.md` §2) |
| ☐ | DPO named; privacy notice published; processor agreements and NPC steps handled (`DATA_PRIVACY.md` §9) |
| ☐ | External uptime monitor on `/api/v1/health`; someone owns the DRRMO "Email delivery" page after each published hazard |
| ☐ | Calendar reminders: yearly roster import, quarterly restore test, monthly `npm audit` and failed-email review |

## F. Known limitations to accept or plan for

* Google is the only sign-in method.
* Notifications inside the app refresh by polling (about once a minute), not push.
* Emails already sent cannot be recalled; a wrongly published hazard can be withdrawn and corrected.
* Photos in Cloudinary are reachable by anyone who has the URL.
* Reports are never deleted from the UI (by design); photos are removed by the retention policy and personal data by `anonymize-user`.
* Proxy mode (option B) is untested for very large uploads: verify with real photos.
* Real-world throughput and email deliverability depend on your Resend plan and DNS setup.
