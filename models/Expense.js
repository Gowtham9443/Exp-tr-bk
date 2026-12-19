const mongoose = require('mongoose');

const CATEGORIES = [
  'Food', 'Groceries', 'Transport', 'Fuel', 'Rent', 'Bills', 'Recharge', 'Shopping',
  'Health', 'Movies', 'Entertainment', 'Travel', 'Education', 'Gifts', 'Other'
];
const PAYMENT_METHODS = ['Cash', 'UPI', 'Card', 'Bank transfer'];

const expenseSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: [true, 'Title is required'], trim: true, maxlength: 80 },
    amount: { type: Number, required: [true, 'Amount is required'], min: [0.01, 'Amount must be above 0'] },
    category: { type: String, enum: { values: CATEGORIES, message: 'Invalid category' }, default: 'Other' },
    paymentMethod: { type: String, enum: { values: PAYMENT_METHODS, message: 'Invalid payment method' }, default: 'Cash' },
    date: { type: Date, required: [true, 'Date is required'] },
    note: { type: String, trim: true, maxlength: 200, default: '' }
  },
  { timestamps: true }
);

expenseSchema.index({ user: 1, date: -1 });

module.exports = mongoose.model('Expense', expenseSchema);
