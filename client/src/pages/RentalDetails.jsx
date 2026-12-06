import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useLiveRefresh } from '../auth.jsx';
import { CancelModal, RenterReviewModal, canRenterCancel, reviewOpen } from '../components/RentalActions.jsx';
import { CarImage, ErrorBox, Icon, Loading, StatusBadge, useLoad } from '../components/ui.jsx';
import { RENTAL_STATUS, carName, initial, daysWord, fmtDateTime, money, timeLeft } from '../labels.js';

const PAY = { held: 'محجوز عند المنصة', transferred: 'انحوّل للشركة', refunded: 'رجع لحسابك كامل', partially_refunded: 'رجعلك جزء' };

export default function RentalDetails() {
  const { id } = useParams();
  const { data, loading, error, reload, refresh } = useLoad(() => api(`/rentals/${id}`), [id]);
  const [modal, setModal] = useState('');
  useLiveRefresh(refresh, ['rental', 'payment']);
  if (loading) return <Loading lines={5} />;
  if (error) return <main className="container page-body"><ErrorBox error={error} /></main>;
  const { rental: r, payment, cancellation } = data;
  const order = ['pending', 'confirmed', 'active', 'completed'];
  const idx = order.indexOf(r.status);
  const steps = [
    ['انبعت الطلب وتم الدفع', `${money(r.total)} محجوزين عند المنصة.`],
    ['الشركة وافقت', r.status === 'pending' ? `بانتظار رد الشركة · ${timeLeft(r.respondBy)}` : 'الحجز مؤكد.'],
    ['استلمت السيارة', 'بتوقّع عقد الإيجار عند الشركة وبتستلم السيارة.'],
    ['خلصت الرحلة', 'قيّم الشركة والسيارة.'],
  ];

  return (
    <main>
      <div className="page-band">
        <div className="container page-head">
          <nav className="crumbs" aria-label="مسار الصفحة">
            <ol><li><Link to="/">الرئيسية</Link></li><li><Link to="/rentals">حجوزاتي</Link></li><li><span aria-current="page" className="ltr">{r.code}</span></li></ol>
          </nav>
          <div className="rd-head">
            <div className="thumb"><CarImage car={r.car} alt="" /></div>
            <div className="page-head-copy">
              <div className="rr-top"><StatusBadge map={RENTAL_STATUS} value={r.status} /><span className="muted small ltr">{r.code}</span></div>
              <h1>{carName(r.car)}</h1>
              <div className="rr-meta">
                <span><Icon name="building" size={15} />{r.company.name}</span>
                <span><Icon name="calendar" size={15} />{fmtDateTime(r.startDate)} ← {fmtDateTime(r.endDate)}</span>
              </div>
            </div>
            <div className="page-head-actions">
              {canRenterCancel(r) && <button type="button" className="btn danger outline sm" onClick={() => setModal('cancel')}>إلغاء الحجز</button>}
              {reviewOpen(r) && !r.renterReviewed && <button type="button" className="btn sm" onClick={() => setModal('review')}><Icon name="star" size={18} />قيّم الشركة والسيارة</button>}
            </div>
          </div>
        </div>
      </div>

      <div className="container page-body">
        <div className="split">
          <div className="col" style={{ gap: 20 }}>
            {['rejected', 'cancelled', 'not_picked_up'].includes(r.status) ? (
              <section className="panel">
                <h2>{RENTAL_STATUS[r.status].label}</h2>
                {r.status === 'rejected' && <p>{r.cancelledBy === 'system' ? 'الشركة ما ردّت بالمهلة، فالطلب انرفض تلقائياً ورجعلك المبلغ كامل.' : `الشركة رفضت الطلب${r.rejectionReason ? `: ${r.rejectionReason}` : ''}. رجعلك المبلغ كامل.`}</p>}
                {r.status === 'cancelled' && <p>{r.cancelledBy === 'company' ? 'الشركة لغت الحجز، ورجعلك المبلغ كامل.' : r.cancelFeeRate ? `إنت لغيت الحجز بعد الفترة المجانية، فانخصم ${Math.round(r.cancelFeeRate * 100)}%.` : 'إنت لغيت الحجز مجاناً.'}</p>}
                {r.status === 'not_picked_up' && <p>انتهت فترة الإيجار وما استلمت السيارة، فالمبلغ ما رجع حسب الشروط.</p>}
                <Link to="/search" className="btn secondary" style={{ alignSelf: 'flex-start' }}>دوّر على سيارة ثانية</Link>
              </section>
            ) : (
              <section className="panel" aria-labelledby="status-title">
                <h2 id="status-title">حالة الحجز</h2>
                <ol className="timeline">
                  {steps.map(([t, s], i) => (
                    <li key={t} className={i < idx ? 'done' : ''}>
                      <span className={`b ${i <= idx ? 'on' : ''}`}>{i <= idx ? <Icon name="check" size={16} /> : i + 1}</span>
                      <div><b>{t}</b><div className="muted small">{s}</div></div>
                    </li>
                  ))}
                </ol>
                {r.status === 'confirmed' && cancellation && (
                  <div className={`alert ${cancellation.free ? 'green' : 'amber'}`}>
                    {cancellation.free ? `بتقدر تلغي مجاناً لحد ${fmtDateTime(cancellation.freeUntil)}.` : `فاتت فترة الإلغاء المجاني. إذا لغيت هلأ بينخصم ${Math.round(cancellation.chargeRate * 100)}% (${money(cancellation.charge)}).`}
                  </div>
                )}
                {r.status === 'completed' && r.returnedAt && (
                  <span className="muted small">رجّعت السيارة {fmtDateTime(r.returnedAt)}.</span>
                )}
              </section>
            )}

            {['confirmed', 'active'].includes(r.status) && (
              <section className="panel" aria-labelledby="pickup-title">
                <h2 id="pickup-title">الاستلام والتسليم</h2>
                <ul className="check-list">
                  <li><Icon name="doc" size={18} /><span><b>خد هويتك ورخصة السواقة</b>: نفس الوثائق اللي وثّقت فيها حسابك.</span></li>
                  <li><Icon name="key" size={18} /><span><b>بتوقّع عقد الإيجار عند الشركة</b>: الشركة بتجهّز العقد وبتشرحلك شروطها.</span></li>
                  <li><Icon name="pin" size={18} /><span><b>{r.car.pickupLocation?.address}</b> · استلام {fmtDateTime(r.startDate)}. إذا ما استلمت لحد نهاية فترة الإيجار، المبلغ ما برجع.</span></li>
                  <li><Icon name="clock" size={18} /><span><b>التسليم {fmtDateTime(r.endDate)}</b> على نفس الفرع. ما في تمديد، والإرجاع بكّير ما بيرجّع مصاري.</span></li>
                </ul>
              </section>
            )}
          </div>

          <aside className="col stick" style={{ gap: 20 }}>
            <section className="panel" aria-labelledby="pay-title">
              <h2 id="pay-title" style={{ fontSize: 'var(--fs-4)' }}>الدفع</h2>
              <div className="sum-line"><span>{money(r.dailyPrice)} × {daysWord(r.days)}</span><span>{money(r.total)}</span></div>
              {payment && <span className="muted small">الحجز: {PAY[payment.status]}{payment.refundAmount > 0 ? ` · رجعلك ${money(payment.refundAmount)}` : ''}</span>}
            </section>
            <section className="panel" aria-labelledby="co-title">
              <h2 id="co-title" style={{ fontSize: 'var(--fs-4)' }}>الشركة</h2>
              <Link to={`/companies/${r.company._id}`} className="company-card">
                <span className="co-avatar">{initial(r.company.name)}</span>
                <span className="col grow" style={{ gap: 2, minWidth: 0 }}>
                  <b>{r.company.name}</b>
                  <span className="small muted">{r.company.company?.address}</span>
                </span>
                <span className="go"><Icon name="arrowLeft" size={20} /></span>
              </Link>
              {['confirmed', 'active'].includes(r.status) && r.company.company?.phone && (
                <span className="kv"><span>هاتف الشركة</span><span className="ltr">{r.company.company.phone}</span></span>
              )}
            </section>
            <Link to="/terms" className="small" target="_blank" rel="noreferrer">الشروط والسياسات اللي وافقت عليها{r.termsVersion ? <> (نسخة <span className="ltr">{r.termsVersion}</span>)</> : null}</Link>
          </aside>
        </div>
      </div>
      {modal === 'cancel' && <CancelModal rental={r} terms={cancellation} onClose={() => setModal('')} onDone={() => { setModal(''); reload(); }} />}
      {modal === 'review' && <RenterReviewModal rental={r} onClose={() => setModal('')} onDone={() => { setModal(''); reload(); }} />}
    </main>
  );
}
