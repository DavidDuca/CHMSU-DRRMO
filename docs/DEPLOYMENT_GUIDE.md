# Manual Deployment Guide

You deploy this yourself. **Nothing in this repository deploys automatically, and nothing has been deployed.** Follow the steps in order. Budget about 2 hours the first time. The menus of Atlas, Google Cloud, Cloudinary, Resend, Render and Vercel change now and then; the *settings* named here are what matter, even if a button is labelled slightly differently.

> **What was and was not verified before you got this.** The backend and frontend builds, the exact build/start commands in this guide, the production start-up checks, the whole 23-step lifecycle in a real browser (against a real MongoDB, in both deployment shapes described below) and 130+ automated tests were run. **Not** run, because they need your accounts: real Google sign-in, real Cloudinary uploads, real Resend delivery, and the cookie behaviour between your actual Vercel/Render domains. Section 9 is the checklist that covers exactly those.

## 0. Decide your domains first (this prevents the most common failure)

The session cookie is set by the API. If the website and the API are on **unrelated domains** (for example `hazard.vercel.app` and `hazard-api.onrender.com`), browsers treat the cookie as a *third-party cookie*. **Safari (every iPhone) blocks those**, and some other browsers do in private mode, so affected students could sign in but never stay signed in. Choose one:

| Option | Setup | Pros / cons |
|---|---|---|
| **A. Custom subdomains of one domain (recommended)** | e.g. site `hazard.chmsu.edu.ph`, API `hazard-api.chmsu.edu.ph` (two names under the same registrable domain). `COOKIE_SAMESITE=lax`, `VITE_API_URL=https://hazard-api.chmsu.edu.ph`. | Works in every browser, no proxy limits. Needs someone who can add DNS records for the university domain. |
| **B. Vercel proxies `/api` to Render (no custom domain needed)** | Rename `client/vercel.proxy.example.json` to `client/vercel.json` and put your Render host in it. `VITE_API_URL=/`, `COOKIE_SAMESITE=lax`. The browser only ever talks to the Vercel domain. | Works on default domains. **Untested limit:** confirm in Section 9 that a report with 5 photos of ~5 MB uploads through the proxy; if it fails, lower `MAX_IMAGE_SIZE_MB`/`MAX_IMAGES_PER_REPORT` or use option A. |
| **C. Unrelated domains** (`COOKIE_SAMESITE=none`) | Works in Chrome/Edge/Firefox normal mode. | **Broken in Safari/iPhone. Not recommended.** |

Pick A or B now. The rest of this guide marks where they differ. With option A, decide both hostnames before you start so every service can be configured with its final URL.

## 1. MongoDB Atlas

1. Create an account at mongodb.com/atlas, then an **organization → project** (e.g. "CHMSU Hazard System").
2. **Create a cluster.** M0 (free) is fine for a pilot but has **no backups**; use **M10 or larger** for production so automatic backups exist (see `OPERATIONS.md`). Pick a region close to your Render region (Singapore for the Philippines).
3. **Database Access → Add New Database User:** username + a long random password (avoid special characters, or URL-encode them), role **Read and write to any database** (or `readWrite` on `chmsu_hazard` only). Do **not** use your Atlas login for the app.
4. **Network Access → Add IP Address.** Best: add the Render service's **outbound IP addresses** (Render dashboard → your service → Connect → Outbound). Simpler: `0.0.0.0/0` (anywhere), which is only acceptable with a strong password.
5. **Connect → Drivers** and copy the connection string. Replace `<password>` and **add the database name** before the `?`:
   ```
   mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/chmsu_hazard?retryWrites=true&w=majority
   ```
   This is your `MONGODB_URI`. The app creates collections and indexes by itself on first start.

## 2. Google sign-in (OAuth)

The app uses Google Identity Services: the browser gets an ID token and the API verifies it. There is **no redirect flow**, so **no "Authorized redirect URI" is needed**. You only register the website's address.

