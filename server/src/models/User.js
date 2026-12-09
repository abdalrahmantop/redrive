import mongoose from 'mongoose';
import { signedFileUrl } from '../services/files.js';

const documentSchema = new mongoose.Schema({
  type: { type: String, required: true }, // nationalId, drivingLicense, commercialRegister, companyLicense
  url: { type: String, required: true },
}, { _id: false });

const userSchema = new mongoose.Schema({
  role: { type: String, enum: ['renter', 'company', 'admin'], required: true },
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  city: String,
  dateOfBirth: Date,
  gender: { type: String, enum: ['male', 'female'] },
  profileImage: String,
  // unverified: contact info not confirmed yet; pending: waiting for admin review
  status: { type: String, enum: ['unverified', 'pending', 'verified', 'rejected', 'blocked', 'deleted'], default: 'unverified' },
  // Status the account had when the admin blocked it; unblocking returns to it (SR-28.5).
  statusBeforeBlock: { type: String, enum: ['unverified', 'pending', 'verified', 'rejected'] },
  emailVerified: { type: Boolean, default: false },
  // One-time link to set a password, for accounts the admin creates (SR-27.2). Only the hash is stored.
  passwordSetup: { tokenHash: String, expiresAt: Date },
  phoneVerified: { type: Boolean, default: false },
  documents: [documentSchema],
  rejectionReason: String,
  failedLogins: { type: Number, default: 0 },
  lockUntil: Date,
  company: {
    address: String,
    phone: String,
    description: String,
    location: { lat: Number, lng: Number },
    // Weekly opening hours of the branch (day 0 = Sunday); pick-up and return must fall inside them.
    hours: [{ day: Number, open: String, close: String, closed: Boolean, _id: false }],
    // Bank account for settlements. A change after registration waits for an admin in ibanRequest.
    iban: String,
    ibanRequest: { value: String, requestedAt: Date, rejectionReason: String },
  },
  favorites: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Car' }],
  ratingAvg: { type: Number, default: 0 },
  ratingCount: { type: Number, default: 0 },
}, { timestamps: true });

userSchema.methods.toPublic = function toPublic() {
  const o = this.toObject();
  delete o.passwordHash;
  delete o.failedLogins;
  delete o.lockUntil;
  delete o.statusBeforeBlock;
  if (o.documents) o.documents = o.documents.map((d) => ({ ...d, url: signedFileUrl(d.url) }));
  return o;
};

export default mongoose.model('User', userSchema);
