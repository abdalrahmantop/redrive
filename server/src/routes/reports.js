import { Router } from 'express';
import mongoose from 'mongoose';
import Report from '../models/Report.js';
import Car from '../models/Car.js';
import User from '../models/User.js';
import Rental from '../models/Rental.js';
import { auth } from '../middleware/auth.js';
import { uploadPrivate } from '../middleware/upload.js';
import { wrap, httpError } from '../middleware/error.js';
import { privateRef, signedFileUrl } from '../services/files.js';
import { notifyAdmins } from '../services/notify.js';

const router = Router();
router.use(auth);

export const REPORT_TYPES = { general: 'مشكلة عامة', car: 'مشكلة بإعلان سيارة', account: 'بلاغ عن حساب' };
const images = uploadPrivate.array('images', 4);
const onlyImages = (files = []) => files.every((f) => /^image\//.test(f.mimetype));

export const signReport = (r) => ({ ...r, images: (r.images || []).map(signedFileUrl) });

// What the user can pick in the form: cars and accounts they dealt with in their rentals.
router.get('/options', wrap(async (req, res) => {
  const me = req.user._id;
  const rentals = await Rental.find({ $or: [{ renter: me }, { company: me }] })
    .populate('car', 'brand model year').populate('renter', 'name').populate('company', 'name').sort('-createdAt').limit(100).lean();
  const cars = new Map(); const accounts = new Map();
  for (const r of rentals) {
    if (r.car) cars.set(String(r.car._id), { _id: r.car._id, label: `${r.car.brand} ${r.car.model} ${r.car.year}` });
    const other = String(r.renter?._id) === String(me) ? r.company : r.renter;
    if (other) accounts.set(String(other._id), { _id: other._id, label: other.name });
  }
  res.json({ cars: [...cars.values()], accounts: [...accounts.values()] });
}));

// The car or account a link points to (from a car page, company page or renter profile).
router.get('/target', wrap(async (req, res) => {
  const { car, user } = req.query;
  if (car && mongoose.isValidObjectId(car)) {
    const c = await Car.findById(car).select('brand model year').lean();
    if (c) return res.json({ car: { _id: c._id, label: `${c.brand} ${c.model} ${c.year}` } });
  }
  if (user && mongoose.isValidObjectId(user)) {
    const u = await User.findOne({ _id: user, status: { $ne: 'deleted' }, role: { $ne: 'admin' } }).select('name').lean();
    if (u) return res.json({ account: { _id: u._id, label: u.name } });
  }
  throw httpError(404, 'مش موجود');
}));

router.post('/', images, wrap(async (req, res) => {
  const { type, carId, userId } = req.body;
  const description = String(req.body.description || '').trim();
  if (!REPORT_TYPES[type]) throw httpError(400, 'اختار نوع البلاغ');
  if (!description) throw httpError(400, 'اكتب وصف للمشكلة');
  if (description.length > 2000) throw httpError(400, 'الوصف طويل (2000 حرف كحد أقصى)');
  if (!onlyImages(req.files)) throw httpError(400, 'المرفقات لازم تكون صور');
  const data = { reporter: req.user._id, type, description, images: (req.files || []).map(privateRef) };
  if (type === 'car') {
    if (!mongoose.isValidObjectId(carId) || !(await Car.exists({ _id: carId }))) throw httpError(400, 'اختار السيارة اللي بدك تبلّغ عنها');
    data.car = carId;
  }
  if (type === 'account') {
    if (!mongoose.isValidObjectId(userId) || String(userId) === String(req.user._id)
      || !(await User.exists({ _id: userId, status: { $ne: 'deleted' }, role: { $ne: 'admin' } }))) throw httpError(400, 'اختار الحساب اللي بدك تبلّغ عنه');
    data.targetUser = userId;
  }
  const report = await Report.create(data);
  await notifyAdmins({ type: 'report', title: 'بلاغ جديد', body: `${REPORT_TYPES[type]} · ${req.user.name}: ${description.slice(0, 80)}`, link: '/admin/reports' });
  res.status(201).json({ report: signReport(report.toObject()) });
}));

router.get('/mine', wrap(async (req, res) => {
  const reports = await Report.find({ reporter: req.user._id })
    .populate('car', 'brand model year').populate('targetUser', 'name').sort('-createdAt').lean();
  res.json({ reports: reports.map(signReport) });
}));

export default router;
