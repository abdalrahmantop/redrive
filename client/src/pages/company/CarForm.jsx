import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import Calendar from '../../components/Calendar.jsx';
import { PageTitle } from '../../components/Layout.jsx';
import { ErrorBox, Field, Icon, Loading, StatusBadge } from '../../components/ui.jsx';
import LocationField, { locationError } from '../../components/LocationField.jsx';
import { bookedDays } from '../CarDetails.jsx';
import { BRANDS, OTHER_BRAND, canonicalBrand, CAR_STATUS, CITIES, FEATURES, FUEL, FUEL_POLICY, SMOKING_POLICY, TRANSMISSION, isoDay, money, fmtDateTime } from '../../labels.js';

const EMPTY = {
  brand: '', model: '', year: '2023', transmission: 'automatic', fuel: 'petrol', seats: '5', city: 'ramallah',
  pickupAddress: '', dailyPrice: '', plateNumber: '', availableFrom: isoDay(Date.now()), availableTo: isoDay(Date.now() + 180 * 864e5), features: [],
  additionalPolicies: { fuel: '', smoking: '', notes: '' },
};

// Styled file picker: shows the chosen file name (or how many photos were picked).
function FilePick({ label, hint, accept, multiple = false, files, onChange }) {
  const count = multiple ? files.length : files ? 1 : 0;
  const name = multiple ? (count ? `${count} صور مختارة` : '') : files?.name;
  return (
    <div className="field">
      <span className="bold">{label}</span>
      <label className={`file-drop${count ? ' has' : ''}`}>
        <input type="file" accept={accept} multiple={multiple} aria-label={label} onChange={(e) => onChange(multiple ? [...e.target.files] : e.target.files[0])} />
        <span className={`ic-tile sm ${count ? '' : 'soft'}`}><Icon name={count ? 'check' : 'upload'} size={16} /></span>
        <span className="fd-text"><b>{name || 'اختار ملف'}</b><small>{hint}</small></span>
      </label>
    </div>
  );
}

