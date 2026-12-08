# Private review history

The dashboard now requires an administrator session. Public `/api/logs` still contains only anonymous usage metrics. Content is available only at `/api/admin/details/<id>` after server-side authentication. Setup and login require the configured `HOOHOO_PUBLIC_ORIGIN` (default `https://hoo-hoo.go5.online`) and the admin request header.

On first startup, a 256-bit random setup token is created in `admin_config` in the persistent usage database. Retrieve this token only through the authenticated server terminal. The owner must enter their own username and password (at least 12 characters) in the dashboard setup form. Setup is single-use and deletes the token. Passwords use Werkzeug scrypt; session tokens are hashed, expire after 8 hours, and use Secure/HttpOnly/SameSite=Strict cookies. Five failed attempts in 15 minutes temporarily block login. The proxy's loopback IP makes this a service-wide limit.

Detailed content is recorded only after an administrator has been configured. Existing anonymous records cannot be reconstructed. New records contain plain text answers and correction pairs; original PDFs/images are not archived. UI renders content as text, never HTML. Private result content is held in browser memory while posting; only anonymous metrics are queued in localStorage. If the user reloads while an upload of history is failing, private content cannot be retried after reload. Text and correction lists are bounded to control record size.

An administrator can mark each job as unreviewed, correct, or incorrect. This is a human review marker, separate from processing success. It does not automatically evaluate the OCR or chatbot.

Validation: Python authentication, anonymous denial, CSRF, expiry, password hashing, one-time setup, rate limiting, persistence and review tests; Node tests for correction extraction and exclusion of private content from localStorage.