1. Go to console.cloud.google.com, create a **project** (e.g. "CHMSU Hazard System").
2. **APIs & Services → OAuth consent screen** (Google may call it "Google Auth platform → Branding"):
   * User type **Internal** if your students/staff all sign in with a Google Workspace domain you control (only that organization can sign in); otherwise **External**.
   * App name, support email, the CHMSU logo, and your **privacy policy** link (see `DATA_PRIVACY.md` for a template).
   * Scopes: only the defaults (`openid`, `email`, `profile`). No sensitive scopes, so no Google verification review is needed for these.
   * If External: **publish the app** ("In production"). In "Testing" mode only listed test users can sign in.
3. **Credentials → Create credentials → OAuth client ID → Web application.**
   * **Authorized JavaScript origins** (no paths, no trailing slash): your website origin, e.g. `https://hazard.chmsu.edu.ph`, plus `http://localhost:5173` for local development. Add `https://<project>.vercel.app` too if you will test there.
   * **Authorized redirect URIs:** leave empty.
4. Copy the **Client ID** (`…apps.googleusercontent.com`). It is used twice: `GOOGLE_CLIENT_ID` on Render and `VITE_GOOGLE_CLIENT_ID` on Vercel. (A Client ID is public; the secret is not used.)
5. Google can take a few minutes to start accepting new origins.

Optional but recommended: set `ALLOWED_EMAIL_DOMAINS` on Render (e.g. `chmsu.edu.ph`) so only institutional accounts can sign in.

## 3. Cloudinary (photos)

1. Create an account at cloudinary.com.
2. Dashboard → **Product Environment Credentials**: copy **Cloud name**, **API Key**, **API Secret**.
3. Nothing else to configure: the API uploads with its own credentials (no unsigned presets), into the folder `CLOUDINARY_FOLDER`.

You will test the credentials in Section 5.

## 4. Email provider (Resend, Gmail API, or SMTP/Nodemailer)

### Resend
1. Create an account at resend.com.
2. **Domains → Add Domain** (a domain or subdomain you control, e.g. `mail.chmsu.edu.ph`). Add the **DNS records** Resend shows (SPF, DKIM, and optionally DMARC) at your DNS provider and wait until the domain shows **Verified**. *Without a verified domain Resend only delivers to your own address, so campus alerts to students will not work.*
3. **API Keys → Create API Key** with *Sending access* for that domain. Copy it once (`re_…`): this is `RESEND_API_KEY`.
4. Choose the sender: `EMAIL_FROM="CHMSU DRRMO <noreply@mail.chmsu.edu.ph>"` (the address must be on the verified domain).
5. Resend's default limit is 2 requests/second; the worker sends up to 100 emails per request, so a campus of ~10,000 students gets an alert within a few minutes. (Check Resend's plan limits for daily/monthly volume: a campus-wide alert sends one email per student.)

### SMTP alternative (Nodemailer)
Set `EMAIL_PROVIDER=nodemailer`, `SMTP_HOST`, and `EMAIL_FROM` in the server environment. `SMTP_PORT` defaults to 587; port 465 defaults to implicit TLS. For other ports, STARTTLS is required by default. Set both `SMTP_USER` and `SMTP_PASS` if the relay requires authentication. The SMTP relay must accept the configured sender. Keep these values private and check the relay's sending limits before enabling campus-wide alerts.

### Gmail API alternative (demo and small-volume use)
The Gmail API sends over HTTPS, so it works on hosts that block outbound SMTP. It does not need a custom domain, but mail comes from a dedicated Gmail mailbox. This is a demo route, not a bulk campus-mail service: consumer Gmail may block sending after more than 500 emails in a day. Google classifies `gmail.send` as a sensitive OAuth scope, and refresh tokens for an external app left in **Testing** expire after 7 days.