export default function CarForm() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const { user, setToast } = useAuth();
  const [f, setF] = useState({ ...EMPTY, city: user.city || 'ramallah', pickupAddress: user.company?.address || '' });
  const [otherBrand, setOtherBrand] = useState(false); // "أخرى": the brand is typed
  const [blocked, setBlocked] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [car, setCar] = useState(null);
  const [files, setFiles] = useState({ photos: [], registration: null });
  // Pick-up point on the map: a new car starts from the company's saved location.
  const [loc, setLoc] = useState({ lat: user.company?.location?.lat ?? '', lng: user.company?.location?.lng ?? '' });
  const [removed, setRemoved] = useState([]);
  const [ai, setAi] = useState(null);
  const [aiState, setAiState] = useState({ busy: false, error: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!isNew);

  useEffect(() => {
    if (isNew) return;
    api(`/cars/${id}`).then(({ car: c, bookings: b }) => {
      setCar(c); setBookings(b);
      setF({
        brand: c.brand, model: c.model, year: String(c.year), transmission: c.transmission, fuel: c.fuel, seats: String(c.seats), city: c.city,
        pickupAddress: c.pickupLocation?.address || '', dailyPrice: String(c.dailyPrice), plateNumber: c.plateNumber,
        availableFrom: isoDay(c.availableFrom), availableTo: isoDay(c.availableTo), features: c.features,
        additionalPolicies: { fuel: c.additionalPolicies?.fuel || '', smoking: c.additionalPolicies?.smoking || '', notes: c.additionalPolicies?.notes || '' },
      });
      setOtherBrand(!BRANDS.includes(c.brand));
      setBlocked(c.blockedDates.map(isoDay));
      setLoc({ lat: c.pickupLocation?.lat ?? '', lng: c.pickupLocation?.lng ?? '' });
    }).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, [id, isNew]);

  // The suggestion follows the car details (SR-18.2): it is fetched again shortly after brand, model, year,
  // fuel, transmission, seats or city change. When the model is unavailable the company types its own price.
  const priceInput = { brand: f.brand, model: f.model.trim(), year: Number(f.year), seats: Number(f.seats), fuel: f.fuel, transmission: f.transmission, city: f.city };
  const priceKey = JSON.stringify(priceInput);
  const ready = !loading && priceInput.brand && priceInput.model && String(f.year).length === 4;
  useEffect(() => {
    if (!ready) return undefined;
    const run = { live: true };
    const t = setTimeout(async () => {
      setAiState({ busy: true, error: '' });
      try { const r = await api('/cars/estimate-price', { method: 'POST', body: JSON.parse(priceKey) }); if (run.live) { setAi(r); setAiState({ busy: false, error: '' }); } } catch (e) { if (run.live) { setAi(null); setAiState({ busy: false, error: e.message }); } }
    }, 600);
    return () => { run.live = false; clearTimeout(t); };
  }, [priceKey, ready]);

  if (loading) return <Loading />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setPol = (k, v) => setF({ ...f, additionalPolicies: { ...f.additionalPolicies, [k]: v } });
  const booked = bookedDays(bookings);
  const pending = bookedDays(bookings, ['pending']);

  const toggleDay = (k) => {
    if (booked.has(k) || k < f.availableFrom || k > f.availableTo) return;
    setBlocked((b) => (b.includes(k) ? b.filter((x) => x !== k) : [...b, k]));
  };

  const submit = async (e) => {
    e.preventDefault(); setError('');
    const missing = [];
    if (!f.brand.trim()) missing.push('الماركة');
    if (!f.model) missing.push('الموديل');
    if (!f.dailyPrice) missing.push('السعر اليومي');
    if (!f.plateNumber) missing.push('رقم اللوحة');
    if (isNew && !files.photos.length) missing.push('الصور');
    if (isNew && !files.registration) missing.push('رخصة المركبة');
    const stop = (msg) => { setError(msg); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    if (missing.length) return stop(`في معلومات ناقصة: ${missing.join('، ')}`);
    if (locationError(loc)) return stop(locationError(loc));
    if (!isNew && car.photos.length - removed.length + files.photos.length < 1) return stop('لازم تضل صورة وحدة على الأقل للسيارة.');
    const fd = new FormData();
    Object.entries({ ...f, brand: canonicalBrand(f.brand) }).forEach(([k, v]) => fd.append(k, k === 'features' || k === 'additionalPolicies' ? JSON.stringify(v) : v));
    if (ai) fd.append('aiSuggestedPrice', ai.price);
    fd.append('blockedDates', JSON.stringify(blocked));
    // Always send the coordinates, so saving the form keeps (or clears) the car's place on the map.
    fd.append('lat', loc.lat ?? '');
    fd.append('lng', loc.lng ?? '');
    if (removed.length) fd.append('removePhotos', JSON.stringify(removed));
    files.photos.forEach((p) => fd.append('photos', p));
    if (files.registration) fd.append('registration', files.registration);
    setBusy(true);
    try {
      const r = await api(isNew ? '/cars' : `/cars/${id}`, { method: isNew ? 'POST' : 'PATCH', form: fd });
      setToast(r.car.status === 'pending' ? 'انبعتت السيارة لمراجعة الإدارة' : 'انحفظت التغييرات');
      navigate('/company/cars');
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} noValidate>
      <PageTitle back={['/company/cars', 'سياراتي']} title={isNew ? 'أضف سيارة' : `تعديل ${f.brand} ${f.model}`} sub="السيارة بتنعرض بالبحث بعد ما الإدارة تراجع معلوماتها ووثائقها.">
        {car && <StatusBadge map={CAR_STATUS} value={car.status} />}
      </PageTitle>
      <div className="col" style={{ gap: 16, maxWidth: 920 }}>
        <ErrorBox error={error} />
        <section className="panel" aria-labelledby="info-title">
          <h2 id="info-title" className="panel-title"><span className="ic-tile sm"><Icon name="car" size={16} /></span>معلومات السيارة</h2>
          <div className="kv-grid">
            <Field label="الماركة">
              <select className="input" value={otherBrand ? OTHER_BRAND : f.brand} onChange={(e) => { const v = e.target.value; setOtherBrand(v === OTHER_BRAND); setF((x) => ({ ...x, brand: v === OTHER_BRAND ? '' : v })); }}>
                <option value="">اختار</option>{BRANDS.map((b) => <option key={b}>{b}</option>)}<option value={OTHER_BRAND}>أخرى</option>
              </select>
            </Field>
            {otherBrand && <Field label="اكتب الماركة"><input className="input" value={f.brand} onChange={set('brand')} onBlur={() => setF((x) => ({ ...x, brand: canonicalBrand(x.brand) }))} maxLength={30} placeholder="مثلاً Cupra" autoFocus /></Field>}
            <Field label="الموديل"><input className="input" value={f.model} onChange={set('model')} placeholder="مثلاً Tucson" /></Field>
            <Field label="سنة الصنع"><select className="input" value={f.year} onChange={set('year')}>{Array.from({ length: 12 }, (_, i) => 2026 - i).map((y) => <option key={y}>{y}</option>)}</select></Field>
            <Field label="ناقل الحركة"><select className="input" value={f.transmission} onChange={set('transmission')}>{Object.entries(TRANSMISSION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="الوقود"><select className="input" value={f.fuel} onChange={set('fuel')}>{Object.entries(FUEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="عدد المقاعد"><select className="input" value={f.seats} onChange={set('seats')}>{['2', '4', '5', '7', '8'].map((s) => <option key={s}>{s}</option>)}</select></Field>
            <Field label="المدينة"><select className="input" value={f.city} onChange={set('city')}>{Object.entries(CITIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="مكان الاستلام"><input className="input" value={f.pickupAddress} onChange={set('pickupAddress')} /></Field>
            <Field label="رقم اللوحة" hint="بتشوفه إنت والإدارة بس."><input className="input ltr" value={f.plateNumber} onChange={set('plateNumber')} /></Field>
          </div>
          <LocationField
            label="موقع الاستلام على الخريطة"
            hint="بيخلي السيارة تظهر بالبحث على الخريطة وبالترتيب حسب القرب."
            value={loc}
            onChange={setLoc}
            presets={[{ label: 'موقع الشركة', icon: 'building', value: user.company?.location }]}
          />
        </section>

        <section className="panel" aria-labelledby="price-title">
          <h2 id="price-title" className="panel-title"><span className="ic-tile sm"><Icon name="card" size={16} /></span>السعر اليومي</h2>
          <p className="muted small">النموذج بيقترحلك سعر حسب الماركة والموديل والسنة والوقود وناقل الحركة والمقاعد والمدينة.</p>
          {ai ? (
            <div className="ai-card" aria-live="polite">
              <div className="col" style={{ gap: 0 }}>
                <small>السعر المقترح{aiState.busy ? ' · عم نحدّث…' : ''}</small>
                <span><span className="v">{money(ai.price)}</span> <small>باليوم</small></span>
                {ai.similar && <small>{ai.similar.basis === 'model' ? `${f.brand} ${f.model} شبهها على المنصة` : `${f.brand} بـ${CITIES[f.city]}`} ({ai.similar.count}): {ai.similar.low === ai.similar.high ? money(ai.similar.low) : `${money(ai.similar.low)}–${money(ai.similar.high)}`}</small>}
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button type="button" className="btn inverse sm" onClick={() => setF({ ...f, dailyPrice: String(ai.price) })} disabled={String(ai.price) === String(f.dailyPrice)}>{String(ai.price) === String(f.dailyPrice) ? 'مستخدم' : 'استخدم هالسعر'}</button>
              </div>
            </div>
          ) : aiState.error ? (
            <div className="alert amber" role="status">{aiState.error}</div>
          ) : (
            <div className="muted small row" style={{ gap: 8 }} aria-live="polite"><Icon name="sparkle" size={18} color="var(--electric)" />{aiState.busy ? 'عم نحسب السعر المقترح…' : 'عبّي الماركة والموديل والسنة، وبيطلعلك السعر المقترح هون.'}</div>
          )}
          <Field label="سعرك باليوم (₪)" hint="بتقدر تقبل السعر المقترح أو تكتب سعرك."><input className="input" type="number" min="1" inputMode="numeric" value={f.dailyPrice} onChange={set('dailyPrice')} style={{ maxWidth: 220 }} /></Field>
        </section>

        <section className="panel" aria-labelledby="cal-title">
          <h2 id="cal-title" className="panel-title"><span className="ic-tile sm"><Icon name="calendar" size={16} /></span>فترة التوفر والتقويم</h2>
          <p className="muted small">حدد من أي تاريخ لأي تاريخ السيارة متاحة. الأيام اللي بتنحجز بتنسجّل لحالها، وبتقدر تضغط على أي يوم عشان تسكّره للصيانة أو للاستعمال الخاص.</p>
          <div className="form-grid" style={{ maxWidth: 460 }}>
            <Field label="متاحة من"><input className="input" type="date" value={f.availableFrom} onChange={set('availableFrom')} /></Field>
            <Field label="لـ"><input className="input" type="date" value={f.availableTo} min={f.availableFrom} onChange={set('availableTo')} /></Field>
          </div>
          <div className="cal-wrap">
            <Calendar
              tone="company"
              dayClass={(k) => (booked.has(k) ? 'booked' : pending.has(k) ? 'pending' : blocked.includes(k) ? 'blocked' : '')}
              disabled={(k) => k < f.availableFrom || k > f.availableTo}
              onPick={toggleDay}
            />
          </div>
          <div className="legend company"><span><i className="booked" />محجوزة</span><span><i className="pending" />طلب بيستنى ردّك</span><span><i className="blocked" />مسكّرة من عندك</span></div>
          {bookings.length > 0 && (
            <>
              <h3 style={{ fontSize: 'var(--fs-5)' }}>حجوزات هالسيارة</h3>
              <div className="list-rows">
                {bookings.map((b) => (
                  <Link key={b._id} to={`/company/rentals/${b._id}`} className="list-row">
                    <span className="ic-tile sm soft"><Icon name="calendar" size={16} /></span>
                    <div className="grow"><b>{fmtDateTime(b.startDate)} ← {fmtDateTime(b.endDate)}</b><small>{b.renter?.name} · <span className="ltr">{b.code}</span></small></div>
                    <Icon name="arrowLeft" size={18} />
                  </Link>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="panel" aria-labelledby="feat-title">
          <h2 id="feat-title" className="panel-title"><span className="ic-tile sm"><Icon name="sparkle" size={16} /></span>المزايا</h2>
          <div className="chips">
            {FEATURES.map((x) => <button type="button" key={x} className={`chip ${f.features.includes(x) ? 'on' : ''}`} aria-pressed={f.features.includes(x)} onClick={() => setF({ ...f, features: f.features.includes(x) ? f.features.filter((y) => y !== x) : [...f.features, x] })}>{x}</button>)}
          </div>
        </section>

        <section className="panel" aria-labelledby="pol-title">
          <h2 id="pol-title" className="panel-title"><span className="ic-tile sm"><Icon name="doc" size={16} /></span>سياسات إضافية <span className="muted small">(اختياري)</span></h2>
          <p className="muted small">بتظهر للمستأجر بصفحة السيارة قبل ما يحجز.</p>
          <div className="form-grid">
            <Field label="الوقود"><select className="input" value={f.additionalPolicies.fuel} onChange={(e) => setPol('fuel', e.target.value)}><option value="">بدون</option>{Object.entries(FUEL_POLICY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="التدخين"><select className="input" value={f.additionalPolicies.smoking} onChange={(e) => setPol('smoking', e.target.value)}><option value="">بدون</option>{Object.entries(SMOKING_POLICY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          </div>
          <Field label="ملاحظات ثانية" hint={`${f.additionalPolicies.notes.length}/300`}><textarea className="input" rows={2} maxLength={300} value={f.additionalPolicies.notes} onChange={(e) => setPol('notes', e.target.value)} placeholder="مثلاً: ممنوع الحيوانات الأليفة" /></Field>
        </section>

        <section className="panel" aria-labelledby="docs-title">
          <h2 id="docs-title" className="panel-title"><span className="ic-tile sm"><Icon name="doc" size={16} /></span>الصور والوثائق</h2>
          <p className="muted small">الوثائق بتشوفها إنت والإدارة بس، وما بتظهر للمستأجرين. {!isNew && 'تغيير الماركة أو الموديل أو السنة أو اللوحة أو الوثائق بيرجّع السيارة لمراجعة الإدارة.'}</p>
          {car?.photos?.length > 0 && (
            <div className="thumbs-row" role="group" aria-label="صور السيارة الحالية">
              {car.photos.map((p, i) => {
                const gone = removed.includes(p);
                return (
                  <div key={p} className={`photo-tile${gone ? ' removed' : ''}`}>
                    <img src={p} alt={`صورة ${i + 1} لـ${f.brand} ${f.model}`} />
                    <button type="button" aria-pressed={gone} aria-label={gone ? `رجّع الصورة ${i + 1}` : `شيل الصورة ${i + 1}`} onClick={() => setRemoved((r) => (gone ? r.filter((x) => x !== p) : [...r, p]))}>
                      <Icon name={gone ? 'arrowRight' : 'close'} size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          {removed.length > 0 && <span className="small" style={{ color: 'var(--red)' }}>{removed.length === 1 ? 'صورة وحدة رح تنشال' : `${removed.length} صور رح تنشال`} لما تحفظ.</span>}
          <FilePick label={isNew ? 'صور السيارة' : 'أضف صور'} hint="لحد 12 صورة" accept="image/*" multiple files={files.photos} onChange={(photos) => setFiles({ ...files, photos })} />
          <div className="form-grid">
            <FilePick label="رخصة المركبة" hint={isNew ? 'صورة أو PDF' : 'ارفع رخصة جديدة بس إذا تغيّرت'} accept="image/*,application/pdf" files={files.registration} onChange={(registration) => setFiles({ ...files, registration })} />
          </div>
        </section>

        <div className="form-actions">
          <button type="submit" className="btn" disabled={busy}>{busy ? 'عم نحفظ…' : isNew ? 'ابعت السيارة للمراجعة' : 'احفظ التغييرات'}</button>
          <Link className="btn secondary" to="/company/cars">رجوع لسياراتي</Link>
        </div>
      </div>
    </form>
  );
}
