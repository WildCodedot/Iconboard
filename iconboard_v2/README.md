# ICONBOARD Version 2.0

A Node.js + Express + SQLite advertiser billboard. Advertisements are always created as `pending`; the public API returns only `approved` records. An administrator must approve a submission before it can appear on the public billboard.

## Requirements
- Node.js 20 or newer
- npm

## Install and run (Ubuntu / Linux)
1. Extract this ZIP and open a terminal inside the `iconboard_v2` folder.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create your environment file:
   ```bash
   cp .env.example .env
   ```
4. Generate a password hash (replace `your-strong-password`):
   ```bash
   node -e "console.log(require('bcryptjs').hashSync('your-strong-password', 12))"
   ```
5. Edit `.env`. Set `SESSION_SECRET` to a long random secret, `ADMIN_USERNAME` to your preferred username, and `ADMIN_PASSWORD_HASH` to the hash from step 4. Do not put your plain password in `.env`.
6. Start the server:
   ```bash
   npm start
   ```
7. Open:
   - Public billboard: http://localhost:3000
   - Admin dashboard: http://localhost:3000/admin

## Approval workflow
1. An advertiser submits a brand name, website URL and image.
2. The server validates the form and image, saves the image in `uploads/`, and inserts a row with status `pending` in SQLite.
3. Pending advertisements do not appear in `/api/ads` or on the public billboard.
4. The administrator signs in at `/admin` and sees the pending queue.
5. Approve changes the status to `approved`; the public billboard can then display it.
6. Reject deletes the pending database record and its uploaded image.

## Storage
- SQLite database: `data/iconboard.sqlite`
- Uploaded images: `uploads/`
- Admin sessions: `data/sessions.sqlite`

Back up both `data/` and `uploads/` before deploying or moving the project.

## Important deployment notes
This is a functional starter project, not a fully hardened production service. Before public deployment, use HTTPS, a strong unique session secret, secure server/file permissions, regular backups, monitoring, and a production reverse proxy. Configure secure cookies (`NODE_ENV=production`) only when HTTPS is active. Consider malware scanning, stricter image re-encoding, a content security policy, CSRF protection, audit logs, and per-admin accounts for a production moderation team. Do not expose `.env`, database files, or the admin password hash publicly.
