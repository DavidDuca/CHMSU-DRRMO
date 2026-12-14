# Environment Variables

Secrets live **only** in environment variables (Render dashboard, Vercel dashboard, or a local `.env` file that is git-ignored). The repository contains `.env.example` files with placeholders only. The server validates its configuration at startup and **refuses to start** with a clear message if something is missing or unsafe.

> This file is checked by an automated test: every variable the server reads must be listed here and in `server/.env.example`.

## Backend (`server`) on Render

### Core
| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | yes in production | `development` | `production` on Render. Enables the production safety checks below. |
| `PORT` | no | `4000` | Render sets this automatically. |
| `CLIENT_URL` | **yes** | `http://localhost:5173` | Public URL of the frontend, no trailing slash (e.g. `https://hazard.chmsu.edu.ph`). Used for CORS and for the links inside emails. |
| `CORS_EXTRA_ORIGINS` | no | empty | Comma-separated extra allowed origins (e.g. a preview URL). Never use `*`. |
| `MONGODB_URI` | **yes** | none | MongoDB Atlas connection string. |

### Authentication and sessions
| Variable | Required | Default | Description |
|---|---|---|---|
| `GOOGLE_CLIENT_ID` | **yes in production** | empty | Google OAuth **Web** client ID (same value as the frontend's `VITE_GOOGLE_CLIENT_ID`). The server checks the ID token's audience against it. |
| `GEMINI_API_KEY` | no | empty | Optional server-side Google AI Studio key. Enables user-triggered hazard photo suggestions with Gemini 3.5 Flash-Lite; keep it secret and never put it in a `VITE_` variable. Free-tier requests may be used by Google to improve its services. |
| `JWT_SECRET` | **yes** | none | Random string of **32+ characters** that signs session cookies. Generate with `openssl rand -hex 48`. Changing it signs everyone out. |
| `JWT_EXPIRES_IN` | no | `7d` | Session lifetime (`12h`, `7d`, …). |
| `COOKIE_NAME` | no | `chmsu_session` | Session cookie name. |
| `COOKIE_SECURE` | **true in production** | `false` | Sends the cookie over HTTPS only. |
| `COOKIE_SAMESITE` | no | `lax` | `lax` when the site and API share a registrable domain (recommended: `app.` + `api.` subdomains) or when the host proxies `/api`; `none` only for unrelated domains (needs `COOKIE_SECURE=true`, and is blocked by Safari). See the deployment guide. |
| `COOKIE_DOMAIN` | no | empty | Normally leave empty (host-only cookie). |
| `ALLOWED_EMAIL_DOMAINS` | no | empty (any) | Comma-separated Google email domains allowed to sign in, e.g. `chmsu.edu.ph`. Strongly recommended if all students have institutional accounts. |
| `BOOTSTRAP_ADMIN_EMAILS` | **for the first admin** | empty | Comma-separated emails that become **System Administrator** the first time they sign in. Remove them afterwards if you like; existing admins stay admins. |

### Images (Cloudinary)
| Variable | Required | Default | Description |
|---|---|---|---|
| `CLOUDINARY_CLOUD_NAME` | **yes** | empty | From the Cloudinary dashboard. |
| `CLOUDINARY_API_KEY` | **yes** | empty | From the Cloudinary dashboard. |
| `CLOUDINARY_API_SECRET` | **yes** | empty | From the Cloudinary dashboard. Secret. |
| `CLOUDINARY_FOLDER` | no | `chmsu-hazard-reports` | Folder prefix for uploads. |
| `MAX_IMAGES_PER_REPORT` | no | `5` | Photos per report (also limits the form). |
| `MAX_IMAGE_SIZE_MB` | no | `5` | Size limit per photo (also limits the form). |
| `IMAGE_RETENTION_DAYS` | no | empty | Default for `npm run purge-images`: days after a report is **closed** before its photos are deleted. |

### Email (Resend, Gmail API, or SMTP/Nodemailer)
| Variable | Required | Default | Description |
|---|---|---|---|
| `EMAIL_PROVIDER` | A real provider in production | `console` | `resend` uses Resend; `nodemailer` uses SMTP; `gmail-api` sends through Gmail over HTTPS; `console` only logs emails. **Production refuses to start with `console`** unless `ALLOW_CONSOLE_EMAIL=true`, so alerts are never silently dropped. |
| `ALLOW_CONSOLE_EMAIL` | no | `false` | Escape hatch for a staging site that must not send real mail. |
| `RESEND_API_KEY` | **yes with `resend`** | empty | Resend API key. Secret. |
| `SMTP_HOST` | **yes with `nodemailer`** | empty | SMTP server hostname. |
| `SMTP_PORT` | no | `587` | SMTP server port (1–65535). Port 465 defaults to implicit TLS. |
| `SMTP_SECURE` | no | derived from port | Set `true` for implicit TLS (usually port 465); otherwise Nodemailer uses STARTTLS. |
| `SMTP_REQUIRE_TLS` | no | `true` | Require STARTTLS when implicit TLS is off. Set `false` only for a trusted relay that cannot use TLS. |
| `SMTP_USER` | no | empty | SMTP username. Set together with `SMTP_PASS`; both may be omitted for an unauthenticated relay. |
| `SMTP_PASS` | no | empty | SMTP password. Secret. Must be set together with `SMTP_USER`. |
| `GMAIL_CLIENT_ID` | **yes with `gmail-api`** | empty | OAuth client ID for a separate sender-only Google OAuth app. |
| `GMAIL_CLIENT_SECRET` | **yes with `gmail-api`** | empty | OAuth client secret. Secret; never reuse the student sign-in client. |
| `GMAIL_REFRESH_TOKEN` | **yes with `gmail-api`** | empty | Sender mailbox refresh token generated locally with `npm run gmail-oauth --workspace server`. Secret. In OAuth Testing mode, it expires after 7 days and must be renewed. |
| `GMAIL_SENDER_EMAIL` | **yes with `gmail-api`** | empty | Gmail address authorized for sending; use the same mailbox that granted the refresh token. |
| `GMAIL_SENDER_NAME` | no | `CHMSU DRRMO` | Display name shown in the Gmail sender header. |
| `EMAIL_FROM` | **yes with `resend` or `nodemailer`** | `CHMSU DRRMO <noreply@example.com>` | Sender accepted by your Resend domain or SMTP relay, e.g. `CHMSU DRRMO <noreply@your-domain>`. Gmail API uses `GMAIL_SENDER_EMAIL` and `GMAIL_SENDER_NAME` instead. |
| `EMAIL_REPLY_TO` | no | empty | Optional reply-to address. |
| `EMAIL_LOGO_URL` | no | `CLIENT_URL/assets/chmsu-logo.png` | Absolute logo URL used in emails. |
| `APP_TIMEZONE` | no | `Asia/Manila` | Timezone for dates in emails and monthly analytics. |

### Background email worker
| Variable | Required | Default | Description |
|---|---|---|---|
| `RUN_WORKER_IN_PROCESS` | no | `true` | `true`: the web service sends the queued emails itself. Set `false` if you run the dedicated worker (`npm run start:worker`). Several workers at once are safe. |
| `NOTIFICATION_BATCH_SIZE` | no | `100` | Emails claimed per cycle. |
| `NOTIFICATION_MAX_ATTEMPTS` | no | `5` | Attempts before an email is marked `failed` (retry later from the DRRMO Notifications page). |
| `NOTIFICATION_POLL_INTERVAL_MS` | no | `5000` | Idle wait between cycles. |
| `NOTIFICATION_RETRY_BASE_MS` | no | `15000` | Delay before the first retry of a transient email failure; retries double each time (with jitter), up to a six-hour cap. Lower this only if faster retries are more important than backing off during an SMTP outage. |
| `EMAIL_RATE_PER_SECOND` | no | `2` | Provider request rate. Resend batches can carry up to 100 emails per request; Gmail API sends one email per request and spaces sends at this rate. |

### Rate limiting
| Variable | Required | Default | Description |
|---|---|---|---|
| `RATE_LIMIT_WINDOW_MS` | no | `900000` | Window for the general and sign-in limits (15 min). |
| `RATE_LIMIT_MAX` | no | `300` | Requests per IP per window. |
| `AUTH_RATE_LIMIT_MAX` | no | `30` | Sign-in / Student ID attempts per IP per window. |
| `REPORT_RATE_LIMIT_MAX` | no | `20` | Report submissions per user per hour. |

### Startup safety checks
The server will not start when: `JWT_SECRET` is shorter than 32 characters · `COOKIE_SAMESITE=none` without `COOKIE_SECURE=true` · production without `GOOGLE_CLIENT_ID` · production with `EMAIL_PROVIDER=console` (unless overridden) · `EMAIL_PROVIDER=resend` without `RESEND_API_KEY` · `EMAIL_PROVIDER=nodemailer` without `SMTP_HOST` or with only one of `SMTP_USER` / `SMTP_PASS` · `EMAIL_PROVIDER=gmail-api` without its client ID, secret, refresh token, or sender email · `MONGODB_URI` missing.

## Frontend (`client`) on Vercel

These are baked into the build at **build time**, so changing them requires a redeploy.

| Variable | Required | Description |
|---|---|---|
| `VITE_API_URL` | **yes** (the build fails without it) | Where the backend lives, with no trailing slash and no `/api/v1`: an absolute URL such as `https://api.chmsu.edu.ph`, **or** `/` for same-origin proxy mode where Vercel forwards `/api/*` to the backend (see the deployment guide). |
| `VITE_GOOGLE_CLIENT_ID` | **yes** | Google OAuth Web client ID. Without it the sign-in page shows a configuration error (the build prints a warning). |

No secret ever goes in a `VITE_` variable: everything with that prefix is visible to anyone who opens the site.

### Optional AI photo analysis
Set `GEMINI_API_KEY` on the server (for example, in Render's environment settings) to enable the optional **Analyze with AI** action. Create a key in [Google AI Studio](https://aistudio.google.com/apikey). The browser never receives the key. Without it, report submission continues to work and the AI action stays disabled. The endpoint uses Gemini 3.5 Flash-Lite, sends only the first selected photo after the user clicks, and is limited to five analyses per account per hour. Free-tier image submissions may be used by Google to improve its services; see `DATA_PRIVACY.md` and the notice shown beside the action.

## Generating secrets
```bash
openssl rand -hex 48        # JWT_SECRET
```
Or in Node: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
