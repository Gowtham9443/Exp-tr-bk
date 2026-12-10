const Expense = require('../models/Expense');

// Keeps an expense entry in step with a bike service or loan payment.
// Returns the expense id to store (or null when no expense should exist).
async function syncExpense({ user, existingId, wanted, data }) {
  if (!wanted) {
    if (existingId) await Expense.deleteOne({ _id: existingId, user });
    return null;
  }
  if (existingId) {
    const updated = await Expense.findOneAndUpdate({ _id: existingId, user }, data, { new: true, runValidators: true });
    if (updated) return updated._id;
  }
  const created = await Expense.create({ ...data, user });
  return created._id;
}

module.exports = { syncExpense };
