import mongoose from 'mongoose';

// A user's report about the platform, a car listing or an account (SR-07), resolved by the admin (SR-30).
const reportSchema = new mongoose.Schema({
  reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, enum: ['general', 'car', 'account'], required: true },
  car: { type: mongoose.Schema.Types.ObjectId, ref: 'Car' }, // type "car"
  targetUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // type "account"
  description: { type: String, required: true, maxlength: 2000 },
  images: [String], // private files, shown through signed links
  status: { type: String, enum: ['pending', 'under_review', 'resolved'], default: 'pending', index: true },
  response: { type: String, maxlength: 2000 },
  handledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewStartedAt: Date,
  resolvedAt: Date,
}, { timestamps: true });

export default mongoose.model('Report', reportSchema);
