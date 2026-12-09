import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import User from '../models/User.js';
import Car from '../models/Car.js';
import Rental from '../models/Rental.js';
import Payment from '../models/Payment.js';
import Review from '../models/Review.js';
import Settlement from '../models/Settlement.js';
import Report from '../models/Report.js';
import { REPORT_TYPES, signReport } from './reports.js';
import { rejectRental, refundFull } from '../services/rentalActions.js';
import { config, rules } from '../config.js';
import { createMonthlySettlements, markSettlementPaid } from '../services/settlements.js';
import { auth, requireRole } from '../middleware/auth.js';
import { wrap, httpError } from '../middleware/error.js';
import { notify, sendEmail } from '../services/notify.js';
import { signedFileUrl } from '../services/files.js';

const router = Router();
router.use(auth, requireRole('admin'));

router.get('/dashboard', wrap(async (req, res) => {
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const [pendingReports, pendingSettlements, pendingUsers, pendingCars, lowRated, renters, companies, cars, activeRentals, fee, recentReviews] = await Promise.all([
    Report.countDocuments({ status: 'pending' }),
    Settlement.countDocuments({ status: 'pending' }),
    User.countDocuments({ status: 'pending' }),
    Car.countDocuments({ status: 'pending' }),
    User.countDocuments({ ratingCount: { $gt: 0 }, ratingAvg: { $lt: 3 } }),
    User.countDocuments({ role: 'renter', status: { $ne: 'deleted' } }),
    User.countDocuments({ role: 'company', status: 'verified' }),
    Car.countDocuments({ status: 'available' }),
    Rental.countDocuments({ status: { $in: ['confirmed', 'active'] } }),
    Payment.aggregate([{ $match: { transferredAt: { $gte: monthStart } } }, { $group: { _id: null, s: { $sum: '$commission' } } }]),
    Review.find({ stars: { $lte: 2 } }).populate('author', 'name').populate('targetUser', 'name').sort('-createdAt').limit(5).lean(),
  ]);
  res.json({ pendingReports, pendingSettlements, pendingUsers, pendingCars, lowRated, renters, companies, cars, activeRentals, monthCommission: fee[0]?.s || 0, recentReviews });
}));

router.get('/verifications', wrap(async (req, res) => {
  const users = await User.find({ status: 'pending' }).select('-passwordHash').sort('updatedAt').lean();
  users.forEach((u) => { u.documents = u.documents.map((d) => ({ ...d, url: signedFileUrl(d.url) })); });
  res.json({ users });
}));

// IBAN changes requested by verified companies; settlements keep using the old IBAN until one is approved.
router.get('/iban-requests', wrap(async (req, res) => {
  const users = await User.find({ role: 'company', 'company.ibanRequest.value': { $exists: true, $ne: null } })
    .select('name email phone company.iban company.ibanRequest').sort('company.ibanRequest.requestedAt').lean();
  res.json({ users });
}));

router.post('/iban-requests/:id', wrap(async (req, res) => {
  const { decision, reason } = req.body;
  const user = await User.findOne({ _id: req.params.id, role: 'company', 'company.ibanRequest.value': { $exists: true, $ne: null } });
  if (!user) throw httpError(404, 'الطلب مش موجود');
  if (decision === 'reject' && !reason?.trim()) throw httpError(400, 'سبب الرفض مطلوب');
  const requested = user.company.ibanRequest.value;
  if (decision === 'approve') user.company.iban = requested;
  user.company.ibanRequest = undefined;
  await user.save();
  await notify(user._id, {
    type: 'account', link: '/company/settings',
    title: decision === 'approve' ? 'انعتمد الـ IBAN الجديد' : 'انرفض تغيير الـ IBAN',
    body: decision === 'approve' ? `التسويات الجاية بتتحوّل على ${requested}.` : `السبب: ${reason}. الـ IBAN القديم بضل شغال.`,
  });
  res.json({ user: user.toPublic() });
}));