1. Create or choose a Gmail mailbox used only for system notifications.
2. In Google Cloud, create a **separate project** for the sender (do not reuse the student sign-in OAuth app), enable the **Gmail API**, configure the OAuth consent screen as **External / Testing**, and add the sender mailbox as a test user. Add the `https://www.googleapis.com/auth/gmail.send` scope. The sender mailbox—not students—grants this permission.
3. Create a **Web application** OAuth client and add this exact authorized redirect URI: `http://localhost:3001/oauth2callback`.
4. Put the OAuth client ID and secret in local `server/.env` as `GMAIL_CLIENT_ID` and `GMAIL_CLIENT_SECRET`. Run `npm run gmail-oauth --workspace server`, open the printed Google URL, and authorize the dedicated sender mailbox. The local callback prints a refresh token; copy it directly to Render as `GMAIL_REFRESH_TOKEN`. Never commit it or share it.
5. In Render → Environment set `EMAIL_PROVIDER=gmail-api`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_SENDER_EMAIL` (the mailbox that authorized the app), and optionally `GMAIL_SENDER_NAME` / `EMAIL_REPLY_TO`. Do not set `EMAIL_FROM` for this provider. Save and redeploy.
6. Test with `npm run send-test-email --workspace server -- you@example.com`. In Testing mode, repeat the local authorization and update Render's refresh token at least every 7 days. Publishing the OAuth app for longer-lived use may require Google's sensitive-scope verification.

See Google's [Gmail API send guide](https://developers.google.com/workspace/gmail/api/guides/sending), [OAuth refresh-token expiration rules](https://developers.google.com/identity/protocols/oauth2#expiration), and [Gmail sending limits](https://support.google.com/mail/answer/22839).

### Turning email ON (and why it may look "not working")

Emails are only **sent** when the server runs with `EMAIL_PROVIDER=resend`, `EMAIL_PROVIDER=nodemailer`, or `EMAIL_PROVIDER=gmail-api`. In `console` mode (the local-development default, and the temporary setting used to get a first deployment running without a domain) the server **only writes each email to its log, and nothing is delivered**. The DRRMO dashboard and the Notifications page show an orange **"Emails are NOT being delivered"** banner while the server is in that mode.

To turn it on:
1. Resend account → **verify a domain** you control (Section 4, step 2). Until a domain is verified, Resend delivers only to the email address of your own Resend account, so students would never receive anything.
2. On Render → Environment set: `EMAIL_PROVIDER=resend`, `RESEND_API_KEY=re_…`, `EMAIL_FROM="CHMSU DRRMO <noreply@your-verified-domain>"`, and **delete** `ALLOW_CONSOLE_EMAIL`. Save (Render redeploys).
3. Test from your computer: `npm run send-test-email --workspace server -- you@example.com`, then trigger a real one (submit a report: DRRMO should receive "New hazard report").
4. Watch **DRRMO → Notifications → Email delivery**: rows should turn **sent**. Failed rows show the provider's error and can be retried.

For Nodemailer, set `EMAIL_PROVIDER=nodemailer`, `SMTP_HOST`, `SMTP_PORT` (if not 587), `SMTP_SECURE` (if needed), `SMTP_USER` / `SMTP_PASS` (if authentication is required), and `EMAIL_FROM` in the server environment, then redeploy. Test it with the same `send-test-email` command; it uses whichever provider is selected.

For Gmail API, complete the steps above and test with the same `send-test-email` command. It avoids SMTP port blocks but is subject to the sender account's daily limits and 7-day token expiry while the OAuth app remains in Testing.

*Testing before you own a domain:* set `EMAIL_FROM="CHMSU DRRMO <onboarding@resend.dev>"`. Resend then delivers **only to your own account's email**, which is enough to see the whole pipeline work (sign in with that same email for your test student/DRRMO accounts). Every other recipient's email will show as **failed** until a real domain is verified.

Emails queued while the server was in `console` mode were recorded as sent (they only went to the log) and are **not** re-sent when you switch. Only new events send real mail.

## 5. Test your credentials from your own computer (before deploying)

```bash
git clone <your repo> && cd chmsu-campus-hazard-system
npm ci
cp server/.env.example server/.env        # then fill in MONGODB_URI, JWT_SECRET, CLOUDINARY_*, and the selected email provider's settings
npm run test-storage --workspace server               # uploads a tiny image to Cloudinary and deletes it
npm run send-test-email --workspace server -- you@example.com     # needs a configured real provider in server/.env
```
Both commands print a clear success or error. Fix problems here, not after deploying. Then load the starting data (categories, responsible units, **two placeholder buildings**):
```bash
npm run seed --workspace server           # safe to run again: it never creates duplicates
```
(Seeding writes to whatever `MONGODB_URI` points at, so run it against your Atlas database, not a local one, if that is where production lives.)

## 6. Render (the API)

**Recommended: Blueprint.** New → Blueprint → connect your GitHub repo → Render reads `render.yaml`. Enter the values marked "sync: false". **Or manually:** New → Web Service with:

| Setting | Value |
|---|---|
| Repository / branch | your repo / `main` |
| Root Directory | *(leave empty: the repo root. The project uses npm workspaces.)* |
| Runtime | Node, environment variable `NODE_VERSION=22` |
| Build Command | `npm ci --include=dev --workspace server && npm run build --workspace server` |
| Start Command | `npm run start --workspace server` |
| Health Check Path | `/api/v1/health` |
| Region | Singapore (near your Atlas region) |
| Instance type | **Starter or higher** for production. Free instances go to sleep when idle (the first request after a pause is slow and queued emails are delayed). |

> **`--include=dev` is required.** Render sets `NODE_ENV=production` during the build, which would otherwise skip the TypeScript compiler and the build fails. This exact command pair was tested in a clean copy of the repository.

**Environment variables** (full reference: `ENVIRONMENT_VARIABLES.md`):

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `CLIENT_URL` | your website URL, no trailing slash (`https://hazard.chmsu.edu.ph`) |
| `MONGODB_URI` | from Section 1 |
| `GOOGLE_CLIENT_ID` | from Section 2 |
| `JWT_SECRET` | 48+ random characters (`openssl rand -hex 48`); the Blueprint can generate it |
| `COOKIE_SECURE` | `true` |
| `COOKIE_SAMESITE` | `lax` for option A or B (`none` only for option C) |
| `ALLOWED_EMAIL_DOMAINS` | e.g. `chmsu.edu.ph` (recommended) |
| `BOOTSTRAP_ADMIN_EMAILS` | the Google email of the first administrator (Section 8) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | from Section 3 |
| `EMAIL_PROVIDER` | `resend`, `nodemailer`, or `gmail-api` (**production refuses to start with `console`**) |
| `RESEND_API_KEY`, SMTP settings, or Gmail OAuth settings; `EMAIL_FROM` for Resend/SMTP | from Section 4 |
| `RUN_WORKER_IN_PROCESS` | `true` (the web service sends the emails). For production use a **Background Worker** instead: uncomment it in `render.yaml` (start command `npm run start:worker --workspace server`) and set this to `false`. |

