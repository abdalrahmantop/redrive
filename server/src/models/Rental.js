import mongoose from 'mongoose';

const rentalSchema = new mongoose.Schema({
  code: { type: String, unique: true },
  renter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  company: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  car: { type: mongoose.Schema.Types.ObjectId, ref: 'Car', required: true },
  startDate: { type: Date, required: true }, // pick-up date and time
  endDate: { type: Date, required: true }, // return date and time
  days: { type: Number, required: true }, // every started 24h counts as a day
  dailyPrice: { type: Number, required: true },
  total: { type: Number, required: true },
  status: {
    type: String,
    enum: ['pending', 'confirmed', 'active', 'completed', 'rejected', 'cancelled', 'not_picked_up'],
    default: 'pending',
  },
  termsAcceptedAt: Date,
  termsVersion: String,
  respondBy: Date, // 3 working hours of the company after the request
  acceptedAt: Date,
  rejectionReason: String,
  cancelledBy: { type: String, enum: ['renter', 'company', 'system'] },
  cancelledAt: Date,
  cancelFeeRate: Number, // share kept when the renter cancelled after the free window
  completedBy: { type: String, enum: ['company', 'system'] },
  remindersSent: [String], // pickup, pickup_late, return
  pickupConfirmedAt: Date,
  returnConfirmedAt: Date,
  returnedAt: Date, // actual return time recorded by the company
  renterReviewed: { type: Boolean, default: false },
  companyReviewed: { type: Boolean, default: false },
}, { timestamps: true });

export default mongoose.model('Rental', rentalSchema);
