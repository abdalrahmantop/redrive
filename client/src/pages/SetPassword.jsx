import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { ErrorBox, Field, Icon } from '../components/ui.jsx';
import AuthShell from '../components/AuthShell.jsx';

// First password of an account made by the admin, from the one-time link in the welcome email.
export default function SetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [pw, setPw] = useState({ a: '', b: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');

  const save = async (e) => {
    e.preventDefault(); setError('');
    if (pw.a !== pw.b) return setError('كلمتين المرور مش متطابقات');
    setBusy(true);
    try { const r = await api('/auth/set-password', { method: 'POST', body: { token, password: pw.a } }); setDone(r.email || 'ok'); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <AuthShell labelledBy="setpw-title" title="أهلاً فيك على Redrive" text="الإدارة عملتلك حساب. عيّن كلمة المرور، وبعدها ارفع وثائقك عشان يتوثّق حسابك.">
      <div className="auth-head">
        <h1 id="setpw-title">{done ? 'انحفظت كلمة المرور' : 'عيّن كلمة المرور'}</h1>
        <p>{done ? 'صار فيك تسجّل دخولك.' : 'الرابط صالح لمرة وحدة. إذا انتهى، اطلب من الإدارة رابط جديد.'}</p>
      </div>
      <ErrorBox error={!token ? 'الرابط ناقص. افتح الرابط اللي وصلك على الإيميل.' : error} />
      {done ? (
        <div className="col" style={{ gap: 16, alignItems: 'flex-start' }}>
          <span className="done-mark"><Icon name="check" size={30} /></span>
          <Link className="btn lg block" to="/login">سجّل دخولك</Link>
        </div>
      ) : token && (
        <form className="col" style={{ gap: 16 }} onSubmit={save}>
          <div className="form-grid">
            <Field label="كلمة المرور" hint="8 أحرف على الأقل."><input className="input" type="password" autoComplete="new-password" minLength={8} required value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} /></Field>
            <Field label="أكّد كلمة المرور"><input className="input" type="password" autoComplete="new-password" required value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} /></Field>
          </div>
          <button type="submit" className="btn lg block" disabled={busy}>{busy ? 'عم نحفظ…' : 'احفظ كلمة المرور'}</button>
        </form>
      )}
      <div className="auth-alt"><p>عندك كلمة مرور؟ <Link to="/login">سجّل دخول</Link></p></div>
    </AuthShell>
  );
}
