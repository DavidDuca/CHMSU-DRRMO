# Documentation index

Start with the root `README.md`, then:

1. **Deploying:** `DEPLOYMENT_GUIDE.md` → `ENVIRONMENT_VARIABLES.md` → `PRODUCTION_READINESS_CHECKLIST.md`
2. **Understanding the system:** `SYSTEM_ARCHITECTURE.md` → `DATABASE_SCHEMA.md` → `API_DOCUMENTATION.md`
3. **Running it:** `OPERATIONS.md` (backups, retention, incidents) · `DATA_PRIVACY.md`
4. **Changing it:** `TESTING_GUIDE.md`

`API_DOCUMENTATION.md`, the collection reference in `DATABASE_SCHEMA.md` and `ENVIRONMENT_VARIABLES.md` are guarded by automated tests: if the code changes and the docs do not, `npm test --workspace server` fails.

Other folders: `email-previews/` (sample emails as HTML: open in a browser; regenerate with `npm run preview-emails --workspace server`) and `screenshots/` (the running application).
