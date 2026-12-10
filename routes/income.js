const express = require('express');
const mongoose = require('mongoose');
const Income = require('../models/Income');
const auth = require('../middleware/auth');
const wrap = require('../utils/wrap');
const { fail, monthRange, parseDate } = require('../utils/dates');

const router = express.Router();
router.use(auth);

function pick(body) {
  return { source: body.source, amount: Number(body.amount), note: body.note, date: parseDate(body.date) };
}

router.get('/', wrap(async (req, res) => {
  const filter = { user: new mongoose.Types.ObjectId(req.userId) };
  if (req.query.month) filter.date = monthRange(req.query.month);
  res.json(await Income.find(filter).sort({ date: -1, createdAt: -1 }));
}));

router.post('/', wrap(async (req, res) => {
  res.status(201).json(await Income.create({ ...pick(req.body), user: req.userId }));
}));

// Copy last month's salary entries into the given month
router.post('/copy-salary', wrap(async (req, res) => {
  const { month } = req.body;
  const range = monthRange(month);
  const [y, m] = month.split('-').map(Number);
  const prev = monthRange(`${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}`);
  const user = new mongoose.Types.ObjectId(req.userId);

  if (await Income.exists({ user, source: 'Salary', date: range })) {
    throw fail(409, 'This month already has a salary entry');
  }
  const last = await Income.find({ user, source: 'Salary', date: prev });
  if (!last.length) throw fail(404, 'No salary found in the previous month');

  const created = await Income.insertMany(
    last.map(i => ({
      user: req.userId, source: 'Salary', amount: i.amount, note: i.note,
      date: new Date(Date.UTC(y, m - 1, 1))
    }))
  );
  res.status(201).json(created);
}));

router.put('/:id', wrap(async (req, res) => {
  const income = await Income.findOneAndUpdate(
    { _id: req.params.id, user: req.userId }, pick(req.body), { new: true, runValidators: true }
  );
  if (!income) throw fail(404, 'Income not found');
  res.json(income);
}));

router.delete('/:id', wrap(async (req, res) => {
  const income = await Income.findOneAndDelete({ _id: req.params.id, user: req.userId });
  if (!income) throw fail(404, 'Income not found');
  res.json({ ok: true });
}));

module.exports = router;