router.post('/verifications/:id', wrap(async (req, res) => {
  const { decision, reason } = req.body;
  const user = await User.findOne({ _id: req.params.id, status: 'pending' });
  if (!user) throw httpError(404, 'الطلب مش موجود');
  if (decision === 'reject' && !reason?.trim()) throw httpError(400, 'سبب الرفض مطلوب');
  user.status = decision === 'approve' ? 'verified' : 'rejected';
  user.rejectionReason = decision === 'approve' ? undefined : reason;
  await user.save();
  await notify(user._id, {
    type: 'account', link: '/profile',
    title: decision === 'approve' ? 'انوثّق حسابك' : 'انرفض توثيق حسابك',
    body: decision === 'approve' ? 'صار فيك تستخدم كل خدمات Redrive.' : `السبب: ${reason}. عدّل وثائقك وابعتها من جديد.`,
  });
  res.json({ user: user.toPublic() });
}));

// Monthly settlements: pending ones wait for the bank transfer; the admin confirms each with its reference.
router.get('/settlements', wrap(async (req, res) => {
  await createMonthlySettlements(); // make sure last month's are there even if the job has not run yet
  const status = req.query.status === 'paid' ? 'paid' : 'pending';
  const settlements = await Settlement.find({ status }).populate('company', 'name email company.iban company.ibanRequest')
    .sort(status === 'paid' ? '-paidAt' : 'period').limit(200).lean();
  res.json({ settlements });
}));

router.post('/settlements/:id/paid', wrap(async (req, res) => {
  const reference = String(req.body?.reference || '').trim();
  if (!reference) throw httpError(400, 'اكتب رقم مرجع التحويل');
  if (reference.length > 60) throw httpError(400, 'رقم المرجع طويل');
  const settlement = await Settlement.findOne({ _id: req.params.id, status: 'pending' });
  if (!settlement) throw httpError(404, 'التسوية مش موجودة أو انحوّلت قبل');
  const company = await User.findById(settlement.company).select('company.iban');
  if (!company?.company?.iban) throw httpError(409, 'الشركة ما عندها IBAN معتمد');
  await markSettlementPaid(settlement, { reference, admin: req.user._id, iban: company.company.iban });
  res.json({ settlement });
}));

router.get('/cars', wrap(async (req, res) => {
  const cars = await Car.find({ status: 'pending' }).populate('company', 'name').sort('updatedAt').lean();
  cars.forEach((c) => { c.documents = c.documents.map((d) => ({ ...d, url: signedFileUrl(d.url) })); });
  res.json({ cars });
}));

router.post('/cars/:id', wrap(async (req, res) => {
  const { decision, reason } = req.body;
  const car = await Car.findOne({ _id: req.params.id, status: 'pending' });
  if (!car) throw httpError(404, 'السيارة مش موجودة');
  if (decision === 'reject' && !reason?.trim()) throw httpError(400, 'سبب الرفض مطلوب');
  car.status = decision === 'approve' ? 'available' : 'rejected';
  car.rejectionReason = decision === 'approve' ? undefined : reason;
  await car.save();
  await notify(car.company, {
    type: 'car', link: '/company/cars',
    title: decision === 'approve' ? `انعتمدت ${car.brand} ${car.model}` : `انرفضت ${car.brand} ${car.model}`,
    body: decision === 'approve' ? 'السيارة صارت تظهر بالبحث.' : `السبب: ${reason}`,
  });
  res.json({ car });
}));

router.get('/users', wrap(async (req, res) => {
  const { role, status, q } = req.query;
  const filter = {};
  if (role) filter.role = role;
  filter.status = status || { $ne: 'deleted' };
  if (q) filter.$or = [{ name: new RegExp(q, 'i') }, { email: new RegExp(q, 'i') }];
  const users = await User.find(filter).select('name email phone role status ratingAvg ratingCount createdAt').sort('-createdAt').limit(200).lean();
  const active = await Rental.aggregate([
    { $match: { status: { $in: ['pending', 'confirmed', 'active'] } } },
    { $project: { ids: ['$renter', '$company'] } }, { $unwind: '$ids' }, { $group: { _id: '$ids', n: { $sum: 1 } } },
  ]);
  const map = Object.fromEntries(active.map((a) => [String(a._id), a.n]));
  res.json({ users: users.map((u) => ({ ...u, activeRentals: map[String(u._id)] || 0 })) });
}));

