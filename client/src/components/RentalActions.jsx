import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, Field, Modal, StarInput } from './ui.jsx';
import { carName, money } from '../labels.js';

// Reviews are open for 14 days after the rental is completed (same rule as the API).
export const REVIEW_DAYS = 14;
export const reviewOpen = (r) => r.status === 'completed' && Date.now() <= new Date(r.returnConfirmedAt || r.updatedAt).getTime() + REVIEW_DAYS * 86400000;
export const canRenterCancel = (r) => r.status === 'pending' || (r.status === 'confirmed' && new Date(r.startDate) > new Date());

// `terms` come from the API (GET /rentals/:id), so the amounts match what the server will charge.
export function CancelModal({ rental, terms, onClose, onDone }) {
  const { setToast } = useAuth();
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    if (terms) return undefined;
    let alive = true;
    api(`/rentals/${rental._id}`).then((d) => alive && setLoaded(d.cancellation)).catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [rental._id, terms]);
  const t = terms || loaded;
  const go = async () => {
    try { await api(`/rentals/${rental._id}/cancel`, { method: 'POST' }); setToast('انلغى الحجز'); onDone(); } catch (e) { setError(e.message); }
  };
  return (
    <Modal title={`تلغي حجز ${carName(rental.car)}؟`} onClose={onClose}>
      <span className="muted small ltr" style={{ textAlign: 'end' }}>{rental.code}</span>
      {!t ? <span className="muted">عم نحسب…</span> : t.free ? (
        <div className="alert green">الإلغاء مجاني، وبيرجعلك المبلغ كامل ({money(rental.total)}).</div>
      ) : (
        <div className="alert amber">فاتت فترة الإلغاء المجاني. بينخصم {Math.round(t.chargeRate * 100)}% ({money(t.charge)}) حسب الوقت الضايل للاستلام، وبيرجعلك {money(t.refund)} لنفس البطاقة.</div>
      )}
      <ErrorBox error={error} />
      <div className="row"><button type="button" className="btn danger" onClick={go}>ألغِ الحجز</button><button type="button" className="btn secondary" onClick={onClose}>تراجع</button></div>
    </Modal>
  );
}

export function RenterReviewModal({ rental, onClose, onDone }) {
  const { setToast } = useAuth();
  const [companyStars, setCompanyStars] = useState(0);
  const [carStars, setCarStars] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const send = async () => {
    try {
      await api(`/rentals/${rental._id}/review`, { method: 'POST', body: { companyStars, carStars, carComment: comment } });
      setToast('شكراً! انضاف تقييمك'); onDone();
    } catch (e) { setError(e.message); }
  };
  return (
    <Modal title="كيف كانت رحلتك؟" onClose={onClose}>
      <span className="muted small">{carName(rental.car)} · {rental.company?.name}. بتقدر تقيّم مرة وحدة بس.</span>
      <Field label={`قيّم الشركة (${rental.company?.name || 'الشركة'})`} hint="الشركة بتاخد نجوم بس، بدون تعليق."><StarInput value={companyStars} onChange={setCompanyStars} label="تقييم الشركة" /></Field>
      <fieldset className="col" style={{ gap: 12, border: '1px solid var(--line-soft)', borderRadius: 14, padding: 12, margin: 0 }}>
        <legend className="bold small" style={{ padding: '0 6px' }}>السيارة: {carName(rental.car)}</legend>
        <Field label="قيّم السيارة"><StarInput value={carStars} onChange={setCarStars} label="تقييم السيارة" /></Field>
        <Field label="تعليقك على السيارة (اختياري)" hint="التعليق عن السيارة، وبيظهر بصفحتها مع تقييمها."><textarea className="input" maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="مثلاً: نظيفة، موفّرة بالبنزين، مريحة بالسفر" /></Field>
      </fieldset>
      <ErrorBox error={error} />
      <div className="row"><button type="button" className="btn" disabled={!companyStars || !carStars} onClick={send}>أرسل التقييم</button><button type="button" className="btn secondary" onClick={onClose}>بعدين</button></div>
    </Modal>
  );
}
