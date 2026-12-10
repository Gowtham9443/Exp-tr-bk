const express = require('express');
const mongoose = require('mongoose');
const Expense = require('../models/Expense');
const auth = require('../middleware/auth');
const wrap = require('../utils/wrap');

const router = express.Router();
router.use(auth);

const fail = (status, message) => Object.assign(new Error(message), { status });

function monthRange(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) return null;
  const [y, m] = month.split('-').map(Number);
  return { $gte: new Date(Date.UTC(y, m - 1, 1)), $lt: new Date(Date.UTC(y, m, 1)) };
}

function parseDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  return isNaN(d) ? null : d;
}

function buildFilter(req) {
  const filter = { user: new mongoose.Types.ObjectId(req.userId) };
  if (req.query.month) {
    const range = monthRange(req.query.month);
    if (!range) throw fail(400, 'month must be YYYY-MM');
    filter.date = range;
  }
  if (req.query.category) filter.category = String(req.query.category);
  return filter;
}

function pick(body) {
  const data = {
    title: body.title,
    amount: Number(body.amount),
    category: body.category,
    paymentMethod: body.paymentMethod,
    note: body.note,
    date: parseDate(body.date)
  };
  if (!data.date) throw fail(400, 'Date must be YYYY-MM-DD');
  return data;
}

router.get('/summary', wrap(async (req, res) => {
  const filter = buildFilter(req);
  const [total, byCategory, byDay] = await Promise.all([
    Expense.aggregate([{ $match: filter }, { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }]),
    Expense.aggregate([
      { $match: filter },
      { $group: { _id: '$category', total: { $sum: '$amount' } } },
      { $sort: { total: -1 } }
    ]),
    Expense.aggregate([
      { $match: filter },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } }, total: { $sum: '$amount' } } },
      { $sort: { _id: 1 } }
    ])
  ]);
  res.json({
    total: total[0]?.total || 0,
    count: total[0]?.count || 0,
    byCategory: byCategory.map(c => ({ category: c._id, total: c.total })),
    byDay: byDay.map(d => ({ date: d._id, total: d.total }))
  });
}));

router.get('/', wrap(async (req, res) => {
  res.json(await Expense.find(buildFilter(req)).sort({ date: -1, createdAt: -1 }));
}));

router.post('/', wrap(async (req, res) => {
  const expense = await Expense.create({ ...pick(req.body), user: req.userId });
  res.status(201).json(expense);
}));

router.put('/:id', wrap(async (req, res) => {
  const expense = await Expense.findOneAndUpdate(
    { _id: req.params.id, user: req.userId },
    pick(req.body),
    { new: true, runValidators: true }
  );
  if (!expense) throw fail(404, 'Expense not found');
  res.json(expense);
}));

router.delete('/:id', wrap(async (req, res) => {
  const expense = await Expense.findOneAndDelete({ _id: req.params.id, user: req.userId });
  if (!expense) throw fail(404, 'Expense not found');
  res.json({ ok: true });
}));

module.exports = router;
