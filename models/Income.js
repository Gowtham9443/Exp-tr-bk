const mongoose = require('mongoose');

const SOURCES = ['Salary', 'Bonus', 'Freelance', 'Gift', 'Other'];

const incomeSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    source: { type: String, enum: { values: SOURCES, message: 'Invalid income type' }, default: 'Salary' },
    amount: { type: Number, required: [true, 'Amount is required'], min: [0.01, 'Amount must be above 0'] },
    date: { type: Date, required: [true, 'Date is required'] },
    note: { type: String, trim: true, maxlength: 200, default: '' }
  },
  { timestamps: true }
);

incomeSchema.index({ user: 1, date: -1 });

module.exports = mongoose.model('Income', incomeSchema);
