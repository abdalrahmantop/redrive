import { useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { PageTitle } from '../../components/Layout.jsx';
import { Empty, ErrorBox, Field, Icon, Loading, Modal, useLoad } from '../../components/ui.jsx';
import { fmtDate, money } from '../../labels.js';

const MONTHS = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
const monthName = (p) => `${MONTHS[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`;

// Monthly payouts to companies (SR-25.6): transfer the amount to the company's IBAN, then confirm with the bank reference.
export default function AdminSettlements() {
  const { setToast } = useAuth();
  const [tab, setTab] = useState('pending');
  const { data, loading, error, reload } = useLoad(() => api(`/admin/settlements?status=${tab}`), [tab]);
  const [paying, setPaying] = useState(null);
  const [reference, setReference] = useState('');
  const [err, setErr] = useState('');
  const list = data?.settlements || [];

  const confirm = async () => {
    setErr('');
    try {
      await api(`/admin/settlements/${paying._id}/paid`, { method: 'POST', body: { reference } });
      setToast(`انسجّل تحويل ${paying.company.name}، ووصلهم إشعار`); setPaying(null); setReference(''); reload();
    } catch (e) { setErr(e.message); }
  };

  return (
    <>
      <PageTitle kicker="الإدارة" title="التسويات الشهرية" sub="أول كل شهر بتتجمع مستحقات كل شركة عن الشهر اللي قبله. حوّل المبلغ على الـ IBAN تبعها، وبعدين سجّل رقم مرجع التحويل." />
      <div className="segmented inline" role="tablist" aria-label="التسويات" style={{ marginBottom: 16 }}>
        <button type="button" role="tab" aria-selected={tab === 'pending'} aria-pressed={tab === 'pending'} onClick={() => setTab('pending')}>بانتظار التحويل</button>
        <button type="button" role="tab" aria-selected={tab === 'paid'} aria-pressed={tab === 'paid'} onClick={() => setTab('paid')}>المحوّلة</button>
      </div>
      <ErrorBox error={error} />
      {loading ? <Loading /> : list.length === 0 ? (
        <Empty icon="card" title={tab === 'pending' ? 'ما في تسويات بتستنى' : 'لسا ما في تسويات محوّلة'} text="التسويات بتنعمل تلقائياً أول كل شهر." />
      ) : (
        <div className="table-wrap">
          <table className="table stack">
            <thead><tr><th>الشركة</th><th>الفترة</th><th>الحجوزات</th><th>العمولة</th><th>المبلغ</th><th>IBAN</th><th>{tab === 'pending' ? '' : 'التحويل'}</th></tr></thead>
            <tbody>
              {list.map((s) => (
                <tr key={s._id}>
                  <td data-label="الشركة"><b>{s.company?.name}</b></td>
                  <td data-label="الفترة">{monthName(s.period)}</td>
                  <td data-label="الحجوزات">{s.count}</td>
                  <td data-label="العمولة">{money(s.commission)}</td>
                  <td data-label="المبلغ"><b>{money(s.amount)}</b></td>
                  <td data-label="IBAN" className="ltr small" style={{ wordBreak: 'break-all', whiteSpace: 'normal', minWidth: 140 }}>
                    {(tab === 'paid' ? s.iban : s.company?.company?.iban) || <span className="badge status red">ما في IBAN</span>}
                    {tab === 'pending' && s.company?.company?.ibanRequest?.value && <div><span className="badge status amber">في طلب تغيير IBAN</span></div>}
                  </td>
                  <td data-label={tab === 'pending' ? '' : 'التحويل'}>
                    {tab === 'pending'
                      ? <button type="button" className="btn sm" disabled={!s.company?.company?.iban} onClick={() => { setPaying(s); setReference(''); setErr(''); }}><Icon name="check" size={16} />تم التحويل</button>
                      : <span className="small">{fmtDate(s.paidAt)} · <span className="ltr">{s.reference}</span></span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {paying && (
        <Modal title={`تحويل ${paying.company.name} · ${monthName(paying.period)}`} onClose={() => setPaying(null)}>
          <p>حوّلت <b>{money(paying.amount)}</b> على <span className="ltr">{paying.company.company?.iban}</span>؟</p>
          <Field label="رقم مرجع التحويل من البنك"><input className="input ltr" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60} /></Field>
          <ErrorBox error={err} />
          <div className="row"><button type="button" className="btn" disabled={!reference.trim()} onClick={confirm}>سجّل التحويل</button><button type="button" className="btn secondary" onClick={() => setPaying(null)}>تراجع</button></div>
        </Modal>
      )}
    </>
  );
}
