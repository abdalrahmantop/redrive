import { Router } from 'express';
import mongoose from 'mongoose';
import Rental from '../models/Rental.js';
import Car from '../models/Car.js';
import Payment from '../models/Payment.js';
import Review from '../models/Review.js';
import User from '../models/User.js';
import Settlement from '../models/Settlement.js';
import { TIMEZONE } from '../services/hours.js';
import { auth, requireRole } from '../middleware/auth.js';
import { wrap, httpError } from '../middleware/error.js';

const router = Router();
router.use(auth, requireRole('company'));

router.get('/dashboard', wrap(async (req, res) => {
  const id = req.user._id;
  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(startOfDay.getTime() + 86400000);
  const [pending, cars, today, monthAgg] = await Promise.all([
    Rental.find({ company: id, status: 'pending' }).populate('renter', 'name').populate('car', 'brand model').sort('respondBy').limit(5).lean(),
    Car.aggregate([{ $match: { company: id, status: { $ne: 'deleted' } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Rental.find({
      company: id,
      $or: [
        { status: 'confirmed', startDate: { $gte: startOfDay, $lt: endOfDay } },
        { status: 'active', endDate: { $gte: startOfDay, $lt: endOfDay } },
      ],
    }).populate('renter', 'name').populate('car', 'brand model').lean(),
    Payment.aggregate([
      { $match: { company: id, transferredAt: { $gte: new Date(Date.now() - 180 * 86400000) } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$transferredAt', timezone: TIMEZONE } }, net: { $sum: '$transferAmount' } } },
      { $sort: { _id: 1 } },
    ]),
  ]);
  const [rentedNow, completed, carRating, earned] = await Promise.all([
    Rental.countDocuments({ company: id, status: 'active' }),
    Rental.countDocuments({ company: id, status: 'completed' }),
    // Average car rating, weighted by the number of reviews of each car.
    Car.aggregate([{ $match: { company: id, status: { $ne: 'deleted' }, ratingCount: { $gt: 0 } } },
      { $group: { _id: null, sum: { $sum: { $multiply: ['$ratingAvg', '$ratingCount'] } }, n: { $sum: '$ratingCount' } } }]),
    Payment.aggregate([{ $match: { company: id, transferAmount: { $gt: 0 } } }, { $group: { _id: null, net: { $sum: '$transferAmount' } } }]),
  ]);
  res.json({
    pending, cars, today, monthly: monthAgg, rentedNow, completed,
    carRatingAvg: carRating[0]?.n ? Math.round((carRating[0].sum / carRating[0].n) * 10) / 10 : 0,
    carRatingCount: carRating[0]?.n || 0,
    totalNet: Math.round((earned[0]?.net || 0) * 100) / 100,
  });
}));

const r2 = (n) => Math.round(n * 100) / 100;
// Sums released payments per day or month (Palestine time): gross kept, commission, net for the company.
const breakdown = (company, format, since) => Payment.aggregate([
  { $match: { company, transferredAt: { $gte: since }, status: { $in: ['transferred', 'partially_refunded'] } } },
  { $group: {
    _id: { $dateToString: { format, date: '$transferredAt', timezone: TIMEZONE } },
    gross: { $sum: { $subtract: ['$amount', '$refundAmount'] } }, fee: { $sum: '$commission' }, net: { $sum: '$transferAmount' }, n: { $sum: 1 },
  } },
  { $sort: { _id: -1 } },
]);

router.get('/finance', wrap(async (req, res) => {
  const id = req.user._id;
  const [payments, daily, monthly, settlements, accruing] = await Promise.all([
    Payment.find({ company: id, status: { $in: ['held', 'transferred', 'partially_refunded'] } })
      .populate({ path: 'rental', select: 'code status startDate', populate: { path: 'car', select: 'brand model' } })
      .sort('-createdAt').lean(),
    breakdown(id, '%Y-%m-%d', new Date(Date.now() - 31 * 86400000)),
    breakdown(id, '%Y-%m', new Date(Date.now() - 366 * 86400000)),
    Settlement.find({ company: id }).sort('-period -createdAt').lean(),
    Payment.aggregate([{ $match: { company: id, payoutStatus: 'due', settlement: null } }, { $group: { _id: null, s: { $sum: '$transferAmount' }, n: { $sum: 1 } } }]),
  ]);
  const done = payments.filter((p) => p.status !== 'held');
  const totals = {
    gross: r2(done.reduce((s, p) => s + p.amount - p.refundAmount, 0)),
    fee: r2(done.reduce((s, p) => s + p.commission, 0)),
    net: r2(done.reduce((s, p) => s + p.transferAmount, 0)),
  };
  totals.avg = done.length ? r2(totals.net / done.length) : 0;
  const payouts = {
    accruing: r2(accruing[0]?.s || 0), // released this month, settled at the start of next month
    awaiting: r2(settlements.filter((x) => x.status === 'pending').reduce((s, x) => s + x.amount, 0)),
    paid: r2(settlements.filter((x) => x.status === 'paid').reduce((s, x) => s + x.amount, 0)),
  };
  res.json({ payments, totals, daily, monthly, settlements, payouts, iban: req.user.company?.iban || null });
}));

// Renter profile shown to the company before deciding on a request
router.get('/renters/:id', wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw httpError(404, 'الزبون مش موجود');
  const hasRelation = await Rental.exists({ company: req.user._id, renter: req.params.id });
  if (!hasRelation) throw httpError(403, 'بتقدر تشوف ملف الزبون اللي إله طلب عندك بس');
  const renter = await User.findById(req.params.id).select('name city status ratingAvg ratingCount createdAt').lean();
  const rentals = await Rental.find({ renter: renter._id }).populate('company', 'name').populate('car', 'brand model').sort('-createdAt').lean();
  const reviews = await Review.find({ targetUser: renter._id, targetType: 'renter' }).populate('author', 'name').sort('-createdAt').lean();
  const stats = {
    total: rentals.length,
    completed: rentals.filter((r) => r.status === 'completed').length,
    cancelled: rentals.filter((r) => r.status === 'cancelled' && r.cancelledBy === 'renter').length,
    notPickedUp: rentals.filter((r) => r.status === 'not_picked_up').length,
  };
  // Other companies see only status and car, not the other company's commercial details
  const history = rentals.map((r) => ({
    _id: r._id, car: `${r.car?.brand} ${r.car?.model}`, company: r.company?.name, startDate: r.startDate, status: r.status,
    mine: String(r.company?._id) === String(req.user._id),
  }));
  res.json({ renter, stats, history, reviews });
}));

export default router;
