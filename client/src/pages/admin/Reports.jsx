import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { PageTitle } from '../../components/Layout.jsx';
import { Empty, ErrorBox, Field, Loading, Modal, StatusBadge, useLoad } from '../../components/ui.jsx';
import { REPORT_STATUS, REPORT_TYPE, ROLE, USER_STATUS, fmtDateTime } from '../../labels.js';

const TABS = [['pending', 'جديدة'], ['under_review', 'قيد المراجعة'], ['resolved', 'محلولة']];

// Reports (SR-30): start the review (the reporter is told), then resolve with a response the reporter receives.
export default function AdminReports() {
  const { setToast } = useAuth();
  const [tab, setTab] = useState('pending');
  const { data, loading, error, reload } = useLoad(() => api(`/admin/reports?status=${tab}`), [tab]);
  const [resolving, setResolving] = useState(null);
  const [response, setResponse] = useState('');
  const [err, setErr] = useState('');
  const list = data?.reports || [];
  const counts = data?.counts || {};

  const review = async (r) => {
    setErr('');
    try { await api(`/admin/reports/${r._id}/review`, { method: 'POST' }); setToast('صار البلاغ قيد المراجعة، ووصل إشعار لصاحبه'); reload(); } catch (e) { setErr(e.message); }
  };
  const resolve = async (e) => {
    e.preventDefault(); setErr('');
    try {
      await api(`/admin/reports/${resolving._id}/resolve`, { method: 'POST', body: { response } });
      setToast('انحلّ البلاغ، ووصل الرد لصاحبه'); setResolving(null); setResponse(''); reload();
    } catch (e2) { setErr(e2.message); }
  };

  return (
    <>
      <PageTitle kicker="الإدارة" title="البلاغات" sub="بلاغات المستأجرين والشركات. بلّش المراجعة، وبعدين اكتب الرد لما تنحل." />
      <div className="segmented inline" role="tablist" aria-label="حالة البلاغ" style={{ marginBottom: 16 }}>
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} aria-pressed={tab === k} onClick={() => setTab(k)}>
            {label}{counts[k] ? ` (${counts[k]})` : ''}
          </button>
        ))}
      </div>
      <ErrorBox error={error || (!resolving && err)} />
      {loading ? <Loading /> : list.length === 0 ? (
        <Empty icon="inbox" title={tab === 'resolved' ? 'لسا ما في بلاغات محلولة' : 'ما في بلاغات هون'} text="أي بلاغ جديد بيوصلك عليه إشعار." />
      ) : (
        <div className="col" style={{ gap: 12 }}>
          {list.map((r) => (
            <article key={r._id} className="card col" style={{ gap: 10 }}>
              <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                <b>{REPORT_TYPE[r.type] || r.type}</b>
                <StatusBadge map={REPORT_STATUS} value={r.status} />
              </div>
              <span className="muted small">
                من {r.reporter?.name || '—'} ({ROLE[r.reporter?.role] || ''}) · <span className="ltr">{r.reporter?.email}</span> · {fmtDateTime(r.createdAt)}
              </span>
              {r.car && <span>السيارة: <Link to={`/cars/${r.car._id}`} target="_blank">{r.car.brand} {r.car.model} {r.car.year}</Link></span>}
              {r.targetUser && (
                <span className="row" style={{ gap: 8 }}>الحساب: <b>{r.targetUser.name}</b> <span className="muted small ltr">{r.targetUser.email}</span> <StatusBadge map={USER_STATUS} value={r.targetUser.status} /></span>
              )}
              <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{r.description}</p>
              {r.images?.length > 0 && <div className="row" style={{ gap: 8 }}>{r.images.map((src, i) => <a key={src} href={src} target="_blank" rel="noreferrer">صورة {i + 1}</a>)}</div>}
              {r.response && <div className="alert green"><b>الرد{r.handledBy ? ` (${r.handledBy.name})` : ''}:</b> {r.response}{r.resolvedAt && <span className="muted small"> · {fmtDateTime(r.resolvedAt)}</span>}</div>}
              {r.status !== 'resolved' && (
                <div className="row" style={{ gap: 8 }}>
                  {r.status === 'pending' && <button type="button" className="btn secondary sm" onClick={() => review(r)}>بلّش المراجعة</button>}
                  <button type="button" className="btn sm" onClick={() => { setErr(''); setResponse(''); setResolving(r); }}>حلّ البلاغ وردّ</button>
                  {r.targetUser && <Link className="btn ghost sm" to={`/admin/users?q=${encodeURIComponent(r.targetUser.email)}`}>افتح الحساب</Link>}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      {resolving && (
        <Modal title="حلّ البلاغ" onClose={() => setResolving(null)}>
          <form className="col" style={{ gap: 14 }} onSubmit={resolve}>
            <ErrorBox error={err} />
            <Field label="الرد لصاحب البلاغ" hint="بيوصله إشعار وإيميل فيه هالرد.">
              <textarea className="input" rows={4} required maxLength={2000} value={response} onChange={(e) => setResponse(e.target.value)} />
            </Field>
            <div className="row">
              <button type="submit" className="btn">احفظ وابعت الرد</button>
              <button type="button" className="btn secondary" onClick={() => setResolving(null)}>تراجع</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
