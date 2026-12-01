# Development Status

**State: complete, tested locally, not deployed.** The remaining work is yours: create the accounts, configure the services and deploy (`DEPLOYMENT_GUIDE.md`), then run the production smoke test and work through `PRODUCTION_READINESS_CHECKLIST.md`.

## Verification summary (final run)

| Check | Result |
|---|---|
| ESLint (zero warnings allowed) | clean |
| Type checking, server and client | no errors |
| Dependency audit (all packages) | 0 vulnerabilities |
| Production builds from a clean copy with the exact Render/Vercel commands | pass |
| Server tests against a real MongoDB 7 | 131 pass (73 of them need no database and run in plain `npm test`) |
| Client tests | 49 pass |
| Documentation guards (API routes, schema, env vars) | pass |
| Browser end-to-end (real API + DB + worker + built site, desktop and mobile) | 24/24 steps in cross-origin mode and 24/24 in same-origin proxy mode |
| Local-run instructions in the README tested from a clean copy | pass |

Not verifiable without your accounts: real Google sign-in, Cloudinary storage and Resend delivery (faked in tests), cookie behaviour between your real domains and large-photo uploads through a Vercel proxy.

## The 30 required deliverables

| # | Deliverable | Where |
|---|---|---|
| 1 | React frontend | `client/src` |
| 2 | Express backend | `server/src` |
| 3 | MongoDB models (15 collections) | `server/src/models`, `docs/DATABASE_SCHEMA.md` |
| 4 | Google OAuth | `server/src/services/auth/googleVerifier.ts`, `controllers/authController.ts`, `client/src/components/GoogleSignInButton.tsx` |
| 5 | Role-based access control | `server/src/config/constants.ts` (`ROLE_PERMISSIONS`), `middleware/auth.ts` |
| 6 | Student portal | `client/src/pages/student` |
| 7 | DRRMO portal | `client/src/pages/admin` |
| 8 | Hazard submission | `controllers/reportController.ts`, `services/reportService.ts`, `SubmitHazardPage.tsx` |
| 9 | Verification workflow | `services/workflowService.ts`, `ReportActions.tsx` |
| 10 | Severity classification | `workflowService.setSeverity`, `SeverityHistory` |
| 11 | Status tracking | `STATUS_TRANSITIONS`, `StatusHistory` |
| 12 | Campus-wide email notifications | `services/notifications/subscribers.ts`, `jobs/notificationWorker.ts` |
| 13 | Individual email notifications | same |
| 14 | DRRMO notifications | same |
| 15 | Cloudinary integration | `services/storage`, `middleware/upload.ts` |
| 16 | Search and filtering | `services/reportQuery.ts`, `client/src/components/ReportFilters.tsx` |
| 17 | Analytics dashboard | `services/analytics.ts`, `AnalyticsView.tsx` |
| 18 | User management | `controllers/adminUserController.ts`, `settings/UsersManager.tsx` |
| 19 | Location management | `controllers/catalogController.ts`, `settings/LocationsManager.tsx` |
| 20 | Audit logs | `services/audit.ts`, `settings/AuditLogs.tsx` |
| 21 | Database seed scripts | `server/src/scripts/seed.ts` |
| 22 | `.env.example` files | `server/.env.example`, `client/.env.example` |
| 23 | Automated tests | `server/src/tests`, `client/src/tests`, `e2e/` |
| 24 | README | `README.md` |
| 25 | API documentation (71 endpoints) | `docs/API_DOCUMENTATION.md` |
| 26 | Database documentation | `docs/DATABASE_SCHEMA.md` |
| 27 | System architecture documentation | `docs/SYSTEM_ARCHITECTURE.md` |
| 28 | Manual deployment guide | `docs/DEPLOYMENT_GUIDE.md`, `render.yaml`, `client/vercel.json` |
| 29 | Testing guide | `docs/TESTING_GUIDE.md` |
| 30 | Final production-readiness checklist | `docs/PRODUCTION_READINESS_CHECKLIST.md` |

Excluded features (QR, GPS, indoor positioning, maps, floor plans, 3D, AI, native apps, SMS) were not built.

## Decisions where the specification left room

* **Rejections and information requests** are documented outcomes (`reviewOutcome` + mandatory reason), not extra statuses: a rejected report is *Closed* and shown as "Rejected". The six statuses are exactly as approved.
* **Background email sending** uses a MongoDB-backed queue (no Redis to provision) with an in-process worker or a separate Render worker.
* **Session** is an httpOnly cookie carrying a server-signed JWT; roles are re-read from the database on every request.
* **Categories and responsible units** are administrator-only; **locations** can also be managed by DRRMO (the specification's "authorized").
* **Cross-site cookie risk** (Safari) led to supporting same-site subdomains and a same-origin proxy mode in addition to the plain Vercel + Render setup.

## Added beyond the literal specification (and why)

| Addition | Why |
|---|---|
| Withdraw a published hazard | Correct a mistaken publication without deleting anything |
| Student roster import and auto-verification | The specification's "authorized student roster, if configured" needed a way to be configured |
| Email delivery dashboard with retry | "Delivery tracking, failed delivery handling, retry mechanisms" needed a place to see and act on them |
| Alert-rule setting, audit-log and settings screens | The specification's administration and configuration requirements |
| Image retention command | "Appropriate image deletion and retention procedures" |
| Erasure (`anonymize-user`) and `create-admin` commands | Data Privacy Act requests and administrator recovery |
| Deployment self-tests (`test-storage`, `send-test-email`), `render.yaml`, proxy example | The manual deployment instructions needed ways to test each integration |
| Startup/build safety checks | Refuse to start or build in states that would silently break the system |
| Browser end-to-end harness | To prove the acceptance workflow in a real browser |

## Defects found by testing, and fixed

Several of these passed type-checking and unit tests and were only found by running real workflows, a real database or a real browser:

* Bulk notification queuing conflicted with Mongoose timestamps, so **no notification would ever have been queued**.
* Two copies of React (a hoisted version 19 beside the pinned 18) would have crashed the production site.
* Dialog focus jumped to the close button on every keystroke; dialogs opened from glass cards were clipped to the card.
* Submitting a half-filled form hid the "add a photo" error until other fields were fixed.
* Low-contrast text on the campus photo and truncated statistic labels.
* `npm run create-admin` pointed at a script that did not exist.
* The shipped `.env.example` selected the real email provider with a placeholder key (local runs would have failed to send), and production could have started with the silent console email provider, dropping every alert.
* A production site built without `VITE_API_URL` would have silently called `localhost`.
* The Render build command would have failed under `NODE_ENV=production` without `--include=dev`.
* A schema-library major upgrade silently ignored a renamed option (found by type-checking, then locked in with a test).
* The test-runner scripts left server processes running (fixed to kill whole process trees).

## Known limitations

See `SYSTEM_ARCHITECTURE.md` (Known limitations) and `PRODUCTION_READINESS_CHECKLIST.md` (section F).
