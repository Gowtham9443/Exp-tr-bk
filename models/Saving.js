const mongoose = require('mongoose');

const KINDS = ['Emergency fund', 'Investment', 'Fixed deposit', 'Gold', 'Goal', 'Other'];

const savingSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: { values: KINDS, message: 'Invalid savings type' }, default: 'Emergency fund' },
    amount: { type: Number, required: [true, 'Amount is required'], min: [0.01, 'Amount must be above 0'] },
    date: { type: Date, required: [true, 'Date is required'] },
    note: { type: String, trim: true, maxlength: 200, default: '' }
  },
  { timestamps: true }
);

savingSchema.index({ user: 1, date: -1 });

module.exports = mongoose.model('Saving', savingSchema);
