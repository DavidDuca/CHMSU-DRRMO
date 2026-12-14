# System Architecture

## Overview

A web application for reporting, verifying, publishing and resolving campus hazards at Carlos Hilado Memorial State University (DRRMO). Two portals (Student, DRRMO/Admin) share one REST API. Locations are chosen from dependent dropdowns (Building → Floor → Room); there are no maps, GPS, QR codes, automatic AI detection, SMS, or native apps (out of scope by design). The report form has optional, user-triggered AI photo suggestions.

```
 Student / DRRMO browser (React SPA on Vercel)
        │  HTTPS, httpOnly session cookie, X-Requested-With header
        ▼
 Express REST API  (Render web service, Node 22, TypeScript)  ──────────────┐
   helmet · CORS allowlist · rate limits · zod validation · RBAC            │
        │                         │                       │                 │
        ▼                         ▼                       ▼                 ▼
 MongoDB Atlas            Cloudinary                Google Identity    Notification worker
 (all records,            (photo files,             (ID-token          (in the web process or a
  audit trail,             URLs + metadata          verification)       separate Render worker)
  email queue)             kept in MongoDB)                                    │
                                                                               ▼
                                                  Resend, Gmail API, or SMTP (Nodemailer)
                                                               Optional
                                                          Google Gemini API
```

| Layer | Technology | Hosting |
|---|---|---|
| Frontend | React 18, Vite, TypeScript, Tailwind, React Router, React Query, React Hook Form + Zod, Lucide, Recharts | Vercel |
| Backend | Node.js, Express, TypeScript, Mongoose, Zod, Helmet, Pino | Render |
| Database | MongoDB (Atlas) | Atlas |
| Images | Cloudinary (behind a `StorageProvider` interface) | Cloudinary |
| Email | Resend, Gmail API over HTTPS, or Nodemailer SMTP (behind an `EmailProvider` interface) | Resend, Gmail, or configured SMTP relay |
| AI suggestions | Gemini 3.5 Flash-Lite; optional and called only by an explicit report-form action | Google AI Studio |
| Sign-in | Google Identity Services (ID token verified on the server) | Google |

## Repository layout

```
client/                    React app (independent of the server)
  src/pages/auth|student|admin   screens, by portal
  src/components                 shared UI (filters, uploader, location select, charts, dialogs…)
  src/services                   API client + typed endpoint functions
  src/styles/tokens.css          colors, severity colors, campus background (one place to rebrand)
  public/assets                  CHMSU logo, CCS logo, campus photo (replace the files to change them)
server/
  src/config                     env validation, constants (roles, statuses, transitions, permissions)
  src/models                     Mongoose schemas and indexes
  src/routes → controllers → services    HTTP layer → request handling → business rules
  src/services/auth|email|notifications|storage    pluggable providers and the notification pipeline
  src/jobs                       the email worker (claiming, batching, retries)
  src/scripts                    seed, create-admin, purge-images, anonymize-user, send-test-email, test-storage …
e2e/                       browser end-to-end test (real API + DB + worker)
docs/                      this documentation
render.yaml                Render Blueprint
```
Frontend and backend share no code; the contract between them is `docs/API_DOCUMENTATION.md`.

## Authentication and sessions

1. The browser shows Google's official "Continue with Google" button and receives a Google **ID token**.
2. `POST /auth/google` sends it to the API, which verifies signature, expiry, issuer and **audience** (`GOOGLE_CLIENT_ID`) with Google's library, and requires a verified email (optionally from `ALLOWED_EMAIL_DOMAINS`).
3. The API creates the account on first sign-in (role `student`, `pending`) and sets a **signed JWT in an httpOnly, Secure cookie**. JavaScript cannot read it.
4. On **every** request the API loads the user from the database; role, verification and account status are never trusted from the token.
5. A student submits their Student ID. Google alone does not prove ownership of an ID, so the account is verified either automatically (authorized roster match) or by a DRRMO/admin. Until then the student can only reach `/auth/*`.

Administrative roles can only be granted by an administrator (`PATCH /admin/users/:id/role`); nobody can change their own role, and the last active administrator cannot be removed. The very first administrator is created with `BOOTSTRAP_ADMIN_EMAILS` or the `create-admin` command.

## Authorization (RBAC)

Permissions are defined once in `server/src/config/constants.ts` (`ROLE_PERMISSIONS`) and enforced by middleware on **every endpoint** (`requireAuth` → `requireApproved` → `requirePermission`). Hidden buttons in the UI are a convenience only. Data access is scoped inside the queries too: a student's report queries always include their own id, other students' unpublished reports answer `404`, and the Campus Hazards feed only reads published records through a serializer that omits the reporter, photos and internal notes.

| Permission | student | drrmo | admin |
|---|:--:|:--:|:--:|
| `report:submit` | ✔ (verified) | if enabled | if enabled |
| `report:view_all`, `report:review`, `report:publish`, `analytics:view` | | ✔ | ✔ |
| `user:approve_students`, `location:manage` | | ✔ | ✔ |
| `user:manage`, `config:manage`, `audit:view` | | | ✔ |

## Report lifecycle

