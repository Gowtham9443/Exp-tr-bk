const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// ---- Environment loading ----
// Local: reads backend/.env (also accepts .env.txt / _env / env, common Windows mistakes).
// Render/hosting: no file needed, variables come from the dashboard.
const isHosted = !!process.env.RENDER || process.env.NODE_ENV === 'production';
const envCandidates = ['.env', '.env.txt', '_env', 'env'].map(n => path.join(__dirname, n));
const envPath = envCandidates.find(f => fs.existsSync(f));
if (envPath) {
  const result = require('dotenv').config({ path: envPath });
  if (result.error) {
    console.error(`Could not read ${envPath}: ${result.error.message}`);
    process.exit(1);
  }
  console.log(`Loaded environment from ${envPath}`);
} else if (!isHosted) {
  console.warn(`No .env file found in ${__dirname}. Create one there (see .env.example).`);
}

// Local only: if JWT_SECRET is missing, generate one and save it so setup never blocks.
if (!process.env.JWT_SECRET && !isHosted) {
  const secret = crypto.randomBytes(32).toString('hex');
  const target = envPath || path.join(__dirname, '.env');
  try {
    const existing = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
    const sep = existing && !existing.endsWith('\n') ? '\n' : '';
    fs.appendFileSync(target, `${sep}JWT_SECRET=${secret}\n`);
    console.log(`JWT_SECRET was missing, generated one and saved it to ${target}`);
  } catch (e) {
    console.warn(`Could not save JWT_SECRET to ${target}: ${e.message} (using a temporary one)`);
  }
  process.env.JWT_SECRET = secret;
}
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is missing. Add it to backend/.env (local) or Render > Environment (hosted).');
  process.exit(1);
}

const app = express();
app.set('trust proxy', 1); // Render sits behind a proxy; needed for correct client IP in rate limiting
const PORT = process.env.PORT || 3000;
if (!process.env.MONGODB_URI) {
  console.warn('MONGODB_URI not set, falling back to local MongoDB.');
}
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/expense_tracker';

// Always-allowed deployed frontends, plus anything listed in CLIENT_ORIGIN (comma-separated).
const DEFAULT_ORIGINS = ['https://hilarious-swan-d7fe21.netlify.app'];
const allowedOrigins = [
  ...DEFAULT_ORIGINS,
  ...(process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173').split(',')
]
  .map(o => o.trim().replace(/\/+$/, '')) // trim spaces and trailing slashes
  .filter(Boolean);
console.log('Allowed origins:', allowedOrigins.join(', '));

// Any localhost / 127.0.0.1 port is always allowed (local frontend testing against the hosted API).
const localOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

app.use(
  cors({
    origin: (origin, cb) =>
      !origin || allowedOrigins.includes(origin) || localOrigin.test(origin)
        ? cb(null, true)
        : cb(new Error('CORS blocked')),
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: ['Content-Disposition']
  })
);
app.use(express.json({ limit: '50kb' }));

app.get('/', (req, res) => res.json({ name: 'expense-tracker-api', status: 'ok' }));
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.use(
  '/api/auth',
  rateLimit({ windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Too many attempts. Try again in a few minutes.' } })
);
app.use('/api/auth', require('./routes/auth'));
app.use('/api/expenses', require('./routes/expenses'));
app.use('/api/income', require('./routes/income'));
app.use('/api/savings', require('./routes/savings'));
app.use('/api/export', require('./routes/export'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, req, res, next) => {
  if (err.message === 'CORS blocked') return res.status(403).json({ error: 'Origin not allowed' });
  if (err.name === 'ValidationError') {
    return res.status(400).json({ error: Object.values(err.errors).map(e => e.message).join(', ') });
  }
  if (err.name === 'CastError') return res.status(400).json({ error: 'Invalid id' });
  if (err.code === 11000) return res.status(409).json({ error: 'An account with this email already exists' });
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

mongoose
  .connect(MONGODB_URI)
  .then(() => {
    console.log('MongoDB connected');
    app.listen(PORT, '0.0.0.0', () => console.log(`API running on port ${PORT}`));
  })
  .catch(err => {
    console.error('MongoDB connection failed:', err.message);
    if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|whitelist|IP|Server selection/i.test(err.message)) {
      console.error('If you use Atlas: add your current IP under Network Access and check the URI/password.');
    }
    process.exit(1);
  });