// One-time set-password link (48h) for an account made by the admin; a new link replaces the old one.
async function sendPasswordSetup(user) {
  const token = crypto.randomBytes(32).toString('hex');
  user.passwordSetup = { tokenHash: crypto.createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + rules.passwordSetupHours * 3600000) };
  await user.save();
  const link = `${config.clientUrl}/set-password?token=${token}`;
  await sendEmail(user.email, 'حسابك على Redrive', `انعملك حساب على Redrive. عيّن كلمة المرور من هالرابط (صالح ${rules.passwordSetupHours} ساعة ولمرة وحدة): ${link}${user.role === 'admin' ? '' : '\n\nبعد ما تدخل، ارفع وثائقك عشان الإدارة توثّق حسابك وتقدر تستعمل المنصة.'}`);
  return link;
}

// Accounts created by the admin (SR-27): email and phone count as confirmed because the admin entered them.
// Admin accounts are verified directly; renters and companies stay unverified until they upload their
// documents (companies also their branch details and IBAN), then wait as pending for the admin (SR-27.3).
router.post('/users', wrap(async (req, res) => {
  const { name, email, phone, role } = req.body;
  if (!['renter', 'company', 'admin'].includes(role)) throw httpError(400, 'نوع الحساب غير صحيح');
  if (!String(name || '').trim() || !String(email || '').trim() || !String(phone || '').trim()) throw httpError(400, 'الاسم والإيميل والجوال مطلوبين');
  const user = await User.create({
    name: String(name).trim(), email: String(email).trim().toLowerCase(), phone: String(phone).trim(), role,
    status: role === 'admin' ? 'verified' : 'unverified', emailVerified: true, phoneVerified: true,
    passwordHash: await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10),
  });
  const link = await sendPasswordSetup(user);
  res.status(201).json({ user: user.toPublic(), ...(config.showDevCodes && { devLink: link }) });
}));

router.post('/users/:id/password-link', wrap(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, status: { $nin: ['blocked', 'deleted'] } });
  if (!user) throw httpError(404, 'المستخدم مش موجود');
  const link = await sendPasswordSetup(user);
  res.json({ ok: true, ...(config.showDevCodes && { devLink: link }) });
}));

// Blocking first cancels the account's pending and confirmed rentals with a full refund (SR-28.2);
// a blocked company's cars disappear from search because only verified companies are listed.
router.post('/users/:id/block', wrap(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user || user.role === 'admin' || user.status === 'deleted') throw httpError(404, 'المستخدم مش موجود');
  const block = req.body.block !== false;
  if (block === (user.status === 'blocked')) throw httpError(409, block ? 'الحساب محظور أصلاً' : 'الحساب مش محظور');
  let cancelled = 0;
  if (block) {
    const open = await Rental.find({ $or: [{ renter: user._id }, { company: user._id }], status: { $in: ['pending', 'confirmed'] } });
    for (const r of open) {
      const other = String(r.renter) === String(user._id) ? r.company : r.renter;
      if (r.status === 'pending') {
        await rejectRental(r, { reason: 'الحساب انحظر من الإدارة', by: 'system' }); // eslint-disable-line no-await-in-loop
        if (String(other) !== String(r.renter)) await notify(other, { type: 'rental', link: `/company/rentals/${r._id}`, title: `انلغى الطلب ${r.code}`, body: 'حساب الزبون انحظر من الإدارة، والمبلغ رجعله.' }); // eslint-disable-line no-await-in-loop
      } else {
        Object.assign(r, { status: 'cancelled', cancelledBy: 'system', cancelledAt: new Date(), rejectionReason: 'الحساب انحظر من الإدارة' });
        await r.save(); // eslint-disable-line no-await-in-loop
        await refundFull(r._id); // eslint-disable-line no-await-in-loop
        const renterSide = String(other) === String(r.renter);
        await notify(other, { // eslint-disable-line no-await-in-loop
          type: 'rental', link: renterSide ? `/rentals/${r._id}` : `/company/rentals/${r._id}`,
          title: `انلغى الحجز ${r.code}`,
          body: renterSide ? `حساب الشركة انحظر من الإدارة، فانلغى الحجز ورجعلك المبلغ كامل (₪${r.total}).` : 'حساب الزبون انحظر من الإدارة، فانلغى الحجز ورجع المبلغ كامل للزبون.',
        });
      }
      cancelled += 1;
    }
  }
  if (block) {
    if (user.status !== 'blocked') user.statusBeforeBlock = user.status;
    user.status = 'blocked';
  } else {
    // Back to the status it had before the block (SR-28.5). Accounts blocked before this was recorded
    // fall back to what their verification shows.
    user.status = user.statusBeforeBlock || (user.documents.length && user.emailVerified && user.phoneVerified ? 'pending' : 'unverified');
    user.statusBeforeBlock = undefined;
  }
  await user.save();
  await sendEmail(user.email, block ? 'انحظر حسابك على Redrive' : 'انفك الحظر عن حسابك', block ? 'حسابك انحظر بسبب مخالفة شروط المنصة.' : 'صار فيك تسجّل دخول.');
  res.json({ user: user.toPublic(), cancelled });
}));

