const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const auth = require('../middleware/auth');
const wrap = require('../utils/wrap');

const router = express.Router();

const sign = id => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '7d' });
const fail = (status, message) => Object.assign(new Error(message), { status });

const PROFILE_FIELDS = ['name', 'phone', 'occupation', 'city', 'monthlyBudget', 'currency'];

function profileData(body) {
  const out = {};
  for (const key of PROFILE_FIELDS) {
    if (body[key] === undefined) continue;
    if (key === 'monthlyBudget') {
      const n = Number(body[key] || 0);
      if (!Number.isFinite(n)) throw fail(400, 'Budget must be a number');
      out[key] = n;
    } else {
      out[key] = String(body[key]).trim();
    }
  }
  return out;
}

router.post('/register', wrap(async (req, res) => {
  const { email, password } = req.body;
  if (!email) throw fail(400, 'Email is required');
  if (!password || String(password).length < 8) throw fail(400, 'Password must be at least 8 characters');

  const exists = await User.findOne({ email: String(email).toLowerCase().trim() });
  if (exists) throw fail(409, 'An account with this email already exists');

  const user = await User.create({
    ...profileData(req.body),
    email,
    password: await bcrypt.hash(String(password), 11)
  });
  res.status(201).json({ token: sign(user.id), user: user.toPublic() });
}));

router.post('/login', wrap(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) throw fail(400, 'Enter your email and password');
  const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select('+password');
  const ok = user && (await bcrypt.compare(String(password), user.password));
  if (!ok) throw fail(401, 'Email or password is incorrect');
  res.json({ token: sign(user.id), user: user.toPublic() });
}));

router.get('/me', auth, wrap(async (req, res) => {
  const user = await User.findById(req.userId);
  if (!user) throw fail(401, 'Account not found');
  res.json({ user: user.toPublic() });
}));

router.put('/me', auth, wrap(async (req, res) => {
  const data = profileData(req.body);
  if (data.name !== undefined && !data.name) throw fail(400, 'Name is required');
  const user = await User.findByIdAndUpdate(req.userId, data, { new: true, runValidators: true });
  if (!user) throw fail(401, 'Account not found');
  res.json({ user: user.toPublic() });
}));

router.put('/password', auth, wrap(async (req, res) => {
  const { current, next } = req.body;
  if (!next || String(next).length < 8) throw fail(400, 'New password must be at least 8 characters');
  const user = await User.findById(req.userId).select('+password');
  if (!user || !(await bcrypt.compare(String(current || ''), user.password))) {
    throw fail(400, 'Current password is incorrect');
  }
  user.password = await bcrypt.hash(String(next), 11);
  await user.save();
  res.json({ ok: true });
}));

module.exports = router;
