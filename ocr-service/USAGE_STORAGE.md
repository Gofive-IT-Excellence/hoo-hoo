# Usage storage

The three browser modes and chat POST content-free completion records to
`/api/usage`. `/api/logs` exposes those usage metrics for the dashboard.
No document bytes/text, file names, user identifiers or chat content are stored.
These are browser-reported activity metrics, not independent OCR accuracy measurements.

In Coolify add a **persistent storage volume** mounted at `/app/data` to the
existing hoo-hoo app BEFORE redeployment. The container runs as root with nginx
workers as www-data; the Python service writes `/app/data/usage.sqlite` by default.
`HOOHOO_USAGE_DB` can override the SQLite path. Keep the volume on redeploy and
include it in server backups. Do not commit the database to Git.

Existing n8n records remain untouched. New usage storage is in the existing
HOO HOO service container. It does not change OCR models or chat routing.

The browser queues failed writes locally and retries on reload, reconnect and
every 15 seconds. UUID primary keys make retries idempotent. Jobs that fail,
are cancelled, or receive incomplete results do not count as success.
Closing a browser before a job finishes cannot supply a completion record.

Dashboard server: set N8N_LOGS_ENDPOINT to
`https://hoo-hoo.go5.online/api/logs` when deploying the dashboard server.
The local preview proxy must likewise use that URL after deployment.

Verification:
`python -m unittest test_usage_store.py` (temporary SQLite only)
`node --test tests/usage-tracker.test.cjs` (from repository root)
