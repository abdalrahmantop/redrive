import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Avatar, ErrorBox, Field, Icon, StatusBadge } from '../components/ui.jsx';
import { CITIES, ROLE, USER_STATUS, companyHours, fmtDate } from '../labels.js';
import { HoursEditor } from '../components/Hours.jsx';
import LocationField, { locationError } from '../components/LocationField.jsx';
import ChangeContact from '../components/ChangeContact.jsx';

export default function Profile() {
  const { user, setUser, setToast } = useAuth();
  const isCompany = user.role === 'company';
  const loc = user.company?.location || {};
  const [f, setF] = useState({
    name: user.name, city: user.city || '', description: user.company?.description || '', companyPhone: user.company?.phone || '',
    ...(isCompany && { hours: companyHours(user), address: user.company?.address || '', lat: loc.lat ?? '', lng: loc.lng ?? '' }),
  });
  const [pw, setPw] = useState({ current: '', next: '' });
  const [iban, setIban] = useState('');
  const [error, setError] = useState('');
  const [changing, setChanging] = useState(null); // 'email' | 'phone'

  const save = async (e) => {
    e.preventDefault(); setError('');
    if (isCompany && locationError(f)) { setError(locationError(f)); return; }
    try { const r = await api('/auth/me', { method: 'PATCH', body: f }); setUser(r.user); setToast('انحفظت التغييرات'); } catch (err) { setError(err.message); }
  };
  const uploadPhoto = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    const fd = new FormData();
    fd.append('photo', file);
    try { const r = await api('/auth/me/photo', { method: 'POST', form: fd }); setUser(r.user); setToast('تغيّرت الصورة'); } catch (err) { setError(err.message); }
  };
  const requestIban = async (e) => {
    e.preventDefault(); setError('');
    try {
      const r = await api('/auth/me', { method: 'PATCH', body: { iban } });
      setUser(r.user); setIban('');
      setToast(r.ibanRequested ? 'انبعت الطلب للإدارة' : 'هاد نفس الـ IBAN الحالي');
    } catch (err) { setError(err.message); }
  };
  const changePw = async (e) => {
    e.preventDefault(); setError('');
    try { await api('/auth/change-password', { method: 'POST', body: pw }); setPw({ current: '', next: '' }); setToast('تغيّرت كلمة المرور'); } catch (err) { setError(err.message); }
  };

  const head = (
    <div className="page-head">
      {!isCompany && <nav className="crumbs" aria-label="مسار الصفحة"><ol><li><Link to="/">الرئيسية</Link></li><li><span aria-current="page">حسابي</span></li></ol></nav>}
      <div className="profile-head">
        <label className="photo-edit">
          <Avatar user={user} className="xl" />
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadPhoto} aria-label="غيّر صورة الحساب" />
          <span className="text-link small">{user.profileImage ? 'غيّر الصورة' : 'أضف صورة'}</span>
        </label>
        <div className="page-head-copy">
          <span className="kicker">{isCompany ? 'إعدادات الشركة' : ROLE[user.role]}</span>
          <h1>{user.name}</h1>
          <div className="row" style={{ gap: 8 }}><StatusBadge map={USER_STATUS} value={user.status} /><span className="muted small ltr">{user.email}</span></div>
        </div>
      </div>
    </div>
  );

  const body = (
    <div className="narrow-col">
      {user.status === 'verified' ? (
        <div className="alert green row" style={{ gap: 8 }}><Icon name="shield" size={18} />حسابك موثّق. الجوال والإيميل متأكدين، والإدارة وافقت على الوثائق.</div>
      ) : (
        <div className="alert amber">
          {user.status === 'pending' ? 'وثائقك قيد المراجعة عند الإدارة.' : user.status === 'rejected' ? `انرفض التوثيق: ${user.rejectionReason}` : 'حسابك مش مكتمل.'}
          {user.status !== 'pending' && <> <Link to="/register?resume=1">كمّل التوثيق</Link></>}
        </div>
      )}
      <ErrorBox error={error} />
      {changing && <ChangeContact field={changing} onClose={() => setChanging(null)} />}
      <form className="panel" onSubmit={save} aria-labelledby="info-title">
        <h2 id="info-title" className="panel-title"><span className="ic-tile sm"><Icon name={isCompany ? 'building' : 'user'} size={16} /></span>{isCompany ? 'معلومات الشركة' : 'معلوماتك'}</h2>
        <Field label={isCompany ? 'اسم الشركة' : 'الاسم الكامل'}><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="form-grid">
          {[['email', 'البريد الإلكتروني'], ['phone', 'الجوال']].map(([k, label]) => (
            <Field key={k} label={label} hint="بنبعت كود على الجديد قبل ما يتغيّر.">
              <div className="row" style={{ gap: 8 }}>
                <input className="input ltr" style={{ flex: 1 }} value={user[k]} disabled aria-label={label} />
                <button type="button" className="btn secondary" onClick={() => setChanging(k)}>تغيير</button>
              </div>
            </Field>
          ))}
        </div>
        <Field label="المدينة"><select className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}><option value="">—</option>{Object.entries(CITIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        {isCompany && (
          <>
            <Field label="عنوان الفرع" hint="بيظهر للزبائن بصفحة الشركة وبتفاصيل الحجز."><input className="input" required autoComplete="street-address" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
            <LocationField
              label="موقع الفرع على الخريطة"
              hint="بيساعد الزبائن يلاقوا سياراتك بالبحث على الخريطة. اتركه فاضي إذا ما بدك تحدد موقع."
              value={{ lat: f.lat, lng: f.lng }}
              onChange={(v) => setF({ ...f, ...v })}
            />
            <Field label="هاتف الشركة"><input className="input ltr" inputMode="tel" value={f.companyPhone} onChange={(e) => setF({ ...f, companyPhone: e.target.value })} /></Field>
            <Field label="نبذة عن الشركة"><textarea className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            <div className="field">
              <span className="bold">ساعات دوام الفرع</span>
              <span className="hint">الزبون بيقدر يختار وقت الاستلام والتسليم بس ضمن هالساعات.</span>
              <HoursEditor value={f.hours} onChange={(hours) => setF({ ...f, hours })} />
            </div>
          </>
        )}
        <button type="submit" className="btn" style={{ alignSelf: 'flex-start' }}>احفظ التغييرات</button>
      </form>
      {isCompany && (
        <form className="panel" onSubmit={requestIban} aria-labelledby="iban-title">
          <h2 id="iban-title" className="panel-title"><span className="ic-tile sm"><Icon name="card" size={16} /></span>الحساب البنكي (IBAN)</h2>
          <div className="info-tile"><Icon name="card" /><div><span>الـ IBAN الحالي للتسويات</span><b className="ltr">{user.company?.iban || '—'}</b></div></div>
          {user.company?.ibanRequest?.value && (
            <div className="alert amber">طلب تغيير لـ <b className="ltr">{user.company.ibanRequest.value}</b> بانتظار موافقة الإدارة (من {fmtDate(user.company.ibanRequest.requestedAt)}).</div>
          )}
          <Field label="IBAN جديد" hint="التغيير بيحتاج موافقة الإدارة، والتسويات بتضل على الـ IBAN الحالي لحد ما ينعتمد.">
            <input className="input ltr" required autoComplete="off" placeholder="PS92 PALS 0000 0000 0400 1234 5670 2" value={iban} onChange={(e) => setIban(e.target.value)} />
          </Field>
          <button type="submit" className="btn secondary" style={{ alignSelf: 'flex-start' }}>اطلب التغيير</button>
        </form>
      )}
      <form className="panel" onSubmit={changePw} aria-labelledby="pw-title">
        <h2 id="pw-title" className="panel-title"><span className="ic-tile sm"><Icon name="lock" size={16} /></span>كلمة المرور</h2>
        <div className="form-grid">
          <Field label="الحالية"><input className="input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
          <Field label="الجديدة" hint="8 أحرف على الأقل."><input className="input" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
        </div>
        <button type="submit" className="btn secondary" style={{ alignSelf: 'flex-start' }}>غيّر كلمة المرور</button>
      </form>
    </div>
  );

  if (isCompany) return <div className="col" style={{ gap: 8 }}>{head}{body}</div>;
  return (
    <main>
      <div className="page-band"><div className="container">{head}</div></div>
      <div className="container page-body">{body}</div>
    </main>
  );
}
