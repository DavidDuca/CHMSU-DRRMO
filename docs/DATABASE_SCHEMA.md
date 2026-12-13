# Database Schema

MongoDB (Atlas) accessed through Mongoose. **The collection reference at the bottom of this file is generated from the real models** (`npm run docs:schema --workspace server`), and a test fails if it drifts from the code, so it is always accurate. The sections above it explain the design.

## Relationships

```
User ─┬─< HazardReport >─┬─ HazardCategory
      │        │         ├─ Building ─< Floor ─< Room        (location chain, validated together)
      │        │         └─ ResponsibleUnit (optional)
      │        ├─< StatusHistory      (every status change and every documented event)
      │        ├─< SeverityHistory    (every severity assignment / reclassification)
      │        ├─< ResponseAction     (what DRRMO did, with optional evidence photos)
      │        └─< Notification       (email + in-app, one row per recipient)
      └─< AuditLog                    (who did what, when, from where)
AuthorizedStudent  (optional roster used to auto-verify Student IDs)
Setting            (admin-editable configuration, e.g. campus alert rules)
Counter            (atomic sequence for report reference numbers, one document per year)
```

## Design decisions

| Topic | Decision | Why |
|---|---|---|
| Report status | Exactly six: `submitted`, `under_review`, `verified`, `in_progress`, `resolved`, `closed`. Transitions are validated by the server (`STATUS_TRANSITIONS` in `server/src/config/constants.ts`). | Matches the approved workflow. |
| Rejection / info request | Stored in `reviewOutcome` (`rejected`, `info_requested`) with `reviewReason`, **not** as extra statuses. A rejected report is `closed` with `reviewOutcome: rejected`. | Keeps the six approved statuses while still documenting every rejection. Reports are never deleted. |
| Publication | `publicationStatus` (`unpublished`, `published`, `withdrawn`) is separate from `status`. | A verified report stays private until DRRMO publishes it. |
| Severity sorting | `severityRank` (0 unrated, 1 low … 4 critical) and `severityRankAsc` (unrated = 5) are stored next to `severity`. | Strings sort alphabetically, so "highest/lowest severity" needs numbers. Both are set only by the workflow service. |
| Timestamps | `serverTimestamp` is authoritative (sorting, reporting, auditing). `clientTimestamp` and `clientTimezone` are informational. | The browser clock cannot be trusted. |
| Reference numbers | `HZ-<year>-<6 digits>` from an atomic `findOneAndUpdate` on `Counter`. | Unique under concurrency without transactions. |
| Duplicate prevention | Unique indexes on `User.googleId`, `User.email`, `User.studentId` (partial: only when set), `HazardReport.referenceNumber`, `Notification.dedupeKey`. | The database, not application code, guarantees uniqueness. |
| Notifications | One `Notification` per recipient is both the in-app item and the email job (`status`, `attempts`, `nextAttemptAt`, `lockedAt`). | A single record gives delivery tracking, retries, and the inbox. |
| Images | Only URLs and metadata are stored; files live in Cloudinary. `purgedAt` marks files deleted by the retention policy. | Never store image binaries in MongoDB. |
| Transactions | None. Multi-step changes use atomic conditional updates (`findOneAndUpdate` with the expected previous state). | Works on any MongoDB, including a standalone one, and concurrent edits cannot both win. |
| Adding buildings | Insert `Building`/`Floor`/`Room` documents (Settings → Locations). No code or schema change. | The two initial buildings are seed data only. |

## Retention

`npm run purge-images --workspace server -- --days <N> [--apply]` deletes image **files** (never the report record, history or audit trail) for reports that have been **closed** for more than N days, and stamps each deleted image `purgedAt`. It is a dry run unless `--apply` is given, and a failed deletion is retried on the next run. See `docs/OPERATIONS.md`.

## Collections (generated)

<!-- BEGIN GENERATED -->

### AuditLog

Collection: `auditlogs`

