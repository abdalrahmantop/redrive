import mongoose from 'mongoose';

// One monthly payout to a company: the sum of its due payouts released during that month (SR-25.4–25.7).
// Created at the start of the next month; the admin marks it paid after the bank transfer.
const settlementSchema = new mongoose.Schema({
  company: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  period: { type: String, required: true }, // "YYYY-MM" in Palestine time
  amount: { type: Number, required: true },
  commission: { type: Number, default: 0 },
  count: { type: Number, default: 0 }, // number of payments in it
  iban: String, // the company's IBAN when the transfer was confirmed
  status: { type: String, enum: ['pending', 'paid'], default: 'pending' },
  reference: String, // bank transfer reference entered by the admin
  paidAt: Date,
  paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

// At most one open settlement per company and month; a payment released late for an already-paid month opens a new one.
settlementSchema.index({ company: 1, period: 1 }, { unique: true, partialFilterExpression: { status: 'pending' } });

export default mongoose.model('Settlement', settlementSchema);
