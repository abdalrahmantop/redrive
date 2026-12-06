import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { PageTitle } from '../components/Layout.jsx';
import { Empty, ErrorBox, Field, Icon, Loading, PageHead, StatusBadge, useLoad } from '../components/ui.jsx';
import { REPORT_STATUS, REPORT_TYPE, fmtDateTime, reportTarget } from '../labels.js';

const EMPTY = { type: 'general', carId: '', userId: '', description: '' };

// Reports (SR-30): renters and companies report a general problem, a car listing or an account;
// the admin reviews it and answers. A link like ?type=car&car=<id> fills the form.
export default function Reports() {
  const { user, setToast } = useAuth();
  const isCompany = user.role === 'company';
  const [params] = useSearchParams();
  const [form, setForm] = useState(EMPTY);
  const [files, setFiles] = useState([]);
  const [target, setTarget] = useState(null); // the car or account from the link
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const options = useLoad(() => api('/reports/options'));
  const mine = useLoad(() => api('/reports/mine'));

  const carParam = params.get('car'); const userParam = params.get('user');
  useEffect(() => {
    if (!carParam && !userParam) return;
    api(`/reports/target?${carParam ? `car=${carParam}` : `user=${userParam}`}`).then((r) => {
      if (r.car) { setTarget(r.car); setForm((f) => ({ ...f, type: 'car', carId: r.car._id })); }
      if (r.account) { setTarget(r.account); setForm((f) => ({ ...f, type: 'account', userId: r.account._id })); }
    }).catch(() => {});
  }, [carParam, userParam]);

  const list = (kind) => {
    const base = options.data?.[kind] || [];
    const fromLink = target && ((kind === 'cars' && form.type === 'car') || (kind === 'accounts' && form.type === 'account')) ? [target] : [];
    return [...fromLink, ...base.filter((o) => !fromLink.some((t) => String(t._id) === String(o._id)))];
  };

  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (files.length > 4) return setError('4 صور كحد أقصى');
    setBusy(true);
    const fd = new FormData();
    fd.append('type', form.type); fd.append('description', form.description.trim());
    if (form.type === 'car') fd.append('carId', form.carId);
    if (form.type === 'account') fd.append('userId', form.userId);
    files.forEach((f) => fd.append('images', f));
    try {
      await api('/reports', { method: 'POST', form: fd });
      setToast('وصل بلاغك للإدارة، وبنعلمك لما يردّوا'); setForm(EMPTY); setFiles([]); setTarget(null); mine.reload();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const reports = mine.data?.reports || [];
  const body = (
    <div className="narrow-col col" style={{ gap: 24 }}>
      <form className="card col" style={{ gap: 14 }} onSubmit={submit} aria-labelledby="new-report">
        <h2 id="new-report" className="panel-title"><span className="ic-tile sm"><Icon name="alert" size={16} /></span>بلاغ جديد</h2>
        <ErrorBox error={error} />
        <Field label="نوع البلاغ">
          <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            {Object.entries(REPORT_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        {form.type === 'car' && (
          <Field label="السيارة" hint={list('cars').length ? undefined : 'بتقدر تبلّغ عن سيارة من صفحتها كمان.'}>
            <select className="input" required value={form.carId} onChange={(e) => setForm({ ...form, carId: e.target.value })}>
              <option value="">اختار السيارة</option>
              {list('cars').map((o) => <option key={o._id} value={o._id}>{o.label}</option>)}
            </select>
          </Field>
        )}
        {form.type === 'account' && (
          <Field label="الحساب" hint={list('accounts').length ? undefined : 'بتظهر هون الحسابات اللي تعاملت معها بحجوزاتك.'}>
            <select className="input" required value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })}>
              <option value="">اختار الحساب</option>
              {list('accounts').map((o) => <option key={o._id} value={o._id}>{o.label}</option>)}
            </select>
          </Field>
        )}
        <Field label="وصف المشكلة" hint={`${form.description.length}/2000`}>
          <textarea className="input" rows={5} required maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="احكيلنا شو صار، ومتى، وأي تفاصيل بتساعدنا." />
        </Field>
        <div className="field">
          <span className="bold">صور (اختياري)</span>
          <label className={`file-drop${files.length ? ' has' : ''}`}>
            <input type="file" accept="image/*" multiple aria-label="صور البلاغ" onChange={(e) => setFiles([...e.target.files].slice(0, 4))} />
            <span className={`ic-tile sm ${files.length ? '' : 'soft'}`}><Icon name={files.length ? 'check' : 'upload'} size={16} /></span>
            <span className="fd-text"><b>{files.length ? `${files.length} صور مختارة` : 'اختار صور'}</b><small>لحد 4 صور. بتشوفها الإدارة بس.</small></span>
          </label>
        </div>
        <button type="submit" className="btn" style={{ alignSelf: 'flex-start' }} disabled={busy}>{busy ? 'عم نبعت…' : 'ابعت البلاغ'}</button>
      </form>

      <section className="col" style={{ gap: 12 }} aria-labelledby="my-reports">
        <h2 id="my-reports" className="panel-title">بلاغاتي</h2>
        {mine.loading ? <Loading /> : reports.length === 0 ? (
          <Empty icon="inbox" title="ما بعتت بلاغات" text="أي بلاغ بتبعته بيطلع هون مع حالته ورد الإدارة." />
        ) : reports.map((r) => (
          <article key={r._id} className="card col" style={{ gap: 8 }}>
            <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
              <b>{REPORT_TYPE[r.type]}{reportTarget(r) && ` · ${reportTarget(r)}`}</b>
              <StatusBadge map={REPORT_STATUS} value={r.status} />
            </div>
            <span className="muted small">{fmtDateTime(r.createdAt)}</span>
            <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{r.description}</p>
            {r.images?.length > 0 && <div className="row" style={{ gap: 8 }}>{r.images.map((src, i) => <a key={src} href={src} target="_blank" rel="noreferrer">صورة {i + 1}</a>)}</div>}
            {r.response && <div className="alert green"><b>رد الإدارة:</b> {r.response}</div>}
          </article>
        ))}
      </section>
    </div>
  );

  const sub = 'بلّغ عن مشكلة عامة، أو إعلان سيارة، أو حساب. الإدارة بتراجع البلاغ وبتردّ عليك.';
  if (isCompany) return <><PageTitle kicker="الدعم" title="البلاغات" sub={sub} />{body}</>;
  return (
    <main>
      <div className="page-band"><div className="container"><PageHead crumbs={[['/', 'الرئيسية'], [null, 'البلاغات']]} kicker="حسابي" title="البلاغات" sub={sub} /></div></div>
      <div className="container page-body">{body}</div>
    </main>
  );
}
