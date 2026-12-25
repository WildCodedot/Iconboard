require('dotenv').config();
const express = require('express');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const UPLOAD_DIR = path.join(ROOT, 'uploads');
const DATA_DIR = path.join(ROOT, 'data');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });
if (!process.env.SESSION_SECRET || !process.env.ADMIN_PASSWORD_HASH || process.env.ADMIN_PASSWORD_HASH.startsWith('replace-')) {
  console.error('Set SESSION_SECRET and ADMIN_PASSWORD_HASH in .env before starting.');
  process.exit(1);
}

const db = new Database(path.join(DATA_DIR, 'iconboard.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`CREATE TABLE IF NOT EXISTS ads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand_name TEXT NOT NULL,
  website_url TEXT NOT NULL,
  image_filename TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT
)`);

app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.use(express.json({ limit: '20kb' }));
app.use(session({
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: DATA_DIR }),
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: 1000 * 60 * 60 * 4 }
}));
app.use('/uploads', express.static(UPLOAD_DIR, { dotfiles: 'deny', maxAge: '1d' }));
app.use(express.static(path.join(ROOT, 'public')));

const submitLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false });
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false });
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, _file, cb) => cb(null, crypto.randomUUID())
});
const upload = multer({
  storage,
  limits: { fileSize: 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)) return cb(new Error('Upload a PNG, JPG or WEBP image.'));
    cb(null, true);
  }
});
const requireAdmin = (req, res, next) => req.session && req.session.isAdmin ? next() : res.status(401).json({ error: 'Please sign in as administrator.' });
const cleanFile = name => { if (name) fs.promises.unlink(path.join(UPLOAD_DIR, name)).catch(() => {}); };

app.get('/api/ads', (_req, res) => {
  const ads = db.prepare("SELECT id, brand_name AS brandName, website_url AS websiteUrl, image_filename AS imageFilename FROM ads WHERE status = 'approved' ORDER BY created_at DESC").all();
  res.json(ads);
});

app.post('/api/ads', submitLimiter, (req, res) => {
  upload.single('icon')(req, res, async err => {
    if (err) return res.status(400).json({ error: err.message || 'Could not upload image.' });
    const file = req.file;
    try {
      const brandName = String(req.body.brandName || '').trim();
      const websiteUrl = String(req.body.websiteUrl || '').trim();
      if (!file) return res.status(400).json({ error: 'Please choose an icon.' });
      if (!brandName || brandName.length > 70) { cleanFile(file.filename); return res.status(400).json({ error: 'Brand name is required (maximum 70 characters).' }); }
      let parsed;
      try { parsed = new URL(websiteUrl); } catch { cleanFile(file.filename); return res.status(400).json({ error: 'Enter a valid website URL.' }); }
      if (!['http:', 'https:'].includes(parsed.protocol)) { cleanFile(file.filename); return res.status(400).json({ error: 'Website must use http or https.' }); }
      const { fileTypeFromFile } = await import('file-type');
      const detected = await fileTypeFromFile(file.path);
      const ext = detected && ({ 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' })[detected.mime];
      if (!ext) { cleanFile(file.filename); return res.status(400).json({ error: 'The uploaded file is not a supported image.' }); }
      const finalName = file.filename + ext;
      await fs.promises.rename(file.path, path.join(UPLOAD_DIR, finalName));
      db.prepare('INSERT INTO ads (brand_name, website_url, image_filename, status) VALUES (?, ?, ?, ?)').run(brandName, parsed.href, finalName, 'pending');
      res.status(201).json({ message: 'Your advertisement was submitted and is waiting for administrator approval.' });
    } catch (e) {
      if (file) cleanFile(file.filename);
      console.error(e);
      res.status(500).json({ error: 'Submission failed. Please try again.' });
    }
  });
});

app.post('/api/admin/login', loginLimiter, async (req, res) => {
  const username = String(req.body.username || '');
  const password = String(req.body.password || '');
  const expectedUser = process.env.ADMIN_USERNAME || 'admin';
  const valid = username === expectedUser && await bcrypt.compare(password, process.env.ADMIN_PASSWORD_HASH);
  if (!valid) return res.status(401).json({ error: 'Incorrect username or password.' });
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: 'Could not start admin session.' });
    req.session.isAdmin = true;
    res.json({ message: 'Signed in.' });
  });
});
app.post('/api/admin/logout', requireAdmin, (req, res) => req.session.destroy(() => res.json({ message: 'Signed out.' })));
app.get('/api/admin/me', (req, res) => res.json({ authenticated: !!(req.session && req.session.isAdmin) }));
app.get('/api/admin/pending', requireAdmin, (_req, res) => {
  const ads = db.prepare("SELECT id, brand_name AS brandName, website_url AS websiteUrl, image_filename AS imageFilename, created_at AS createdAt FROM ads WHERE status = 'pending' ORDER BY created_at ASC").all();
  res.json(ads);
});
app.post('/api/admin/ads/:id/approve', requireAdmin, (req, res) => {
  const result = db.prepare("UPDATE ads SET status = 'approved', reviewed_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'").run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: 'Pending advertisement not found.' });
  res.json({ message: 'Advertisement approved and published.' });
});
app.delete('/api/admin/ads/:id', requireAdmin, (req, res) => {
  const ad = db.prepare("SELECT image_filename FROM ads WHERE id = ? AND status = 'pending'").get(Number(req.params.id));
  if (!ad) return res.status(404).json({ error: 'Pending advertisement not found.' });
  db.prepare("DELETE FROM ads WHERE id = ? AND status = 'pending'").run(Number(req.params.id));
  cleanFile(ad.image_filename);
  res.json({ message: 'Advertisement rejected and removed.' });
});

app.get('/admin', (_req, res) => res.sendFile(path.join(ROOT, 'public', 'admin.html')));
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'Unexpected server error.' }); });
app.listen(PORT, () => console.log(`ICONBOARD V2 running at http://localhost:${PORT}`));
