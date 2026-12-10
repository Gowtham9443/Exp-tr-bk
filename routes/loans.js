const express = require('express');
const mongoose = require('mongoose');
const Loan = require('../models/Loan');
const LoanPayment = require('../models/LoanPayment');
const auth = require('../middleware/auth');
const wrap = require('../utils/wrap');
const { fail, parseDate } = require('../utils/dates');
const { syncExpense } = require('../utils/linkedExpense');
const { calcEmi, round2, summarize } = require('../utils/loanMath');

const router = express.Router();
router.use(auth);

const blank = v => v === '' || v === null || v === undefined;

function pickLoan(body) {
  const principal = Number(body.principal);
  const interestRate = blank(body.interestRate) ? 0 : Number(body.interestRate);
  const tenureMonths = Math.round(Number(body.tenureMonths));
  if (!(principal > 0)) throw fail(400, 'Loan amount must be above 0');
  if (!Number.isFinite(interestRate) || interestRate < 0) throw fail(400, 'Interest must be 0 or more');
  if (!(tenureMonths >= 1)) throw fail(400, 'Tenure must be at least 1 month');

  const typedEmi = blank(body.emi) ? 0 : Number(body.emi);
  if (!Number.isFinite(typedEmi) || typedEmi < 0) throw fail(400, 'EMI must be 0 or more');

  return {
    name: String(body.name || '').trim(),
    type: body.type,
    lender: body.lender,
    principal,
    interestRate,
    tenureMonths,
    emi: typedEmi > 0 ? round2(typedEmi) : calcEmi(principal, interestRate, tenureMonths),
    startDate: parseDate(body.startDate),
    note: body.note
  };
}

async function findLoan(req) {
  const loan = await Loan.findOne({ _id: req.params.id, user: req.userId });
  if (!loan) throw fail(404, 'Loan not found');
  return loan;
}

router.get('/', wrap(async (req, res) => {
  const user = new mongoose.Types.ObjectId(req.userId);
  const [loans, payments] = await Promise.all([
    Loan.find({ user }).sort({ createdAt: -1 }),
    LoanPayment.find({ user }).sort({ date: -1, createdAt: -1 })
  ]);
  const byLoan = {};
  payments.forEach(p => (byLoan[p.loan] = byLoan[p.loan] || []).push(p));
  res.json(loans.map(l => {
    const list = byLoan[l._id] || [];
    return { ...l.toObject(), payments: list, summary: summarize(l, list) };
  }));
}));

router.post('/', wrap(async (req, res) => {
  res.status(201).json(await Loan.create({ ...pickLoan(req.body), user: req.userId }));
}));

router.put('/:id', wrap(async (req, res) => {
  const loan = await findLoan(req);
  Object.assign(loan, pickLoan(req.body));
  await loan.save();
  res.json(loan);
}));

router.delete('/:id', wrap(async (req, res) => {
  const loan = await findLoan(req);
  const payments = await LoanPayment.find({ loan: loan._id, user: req.userId });
  for (const p of payments) await syncExpense({ user: req.userId, existingId: p.expense, wanted: false });
  await LoanPayment.deleteMany({ loan: loan._id, user: req.userId });
  await loan.deleteOne();
  res.json({ ok: true });
}));

router.post('/:id/payments', wrap(async (req, res) => {
  const loan = await findLoan(req);
  const amount = Number(req.body.amount);
  if (!(amount > 0)) throw fail(400, 'Amount must be above 0');
  const date = parseDate(req.body.date);

  const payment = await LoanPayment.create({
    user: req.userId, loan: loan._id, date, amount, note: req.body.note
  });
  if (req.body.addExpense) {
    payment.expense = await syncExpense({
      user: req.userId, existingId: null, wanted: true,
      data: { title: `${loan.name} EMI`, amount, category: 'EMI', date, note: loan.lender || '' }
    });
    await payment.save();
  }
  res.status(201).json(payment);
}));

router.delete('/:id/payments/:pid', wrap(async (req, res) => {
  const loan = await findLoan(req);
  const payment = await LoanPayment.findOne({ _id: req.params.pid, loan: loan._id, user: req.userId });
  if (!payment) throw fail(404, 'Payment not found');
  await syncExpense({ user: req.userId, existingId: payment.expense, wanted: false });
  await payment.deleteOne();
  res.json({ ok: true });
}));

module.exports = router;
