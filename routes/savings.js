const express = require('express');
const mongoose = require('mongoose');
const Saving = require('../models/Saving');
const auth = require('../middleware/auth');
const wrap = require('../utils/wrap');
const { fail, monthRange, parseDate } = require('../utils/dates');

const router = express.Router();
router.use(auth);

function pick(body) {
  return { kind: body.kind, amount: Number(body.amount), note: body.note, date: parseDate(body.date) };
}

router.get('/', wrap(async (req, res) => {
  const filter = { user: new mongoose.Types.ObjectId(req.userId) };
  if (req.query.month) filter.date = monthRange(req.query.month);
  res.json(await Saving.find(filter).sort({ date: -1, createdAt: -1 }));
}));

router.post('/', wrap(async (req, res) => {
  res.status(201).json(await Saving.create({ ...pick(req.body), user: req.userId }));
}));

router.put('/:id', wrap(async (req, res) => {
  const saving = await Saving.findOneAndUpdate(
    { _id: req.params.id, user: req.userId }, pick(req.body), { new: true, runValidators: true }
  );
  if (!saving) throw fail(404, 'Savings entry not found');
  res.json(saving);
}));

router.delete('/:id', wrap(async (req, res) => {
  const saving = await Saving.findOneAndDelete({ _id: req.params.id, user: req.userId });
  if (!saving) throw fail(404, 'Savings entry not found');
  res.json({ ok: true });
}));

module.exports = router;
