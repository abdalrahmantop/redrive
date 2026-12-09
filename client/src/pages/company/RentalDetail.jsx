import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth, useLiveRefresh } from '../../auth.jsx';
import { PageTitle } from '../../components/Layout.jsx';
import { CarImage, ErrorBox, Field, Icon, Loading, Modal, RenterStars, StarInput, StatusBadge, useLoad } from '../../components/ui.jsx';
import { REVIEW_DAYS, reviewOpen } from '../../components/RentalActions.jsx';
import { RENTAL_STATUS, ageOf, carName, daysWord, fmtDateTime, initial, localStamp, money } from '../../labels.js';

export default function RentalDetail() {
  const { id } = useParams();
  const { setToast } = useAuth();
  const { data, loading, error: loadError, reload, refresh } = useLoad(() => api(`/rentals/${id}`), [id]);
  useLiveRefresh(refresh, ['rental', 'payment']);
  const [error, setError] = useState('');
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [returnedAt, setReturnedAt] = useState(() => localStamp(Date.now()));
  // The pick-up button shows from the pick-up time (SR-22.1): re-render when that time comes.
  const [, setTick] = useState(0);
  const startMs = data?.rental?.status === 'confirmed' ? new Date(data.rental.startDate).getTime() : 0;
  useEffect(() => {
    const wait = startMs - Date.now();
    if (!startMs || wait <= 0 || wait > 864e5) return undefined;
    const t = setTimeout(() => setTick((n) => n + 1), wait + 500);
    return () => clearTimeout(t);
  }, [startMs]);
  if (loading) return <Loading />;
  if (loadError) return <ErrorBox error={loadError} />;
  const { rental: r, payment, commissionRate } = data;
  const now = Date.now();
  const start = new Date(r.startDate).getTime();
  const canPickup = r.status === 'confirmed' && now >= start;

  const act = async (action, body, msg) => {
    setError('');
    try { await api(`/rentals/${id}/${action}`, { method: 'POST', body }); setToast(msg); setConfirmCancel(false); reload(); } catch (e) { setError(e.message); }
  };
  const fee = r.total * commissionRate;
  const net = payment && ['transferred', 'partially_refunded'].includes(payment.status) ? payment.transferAmount : r.total - fee;

  return (
    <>
      <PageTitle back={['/company/rentals', 'الحجوزات']} title={carName(r.car)} sub={`${fmtDateTime(r.startDate)} ← ${fmtDateTime(r.endDate)} · ${daysWord(r.days)} · ${money(r.total)}`}>
        <StatusBadge map={RENTAL_STATUS} value={r.status} /><span className="muted small ltr">{r.code}</span>
      </PageTitle>
      <ErrorBox error={error} />
      <div className="split" style={{ marginTop: 4 }}>
        <div className="col" style={{ gap: 16 }}>
          {r.status === 'confirmed' && (
            <section className="panel" aria-labelledby="pickup-title">
              <h2 id="pickup-title" className="panel-title"><span className="ic-tile sm"><Icon name="key" size={16} /></span>{canPickup ? 'الزبون جاي يستلم' : 'حجز مؤكد'}</h2>
              <ul className="check-list">
                <li><Icon name="shield" size={18} /><span>الهوية ورخصة السواقة موثّقين على Redrive. طابقهم مع الأصل.</span></li>
                <li><Icon name="doc" size={18} /><span>وقّع عقد الإيجار مع الزبون عندك.</span></li>
                <li><Icon name="card" size={18} /><span>لما تأكد الاستلام، المبلغ ناقص عمولة المنصة بينضاف لمستحقاتك، وبيتحوّل لحسابك بالتسوية الشهرية.</span></li>
              </ul>
              <div className="row">
                {canPickup && <button type="button" className="btn" onClick={() => act('pickup', null, 'تأكد الاستلام، والمبلغ انضاف لمستحقاتك')}><Icon name="check" size={18} />أكّد إنه الزبون استلم السيارة</button>}
                <button type="button" className="btn ghost" onClick={() => setConfirmCancel(true)}>إلغاء الحجز</button>
              </div>
              <span className="muted small">{!canPickup ? `زر تأكيد الاستلام بيظهر من موعد الاستلام (${fmtDateTime(r.startDate)}). ` : ''}إذا ما استلم الزبون لحد نهاية فترة الإيجار ({fmtDateTime(r.endDate)})، الحجز بيصير "ما انستلم" تلقائياً والمبلغ ناقص العمولة بينضاف لمستحقاتك.</span>
            </section>
          )}
          {r.status === 'active' && (
            <section className="panel" aria-labelledby="return-title">
              <h2 id="return-title" className="panel-title"><span className="ic-tile sm good"><Icon name="car" size={16} /></span>السيارة مع الزبون</h2>
              <p>موعد التسليم {fmtDateTime(r.endDate)}.</p>
              <Field label="وقت الإرجاع الفعلي" hint="إذا ما أكّدت الإرجاع، الحجز بيكتمل تلقائياً بعد 24 ساعة من موعد التسليم.">
                <input className="input" type="datetime-local" value={returnedAt} max={localStamp(Date.now() + 5 * 60000)} onChange={(e) => setReturnedAt(e.target.value)} style={{ maxWidth: 320 }} />
              </Field>
              <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => act('return', { returnedAt: new Date(returnedAt) }, 'تأكد الإرجاع')}><Icon name="check" size={18} />أكّد إرجاع السيارة</button>
            </section>
          )}
          {r.status === 'completed' && (
            <section className="panel" aria-labelledby="rate-title">
              <h2 id="rate-title" className="panel-title"><span className="ic-tile sm"><Icon name="star" size={16} /></span>كيف كان الزبون؟</h2>
              {r.companyReviewed ? <div className="alert green">قيّمت الزبون، والتقييم انضاف لملفه.</div> : !reviewOpen(r) ? <div className="alert">فات وقت التقييم ({REVIEW_DAYS} يوم من نهاية الرحلة).</div> : (
                <>
                  <StarInput value={stars} onChange={setStars} label="تقييم الزبون" />
                  <Field label="تعليقك (بيشوفه باقي الشركات بملف الزبون)"><textarea className="input" value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
                  <button type="button" className="btn" style={{ alignSelf: 'flex-start' }} disabled={!stars} onClick={() => act('review', { stars, comment }, 'انضاف التقييم لملف الزبون')}>أرسل التقييم</button>
                </>
              )}
            </section>
          )}
          {['cancelled', 'rejected', 'not_picked_up'].includes(r.status) && (
            <section className="panel">
              <h2 className="panel-title"><span className="ic-tile sm bad"><Icon name="close" size={16} /></span>{RENTAL_STATUS[r.status].label}</h2>
              {r.cancelledBy && <span className="muted">{r.cancelledBy === 'renter' ? `لغاه المستأجر${r.cancelFeeRate ? ` بعد الفترة المجانية، فانخصم ${Math.round(r.cancelFeeRate * 100)}% لصالحك` : ' مجاناً'}` : r.cancelledBy === 'company' ? 'لغيته إنت، ورجع المبلغ كامل للزبون' : 'تلقائياً: ما رديت بالمهلة'}</span>}
              {r.status === 'not_picked_up' && <span className="muted">الزبون ما استلم السيارة لحد نهاية الفترة، فالمبلغ ناقص العمولة انضاف لمستحقاتك.</span>}
            </section>
          )}
        </div>

        <aside className="col stick" style={{ gap: 16 }}>
          <section className="panel" aria-labelledby="car-title">
            <div className="thumb" style={{ borderRadius: 14 }}><CarImage car={r.car} alt="" /></div>
            <h2 id="car-title" style={{ fontSize: 'var(--fs-4)' }}>{carName(r.car)}</h2>
          </section>
          <section className="panel" aria-labelledby="renter-title">
            <h2 id="renter-title" style={{ fontSize: 'var(--fs-4)' }}>الزبون</h2>
            <div className="row" style={{ gap: 12 }}>
              <span className="avatar" aria-hidden="true">{initial(r.renter.name)}</span>
              <div className="col" style={{ gap: 0 }}><b>{r.renter.name}</b><span className="muted small"><RenterStars renter={r.renter} />{ageOf(r.renter.dateOfBirth) != null && <> · {ageOf(r.renter.dateOfBirth)} سنة</>}</span></div>
            </div>
            {['confirmed', 'active'].includes(r.status) && <span className="kv"><span>الجوال</span><span className="ltr">{r.renter.phone}</span></span>}
            <Link className="btn secondary sm" to={`/company/renters/${r.renter._id}`}><Icon name="user" size={16} />ملف الزبون</Link>
          </section>
          <section className="panel" aria-labelledby="money-title">
            <h2 id="money-title" style={{ fontSize: 'var(--fs-4)' }}>المبلغ</h2>
            <div className="sum-line"><span>{money(r.dailyPrice)} × {daysWord(r.days)}</span><span>{money(r.total)}</span></div>
            <div className="sum-line"><span>عمولة المنصة (10%)</span><span>−{money(fee)}</span></div>
            <div className="sum-total"><span>صافي إلك</span><span>{money(net)}</span></div>
            <span className="muted small">{payment?.status === 'held' ? 'المبلغ محجوز عند المنصة، وبينضاف لمستحقاتك لما تأكد الاستلام.' : payment?.transferAmount ? `${money(payment.transferAmount)} ${payment.payoutStatus === 'paid' ? 'انحوّلوا لحسابك' : 'بمستحقاتك، وبيتحوّلوا بالتسوية الشهرية'}.` : 'ما في مستحقات على هالحجز.'}</span>
          </section>
        </aside>
      </div>
      {confirmCancel && (
        <Modal title="تلغي هالحجز؟" onClose={() => setConfirmCancel(false)}>
          <p>المبلغ كامل ({money(r.total)}) بيرجع للمستأجر، وبيوصله إشعار وإيميل.</p>
          <div className="row"><button type="button" className="btn danger" onClick={() => act('cancel', null, 'انلغى الحجز، والمبلغ رجع للمستأجر')}>ألغِ الحجز</button><button type="button" className="btn secondary" onClick={() => setConfirmCancel(false)}>تراجع</button></div>
        </Modal>
      )}
    </>
  );
}