// Reports page of the reporter (renters and companies have their own).
const reportsLink = async (userId) => ((await User.findById(userId).select('role').lean())?.role === 'company' ? '/company/reports' : '/reports');

// ---- Reports (SR-30): pending -> under review -> resolved with a response to the reporter ----
router.get('/reports', wrap(async (req, res) => {
  const status = ['pending', 'under_review', 'resolved'].includes(req.query.status) ? req.query.status : 'pending';
  const [reports, counts] = await Promise.all([
    Report.find({ status }).populate('reporter', 'name email role').populate('car', 'brand model year company status')
      .populate('targetUser', 'name email role status').populate('handledBy', 'name').sort(status === 'resolved' ? '-resolvedAt' : 'createdAt').limit(200).lean(),
    Report.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  res.json({ reports: reports.map(signReport), counts: Object.fromEntries(counts.map((c) => [c._id, c.n])), types: REPORT_TYPES });
}));

router.post('/reports/:id/review', wrap(async (req, res) => {
  const report = await Report.findOneAndUpdate({ _id: req.params.id, status: 'pending' }, { status: 'under_review', handledBy: req.user._id, reviewStartedAt: new Date() }, { returnDocument: 'after' });
  if (!report) throw httpError(409, 'البلاغ مش بانتظار المراجعة');
  await notify(report.reporter, { type: 'report', link: await reportsLink(report.reporter), title: 'بلاغك قيد المراجعة', body: 'الإدارة بلّشت تراجع بلاغك.' });
  res.json({ report });
}));

router.post('/reports/:id/resolve', wrap(async (req, res) => {
  const response = String(req.body?.response || '').trim();
  if (!response) throw httpError(400, 'اكتب رد الإدارة');
  if (response.length > 2000) throw httpError(400, 'الرد طويل');
  const report = await Report.findOneAndUpdate(
    { _id: req.params.id, status: { $in: ['pending', 'under_review'] } },
    { status: 'resolved', response, handledBy: req.user._id, resolvedAt: new Date() },
    { returnDocument: 'after' },
  );
  if (!report) throw httpError(409, 'البلاغ انحل قبل');
  if (!report.reviewStartedAt) { report.reviewStartedAt = report.resolvedAt; await report.save(); }
  await notify(report.reporter, { type: 'report', link: await reportsLink(report.reporter), title: 'ردّت الإدارة على بلاغك', body: response });
  res.json({ report });
}));

router.delete('/users/:id', wrap(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user || user.role === 'admin') throw httpError(404, 'المستخدم مش موجود');
  if (await Rental.exists({ $or: [{ renter: user._id }, { company: user._id }], status: { $in: ['pending', 'confirmed', 'active'] } })) {
    throw httpError(409, 'ما بتقدر تحذف حساب عليه حجز قيد الانتظار أو مؤكد أو جاري');
  }
  await sendEmail(user.email, 'انحذف حسابك على Redrive', 'حسابك انحذف بسبب مخالفة شروط المنصة.');
  if (user.role === 'company') await Car.updateMany({ company: user._id }, { status: 'deleted' });
  const tag = `deleted-${user._id}`;
  Object.assign(user, {
    status: 'deleted', name: 'حساب محذوف', email: `${tag}@deleted.redrive.ps`, phone: tag,
    documents: [], favorites: [], dateOfBirth: undefined, city: undefined,
  });
  await user.save();
  res.json({ ok: true });
}));

export default router;
