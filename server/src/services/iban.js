// Palestinian IBAN: "PS", 2 check digits, a 4-letter bank code and 21 account characters (29 in all),
// with the standard ISO 13616 mod-97 check. Spaces and lower case are accepted and cleaned.
export function normalizeIban(value) {
  return String(value || '').replace(/\s+/g, '').toUpperCase();
}

export function ibanError(value) {
  const iban = normalizeIban(value);
  if (!iban) return 'رقم الـ IBAN مطلوب';
  if (!/^PS\d{2}[A-Z]{4}[A-Z0-9]{21}$/.test(iban)) return 'الـ IBAN الفلسطيني بيبلّش بـ PS وطوله 29 خانة';
  const moved = iban.slice(4) + iban.slice(0, 4);
  const digits = moved.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const d of digits) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1 ? null : 'رقم الـ IBAN مش صحيح، تأكد منه';
}
