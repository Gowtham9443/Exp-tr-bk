const express = require('express');
const mongoose = require('mongoose');
const BikeService = require('../models/BikeService');
const auth = require('../middleware/auth');
const wrap = require('../utils/wrap');
const { fail, parseDate } = require('../utils/dates');
const { syncExpense } = require('../utils/linkedExpense');

const router = express.Router();
router.use(auth);

const blank = v => v === '' || v === null || v === undefined;
const optNumber = (v, label) => {
  if (blank(v)) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw fail(400, `${label} must be 0 or more`);
  return n;
};

function pick(body) {
  return {
    bike: String(body.bike || '').trim() || 'My bike',
    type: body.type,
    date: parseDate(body.date),
    cost: optNumber(body.cost, 'Cost') ?? 0,
    odometer: optNumber(body.odometer, 'Odometer'),
    nextDueDate: blank(body.nextDueDate) ? null : parseDate(body.nextDueDate),
    nextDueKm: optNumber(body.nextDueKm, 'Next due km'),
    note: body.note
  };
}

const expenseData = s => ({
  title: `Bike service: ${s.type}`, amount: s.cost, category: 'Bike', date: s.date, note: s.bike
});

router.get('/', wrap(async (req, res) => {
  res.json(await BikeService.find({ user: new mongoose.Types.ObjectId(req.userId) }).sort({ date: -1, createdAt: -1 }));
}));

router.post('/', wrap(async (req, res) => {
  const data = pick(req.body);
  const service = await BikeService.create({ ...data, user: req.userId });
  if (req.body.addExpense && data.cost > 0) {
    service.expense = await syncExpense({ user: req.userId, existingId: null, wanted: true, data: expenseData(data) });
    await service.save();
  }
  res.status(201).json(service);
}));

router.put('/:id', wrap(async (req, res) => {
  const service = await BikeService.findOne({ _id: req.params.id, user: req.userId });
  if (!service) throw fail(404, 'Service record not found');
  const data = pick(req.body);
  Object.assign(service, data);
  service.expense = await syncExpense({
    user: req.userId, existingId: service.expense, wanted: !!req.body.addExpense && data.cost > 0, data: expenseData(data)
  });
  await service.save();
  res.json(service);
}));

router.delete('/:id', wrap(async (req, res) => {
  const service = await BikeService.findOne({ _id: req.params.id, user: req.userId });
  if (!service) throw fail(404, 'Service record not found');
  await syncExpense({ user: req.userId, existingId: service.expense, wanted: false });
  await service.deleteOne();
  res.json({ ok: true });
}));

module.exports = router;
