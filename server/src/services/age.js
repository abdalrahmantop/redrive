import { rules } from '../config.js';

// Renter date of birth (SR-01.1, SR-01.9): a real "YYYY-MM-DD" date, not in the future, and at least
// rules.minRenterAge years ago, by today's date in Palestine. Returns an error message, or null when valid.
export const AGE_MESSAGES = {
  missing: 'اكتب تاريخ ميلادك',
  future: 'تاريخ الميلاد ما بيصير يكون بالمستقبل',
  young: (age) => `لازم يكون عمرك ${age} سنة أو أكثر عشان تسجّل كمستأجر`,
};

const todayInPalestine = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Hebron' }); // YYYY-MM-DD

export function birthDateError(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').slice(0, 10));
  if (!m) return AGE_MESSAGES.missing;
  const d = new Date(`${m[0]}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== m[0] || Number(m[1]) < 1900) return AGE_MESSAGES.missing;
  const today = todayInPalestine();
  if (m[0] > today) return AGE_MESSAGES.future;
  // Turns 18 on the birthday itself: born on or before the same date 18 years ago.
  const cutoff = `${Number(today.slice(0, 4)) - rules.minRenterAge}${today.slice(4)}`;
  if (m[0] > cutoff) return AGE_MESSAGES.young(rules.minRenterAge);
  return null;
}
