const mongoose = require('mongoose');

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Name is required'], trim: true, maxlength: 60 },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email']
    },
    password: { type: String, required: true, select: false },
    phone: { type: String, trim: true, maxlength: 20, default: '' },
    occupation: { type: String, trim: true, maxlength: 60, default: '' },
    city: { type: String, trim: true, maxlength: 60, default: '' },
    monthlyBudget: { type: Number, min: [0, 'Budget cannot be negative'], default: 0 },
    currency: { type: String, enum: { values: CURRENCIES, message: 'Invalid currency' }, default: 'INR' }
  },
  { timestamps: true }
);

userSchema.methods.toPublic = function () {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    phone: this.phone,
    occupation: this.occupation,
    city: this.city,
    monthlyBudget: this.monthlyBudget,
    currency: this.currency,
    createdAt: this.createdAt
  };
};

module.exports = mongoose.model('User', userSchema);