**Production CORS** is configured by `CLIENT_URL` (plus optional `CORS_EXTRA_ORIGINS`): only those origins can call the API. If a website is not listed, the API answers `403`.

**Custom domain (option A):** Render → Settings → Custom Domains → add `hazard-api.chmsu.edu.ph` and create the DNS record Render shows. Render issues the HTTPS certificate.

**Test the deployed API:** open `https://<your-api>/api/v1/health`. It must show `{"success":true,"data":{"status":"ok",…}}`. The Render logs show `MongoDB connected` and `API listening`. If the service stops at start-up, the log names the exact missing/unsafe setting.

## 7. Vercel (the website)

1. New Project → import the repo. Set:

| Setting | Value |
|---|---|
| Root Directory | `client` (keep "Include source files outside of the Root Directory" **on**, because the project is an npm workspace) |
| Framework Preset | Vite (auto-detected) |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Install Command | default. If the install fails because dependencies are not found, use `cd .. && npm ci` |

2. **Environment variables** (build-time; changing them needs a redeploy):

| Variable | Value |
|---|---|
| `VITE_API_URL` | option A: `https://hazard-api.chmsu.edu.ph` · option B: `/` · default Render domain: `https://<service>.onrender.com` |
| `VITE_GOOGLE_CLIENT_ID` | from Section 2 |

   **The build fails on purpose if `VITE_API_URL` is missing or malformed**, so you can never ship a site pointing at nothing. Nothing secret goes in `VITE_` variables.
