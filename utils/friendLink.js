const Expense = require('../models/Expense');
const Income = require('../models/Income');

const OUTFLOW = { gave: true, paidBack: true, took: false, gotBack: false };

// Optionally mirrors a friend entry in the user's own balance:
// money going out becomes an expense, money coming in becomes income.
// Always removes the old mirror first, so edits and deletes stay consistent.
async function syncFriendLink({ user, entry, wanted, friendName }) {
  if (entry.linkedExpense) await Expense.deleteOne({ _id: entry.linkedExpense, user });
  if (entry.linkedIncome) await Income.deleteOne({ _id: entry.linkedIncome, user });
  entry.linkedExpense = null;
  entry.linkedIncome = null;
  if (!wanted) return;

  const titles = {
    gave: `Gave to ${friendName}`,
    paidBack: `Paid back ${friendName}`,
    took: `Borrowed from ${friendName}`,
    gotBack: `${friendName} paid back`
  };
  const title = titles[entry.type];

  if (OUTFLOW[entry.type]) {
    const e = await Expense.create({
      user, title, amount: entry.amount, category: 'Friends', date: entry.date, note: entry.note
    });
    entry.linkedExpense = e._id;
  } else {
    const i = await Income.create({
      user, source: 'Other', amount: entry.amount, date: entry.date,
      note: [title, entry.note].filter(Boolean).join(' | ').slice(0, 200)
    });
    entry.linkedIncome = i._id;
  }
}

module.exports = { syncFriendLink };
