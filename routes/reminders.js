const express = require('express');
const mongoose = require('mongoose');
const Friend = require('../models/Friend');
const FriendEntry = require('../models/FriendEntry');
const Loan = require('../models/Loan');
const LoanPayment = require('../models/LoanPayment');
const auth = require('../middleware/auth');
const wrap = require('../utils/wrap');
const { dueItems } = require('../utils/friendMath');
const { summarize } = require('../utils/loanMath');

const router = express.Router();
router.use(auth);

// Everything with a due date: money to collect from friends, money to pay back, loan EMIs.
router.get('/', wrap(async (req, res) => {
  const user = new mongoose.Types.ObjectId(req.userId);
  const [friends, entries, loans, payments] = await Promise.all([
    Friend.find({ user }),
    FriendEntry.find({ user }),
    Loan.find({ user }),
    LoanPayment.find({ user })
  ]);

  const items = [];

  friends.forEach(f => {
    const mine = entries.filter(e => String(e.friend) === String(f._id));
    dueItems(mine).forEach(d =>
      items.push({
        kind: d.kind,
        title: d.kind === 'collect' ? `Collect from ${f.name}` : `Pay back ${f.name}`,
        amount: d.remaining, due: d.dueDate, daysLeft: d.daysLeft, note: d.note,
        friendId: f._id, friendName: f.name, phone: f.phone
      })
    );
  });

  loans.forEach(l => {
    const s = summarize(l, payments.filter(p => String(p.loan) === String(l._id)));
    if (s.closed) return;
    items.push({
      kind: 'emi', title: `${l.name} EMI`, amount: Math.min(l.emi, s.remaining),
      due: s.nextDue, daysLeft: s.daysToDue, loanId: l._id
    });
  });

  items.sort((a, b) => new Date(a.due) - new Date(b.due));
  res.json({ items });
}));

module.exports = router;
