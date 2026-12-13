# Operations Runbook

Day-to-day running of the system: backups and recovery, data retention, monitoring, routine tasks and common incidents.

## 1. Backups and recovery

**What must be backed up:** the MongoDB database (every report, user, history and audit record, and the email queue). Photos live in Cloudinary, not in MongoDB.

### MongoDB Atlas
* **M10 and above:** enable **Cloud Backup** (Atlas → Backup). Choose a snapshot schedule and retention (for example daily snapshots kept 30 days). Atlas can restore a snapshot into the same or a new cluster, and with continuous backup to a point in time.
* **M0/M2/M5 (free/shared):** there are **no automatic backups**. Do not run production on these without the manual routine below.

### Manual backup (always works, also a good second copy)
```bash
mongodump --uri="$MONGODB_URI" --gzip --archive="chmsu-$(date +%F).gz"
```
(`mongodump` is part of MongoDB Database Tools.) Run it on a schedule from a machine you control, copy the archives to storage outside Atlas, keep several generations, and **encrypt them**: they contain personal data.

### Restore
Always restore into a **separate database first** and look at it before replacing anything:
```bash
mongorestore --uri="$MONGODB_URI" --gzip --archive="chmsu-2026-11-28.gz" \
  --nsFrom='chmsu_hazard.*' --nsTo='chmsu_restore.*'
```
Check counts and a few reports in `chmsu_restore`. To restore for real after data loss: stop the API (suspend the Render service), restore into the production database name (add `--drop` only if you intend to replace the existing collections), start the API. Indexes are re-created automatically when the API starts.

### Practice
* **Test a restore every quarter** into a scratch database. A backup you have never restored is a hope, not a backup.
* After a restore, the emails already queued/sent are part of the data; the notification table's `dedupeKey` prevents the same alerts being sent twice.

### Cloudinary
Cloudinary stores the photos. It does not keep a restorable history of deleted files. If photos are evidence you must keep, export them periodically (Cloudinary Admin API or its media-library export) and rely on the retention policy below for deliberate deletion. Losing Cloudinary does not lose the reports, only their images.

## 2. Image retention and deletion

Photos are personal data (they can show people and places). The system deletes them on a schedule you choose; **the report record, its history and the audit trail are always kept**.

```bash
# See what would be deleted (dry run: changes nothing)
npm run purge-images --workspace server -- --days 730
# Delete the image files
npm run purge-images --workspace server -- --days 730 --apply
```
* Only reports that have been **Closed** (rejected reports are closed) for more than `--days` are touched. Evidence for active hazards is never removed.
* Each deleted image is stamped `purgedAt`; the report page then says the photos were deleted after the retention period. A failed deletion is left unmarked and retried on the next run. Every run writes an audit entry.
* `IMAGE_RETENTION_DAYS` supplies the default for `--days`.
* **Choose the period with your records officer** (for example 2 years) and run the command on a schedule (a monthly reminder or a Render Cron Job running the `--apply` command with the same environment variables).

## 3. Personal data requests (erasure / blocking)

```bash
npm run anonymize-user --workspace server -- person@example.com            # dry run
npm run anonymize-user --workspace server -- person@example.com --confirm   # irreversible
```
Removes the person's name, email, Google id, profile picture, Student ID, notification history and roster entry, deactivates the account, and strips their email from the audit log. The hazard reports they filed stay as safety records (the reporter then reads "Deleted user"). If they sign in again with the same Google account, a brand-new account is created. See `DATA_PRIVACY.md`.

## 3a. Account statuses (Settings → Users)

Every account shows exactly one status:

| Status | Meaning | Buttons shown |
|---|---|---|
| **Pending** | Signed in but not verified yet (a student who has submitted their Student ID can be approved or declined) | Approve, Decline (only if a Student ID was submitted) |
| **Declined** | An administrator/DRRMO declined the Student ID. The student sees the reason and can submit the ID again, which makes them **Pending** again | none |
| **Active** | Verified and allowed to sign in | Manage (administrators) |
| **Suspended** / **Deactivated** | Verified but blocked from signing in and receiving email | Manage (to reactivate) |
| **Deleted** | Removed by an administrator (Manage → Delete). Kept in the list as a record | none |

**Deleting an account** (administrators only): the account can no longer sign in, shows as *Deleted* (with the former email and Student ID noted), and its queued emails are cancelled. Its email, Google account and Student ID are **released**: if the same person signs in again with the same Google account and registers the same Student ID they get a brand-new **Pending** account (or are verified automatically if a roster lists them). Hazard reports they filed are kept. Deletion is not erasure of personal data: for a data-protection request use `anonymize-user` (Section 3), which also clears the record kept on a deleted account.

## 4. Monitoring

| What | How |
|---|---|
| API alive | `GET /api/v1/health` (Render health check; add an external uptime monitor such as UptimeRobot for the public URL) |
| Errors | Render → Logs. Structured JSON; unexpected failures are logged with the request path, never returned to users. |
| Email delivery | **DRRMO → Notifications → Email delivery**: counts of sent / waiting / failed, per-campaign progress, per-email errors. Check it after every published hazard. |
| Stuck emails | `pending` rows that never move mean the worker is not running (free instance asleep, or `RUN_WORKER_IN_PROCESS=false` without a worker service). |
| Who did what | **Settings → Audit logs** |
| Database size | Atlas → Metrics. The largest collections are `notifications` (one row per recipient per alert) and `auditlogs`. |
| Dependencies | Run `npm audit` and the test suite monthly; update, test, deploy. |

## 5. Routine tasks

| When | Task |
|---|---|
| Every new school year | Import the new **student roster** (Settings → Users → roster). Suspend or deactivate accounts of people who left (they stop receiving alerts). |
| When DRRMO staff change | Settings → Users: change roles / suspend. Only administrators can grant staff roles. |
| After building changes | Settings → Locations: add, rename or deactivate buildings, floors and rooms (never delete used ones: deactivate). |
| Monthly | Review failed emails, audit logs, `npm audit`; run the image purge. |
| Quarterly | Test a backup restore. Rotate credentials if people with access left. |
| Yearly | Review the privacy notice, retention periods and who holds the administrator role. |

## 6. Incidents

| Situation | What to do |
|---|---|
| A hazard was published by mistake or with wrong details | Open the report → **Withdraw from the campus feed** (reason required). It disappears from the feed. **Emails already sent cannot be recalled**: if needed, publish a correction (add the facts in the safety advisory and resolve/close with remarks; the reporter and students who got the alert are notified when it is resolved). |
| A DRRMO account is compromised | Settings → Users → Manage → set the account to **Suspended** (takes effect on the next request), review **Audit logs** for that actor, change the Google password, restore the role. |
| Nobody can get into the admin portal | `npm run create-admin --workspace server -- you@example.com` (needs the production `MONGODB_URI`). |
| Emails not arriving | Email delivery page: failed rows show the provider error. Fix the cause (domain verification, API key, limits), then **Retry all failed**. |
| Resend or Cloudinary outage | Reports can still be filed (photos need Cloudinary; the form shows the upload error). Emails queue and retry automatically with backoff; failed ones can be retried later. |
| Suspected data breach | Follow `DATA_PRIVACY.md` (Breach response): contain, preserve logs, notify your Data Protection Officer immediately. Rotate `JWT_SECRET` (signs everyone out), the database password and the API keys. |
| Database data lost | Restore from backup (Section 1). |
| Bad deploy | Redeploy the previous version from the Render/Vercel dashboard. |
