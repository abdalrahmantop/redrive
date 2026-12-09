import Rental from '../models/Rental.js';
import Car from '../models/Car.js';
import { refundFull, transferToCompany } from './payment.js';
import { notify } from './notify.js';
import { rules } from '../config.js';

const HOUR = 3600000;
const DAY = 24 * HOUR;
const carName = (car) => (car ? `${car.brand} ${car.model} ${car.year}` : 'السيارة');
const pct = (r) => `${Math.round(r * 100)}%`;
const fmt = (d) => new Date(d).toLocaleString('ar', { timeZone: 'Asia/Hebron', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

export async function rejectRental(rental, { reason, by = 'company' } = {}) {
  rental.status = 'rejected';
  rental.rejectionReason = reason;
  rental.cancelledBy = by;
  await rental.save();
  await refundFull(rental._id);
  const car = await Car.findById(rental.car);
  await notify(rental.renter, {
    type: 'rental', link: `/rentals/${rental._id}`,
    title: by === 'system' ? 'انرفض طلبك تلقائياً' : 'الشركة رفضت طلب الحجز',
    body: `${carName(car)} · ${by === 'system' && !reason ? `الشركة ما ردّت خلال ${rules.responseHours} ساعات دوام.` : (reason || '')} رجعلك المبلغ كامل (₪${rental.total}).`,
  });
}

// End of the free cancellation window of a confirmed rental: 24h after acceptance, never past 24h before
// pick-up; when pick-up was less than 48h away at acceptance, only 1 hour.
export function freeCancelUntil(rental) {
  const accepted = new Date(rental.acceptedAt).getTime();
  const start = new Date(rental.startDate).getTime();
  if (start - accepted < rules.shortNoticeHours * HOUR) return new Date(accepted + rules.shortNoticeFreeHours * HOUR);
  return new Date(Math.min(accepted + rules.freeCancelHoursAfterAccept * HOUR, start - rules.freeCancelMinHoursBeforePickup * HOUR));
}

// Charge after the free window, by the time left to pick-up (SR-15.5): more than 14 days 10%; 7 to 14 days 25%
// (exactly 14 and exactly 7 days are 25%); 2 to 7 days 50% (exactly 2 days is 50%); less than 48 hours 75%.
export function cancelFeeRate(rental, now = new Date()) {
  const daysLeft = (new Date(rental.startDate) - now) / DAY;
  const tiers = rules.cancelFeeTiers;
  return tiers.find((t, i) => (i === 0 ? daysLeft > t.days : daysLeft >= t.days))?.rate ?? tiers.at(-1).rate;
}

export function cancellationTerms(rental, now = new Date()) {
  if (rental.status === 'pending') return { free: true, chargeRate: 0 };
  const freeUntil = freeCancelUntil(rental);
  const free = now <= freeUntil;
  const chargeRate = free ? 0 : cancelFeeRate(rental, now);
  const charge = Math.round(rental.total * chargeRate * 100) / 100;
  return { free, freeUntil, chargeRate, charge, refund: Math.round((rental.total - charge) * 100) / 100 };
}

export async function cancelByRenter(rental) {
  const terms = cancellationTerms(rental);
  rental.status = 'cancelled';
  rental.cancelledBy = 'renter';
  rental.cancelledAt = new Date();
  rental.cancelFeeRate = terms.chargeRate;
  await rental.save();
  if (terms.free) await refundFull(rental._id);
  else await transferToCompany(rental._id, terms.chargeRate);
  await notify(rental.company, {
    type: 'rental', link: `/company/rentals/${rental._id}`,
    title: `المستأجر لغى الحجز ${rental.code}`,
    body: terms.free ? 'الإلغاء كان مجاني.' : `انخصم ${pct(terms.chargeRate)} من المبلغ لصالحك (بعد العمولة بينضاف لمستحقاتك).`,
  });
  return terms;
}

// ---- Checkout lock: a car is held for one renter for 30 minutes while they pay ----

const lockFree = (renterId, now) => ({ $or: [{ lockExpiresAt: null }, { lockExpiresAt: { $lte: now } }, { lockedBy: renterId }] });

// Atomically takes (or renews) the hold on a car. Any other car the renter held is released first,
// so a renter holds one car at a time. Returns the expiry, or null when someone else holds the car.
export async function lockCar(carId, renterId) {
  const now = new Date();
  await Car.updateMany({ lockedBy: renterId, _id: { $ne: carId } }, { $unset: { lockedBy: 1, lockExpiresAt: 1 } });
  const lockExpiresAt = new Date(now.getTime() + rules.checkoutLockMinutes * 60000);
  const car = await Car.findOneAndUpdate({ _id: carId, ...lockFree(renterId, now) }, { lockedBy: renterId, lockExpiresAt }, { new: true });
  return car ? lockExpiresAt : null;
}

export const holdsLock = (car, renterId, now = new Date()) => String(car.lockedBy) === String(renterId) && car.lockExpiresAt > now;
export const lockedByOther = (car, renterId, now = new Date()) => car.lockExpiresAt > now && String(car.lockedBy) !== String(renterId || '');

export function releaseLock(carId, renterId) {
  return Car.updateOne({ _id: carId, lockedBy: renterId }, { $unset: { lockedBy: 1, lockExpiresAt: 1 } });
}

// ---- Jobs run every minute by the scheduler ----

export async function expirePendingRentals(now = new Date()) {
  const expired = await Rental.find({ status: 'pending', respondBy: { $lt: now } });
  for (const r of expired) await rejectRental(r, { by: 'system' }); // eslint-disable-line no-await-in-loop
  return expired.length;
}

export function clearExpiredLocks(now = new Date()) {
  return Car.updateMany({ lockExpiresAt: { $lte: now } }, { $unset: { lockedBy: 1, lockExpiresAt: 1 } });
}

// Confirmed rentals whose period ended without a pick-up: the company keeps 100% minus commission.
export async function markNotPickedUp(now = new Date()) {
  const list = await Rental.find({ status: 'confirmed', endDate: { $lte: now } });
  for (const r of list) {
    r.status = 'not_picked_up';
    await r.save(); // eslint-disable-line no-await-in-loop
    await transferToCompany(r._id, 1); // eslint-disable-line no-await-in-loop
    const car = await Car.findById(r.car); // eslint-disable-line no-await-in-loop
    await notify(r.renter, { // eslint-disable-line no-await-in-loop
      type: 'rental', link: `/rentals/${r._id}`,
      title: `ما استلمت السيارة ${r.code}`, body: `${carName(car)} · انتهت فترة الإيجار بدون استلام، فالمبلغ ما برجع حسب الشروط.`,
    });
    await notify(r.company, { // eslint-disable-line no-await-in-loop
      type: 'rental', link: `/company/rentals/${r._id}`,
      title: `الحجز ${r.code} صار "ما انستلم"`, body: `${carName(car)} · الزبون ما استلم، والمبلغ ناقص العمولة انضاف لمستحقاتك.`,
    });
  }
  return list.length;
}

// Active rentals the company never closed: completed automatically 24h after the return time.
export async function autoCompleteRentals(now = new Date()) {
  const list = await Rental.find({ status: 'active', endDate: { $lte: new Date(now.getTime() - rules.autoCompleteHours * HOUR) } });
  for (const r of list) {
    Object.assign(r, { status: 'completed', completedBy: 'system', returnConfirmedAt: now });
    await r.save(); // eslint-disable-line no-await-in-loop
    await notify(r.renter, { type: 'rental', link: `/rentals/${r._id}`, title: 'خلصت رحلتك', body: 'قيّم الشركة والسيارة عشان تساعد باقي المستأجرين.' }); // eslint-disable-line no-await-in-loop
    await notify(r.company, { type: 'rental', link: `/company/rentals/${r._id}`, title: `اكتمل الحجز ${r.code} تلقائياً`, body: `مرّ ${rules.autoCompleteHours} ساعة على موعد التسليم بدون تأكيد.` }); // eslint-disable-line no-await-in-loop
  }
  return list.length;
}

// Reminders, each sent once:
// - 24h before pick-up to the renter and the company (SR-05.2, SR-05.4), skipped when the rental was accepted
//   less than 24h before pick-up (the acceptance message already says when);
// - 24h before return to the company (SR-05.4), when the rental is longer than a day;
// - at pick-up time, 2 hours after it if not picked up yet, and at return time (SR-22.3, SR-22.4, SR-23.3).
export async function sendReminders(now = new Date()) {
  const ahead = new Date(now.getTime() + rules.reminderAheadHours * HOUR);
  const aheadMs = rules.reminderAheadHours * HOUR;
  const jobs = [
    {
      key: 'pickup_24h', at: 'startDate',
      filter: { status: 'confirmed', startDate: { $gt: now, $lte: ahead }, $expr: { $lte: ['$acceptedAt', { $subtract: ['$startDate', aheadMs] }] } },
      renter: 'تذكير: موعد استلام السيارة خلال 24 ساعة', company: 'تذكير: عندك تسليم سيارة لزبون خلال 24 ساعة',
    },
    {
      key: 'return_24h', at: 'endDate',
      filter: { status: { $in: ['confirmed', 'active'] }, endDate: { $gt: now, $lte: ahead }, $expr: { $lte: ['$startDate', { $subtract: ['$endDate', aheadMs] }] } },
      company: 'تذكير: سيارة راجعة عندك خلال 24 ساعة',
    },
    { key: 'pickup', at: 'startDate', filter: { status: 'confirmed', startDate: { $lte: now } }, renter: 'موعد استلام السيارة هلأ', company: 'موعد استلام سيارة عندك هلأ' },
    { key: 'pickup_late', at: 'startDate', filter: { status: 'confirmed', startDate: { $lte: new Date(now.getTime() - rules.pickupReminderHours * HOUR) } }, renter: 'لسا ما استلمت السيارة', company: 'الزبون لسا ما استلم السيارة' },
    { key: 'return', at: 'endDate', filter: { status: 'active', endDate: { $lte: now } }, renter: 'موعد تسليم السيارة هلأ', company: 'موعد رجوع سيارة عندك هلأ' },
  ];
  let sent = 0;
  for (const job of jobs) {
    const list = await Rental.find({ ...job.filter, remindersSent: { $ne: job.key } }); // eslint-disable-line no-await-in-loop
    for (const r of list) {
      // Claim the reminder first, so two servers never send it twice.
      const claimed = await Rental.updateOne({ _id: r._id, remindersSent: { $ne: job.key } }, { $push: { remindersSent: job.key } }); // eslint-disable-line no-await-in-loop
      if (!claimed.modifiedCount) continue; // eslint-disable-line no-continue
      const car = await Car.findById(r.car).select('brand model year'); // eslint-disable-line no-await-in-loop
      const body = `${carName(car)} · ${r.code} · ${fmt(r[job.at])}`;
      if (job.renter) await notify(r.renter, { type: 'rental', link: `/rentals/${r._id}`, title: job.renter, body }); // eslint-disable-line no-await-in-loop
      if (job.company) await notify(r.company, { type: 'rental', link: `/company/rentals/${r._id}`, title: job.company, body }); // eslint-disable-line no-await-in-loop
      sent += 1;
    }
  }
  return sent;
}

export { transferToCompany, refundFull };
