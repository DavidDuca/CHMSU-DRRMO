# CHMSU Campus Hazard Reporting, Monitoring, and Management System

A web application for the **Carlos Hilado Memorial State University – Disaster Risk Reduction and Management Office (DRRMO)**. Students report campus hazards with photos; DRRMO verifies, rates, publishes and resolves them; the whole campus gets verified safety alerts by email.

* **Student portal:** dashboard, report a hazard (Building → Floor → Room dropdowns, photos), track my reports with a full timeline, campus hazards feed, notifications, profile.
* **DRRMO / admin portal:** dashboard and analytics (live charts), report management with a documented verification workflow, severity classification, response actions, publishing, email delivery tracking, locations, categories, responsible units, users and roles, student approval and roster import, audit logs.
* **Stack:** React + Vite + TypeScript + Tailwind (Vercel) · Node + Express + TypeScript + Mongoose (Render) · MongoDB Atlas · Cloudinary (photos) · Resend, Gmail API, or SMTP/Nodemailer (email) · Google sign-in.

Out of scope by design: QR codes, GPS, maps/floor plans/3D, AI detection, SMS, native apps.

> **Status:** complete and tested locally, **not deployed**. You deploy it manually; start with [`docs/DEPLOYMENT_GUIDE.md`](docs/DEPLOYMENT_GUIDE.md). Read [`docs/PRODUCTION_READINESS_CHECKLIST.md`](docs/PRODUCTION_READINESS_CHECKLIST.md) before going live.

## Run it locally

Requirements: **Node.js 22.12+**, a **MongoDB** (Atlas free cluster, or `docker run -d -p 27017:27017 mongo:7`), a **Google OAuth Web client ID** (for sign-in; add `http://localhost:5173` as an authorized JavaScript origin) and a free **Cloudinary** account (photo uploads). Email is only logged to the console in development.

```bash
npm ci
cp server/.env.example server/.env     # set MONGODB_URI, JWT_SECRET (32+ chars), GOOGLE_CLIENT_ID, CLOUDINARY_*,
                                       # and BOOTSTRAP_ADMIN_EMAILS=<your Google email> to become administrator on first sign-in
cp client/.env.example client/.env     # VITE_GOOGLE_CLIENT_ID (same client id); VITE_API_URL defaults to http://localhost:4000
npm run seed                           # categories, responsible units and TWO PLACEHOLDER buildings (safe to re-run)
npm run dev:server                     # API on http://localhost:4000  (also runs the email worker)
npm run dev:client                     # site on http://localhost:5173
```
Sign in with Google, then use **Settings → Locations** to replace the placeholder buildings with the real ones. To see what students would receive, run `npm run preview-emails --workspace server` (writes sample emails to `docs/email-previews/`).

## Useful commands

| Command | What it does |
|---|---|
| `npm run lint` · `npm run typecheck` · `npm run build` | Quality gates (lint allows zero warnings) |
| `npm test` | Client tests + server tests that need no database |
| `RUN_DB_TESTS=true MONGODB_URI=mongodb://127.0.0.1:27017/chmsu_test npm test --workspace server` | Full server suite against a real MongoDB (**wipes that database**) |
| `./e2e/run.sh` | Browser end-to-end test of the whole lifecycle (see `docs/TESTING_GUIDE.md`) |
| `npm run seed` | Load starting data |
| `npm run create-admin --workspace server -- you@example.com` | Make an existing account System Administrator (recovery) |
| `npm run send-test-email --workspace server -- you@example.com` | Check email delivery settings |
| `npm run test-storage --workspace server` | Check Cloudinary credentials |
| `npm run purge-images --workspace server -- --days 730 [--apply]` | Image retention (dry run unless `--apply`) |
| `npm run anonymize-user --workspace server -- person@example.com --confirm` | Honor an erasure request |
| `npm run docs:schema --workspace server` | Regenerate the collection reference in `docs/DATABASE_SCHEMA.md` |

## Documentation

| Document | Contents |
|---|---|
| [`docs/DEPLOYMENT_GUIDE.md`](docs/DEPLOYMENT_GUIDE.md) | Step-by-step: Atlas, Google OAuth, Cloudinary, Resend, Render, Vercel, connecting them, first admin, smoke test, troubleshooting |
| [`docs/ENVIRONMENT_VARIABLES.md`](docs/ENVIRONMENT_VARIABLES.md) | Every variable, default and rule |
| [`docs/API_DOCUMENTATION.md`](docs/API_DOCUMENTATION.md) | Every endpoint with auth, parameters, bodies, responses and errors |
| [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md) | Collections, indexes, relationships and design decisions |
| [`docs/SYSTEM_ARCHITECTURE.md`](docs/SYSTEM_ARCHITECTURE.md) | Components, auth, RBAC, workflow, notification pipeline, security |
| [`docs/TESTING_GUIDE.md`](docs/TESTING_GUIDE.md) | All test layers and how to run them |
| [`docs/OPERATIONS.md`](docs/OPERATIONS.md) | Backups and recovery, retention, monitoring, routine tasks, incidents |
| [`docs/DATA_PRIVACY.md`](docs/DATA_PRIVACY.md) | Data inventory, rights handling, breach response, privacy notice template |
| [`docs/PRODUCTION_READINESS_CHECKLIST.md`](docs/PRODUCTION_READINESS_CHECKLIST.md) | What is verified and what you must still do |
| [`docs/DEVELOPMENT_STATUS.md`](docs/DEVELOPMENT_STATUS.md) | Deliverables map, what was built, bugs found and fixed |
| `docs/screenshots/` | Screenshots of the running application |

## Rebranding and assets

Logos and the campus photo are files in `client/public/assets/` (`chmsu-logo.png`, `ccs-logo.jpg`, `campus-background.png`): replace them to change them. Colors, severity colors and the photo blur/overlay are variables in `client/src/styles/tokens.css`.