| Field | Type | Details |
|---|---|---|
| `actorId` | ObjectId | ref → User |
| `actorEmail` | String |  |
| `actorRole` | String |  |
| `action` | String | required |
| `entityType` | String | required |
| `entityId` | String |  |
| `summary` | String | max 500 chars |
| `metadata` | Mixed |  |
| `ip` | String |  |
| `userAgent` | String | max 300 chars |
| `createdAt` | Date | default: (computed) |

**Indexes**

- `{ actorId: 1 }`
- `{ action: 1 }`
- `{ entityType: 1 }`
- `{ entityId: 1 }`
- `{ createdAt: 1 }`

### AuthorizedStudent

Collection: `authorizedstudents` · timestamps: `createdAt`, `updatedAt`

| Field | Type | Details |
|---|---|---|
| `studentId` | String | required; unique; uppercase |
| `email` | String | lowercase |
| `fullName` | String |  |
| `program` | String |  |
| `active` | Boolean | default: true |

**Indexes**

- `{ studentId: 1 }` (unique)

### Building

Collection: `buildings` · timestamps: `createdAt`, `updatedAt`

| Field | Type | Details |
|---|---|---|
| `name` | String | required; unique; max 150 chars |
| `code` | String | max 20 chars; uppercase |
| `description` | String | max 500 chars |
| `isActive` | Boolean | default: true |

**Indexes**

- `{ name: 1 }` (unique)
- `{ isActive: 1 }`

### Counter

Collection: `counters`

| Field | Type | Details |
|---|---|---|
| `_id` | String | required |
| `seq` | Number | default: 0 |

**Indexes**

- (only `_id`)

### Floor

Collection: `floors` · timestamps: `createdAt`, `updatedAt`

| Field | Type | Details |
|---|---|---|
| `buildingId` | ObjectId | required; ref → Building |
| `name` | String | required; max 100 chars |
| `level` | Number | default: 0 |
| `isActive` | Boolean | default: true |

**Indexes**

- `{ buildingId: 1 }`
- `{ isActive: 1 }`
- `{ buildingId: 1, name: 1 }` (unique)

### HazardCategory

Collection: `hazardcategories` · timestamps: `createdAt`, `updatedAt`

| Field | Type | Details |
|---|---|---|
| `name` | String | required; unique; max 100 chars |
| `description` | String | max 500 chars |
| `isActive` | Boolean | default: true |

**Indexes**

- `{ name: 1 }` (unique)
- `{ isActive: 1 }`

### HazardReport

Collection: `hazardreports` · timestamps: `createdAt`, `updatedAt`

| Field | Type | Details |
|---|---|---|
| `referenceNumber` | String | required; unique |
| `reporterId` | ObjectId | required; ref → User |
| `title` | String | required; max 150 chars |
| `categoryId` | ObjectId | required; ref → HazardCategory |
| `description` | String | required; max 3000 chars |
| `buildingId` | ObjectId | required; ref → Building |
| `floorId` | ObjectId | required; ref → Floor |
| `roomId` | ObjectId | required; ref → Room |
| `photos` | Array<object> | default: [] |
| `photos[].url` | String | required |
| `photos[].publicId` | String | required |
| `photos[].width` | Number |  |
| `photos[].height` | Number |  |
| `photos[].format` | String |  |
| `photos[].bytes` | Number |  |
| `photos[].uploadedBy` | ObjectId | ref → User |
| `photos[].uploadedAt` | Date | default: (computed) |
| `photos[].purgedAt` | Date |  |
| `photos[].kind` | String | one of: report, info_update, response; default: "report" |
| `clientTimestamp` | Date |  |
| `clientTimezone` | String | max 100 chars |
| `serverTimestamp` | Date | required; default: (computed) |
| `severity` | String | one of: low, moderate, high, critical |
| `severityRank` | Number | default: 0 |
| `severityRankAsc` | Number | default: 5 |
| `status` | String | required; one of: submitted, under_review, verified, in_progress, resolved, closed; default: "submitted" |
| `reviewOutcome` | String | one of: none, rejected, info_requested; default: "none" |
| `reviewReason` | String | max 2000 chars |
| `publicationStatus` | String | one of: unpublished, published, withdrawn; default: "unpublished" |
| `publishedAt` | Date |  |
| `publishedBy` | ObjectId | ref → User |
| `safetyAdvisory` | String | max 2000 chars |
| `verifiedAt` | Date |  |
| `verifiedBy` | ObjectId | ref → User |
| `underReviewAt` | Date |  |
| `inProgressAt` | Date |  |
| `resolvedAt` | Date |  |
| `closedAt` | Date |  |
| `responsibleUnitId` | ObjectId | ref → ResponsibleUnit |
| `assignedPersonnel` | String | max 200 chars |
| `internalNotes` | String | max 4000 chars |

