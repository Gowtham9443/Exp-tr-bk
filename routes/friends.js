const express = require('express');
const mongoose = require('mongoose');
const Friend = require('../models/Friend');
const FriendEntry = require('../models/FriendEntry');
const auth = require('../middleware/auth');
const wrap = require('../utils/wrap');
const { fail, parseDate } = require('../utils/dates');
const { totals, dueItems } = require('../utils/friendMath');
const { syncFriendLink } = require('../utils/friendLink');

const router = express.Router();
router.use(auth);

const blank = v => v === '' || v === null || v === undefined;

function cleanPhone(value) {
  const phone = String(value || '').trim();
  if (phone && !/^[+\d][\d\s()-]{5,19}$/.test(phone)) throw fail(400, 'Enter a valid phone number');
  return phone;
}

async function friendByName(user, name, phoneValue) {
  const clean = String(name || '').trim();
  if (!clean) throw fail(400, "Enter your friend's name");
  if (clean.length > 40) throw fail(400, 'Name is too long (40 characters max)');
  const phone = cleanPhone(phoneValue);
  const key = clean.toLowerCase();

  let friend = await Friend.findOne({ user, key });
  if (!friend) return Friend.create({ user, name: clean, key, phone });
  if (phone && phone !== friend.phone) {
    friend.phone = phone;
    await friend.save();
  }
  return friend;
}

function pickEntry(body) {
  if (!FriendEntry.TYPES.includes(body.type)) throw fail(400, 'Choose what happened');
  const amount = Number(body.amount);
  if (!(amount > 0)) throw fail(400, 'Amount must be above 0');
  const date = parseDate(body.date);
  // a reminder date only makes sense for money handed over, not for repayments
  const wantsDue = (body.type === 'gave' || body.type === 'took') && !blank(body.dueDate);
  const dueDate = wantsDue ? parseDate(body.dueDate) : null;
  if (dueDate && dueDate < date) throw fail(400, 'Reminder date must be on or after the entry date');
  return { type: body.type, amount, date, dueDate, note: body.note };
}

async function findEntry(req) {
  const entry = await FriendEntry.findOne({ _id: req.params.eid, user: req.userId });
  if (!entry) throw fail(404, 'Entry not found');
  return entry;
}

// All friends with their entries and balances
router.get('/', wrap(async (req, res) => {
  const user = new mongoose.Types.ObjectId(req.userId);
  const [friends, entries] = await Promise.all([
    Friend.find({ user }).sort({ key: 1 }),
    FriendEntry.find({ user }).sort({ date: -1, createdAt: -1 })
  ]);
  const byFriend = {};
  entries.forEach(e => (byFriend[e.friend] = byFriend[e.friend] || []).push(e));
  res.json(friends.map(f => {
    const list = byFriend[f._id] || [];
    return { _id: f._id, name: f.name, phone: f.phone, entries: list, reminders: dueItems(list), ...totals(list) };
  }));
}));

router.post('/entries', wrap(async (req, res) => {
  const data = pickEntry(req.body);
  const friend = await friendByName(req.userId, req.body.friend, req.body.phone);
  const entry = new FriendEntry({ ...data, user: req.userId, friend: friend._id });
  await syncFriendLink({ user: req.userId, entry, wanted: !!req.body.addToBalance, friendName: friend.name });
  await entry.save();
  res.status(201).json(entry);
}));

router.put('/entries/:eid', wrap(async (req, res) => {
  const entry = await findEntry(req);
  const data = pickEntry(req.body);
  const friend = await friendByName(req.userId, req.body.friend, req.body.phone);
  Object.assign(entry, data, { friend: friend._id });
  await syncFriendLink({ user: req.userId, entry, wanted: !!req.body.addToBalance, friendName: friend.name });
  await entry.save();
  res.json(entry);
}));

router.delete('/entries/:eid', wrap(async (req, res) => {
  const entry = await findEntry(req);
  await syncFriendLink({ user: req.userId, entry, wanted: false });
  await entry.deleteOne();
  res.json({ ok: true });
}));

router.put('/:id', wrap(async (req, res) => {
  const friend = await Friend.findOne({ _id: req.params.id, user: req.userId });
  if (!friend) throw fail(404, 'Friend not found');
  const name = String(req.body.name || '').trim();
  if (!name) throw fail(400, "Enter your friend's name");
  if (name.length > 40) throw fail(400, 'Name is too long (40 characters max)');
  const key = name.toLowerCase();
  if (key !== friend.key && (await Friend.exists({ user: req.userId, key }))) {
    throw fail(409, 'You already have a friend with this name');
  }
  friend.name = name;
  friend.key = key;
  await friend.save();
  res.json(friend);
}));

router.delete('/:id', wrap(async (req, res) => {
  const friend = await Friend.findOne({ _id: req.params.id, user: req.userId });
  if (!friend) throw fail(404, 'Friend not found');
  const entries = await FriendEntry.find({ friend: friend._id, user: req.userId });
  for (const entry of entries) await syncFriendLink({ user: req.userId, entry, wanted: false });
  await FriendEntry.deleteMany({ friend: friend._id, user: req.userId });
  await friend.deleteOne();
  res.json({ ok: true });
}));

module.exports = router;
