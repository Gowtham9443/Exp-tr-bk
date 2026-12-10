const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const Expense = require('../models/Expense');
const Income = require('../models/Income');
const Saving = require('../models/Saving');
const BikeService = require('../models/BikeService');
const Loan = require('../models/Loan');
const LoanPayment = require('../models/LoanPayment');
const { summarize } = require('../utils/loanMath');
const Friend = require('../models/Friend');
const FriendEntry = require('../models/FriendEntry');
const { totals: friendTotals } = require('../utils/friendMath');
const auth = require('../middleware/auth');
const wrap = require('../utils/wrap');
const { fail, monthRange } = require('../utils/dates');
const { buildReport, makeCsv, makeJson, makeXlsx, makePdf } = require('../utils/report');

const router = express.Router();
router.use(auth);

const TYPES = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
  json: 'application/json; charset=utf-8'
};

// GET /api/export?format=pdf|xlsx|csv|json&scope=month|year|all&month=YYYY-MM
router.get('/', wrap(async (req, res) => {
  const { format = 'pdf', scope = 'month', month } = req.query;
  if (!TYPES[format]) throw fail(400, 'Unsupported format');

  let range = null;
  let label = 'All time';
  let slug = 'all';

  if (scope === 'month') {
    range = monthRange(month);
    const [y, m] = month.split('-').map(Number);
    label = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    slug = month;
  } else if (scope === 'year') {
    const y = /^\d{4}/.test(month || '') ? Number(month.slice(0, 4)) : new Date().getUTCFullYear();
    range = { $gte: new Date(Date.UTC(y, 0, 1)), $lt: new Date(Date.UTC(y + 1, 0, 1)) };
    label = String(y);
    slug = String(y);
  } else if (scope !== 'all') {
    throw fail(400, 'Unsupported range');
  }

  const filter = { user: new mongoose.Types.ObjectId(req.userId) };
  if (range) filter.date = range;

  const [user, expenses, incomes, savings, bikeServices, loanDocs, loanPayments, friendDocs, allFriendEntries] = await Promise.all([
    User.findById(req.userId),
    Expense.find(filter).sort({ date: 1, createdAt: 1 }),
    Income.find(filter).sort({ date: 1, createdAt: 1 }),
    Saving.find(filter).sort({ date: 1, createdAt: 1 }),
    BikeService.find(filter).sort({ date: 1, createdAt: 1 }),
    Loan.find({ user: filter.user }).sort({ createdAt: 1 }),
    LoanPayment.find({ user: filter.user }),
    Friend.find({ user: filter.user }).sort({ key: 1 }),
    FriendEntry.find({ user: filter.user }).sort({ date: 1, createdAt: 1 })
  ]);
  if (!user) throw fail(401, 'Account not found');

  // loans are reported as they stand today, whatever range was chosen
  const loans = loanDocs.map(l => ({
    ...l.toObject(),
    summary: summarize(l, loanPayments.filter(p => String(p.loan) === String(l._id)))
  }));

  // friend balances are current; the entries list follows the chosen range
  const nameOf = Object.fromEntries(friendDocs.map(f => [String(f._id), f.name]));
  const friends = friendDocs.map(f => ({
    name: f.name, ...friendTotals(allFriendEntries.filter(e => String(e.friend) === String(f._id)))
  }));
  const inRange = e => !range || (e.date >= range.$gte && e.date < range.$lt);
  const friendEntries = allFriendEntries.filter(inRange).map(e => ({
    date: e.date, type: e.type, amount: e.amount, note: e.note, friendName: nameOf[String(e.friend)] || ''
  }));

  // the website sends its current palette colour so downloads match (6 hex digits, no #)
  const brand = /^[0-9a-f]{6}$/i.test(req.query.brand || '') ? '#' + req.query.brand : undefined;

  const report = buildReport({ user, label, expenses, incomes, savings, bikeServices, loans, friends, friendEntries });
  const body =
    format === 'pdf' ? await makePdf(report, brand)
    : format === 'xlsx' ? await makeXlsx(report, brand)
    : format === 'csv' ? makeCsv(report)
    : makeJson(report);

  res.set({
    'Content-Type': TYPES[format],
    'Content-Disposition': `attachment; filename="expenses-${slug}.${format}"`,
    'Cache-Control': 'no-store'
  });
  res.send(body);
}));

module.exports = router;