**Indexes**

- `{ referenceNumber: 1 }` (unique)
- `{ categoryId: 1 }`
- `{ serverTimestamp: 1 }`
- `{ severityRank: 1 }`
- `{ severityRankAsc: 1 }`
- `{ status: 1 }`
- `{ publicationStatus: 1 }`
- `{ responsibleUnitId: 1 }`
- `{ reporterId: 1, createdAt: -1 }`
- `{ publicationStatus: 1, severity: 1, publishedAt: -1 }`
- `{ buildingId: 1, floorId: 1, roomId: 1 }`
- `{ status: 1, serverTimestamp: -1 }`
- `{ title: text, description: text, referenceNumber: text }`

### Notification

Collection: `notifications` · timestamps: `createdAt`, `updatedAt`

| Field | Type | Details |
|---|---|---|
| `recipientId` | ObjectId | required; ref → User |
| `recipientEmail` | String | required; lowercase |
| `type` | String | required; one of: report_submitted, report_under_review, report_verified, report_rejected, info_requested, severity_assigned, severity_reclassified, status_in_progress, status_resolved, report_closed, drrmo_new_report, drrmo_info_provided, campus_hazard_alert, campus_severity_escalation, campus_hazard_resolved, account_approved, account_rejected |
| `reportId` | ObjectId | ref → HazardReport |
| `subject` | String | required |
| `title` | String | required |
| `message` | String | required |
| `link` | String |  |
| `payload` | Mixed | default: (computed) |
| `channel` | String | one of: email, in_app; default: "email" |
| `dedupeKey` | String | required; unique |
| `status` | String | one of: pending, processing, sent, failed, cancelled; default: "pending" |
| `attempts` | Number | default: 0 |
| `maxAttempts` | Number | default: 5 |
| `nextAttemptAt` | Date | default: (computed) |
| `lockedAt` | Date |  |
| `sentAt` | Date |  |
| `providerMessageId` | String |  |
| `lastError` | String |  |
| `campaignId` | String |  |
| `readAt` | Date |  |

**Indexes**

- `{ recipientId: 1 }`
- `{ type: 1 }`
- `{ reportId: 1 }`
- `{ dedupeKey: 1 }` (unique)
- `{ status: 1 }`
- `{ nextAttemptAt: 1 }`
- `{ campaignId: 1 }`
- `{ status: 1, nextAttemptAt: 1 }`
- `{ recipientId: 1, createdAt: -1 }`

### ResponseAction

Collection: `responseactions` · timestamps: `createdAt`, `updatedAt`

| Field | Type | Details |
|---|---|---|
| `reportId` | ObjectId | required; ref → HazardReport |
| `responsibleUnitId` | ObjectId | ref → ResponsibleUnit |
| `assignedPersonnel` | String | max 200 chars |
| `description` | String | required; max 2000 chars |
| `actionsTaken` | String | max 3000 chars |
| `responseDate` | Date | default: (computed) |
| `internalNotes` | String | max 3000 chars |
| `evidence` | Array<object> |  |
| `evidence[].url` | String |  |
| `evidence[].publicId` | String |  |
| `evidence[].purgedAt` | Date |  |
| `recordedBy` | ObjectId | required; ref → User |

**Indexes**

- `{ reportId: 1 }`

