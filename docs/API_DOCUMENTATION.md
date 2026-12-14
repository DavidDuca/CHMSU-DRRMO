# API Documentation

Base URL: `https://<your-api-host>/api/v1` (locally `http://localhost:4000/api/v1`). JSON in, JSON out, except where an endpoint says **multipart**.

> This file is checked against the running server by an automated test: every route must have a heading below, and every heading must be a real route. If you add an endpoint, document it here or the test suite fails.

## Conventions

### Authentication
Sign in with `POST /auth/google`. The server verifies the Google ID token and sets an **httpOnly session cookie** (`chmsu_session`, a signed JWT). Browsers send it automatically (`withCredentials: true`). The user's role and account status are re-read from the database on **every** request, so suspending a user or changing a role takes effect immediately.

### CSRF protection
Every **state-changing** request (`POST`, `PATCH`, `PUT`, `DELETE`) must include the header `X-Requested-With: XMLHttpRequest`, otherwise the server answers `403 CSRF_REJECTED`. The bundled frontend does this for you.

### Roles and permissions
| Role | Permissions |
|---|---|
| `student` | `report:submit` (after the Student ID is verified) |
| `drrmo` | `report:submit`, `report:view_all`, `report:review`, `report:publish`, `user:approve_students`, `location:manage`, `analytics:view` |
| `admin` | everything above plus `user:manage`, `config:manage`, `audit:view` |

DRRMO/admin accounts may *submit* reports only when `canSubmitReports` is enabled for them. Students whose Student ID is not yet verified can only call `/auth/*`; everything else answers `403 ACCOUNT_PENDING`. In the tables below, **Auth** shows what is required: *Public* (no sign-in), *Signed in* (any approved user), or the permission needed.

### Response format
Success:
```json
{ "success": true, "data": { }, "meta": { "page": 1, "limit": 10, "total": 42, "totalPages": 5 } }
```
`meta` appears on paginated lists. Error:
```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Validation failed", "details": { "fieldErrors": { "title": ["Hazard title is required"] } } } }
```

### Pagination, search and sorting
List endpoints take `page` (default 1) and `limit` (default varies, **max 100**). Filtering and sorting are done by the server.

### Dates
Responses use ISO 8601 UTC timestamps. Date-only filter values (`2026-11-28`) are interpreted as UTC days, and the `…To` side includes the whole day. Send full ISO timestamps for exact local-time ranges.