3. Deploy. For option B, apply the `vercel.proxy.example.json` rename **before** deploying.
4. **Custom domain (option A):** Project → Settings → Domains → add `hazard.chmsu.edu.ph` and the DNS record shown.
5. Optional hardening once your URLs are final: add a Content-Security-Policy header in `client/vercel.json` allowing your own origin, `https://accounts.google.com/gsi/`, `https://*.googleusercontent.com` (profile pictures), `https://res.cloudinary.com` (photos) and your API origin. It is not shipped by default because the API origin differs per deployment.

### Install on a phone
The site must be served over HTTPS for installation. Android browsers that support web app installation show the native install prompt from **Install app** on the login screen or navigation menu. On iPhone/iPad, open the site in Safari, tap **Share → Add to Home Screen**. The installed app appears as **Bantay** and launches in standalone app display; no native app or URL typing is required. In **Submit Hazard**, **Take a photo** opens the device's camera capture flow where supported; the browser may ask for camera permission.

## 8. Connect everything, then create the first administrator

Check this table: it is the whole integration.

| Value | Must equal |
|---|---|
| Render `CLIENT_URL` | the exact website origin users type (https, no trailing slash) |
| Google "Authorized JavaScript origins" | that same origin |
| Vercel `VITE_API_URL` | the API URL (or `/` in option B) |
| Render `GOOGLE_CLIENT_ID` = Vercel `VITE_GOOGLE_CLIENT_ID` | the same Google client ID |
| Resend sender domain | the domain in `EMAIL_FROM` |

*With default domains you have a chicken-and-egg step:* deploy Render first, then Vercel with the Render URL, then go back and set `CLIENT_URL` on Render and the Google origin to the final Vercel URL.

**First administrator:** put your Google email in Render's `BOOTSTRAP_ADMIN_EMAILS`, redeploy, then **sign in with that Google account**. You become System Administrator the moment the account is created. This only applies to an email that has **not signed in before**. If it already has, or if you lose admin access later, run from any computer with the production `MONGODB_URI`:
```bash
npm run create-admin --workspace server -- you@example.com
```
**Then, as administrator, in Settings:**
1. **Locations:** rename the two *placeholder* buildings to the real ones, and add their floors and rooms. (Students only ever see what is here.)
2. **Hazard categories** and **Responsible units:** adjust the seeded lists to your office.
3. **Users and roles:** make DRRMO staff accounts (they sign in once with Google, then you change their role) and, if you have a class list, **import the authorized student roster** so Student IDs are verified automatically. Without a roster, every new student waits for a DRRMO officer to approve them.
4. **Alert rules:** choose whether severity *decreases* of published hazards are also emailed.

## 9. Production smoke test: this is your acceptance test

Use three Google accounts: a **student**, a **DRRMO** staff member, and the **administrator**. Use a private window for each, and **repeat the student steps on an iPhone in Safari**.

| # | Check | Expected |
|---|---|---|
| 1 | Open the site | The CHMSU sign-in page with the "Continue with Google" button (no red error box) |
| 2 | Sign in as the student | Asked for the Student ID; after entering it: verified instantly (roster) or "Waiting for verification" |
| 3 | Approve them (admin/DRRMO: Settings → Student approvals) | The student receives an approval email and can open the dashboard |
| 4 | **Close the tab, reopen the site** (and do this on the iPhone) | Still signed in. If you are asked to sign in again, fix your cookie/domain setup (Section 0) |
| 5 | Student: Submit Hazard: choose Building → Floor → Room, attach 2–5 real phone photos | Progress bar, then a reference number like `HZ-2026-000001`; photos appear on the report page. With option B, use the largest photos you allow |
| 6 | DRRMO | Receives the "New hazard report" email and an in-app notification |
| 7 | DRRMO: open the report, Start review, Verify, assign a severity, **Publish** | Confirmation dialog; the hazard is published |
| 8 | A *different* student (and the reporter) | Receive the **campus hazard alert** email, with CHMSU branding, severity, location, advisory and a working link |
| 9 | Students: Campus Hazards | The hazard is listed, with no reporter name or photos |
| 10 | DRRMO: Notifications → Email delivery | The campaign shows the recipients as **sent**; nothing stuck as failed |
| 11 | DRRMO: Record response, Mark in progress, Resolve (with notes), Close | The reporter gets an email for each; the student's report page shows the complete history |
| 12 | Admin: Settings → Audit logs | The actions above are listed |