```
Student submits ─► Submitted ─► Under Review ─┬─► Verified ─► (severity) ─► Publish ─► In Progress ─► Resolved ─► Closed
                       │              │       │      ▲                       │
                       └─ Reject ◄────┘       │      └── info provided ◄─────┘ (Request info: stays Under Review)
                          (closed + reason)   └─► Request more information
```
* The six statuses and their allowed transitions live in one table (`STATUS_TRANSITIONS`) and are checked by the server. Rejections and information requests are documented outcomes with a mandatory reason, never silent.
* Every change is applied with an **atomic conditional update** ("only if the status is still X"), so two DRRMO officers acting at once cannot both win. Each change writes status history (and severity history) and an audit-log entry.
* Publishing needs a verified/in-progress report **and** a severity. It makes the hazard visible to students and triggers the campus alert.
* Timestamps: the server's time is authoritative; the browser's time and timezone are stored for reference.

## Notification pipeline

```
workflow action ─► domain event ─► subscriber rules ─► Notification rows (one per recipient, unique dedupeKey)
                                                              │
                              worker: claim atomically ─► batch ≤100 ─► email provider ─► sent │ retry (backoff) │ failed
```
* **Events, not coupling:** controllers emit events (`report.verified`, `hazard.published`, …); the notification module subscribes. Replacing or adding channels does not touch the workflow code.
* **Rules:** the reporter is notified of each important change; DRRMO of new reports and of information provided; **every active, approved student** of a newly published hazard (once per hazard, even if withdrawn and republished), of a severity **increase** on a published hazard (configurable), and of its resolution. Unverified reports never trigger a campus alert.
* **Never in the request:** campus alerts are queued as one row per student and sent in the background. Rows have unique `dedupeKey`s, so duplicates are impossible even under concurrency.
* **Reliability:** workers claim rows atomically (any number of workers is safe), send up to 100 per API call at ≤ 2 calls/second by default, retry transient failures with exponential backoff (15 seconds by default, doubling to 6 h with jitter) up to `NOTIFICATION_MAX_ATTEMPTS`, fail permanent errors (bad address) immediately, recover rows abandoned by a crashed worker after 10 minutes, and skip recipients whose account was suspended after queuing. SMTP connections also have bounded connection, greeting and socket timeouts. DRRMO sees every email's status, errors and campaign totals, and can retry failed ones.
* **Provider swap:** implement `EmailProvider` (`send`, `sendMany`) and select it in `server/src/services/email/provider.ts`.
* The same rows power the in-app notification inbox (the frontend refreshes the unread count every 60 s; there are no websockets).

## Images

Photos upload through the API (multer, in memory; never the server's disk), are validated by **real file signature** (JPEG/PNG/WebP), count and size, streamed to Cloudinary, and only the URL and metadata are stored. If saving the report fails after upload, the uploaded images are deleted. A retention command deletes files for long-closed reports and marks them `purgedAt` (see `OPERATIONS.md`). Separately, a reporter can explicitly send the first selected photo to Gemini for draft title/category/description suggestions; this endpoint is rate-limited, stateless, does not save the photo, and is disabled unless `GEMINI_API_KEY` is configured. The free tier may use submitted content to improve Google's services.

## Security controls

| Area | Control |
|---|---|
| Transport | HTTPS everywhere (Vercel/Render); HSTS and other headers from Helmet; `Secure` cookies |
| Session | httpOnly signed cookie; role/status re-read from the DB on every request; sign-out clears it |
| CSRF | Required `X-Requested-With` header on state-changing requests plus a strict CORS allowlist |
| Input | Zod validation on every body, query and upload; HTML stripped from free text; ids validated before queries; regex input escaped; 1 MB JSON limit |
| Abuse | Rate limits (general, sign-in, report submission); upload limits; duplicate prevention by unique indexes |
| Output | Separate serializers for owner, staff and public views; internal errors never expose details |
| Email | All user text HTML-escaped in templates; only http(s) links rendered |
| Secrets | Environment variables only; `.env.example` has placeholders; startup refuses unsafe configuration |
| Audit | Sign-ins, every report action, user/role changes, catalog changes, settings, retries, retention runs |
| Dependencies | `npm audit` reports 0 vulnerabilities at release; lockfile committed |

## Frontend notes

* Route guards by role and verification status; DRRMO/admin screens are a separate lazy-loaded bundle (the charts library is only downloaded by staff).
* Filters, sorting and page numbers are kept in the URL, so views can be shared and survive a refresh.
* Every list has loading, error, empty and content states. Severity is always shown with color **and** text and an icon. Forms have labels, inline errors, keyboard-accessible dialogs, and a skip link; layouts work from phone to desktop.
* Design tokens (`client/src/styles/tokens.css`) hold the CHMSU green/blue/orange palette, severity colors and the campus background (blur, overlay opacity).

## Known limitations

* Sign-in is Google only (no passwords, no extra second factor beyond what the Google account has).
* Notifications in the app refresh by polling, not push.
* One database region; scale-up is vertical (Atlas tier) plus more workers.
* Erasure requests are handled by an administrator with a command (`anonymize-user`); there is no self-service deletion screen.
* Reports are institutional records and are not deleted; photos are removed by the retention policy instead.
