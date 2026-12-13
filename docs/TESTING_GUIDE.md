# Testing Guide

## What exists

| Layer | Tool | What it covers | Needs |
|---|---|---|---|
| Type checking | `tsc --noEmit` (server and client) | Types, imports, matching API shapes | nothing |
| Linting | ESLint 9, **zero warnings allowed** | Code quality, React hook rules | nothing |
| Server unit tests | Vitest + Supertest | Sessions, CSRF, RBAC matrix, validators, upload validation, email templates and provider error handling, status rules, search filters, backoff | nothing |
| Server integration tests | Vitest + Supertest against a **real MongoDB** | Whole workflows: sign-in and Student ID verification, report submission to closure, severity history, publication, search/sort/pagination, notification rules and dedupe, worker batching/retries/failures/concurrency/crash recovery, analytics, retention, erasure, create-admin | a MongoDB |
| Documentation guards | Vitest | The API doc lists exactly the real routes; the schema doc equals the models; every environment variable is documented | nothing |
| Client tests | Vitest + Testing Library | Cascading location dropdowns, photo validation and removal, form validation, Student ID setup states, route guards for every role, dialogs (required reasons, focus), badges, pagination, timeline | nothing |
| **Browser end-to-end** | Selenium + Firefox (`e2e/`) | The 23-step acceptance workflow in a real browser against the real API, database and worker, plus mobile layouts, in two deployment shapes | MongoDB, Firefox, geckodriver, Python |

## Everyday commands

```bash
npm ci                     # install exactly what the lockfile says
npm run lint               # ESLint, fails on any warning
npm run typecheck          # both workspaces
npm run build              # production builds (the client build needs VITE_API_URL, see below)
npm test                   # client tests + server tests that need no database
```
The client's production build needs the same variables as Vercel: `VITE_API_URL=http://localhost:4000 npm run build --workspace client`.

## Running the database tests

The integration tests need a MongoDB and **wipe the database they point at**. Never aim them at production.

```bash
# one-liner MongoDB with Docker (or install MongoDB 7 locally)
docker run -d --name chmsu-mongo -p 27017:27017 mongo:7

RUN_DB_TESTS=true MONGODB_URI=mongodb://127.0.0.1:27017/chmsu_test npm test --workspace server
```
Without `RUN_DB_TESTS=true` those suites are skipped (reported as "skipped", never as passed). Always run them before a release.

## Browser end-to-end test

`e2e/run.sh` starts a throw-away MongoDB, the real API (with the real email worker), the **built** frontend and a headless Firefox, then plays the whole story through the UI: a student signs up and reports a hazard with photos, DRRMO reviews, asks for information, the student answers, DRRMO verifies, rates, publishes (with the confirmation dialog), records a response, resolves and closes; the student sees the full history, an admin approves a student, manages locations, and so on, plus mobile layouts.

```bash
pip install selenium                      # once
MONGOD_BIN=/path/to/mongod FIREFOX_BIN=/path/to/firefox GECKODRIVER_BIN=/path/to/geckodriver ./e2e/run.sh
E2E_PROXY=1 ./e2e/run.sh                  # same-origin proxy mode (the Vercel-rewrite deployment shape)
```
It prints `PASS`/`FAIL` per step and finishes with `27/27 end-to-end steps passed`. Screenshots (also failure screenshots) go to `/tmp/chmsu-e2e/shots` (`E2E_WORK` to change). Two things are replaced on purpose: **image storage** (photos are kept as data URIs) and **Google sign-in** (the harness creates ready-made sessions). The runner refuses to start if ports 4000, 5173 or the Mongo port are already in use, and stops everything it started when it ends.

## What the automated tests cannot prove (do these by hand after deploying)

Real Google sign-in, real Cloudinary storage, real Resend/SMTP delivery and your actual domains are covered by fakes in the tests. Use:
* `npm run test-storage --workspace server` (uploads and deletes one tiny image),
* `npm run send-test-email --workspace server -- you@example.com`,
* and the production smoke test in `DEPLOYMENT_GUIDE.md` (Section 9), including the iPhone/Safari check.

## Test coverage map (spec → where it is tested)

| Area from the specification | Where |
|---|---|
| Google login, invalid tokens, duplicates, Student ID verification, pending approval, unauthorized access | `auth.unit`, `auth.integration` |
| Valid submissions, missing fields, invalid locations, invalid/multiple uploads, timestamps, unique references | `reports.unit`, `reports.integration` |
| Verification, rejection, info requests, severity (assign/reclassify), status updates, response actions, resolution, closure | `reports.integration` |
| Students cannot reach admin endpoints / change statuses / read others' unverified reports; students can read published hazards; DRRMO can manage; only admins manage configuration | `auth.unit`, `reports.unit`, `reports.integration`, `system.integration` |
| Individual, campus-wide and DRRMO emails; duplicate prevention; failed delivery; retries | `notifications.unit`, `notifications.integration` |
| Category, severity, location, status, date, keyword, pagination, sorting | `reports.unit`, `reports.integration`, `system.integration` |
| Desktop/mobile layout, loading/error/empty states, form validation, navigation, authentication flow | client tests + `e2e` (desktop and 390 px mobile) |

## Writing new tests

* Server HTTP tests use `supertest(createApp())`. For routes that need a signed-in user without a database, mock `User.findById` (see `auth.unit.test.ts`); for workflow tests use the integration style with a real database (see `reports.integration.test.ts`). Replace Cloudinary and email providers with `setStorage` / `setEmailProvider`.
* If you add an endpoint, environment variable or model field, update `API_DOCUMENTATION.md`, `ENVIRONMENT_VARIABLES.md` / `.env.example`, or run `npm run docs:schema --workspace server`: the documentation guard tests fail until you do.