If any step fails, see Troubleshooting. After a successful run, rename the placeholder data if you have not, delete your test reports from the database if you do not want them in the statistics (they are not removable from the UI by design), and announce the system.

## 10. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| Render build fails with `tsc: not found` | The build command lacks `--include=dev` (Section 6) |
| API stops at start-up with a message | The message names the problem: missing `MONGODB_URI`, short `JWT_SECRET`, `EMAIL_PROVIDER=console` in production, no `GOOGLE_CLIENT_ID`, or `COOKIE_SAMESITE=none` without `COOKIE_SECURE=true` |
| Vercel build fails: "VITE_API_URL is not set" | Add the variable (Section 7) and redeploy |
| Sign-in page shows a red "not configured" box | `VITE_GOOGLE_CLIENT_ID` was missing at **build** time: add it and redeploy |
| Google popup: "Error 400: origin_mismatch" | The site's exact origin is not in Google's *Authorized JavaScript origins* (check https/http and trailing slash); wait a few minutes after saving |
| Browser shows a CORS error / `403 CORS_FORBIDDEN` | `CLIENT_URL` on Render does not exactly match the website origin |
| Signs in, then immediately signed out, especially on iPhone | Cross-site cookie blocking (Section 0): use option A or B. Also check `COOKIE_SECURE=true` |
| `401` right after a successful Google sign-in | The API's `GOOGLE_CLIENT_ID` differs from the frontend's, or the API clock is badly wrong |
| `403 EMAIL_DOMAIN_NOT_ALLOWED` | The Google account's domain is not in `ALLOWED_EMAIL_DOMAINS` |
| Photo upload says "Image storage is not configured" (503) | Cloudinary variables missing on Render; run `npm run test-storage` locally to check them |
| Upload fails only with big files in option B | The proxy's body-size limit: lower `MAX_IMAGE_SIZE_MB`, or switch to option A |
| The orange "Emails are NOT being delivered" banner is showing | The server is in `console` mode: follow "Turning email ON" above |
| Emails are never sent (log shows nothing) | `EMAIL_PROVIDER` is `console`, the selected provider is misconfigured, or a free Render instance is asleep. Check DRRMO → Notifications → Email delivery: `pending` rows mean the worker is not running |
| Emails show **failed** with `validation_error` | The sender domain is not verified in Resend, or `EMAIL_FROM` is not on it |
| Emails show **failed** with `rate_limit_exceeded` | They retry automatically; if it persists lower `EMAIL_RATE_PER_SECOND` or raise your Resend limit |
| Campus alert not received by some students | Their account may be pending/suspended (only active, approved students receive alerts), or the email went to spam (check SPF/DKIM) |
| First request after idle is very slow | Free Render instance waking up: use a paid instance |

## 11. Updating and rolling back

* **Update:** merge to `main`; Render and Vercel redeploy automatically. Run `npm test`, `npm run lint` and `npm run build` first (see `TESTING_GUIDE.md`).
* **Rollback:** Render and Vercel both keep previous deployments: redeploy the last good one from their dashboards. The database is not changed by a code rollback; schema changes in this project are additive.
* **Secrets:** rotate by changing the variable and redeploying. Changing `JWT_SECRET` signs everyone out (harmless).