### ResponsibleUnit

Collection: `responsibleunits` · timestamps: `createdAt`, `updatedAt`

| Field | Type | Details |
|---|---|---|
| `name` | String | required; unique; max 150 chars |
| `description` | String | max 500 chars |
| `contactEmail` | String | lowercase |
| `isActive` | Boolean | default: true |

**Indexes**

- `{ name: 1 }` (unique)
- `{ isActive: 1 }`

### Room

Collection: `rooms` · timestamps: `createdAt`, `updatedAt`

| Field | Type | Details |
|---|---|---|
| `buildingId` | ObjectId | required; ref → Building |
| `floorId` | ObjectId | required; ref → Floor |
| `name` | String | required; max 100 chars |
| `isActive` | Boolean | default: true |

**Indexes**

- `{ buildingId: 1 }`
- `{ floorId: 1 }`
- `{ isActive: 1 }`
- `{ floorId: 1, name: 1 }` (unique)

### Setting

Collection: `settings` · timestamps: `createdAt`, `updatedAt`

| Field | Type | Details |
|---|---|---|
| `key` | String | required; unique |
| `value` | Mixed | required |
| `description` | String |  |
| `updatedBy` | ObjectId | ref → User |

**Indexes**

- `{ key: 1 }` (unique)

### SeverityHistory

Collection: `severityhistories`

| Field | Type | Details |
|---|---|---|
| `reportId` | ObjectId | required; ref → HazardReport |
| `previousSeverity` | String | one of: low, moderate, high, critical; default: null |
| `newSeverity` | String | required; one of: low, moderate, high, critical |
| `changedBy` | ObjectId | required; ref → User |
| `reason` | String | max 2000 chars |
| `changedAt` | Date | default: (computed) |

**Indexes**

- `{ reportId: 1 }`
- `{ changedAt: 1 }`

### StatusHistory

Collection: `statushistories`

| Field | Type | Details |
|---|---|---|
| `reportId` | ObjectId | required; ref → HazardReport |
| `previousStatus` | String | one of: submitted, under_review, verified, in_progress, resolved, closed; default: null |
| `newStatus` | String | required; one of: submitted, under_review, verified, in_progress, resolved, closed |
| `changedBy` | ObjectId | required; ref → User |
| `remarks` | String | max 2000 chars |
| `event` | String | max 50 chars |
| `changedAt` | Date | default: (computed) |

**Indexes**

- `{ reportId: 1 }`
- `{ changedAt: 1 }`

### User

Collection: `users` · timestamps: `createdAt`, `updatedAt`

| Field | Type | Details |
|---|---|---|
| `googleId` | String | required; unique |
| `fullName` | String | required; max 200 chars |
| `email` | String | required; unique; lowercase |
| `profileImage` | String |  |
| `studentId` | String | max 50 chars; uppercase |
| `role` | String | required; one of: student, drrmo, admin; default: "student" |
| `verificationStatus` | String | one of: pending, verified, rejected; default: "pending" |
| `verificationNote` | String | max 1000 chars |
| `verifiedAt` | Date |  |
| `verifiedBy` | ObjectId | ref → User |
| `accountStatus` | String | one of: active, suspended, deactivated, deleted; default: "active" |
| `lastLogin` | Date |  |
| `deletedSnapshot` | Embedded |  |
| `deletedSnapshot.fullName` | String |  |
| `deletedSnapshot.email` | String |  |
| `deletedSnapshot.studentId` | String |  |
| `deletedSnapshot.role` | String |  |
| `deletedSnapshot.deletedAt` | Date |  |
| `deletedSnapshot.deletedBy` | ObjectId | ref → User |
| `canSubmitReports` | Boolean | default: false |

**Indexes**

- `{ googleId: 1 }` (unique)
- `{ email: 1 }` (unique)
- `{ role: 1 }`
- `{ verificationStatus: 1 }`
- `{ accountStatus: 1 }`
- `{ studentId: 1 }` (unique, partial)

<!-- END GENERATED -->
