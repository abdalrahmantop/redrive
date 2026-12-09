import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorBox, Field, Icon, Modal } from './ui.jsx';
import { usePolicies } from './Policies.jsx';

const KIND = {
  email: { label: 'الإيميل', newLabel: 'الإيميل الجديد', type: 'email', mode: 'email', place: 'name@example.com', sent: 'بعتنالك كود على الإيميل الجديد' },
  phone: { label: 'رقم الجوال', newLabel: 'رقم الجوال الجديد', type: 'tel', mode: 'tel', place: '+9705XXXXXXXX', sent: 'بعتنالك كود برسالة SMS على الرقم الجديد' },
};

// Change of email or phone from the profile (SR-04.2, SR-04.5): the new address gets a code, and it replaces
// the old one only after the code is confirmed. No <form> here: the modal sits inside the profile form.
export default function ChangeContact({ field, onClose }) {
  const { setUser, setToast } = useAuth();
  const { otpMinutes = 5, resendCooldownSeconds = 60 } = usePolicies();
  const k = KIND[field];
  const [value, setValue] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const run = (fn) => async () => {
    setError(''); setBusy(true);
    try { await fn(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const send = run(async () => {
    const r = await api('/auth/change-contact', { method: 'POST', body: { field, value } });
    setSentTo(r.sentTo); setDevCode(r.devCode || ''); setCode(''); setCooldown(resendCooldownSeconds);
  });
  const confirm = run(async () => {
    const r = await api('/auth/change-contact/confirm', { method: 'POST', body: { field, code } });
    setUser(r.user); setToast(r.message); onClose();
  });
  const enter = (fn) => (e) => { if (e.key === 'Enter') { e.preventDefault(); fn(); } };

  return (
    <Modal title={`تغيير ${k.label}`} onClose={onClose}>
      <div className="col" style={{ gap: 14 }}>
        <ErrorBox error={error} />
        {!sentTo ? (
          <>
            <Field label={k.newLabel} hint={`بنبعت كود على ${field === 'email' ? 'الإيميل' : 'الرقم'} الجديد، و${k.label} ما بيتغيّر إلا بعد ما تدخل الكود.`}>
              <input className="input ltr" type={k.type} inputMode={k.mode} autoComplete={field === 'email' ? 'email' : 'tel'} placeholder={k.place} value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={enter(send)} autoFocus />
            </Field>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn" disabled={busy || !value.trim()} onClick={send}>ابعت الكود</button>
              <button type="button" className="btn ghost" onClick={onClose}>إلغاء</button>
            </div>
          </>
        ) : (
          <>
            <div className="alert green" role="status">{k.sent} <b className="ltr">{sentTo}</b>. الكود صالح {otpMinutes} دقايق ولمرة وحدة.</div>
            {devCode && <div className="dev-code"><Icon name="info" size={18} />وضع التجربة: الكود هو <b className="ltr">{devCode}</b></div>}
            <Field label="كود التحقق">
              <input className="input ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} onKeyDown={enter(confirm)} autoFocus />
            </Field>
            <div className="row wrap" style={{ gap: 8 }}>
              <button type="button" className="btn" disabled={busy || code.length !== 6} onClick={confirm}>تأكيد</button>
              <button type="button" className="btn ghost" disabled={busy || cooldown > 0} onClick={send}>{cooldown > 0 ? `إعادة الإرسال بعد ${cooldown} ث` : 'ابعت كود جديد'}</button>
              <button type="button" className="btn ghost" onClick={() => { setSentTo(''); setError(''); }}>غيّر {field === 'email' ? 'الإيميل' : 'الرقم'}</button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
