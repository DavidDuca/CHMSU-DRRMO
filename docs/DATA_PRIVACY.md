# Data Privacy (Data Privacy Act of 2012, RA 10173)

> **This is a technical description and a template, not legal advice.** The university's **Data Protection Officer (DPO)** and counsel must review it, complete the placeholders in `[brackets]`, and decide the legal basis, retention periods and notices. Registration of the data processing system with the National Privacy Commission (NPC), where required, is the university's responsibility.

## 1. Personal data the system processes

| Data | Whose | Where it is stored | Purpose |
|---|---|---|---|
| Full name, email, profile picture, Google account id | Every user | MongoDB `users` (from Google sign-in) | Identify the user, send updates |
| **Student ID number** | Students | MongoDB `users` (and `authorizedstudents` if a roster is imported) | Confirm the person is a CHMSU student |
| Role, verification and account status, last sign-in | Every user | MongoDB `users` | Access control |
| Hazard report text (title, description), location, **photographs**, timestamps and browser timezone | Reporters (photos may show people) | MongoDB `hazardreports`; photo files in **Cloudinary** | Hazard verification and response |
| Response actions, internal notes, status/severity history | Staff and reporters | MongoDB | Record of what the office did |
| Email address and message content of each notification | Recipients | MongoDB `notifications`; delivered through **Resend, Gmail API, or the configured SMTP relay** | Updates on reports, campus safety alerts |
| Audit log: actor email and role, action, IP address, browser string | Users and staff | MongoDB `auditlogs` | Security and accountability |
| Request logs (IP, path, status; cookies and authorization headers are removed) | Visitors | Render logs | Operations and security |

The system collects **no** location tracking, GPS, contacts, or device identifiers. Sign-in uses only the basic Google scopes (`openid`, `email`, `profile`).

## 2. Who sees what (built-in minimization)

* Students see **only their own** reports. Other students' unpublished reports return "not found".
* The **Campus Hazards** feed shows only verified, published hazards and **never** the reporter's identity or photos.
* Internal notes and assigned personnel are visible to DRRMO/admin only.
* Staff see reporter name, email and Student ID only on the report management pages, which require a DRRMO/admin role; role changes are limited to administrators and audited.
* Campus-wide alerts contain the hazard information, not the reporter's identity.

## 3. Third parties that process data for the university

| Provider | What it receives | Note |
|---|---|---|
| Google | Sign-in (Google already holds the account) | Only an ID token is sent to our server |
| Google Gemini API (optional) | The first selected hazard photo and active category names/IDs, only when the reporter clicks **Analyze with AI** | Gemini free-tier content may be used to improve Google's services. The analysis request is stateless; users can submit without using AI. |
| MongoDB Atlas | The whole database | Choose the cluster region deliberately |
| Cloudinary | Photo files | URLs are unguessable but not access-controlled; treat photos as visible to anyone who has the URL |
| Resend, Gmail, or configured SMTP relay | Recipient addresses and email content | Needed to deliver mail; Gmail API access is granted only by the dedicated sender mailbox, never by students |
| Render, Vercel | Application hosting and request logs | |

Several of these are outside the Philippines. Have the DPO confirm the data-sharing/outsourcing arrangements and, where needed, agreements with each provider (the NPC treats these as personal information processors).

## 4. Retention (decide and write down)

| Data | What the system does | Decision for the university |
|---|---|---|
| Hazard reports and history | Kept as institutional safety records; not deleted from the UI | `[retention period]` |
| Photographs | Deleted whenever the retention command is run, for reports closed longer than N days (`OPERATIONS.md` §2); the report then says its photos were removed | `[N days]` |
| Notifications | Kept; removed when a user is anonymized | `[period]` |
| Audit logs | Kept | `[period]` |
| User accounts | Kept while active; deactivate when someone leaves; anonymize on request | `[period]` |

## 5. Data subject rights and how to honor them

| Right | How |
|---|---|
| **Be informed** | Show a privacy notice at sign-in (the sign-in page already states that data is processed under the Data Privacy Act; add a link to your full notice, template below) |
| **Access / correction** | Students see their own profile and reports in the app. For corrections (e.g. a wrong Student ID) an administrator updates the record: the student can also resubmit a rejected Student ID. |
| **Erasure or blocking** | `npm run anonymize-user --workspace server -- <email> --confirm`: removes name, email, Google id, picture, Student ID, notification history and roster entry, deactivates the account, and strips their email from audit rows. The hazard reports stay as safety records under the name "Deleted user". Keep a record of the request and the date you completed it. |
| **Object / withdraw consent** | Deactivate the account (Settings → Users) and, if requested, anonymize it. |
| **Data portability** | Export a person's records from MongoDB on request (`mongoexport` of their `users`, `hazardreports` filtered by `reporterId`, and `notifications`). There is no self-service export screen. |

Erasure of safety records the university is required or entitled to keep may be limited; the DPO decides.

## 6. Security measures (summary)

HTTPS everywhere; httpOnly signed session cookies; role-based access enforced on the server for every request; input validation and HTML stripping; strict CORS and CSRF protection; rate limiting; real file-type checks on uploads; no secrets in code or the browser; audit logging of all administrative and workflow actions; dependency audit with no known vulnerabilities at release; configuration that refuses to start when unsafe. Details: `SYSTEM_ARCHITECTURE.md`.

## 7. Breach response

1. **Contain:** suspend affected accounts, rotate `JWT_SECRET` (signs everyone out), the database password, and the Cloudinary/Resend keys. Preserve Render logs and the audit log.
2. **Tell the DPO immediately.** A personal data breach that meets the NPC's criteria must be notified to the NPC and to affected data subjects **within 72 hours of knowledge** (NPC Circular 16-03). The DPO decides and files.
3. **Assess:** use Audit logs and the Render logs to establish what was accessed, by whom, and when.
4. **Recover and document:** restore from backup if data was altered (`OPERATIONS.md`), record the incident, the decision on notification, and the fixes.

## 8. Privacy notice template (for the sign-in page or university website)

> **Privacy notice: CHMSU Campus Hazard Reporting System.**
> The CHMSU Disaster Risk Reduction and Management Office (DRRMO) `[address, contact]` processes your name, institutional email address, profile picture, Student ID number and the hazard reports you submit (including photos) to verify and respond to campus hazards, to keep you informed about your reports, and to send campus safety alerts. Verified hazards are shown to other students without your identity. If you choose **Analyze with AI**, the first selected photo and hazard category options are sent to Google Gemini's free tier to generate editable suggestions; Google may use free-tier submissions to improve its services. AI analysis is optional, does not determine your location, and does not submit your report. Your data is accessible only to authorized DRRMO and system administrators, is stored with our service providers (`[Google, Google Gemini, MongoDB Atlas, Cloudinary, Resend, hosting providers]`), and is kept for `[period]`; photos are deleted after `[period]`. You have the right to be informed, to access and correct your data, to object, and to request blocking or erasure. Contact our Data Protection Officer `[name, email, phone]`. You may also complain to the National Privacy Commission.

## 9. Open items for the university

* [ ] Appoint/confirm the DPO and publish contact details
* [ ] Decide the legal basis and retention periods; complete section 4
* [ ] Sign agreements with processors (section 3); confirm cross-border transfer arrangements
* [ ] Publish the privacy notice and link it in the Google consent screen and on the sign-in page
* [ ] Register with the NPC if required; run a privacy impact assessment
* [ ] Train DRRMO staff: reporter details are confidential