### Common errors
| HTTP | `error.code` | Meaning |
|---|---|---|
| 400 | `BAD_REQUEST`, `VALIDATION_ERROR`, `UPLOAD_ERROR`, `INVALID_JSON` | Invalid input (details in `error.details`) |
| 401 | `UNAUTHORIZED` | Not signed in or session expired |
| 403 | `FORBIDDEN` | Signed in but not allowed |
| 403 | `ACCOUNT_PENDING` | Student ID not verified yet |
| 403 | `ACCOUNT_DISABLED` | Account suspended or deactivated |
| 403 | `CSRF_REJECTED` | Missing `X-Requested-With` header |
| 403 | `CORS_FORBIDDEN` | Origin not allowed |
| 404 | `NOT_FOUND`, `ROUTE_NOT_FOUND` | Not found (other users' private reports also answer 404) |
| 409 | `CONFLICT`, `DUPLICATE` | Duplicate value, or the record changed under you |
| 422 | `UNPROCESSABLE` | Valid input that breaks a rule (invalid status transition, invalid location combination) |
| 429 | `RATE_LIMITED` | Too many requests |
| 502/503 | `UPLOAD_FAILED`, `STORAGE_NOT_CONFIGURED` | Image storage problem |
| 500 | `INTERNAL_ERROR` | Unexpected server error (details are logged, never returned) |

### Rate limits
General: 300 requests / 15 min / IP. Sign-in and Student ID submission: 30 / 15 min / IP. Report submission: 20 / hour / user. All are configurable (see `ENVIRONMENT_VARIABLES.md`).

### Status workflow
`submitted → under_review → verified → in_progress → resolved → closed`. Allowed transitions (enforced server-side; anything else is `422`):

| From | To |
|---|---|
| `submitted` | `under_review` |
| `under_review` | `verified`, `submitted` |
| `verified` | `in_progress`, `resolved` |
| `in_progress` | `resolved`, `verified` |
| `resolved` | `closed`, `in_progress` |
| `closed` | — (final) |

Rejecting a report closes it with `reviewOutcome: "rejected"` and a mandatory reason. Requesting information keeps it `under_review` with `reviewOutcome: "info_requested"`.

---

## Health

### `GET /api/v1/health`
**Auth:** Public. **Response:** `{ "status": "ok", "time": "<ISO>" }`. Used by Render as the health check.

---

## Authentication

### `POST /api/v1/auth/google`
**Auth:** Public (rate limited). Verifies a Google ID token, creates the account on first sign-in (as a `student`, `pending`), and sets the session cookie.
**Body:** `{ "credential": "<Google ID token>" }`
**Response:** `200` (returning user) or `201` (new account): `{ "user": User, "needsStudentId": boolean, "isNewAccount": boolean }`
**Errors:** `400` bad body · `401` invalid Google credential or unverified Google email · `403` `EMAIL_DOMAIN_NOT_ALLOWED` / `ACCOUNT_DISABLED` · `409` the email already exists under a different Google identity · `429`.

### `GET /api/v1/auth/me`
**Auth:** Signed in. **Response:** `{ "user": User, "needsStudentId": boolean }`. `User` includes `role`, `verificationStatus`, `permissions`, `canSubmitReports`.

### `POST /api/v1/auth/logout`
**Auth:** Public (clears the cookie if present). **Response:** `{ "loggedOut": true }`.

### `POST /api/v1/auth/student-id`
**Auth:** Signed in, students only (rate limited). Submits the Student ID. If an authorized roster exists and matches (and its email, if listed, matches the Google email), the account is verified immediately; otherwise it stays `pending` for approval.
**Body:** `{ "studentId": "2023-0001" }` (4–20 letters, digits or hyphens; stored upper-case).
**Response:** `{ "user": User, "autoVerified": boolean }`
**Errors:** `400` invalid format · `403` not a student account · `409` already verified, or the ID belongs to another account.

---

## Lookups (dropdown data)

### `GET /api/v1/lookups/config`
**Auth:** Signed in. **Response:** `{ "maxImages": 5, "maxImageSizeMb": 5, "allowedTypes": ["image/jpeg","image/png","image/webp"], "aiAnalysisEnabled": boolean }`

### `GET /api/v1/lookups/categories`
**Auth:** Signed in. Active hazard categories. **Query:** `all=true` includes inactive ones (requires `config:manage`). **Response:** `[{ id, name, description, isActive }]`

### `GET /api/v1/lookups/buildings`
**Auth:** Signed in. Active buildings. **Query:** `all=true` includes inactive (requires `location:manage`). **Response:** `[{ id, name, code, description, isActive }]`

### `GET /api/v1/lookups/buildings/:buildingId/floors`
**Auth:** Signed in. Floors of a building (empty if the building is inactive). **Query:** `all=true` (requires `location:manage`). **Response:** `[{ id, buildingId, name, level, isActive }]` · **Errors:** `404` unknown building.

### `GET /api/v1/lookups/floors/:floorId/rooms`
**Auth:** Signed in. Rooms on a floor. **Query:** `all=true` (requires `location:manage`). **Response:** `[{ id, buildingId, floorId, name, isActive }]` · **Errors:** `404` unknown floor.

### `GET /api/v1/lookups/units`
**Auth:** `report:review`. Responsible units. **Query:** `all=true` includes inactive (requires `config:manage`). **Response:** `[{ id, name, description, contactEmail, isActive }]`

---

## Student: reports

### `POST /api/v1/reports/analyze`
**Auth:** `report:submit`, signed in and approved. **Multipart:** one `photo` (JPEG/PNG/WebP; up to `MAX_IMAGE_SIZE_MB`). Rate limited to five requests per account per hour. When enabled with `GEMINI_API_KEY`, sends the photo to Gemini 3.5 Flash-Lite and returns editable `{ "title", "categoryId", "description" }` suggestions using active categories only; it never infers location. Requests are stateless and the endpoint does not save the photo. **Errors:** `400` missing/invalid photo · `403` not permitted · `429` analysis limit reached · `502` invalid provider response · `503` AI is not configured or temporarily unavailable.

### `POST /api/v1/reports`
**Auth:** `report:submit` and permitted to file reports (rate limited). **Multipart** form:

| Field | Required | Rules |
|---|---|---|
| `title` | yes | 5–150 chars, HTML stripped |
| `categoryId` | yes | active category |
| `description` | yes | 10–3000 chars, HTML stripped |
| `buildingId`, `floorId`, `roomId` | yes | must be active and form a valid Building → Floor → Room chain |
| `clientTimestamp` | no | ISO time from the browser (informational) |
| `clientTimezone` | no | IANA timezone, e.g. `Asia/Manila` |
| `photos` | yes (1 to `MAX_IMAGES_PER_REPORT`) | JPEG/PNG/WebP, ≤ `MAX_IMAGE_SIZE_MB` each; the real file type is checked, not just the extension |

The server records its own authoritative `serverTimestamp`, uploads the photos to Cloudinary, and generates a unique reference number.
**Response `201`:** `{ "id", "referenceNumber": "HZ-2026-000001", "submittedAt", "status": "submitted" }`
**Errors:** `400` validation / missing or invalid photo / too many photos · `403` not allowed to submit · `422` invalid category or location combination · `429` · `502` upload failed · `503` storage not configured.

### `GET /api/v1/reports/mine`
**Auth:** Signed in. The caller's own reports, paginated. **Query:** `q`, `categoryId`, `severity`, `buildingId`, `floorId`, `roomId`, `status`, `submittedFrom`, `submittedTo`, `verifiedFrom`, `verifiedTo`, `updatedFrom`, `updatedTo`, `sort` (`newest` default, `oldest`, `severity_desc`, `updated`), `page`, `limit` (default 10). Filters aimed at other reporters are ignored. **Response:** `OwnerReport[]` + `meta`.

### `GET /api/v1/reports/dashboard`
**Auth:** Signed in. **Response:** `{ "counts": { total, submitted, under_review, verified, in_progress, resolved, closed }, "recentReports": OwnerReport[5], "campusHazards": { "activeTotal", "bySeverity": { low, moderate, high, critical } } }`, all from real records.

### `GET /api/v1/reports/mine/:id`
**Auth:** Signed in. One of the caller's own reports. **Response:** `{ "report": OwnerReport, "timeline": TimelineItem[] }`. Internal notes, assigned personnel and reporter details of others are never included. **Errors:** `404` if it is not the caller's report (existence is not revealed).

### `POST /api/v1/reports/mine/:id/info`
**Auth:** Signed in (the reporter). Answers a DRRMO information request. **Multipart:** `message` (3–2000 chars, required), `photos` (optional). **Response:** `{ report, timeline }` · **Errors:** `404` not the caller's report · `422` no information was requested · `409` already answered.

---

## Campus Hazards (published feed, read-only)

### `GET /api/v1/hazards`
**Auth:** Signed in. Only hazards that DRRMO verified **and published** and that are not closed (`verified`, `in_progress`, `resolved`). **Query:** same filters as `/reports/mine` (the date filters apply to the verification date as `verifiedFrom`/`verifiedTo`). **Response:** `PublicHazard[]` + `meta`, with title, category, description, severity, building/floor/room, status, verification date and safety advisory. **Never** includes reporter identity, photos or internal data.

### `GET /api/v1/hazards/:id`
**Auth:** Signed in. **Response:** `{ "report": PublicHazard }` · **Errors:** `404` if not published.

---

## Notifications (in-app inbox)

### `GET /api/v1/notifications`
**Auth:** Signed in. The caller's notifications, newest first. **Query:** `unread=true`, `page`, `limit` (default 15). **Response:** `InboxNotification[]` + `meta` (`meta.unreadCount` is the total unread).

### `PATCH /api/v1/notifications/:id/read`
**Auth:** Signed in. Marks one notification read. **Errors:** `404` if it is not the caller's.

### `POST /api/v1/notifications/read-all`
**Auth:** Signed in. **Response:** `{ "updated": <count> }`

---

## DRRMO: report management

All `…/drrmo/reports/:id/…` actions return the updated report as `{ "report": StaffReport, "timeline": TimelineItem[], "responseActions": ResponseAction[] }`, and write an audit-log entry. Typical errors for every action: `403` missing permission · `404` unknown report · `409` the report was changed by someone else a moment ago (reload and retry) · `422` the action is not allowed in the current status.

### `GET /api/v1/drrmo/reports`
**Auth:** `report:view_all`. All reports, paginated. **Query:** `q` (title, description, reference no.), `categoryId`, `severity`, `buildingId`, `floorId`, `roomId`, `status`, `reviewOutcome` (`none`, `rejected`, `info_requested`), `reporterId`, `reporterQ` (name, email or Student ID), `responsibleUnitId`, `submittedFrom/To`, `verifiedFrom/To`, `updatedFrom/To`, `sort` (`newest`, `oldest`, `severity_desc`, `severity_asc`, `updated`), `view` (`pending`, `active`, `in_progress`, `resolved`, `rejected`), `page`, `limit`. **Response:** `StaffReport[]` + `meta`.

### `GET /api/v1/drrmo/reports/:id`
**Auth:** `report:view_all`. Full details including reporter, photos, internal notes, history and response actions.

### `POST /api/v1/drrmo/reports/:id/review`
**Auth:** `report:review`. `submitted → under_review`. **Body:** `{ "remarks"?: string }`.

### `POST /api/v1/drrmo/reports/:id/verify`
**Auth:** `report:review`. `under_review → verified`. **Body:** `{ "remarks"?: string }`.

### `POST /api/v1/drrmo/reports/:id/reject`
**Auth:** `report:review`. Closes the report as rejected. **Body:** `{ "reason": string }` (5–2000 chars, required). Allowed from `submitted` or `under_review`. The reporter is emailed the reason.

### `POST /api/v1/drrmo/reports/:id/request-info`
**Auth:** `report:review`. **Body:** `{ "reason": string }` (5–2000, required). Only while `under_review`. Sets `reviewOutcome: "info_requested"`.

### `PATCH /api/v1/drrmo/reports/:id/severity`
**Auth:** `report:review`. **Body:** `{ "severity": "low"|"moderate"|"high"|"critical", "reason"?: string }`. `reason` is required when changing an existing severity. Not allowed while `submitted` or `closed`. Recorded in the severity history. If the hazard is published and the severity **increases**, students are emailed an escalation alert.

### `PATCH /api/v1/drrmo/reports/:id/unit`
**Auth:** `report:review`. **Body:** `{ "responsibleUnitId": string, "assignedPersonnel"?: string }`. Not allowed once closed.

### `PATCH /api/v1/drrmo/reports/:id/status`
**Auth:** `report:review`. **Body:** `{ "status": ReportStatus, "remarks"?: string }`. Validated against the transition table above. `resolved` requires remarks (≥ 3 chars).

### `PATCH /api/v1/drrmo/reports/:id/notes`
**Auth:** `report:review`. **Body:** `{ "internalNotes": string }` (≤ 4000). Staff-only; never shown to students.

### `POST /api/v1/drrmo/reports/:id/response-actions`
**Auth:** `report:review`. **Multipart:** `description` (3–2000, required), `actionsTaken`, `responseDate`, `internalNotes`, `responsibleUnitId`, `assignedPersonnel`, `photos` (optional evidence). Only for `verified`, `in_progress` or `resolved` reports. **Response `201`.**

### `POST /api/v1/drrmo/reports/:id/resolve`
**Auth:** `report:review`. **Body:** `{ "remarks": string }` (3–2000, required). Moves to `resolved`; the reporter, and the campus if the hazard was published, are emailed.

### `POST /api/v1/drrmo/reports/:id/close`
**Auth:** `report:review`. **Body:** `{ "remarks"?: string }`. `resolved → closed` (final).

### `POST /api/v1/drrmo/reports/:id/publish`
**Auth:** `report:publish`. Publishes a verified hazard to the Campus Hazards feed and **queues a campus-wide email alert to every active, approved student** (once per hazard, even if withdrawn and republished). **Body:** `{ "safetyAdvisory"?: string }` (a default advisory for the severity is used if omitted). **Requirements:** status `verified` or `in_progress`, and a severity assigned. **Errors:** `409` already published · `422` not allowed in this state.

### `POST /api/v1/drrmo/reports/:id/withdraw`
**Auth:** `report:publish`. Removes a published hazard from the feed (no email). **Body:** `{ "reason": string }` (5–2000, required).

---

## DRRMO: email delivery tracking

### `GET /api/v1/drrmo/notifications`
**Auth:** `report:view_all`. The email log, newest first. **Query:** `status` (`pending`, `processing`, `sent`, `failed`, `cancelled`), `type`, `campaignId`, `page`, `limit` (default 20). **Response:** `[{ id, type, subject, recipientEmail, status, attempts, maxAttempts, lastError, nextAttemptAt, sentAt, campaignId, reportId, createdAt }]` + `meta`.

### `GET /api/v1/drrmo/notifications/summary`
**Auth:** `report:view_all`. **Response:** `{ "emailProvider": "resend"|"nodemailer"|"gmail-api"|"console", "counts": { pending, processing, sent, failed, cancelled }, "campaigns": [{ campaignId, type, reportId, createdAt, total, sent, failed, pending }] }` (the 10 most recent campaigns). `emailProvider: "console"` means the server only writes emails to its log and **nothing is delivered**; the dashboard shows a warning banner in that case.

### `POST /api/v1/drrmo/notifications/retry-failed`
**Auth:** `report:review`. Re-queues failed emails. **Body:** `{ "campaignId"?: string }` (all failed ones if omitted). **Response:** `{ "requeued": <count> }`

### `POST /api/v1/drrmo/notifications/:id/retry`
**Auth:** `report:review`. Re-queues one failed email. **Errors:** `404` unknown · `422` it has not failed.

---

## Analytics

All analytics endpoints require `analytics:view` and accept the same optional query: `from`, `to` (submission date range) and `months` (1–36, default 12, used by the monthly series). Every number is computed from real records.

### `GET /api/v1/analytics/overview`
Everything below in one call: `{ summary, bySeverity, byCategory, byBuilding, byStatus, monthly, resolution }`. Used by the dashboard.

### `GET /api/v1/analytics/summary`
`{ total, submitted, underReview, verified, inProgress, resolved, closed, critical, high, activePublishedHazards }`

### `GET /api/v1/analytics/severity`
`[{ severity: "low"|"moderate"|"high"|"critical"|"unrated", count }]`

### `GET /api/v1/analytics/categories`
`[{ categoryId, name, count }]`, highest first.

### `GET /api/v1/analytics/buildings`
`[{ buildingId, code, name, count }]`, highest first. `code` is the building short code or `null` if none is configured. The admin analytics chart labels bars with the short code.

### `GET /api/v1/analytics/status`
`[{ status, count }]` for all six statuses.

### `GET /api/v1/analytics/monthly`
`[{ month: "2026-11", count }]`, zero-filled, grouped in `APP_TIMEZONE`.

### `GET /api/v1/analytics/resolution`
`{ resolvedCount, averageHours, medianHours, fastestHours, slowestHours, buckets: [{ label, count }], bySeverity: [{ severity, count, averageHours }] }`, measured from submission to `resolved`.

---

## Administration: users

### `GET /api/v1/admin/users`
**Auth:** `user:approve_students`. **Query:** `q` (name, email, Student ID), `role`, `verificationStatus`, `accountStatus`, `page`, `limit` (default 15). DRRMO personnel only ever see student accounts. **Response:** `User[]` + `meta`.

### `PATCH /api/v1/admin/users/:id/verification`
**Auth:** `user:approve_students`. **Body:** `{ "action": "approve"|"reject", "note"?: string }` (`note` ≥ 3 chars is required to reject). Only for an **active student account that is still pending** and has submitted a Student ID. The student is emailed. A student who is already approved **or already declined** cannot be decided again (`422`): a declined student becomes pending again by submitting their Student ID once more.

### `PATCH /api/v1/admin/users/:id/role`
**Auth:** `user:manage` (administrators only). **Body:** `{ "role": "student"|"drrmo"|"admin", "canSubmitReports"?: boolean }`. Nobody can change their own role, and the last active administrator cannot be removed. **Errors:** `403` own role · `422` last admin.

### `PATCH /api/v1/admin/users/:id/status`
**Auth:** `user:manage`. **Body:** `{ "accountStatus": "active"|"suspended"|"deactivated" }`. Cannot change your own status, and a deleted account cannot be changed (`422`). `deleted` is not accepted here: use `DELETE /admin/users/:id`.

### `DELETE /api/v1/admin/users/:id`
**Auth:** `user:manage` (administrators only). Deletes an account. It stays in the list with status **Deleted** (with the former email and Student ID kept for the record), can no longer sign in, and its queued emails are cancelled. The email, Google id and Student ID are **released**, so the same person can sign in again with the same Google account and register the same Student ID as a brand-new **pending** account. Hazard reports they filed are kept. For permanent removal of personal data use `npm run anonymize-user`. **Response:** the updated `User`. **Errors:** `403` your own account · `409` already deleted · `422` last active administrator.

### `POST /api/v1/admin/roster`
**Auth:** `user:manage`. Imports or updates the authorized student roster (upsert by Student ID) and automatically verifies waiting students who match. **Body:** `{ "students": [{ "studentId", "email"?, "fullName"?, "program"? }] }` (1–5000 rows). **Response:** `{ received, upserted, modified, autoVerified }`

---

## Administration: locations, categories, units

Deleting is blocked (`409`) when the record is referenced by reports (or, for buildings and floors, has children); deactivate it instead (`isActive: false`). Every change is audited.

### `POST /api/v1/admin/buildings`
**Auth:** `location:manage`. **Body:** `{ "name", "code"?, "description"?, "isActive"? }` · `201`.

### `PATCH /api/v1/admin/buildings/:id`
**Auth:** `location:manage`. Any subset of the create fields.

### `DELETE /api/v1/admin/buildings/:id`
**Auth:** `location:manage`. **Response:** `{ "deleted": true }`

### `POST /api/v1/admin/floors`
**Auth:** `location:manage`. **Body:** `{ "buildingId", "name", "level"? }` · `201`.

### `PATCH /api/v1/admin/floors/:id`
**Auth:** `location:manage`. **Body:** `{ "name"?, "level"?, "isActive"? }`

### `DELETE /api/v1/admin/floors/:id`
**Auth:** `location:manage`.

### `POST /api/v1/admin/rooms`
**Auth:** `location:manage`. **Body:** `{ "floorId", "name" }`. The building is derived from the floor, so a room can never be attached to a mismatched building. · `201`.

### `PATCH /api/v1/admin/rooms/:id`
**Auth:** `location:manage`. **Body:** `{ "name"?, "isActive"? }`

### `DELETE /api/v1/admin/rooms/:id`
**Auth:** `location:manage`.

### `POST /api/v1/admin/categories`
**Auth:** `config:manage`. **Body:** `{ "name", "description"?, "isActive"? }` · `201`.

### `PATCH /api/v1/admin/categories/:id`
**Auth:** `config:manage`. Any subset of the create fields.

### `DELETE /api/v1/admin/categories/:id`
**Auth:** `config:manage`.

### `POST /api/v1/admin/units`
**Auth:** `config:manage`. **Body:** `{ "name", "description"?, "contactEmail"?, "isActive"? }` · `201`.

### `PATCH /api/v1/admin/units/:id`
**Auth:** `config:manage`. Any subset of the create fields.

### `DELETE /api/v1/admin/units/:id`
**Auth:** `config:manage`.

---

## Administration: audit logs and settings

### `GET /api/v1/admin/audit-logs`
**Auth:** `audit:view` (administrators). **Query:** `action` (prefix match, e.g. `report.`), `entityType`, `q` (actor, summary or id), `from`, `to`, `page`, `limit` (default 25). **Response:** `[{ id, action, entityType, entityId, summary, actorEmail, actorRole, ip, createdAt }]` + `meta`. Recorded: sign-ins and registrations, every report action, user/role/status changes, location and catalog changes, notification retries, settings changes and retention runs.

### `GET /api/v1/admin/settings`
**Auth:** `config:manage`. **Response:** `{ "escalationOnly": boolean }`

### `PATCH /api/v1/admin/settings`
**Auth:** `config:manage`. **Body:** `{ "escalationOnly": boolean }`. When `true` (default) the campus is emailed about a published hazard's severity change only if it **increases**.

---

## Data shapes (reference)

* **User:** `{ id, fullName, email, profileImage, studentId, role, verificationStatus, verificationNote, accountStatus, canSubmitReports, permissions[], lastLogin, createdAt, deletedInfo }` where `accountStatus` is `active`, `suspended`, `deactivated` or `deleted`, and `deletedInfo` (`{ email, studentId, deletedAt }`) is only set for deleted accounts
* **OwnerReport:** `{ id, referenceNumber, title, description, category, building, floor, room, severity, status, createdAt, updatedAt, submittedAt, photos[], photosPurged, reviewOutcome, reviewReason, publicationStatus, verifiedAt, resolvedAt, closedAt, responsibleUnit }`
* **StaffReport:** OwnerReport plus `clientTimestamp, clientTimezone, reporter { id, fullName, email, studentId }, publishedAt, safetyAdvisory, underReviewAt, inProgressAt, assignedPersonnel, internalNotes`
* **PublicHazard:** `{ id, referenceNumber, title, category, description, severity, building, floor, room, status, verifiedAt, publishedAt, updatedAt, safetyAdvisory }`
* **TimelineItem:** `{ type: "status"|"severity", at, status?, previousStatus?, severity?, previousSeverity?, event?, remarks, by }` (staff names are shown only to staff; students see "DRRMO" or "You")

For the full list of stored fields see `DATABASE_SCHEMA.md`.
