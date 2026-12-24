import { useState } from 'react'
import type { FormEvent } from 'react'
import mark from '../../public/icon-512.png?url'
import { useAuth } from './AuthContext'
import { Alert, Icon, Spinner, inputStyle, panel, primary } from './ui'
import { normalizeNationalCode, toEn, validMobile } from './validators'

type Mode = 'login' | 'signup'

// same rules the server applies, so most mistakes are caught before a request is sent
function validate(mode: Mode, f: { fullName: string; username: string; phone: string; password: string; confirm: string }): string | null {
  if (mode === 'signup' && !f.fullName.trim()) return 'نام و نام خانوادگی را وارد کنید.'
  if (!f.username.trim()) return 'کد ملی را وارد کنید.'
  if (mode === 'signup' && !normalizeNationalCode(f.username)) return 'کد ملی نامعتبر است. آن را دوباره بررسی کنید.'
  if (mode === 'signup' && !validMobile(f.phone)) return 'شماره موبایل نامعتبر است (۱۱ رقم و شروع با ۰۹، مثل ۰۹۱۲۳۴۵۶۷۸۹).'
  if (!f.password) return 'رمز عبور را وارد کنید.'
  if (mode === 'signup' && f.password.length < 4) return 'رمز عبور باید حداقل ۴ نویسه باشد.'
  if (mode === 'signup' && f.password !== f.confirm) return 'تکرار رمز عبور با رمز عبور یکسان نیست.'
  return null
}

export default function LoginPage({ notice }: { notice?: string }) {
  const { login, signup } = useAuth()
  const [mode, setMode] = useState<Mode>('login')
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  function switchMode(next: Mode) {
    setMode(next); setError(''); setInfo(''); setPassword(''); setConfirm('')
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const problem = validate(mode, { fullName, username, phone, password, confirm })
    if (problem) { setError(problem); setInfo(''); return }
    setBusy(true); setError(''); setInfo('')
    try {
      if (mode === 'signup') {
        const code = normalizeNationalCode(username)         // the national code is the username
        await signup(code, toEn(phone), password, fullName)  // 201 User created ...
        try {
          await login(code, password)                       // ... then login, like the bank client does
        } catch {
          setMode('login'); setPassword(''); setConfirm('')
          setInfo('حساب ساخته شد. اکنون وارد شوید.')
          setBusy(false)
        }
        return
      }
      await login(username, password)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطای نامشخص')
      setBusy(false)
    }
  }

  const tab = (value: Mode, label: string) => (
    <button type="button" role="tab" id={`tab-${value}`} aria-selected={mode === value} aria-controls="auth-form" onClick={() => switchMode(value)}
      className={`min-h-11 flex-1 rounded-lg text-sm font-bold transition-colors ${mode === value ? 'bg-white text-brand shadow-sm' : 'text-muted hover:text-ink'}`}>{label}</button>
  )

  return (
    <div dir="rtl" lang="fa" className="auth-screen grid min-h-screen bg-canvas text-ink lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="auth-aside relative hidden overflow-hidden bg-linear-to-bl from-[#1e3f75] via-[#17376a] to-[#0f2547] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-3">
          <img src={mark} alt="" className="size-12 rounded-xl border border-[#6384aa] object-cover"/>
          <div><p className="text-lg font-extrabold">سامانه نظارت</p><p className="text-sm text-[#c5d4eb]">مدیریت گزارش‌های روزانه</p></div>
        </div>
        <div className="max-w-md">
          <span className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-[#dceaff]"><Icon name="shield" size={15}/>محیط امن مدیریت نظارت</span><h2 className="text-[38px] leading-[1.35] font-extrabold tracking-tight">گزارش روزانه پروژه‌ها،<br/>ساده، دقیق و یکپارچه</h2>
          <p className="mt-4 leading-relaxed text-[#d7e4f8]">ناظر مقیم گزارش را ثبت می‌کند، ناظر عالی بررسی و تأیید می‌کند و ادمین اصلی کاربران و قراردادها را مدیریت می‌کند.</p>
          <ul className="mt-8 space-y-3 text-sm font-semibold text-[#e2edff]">
            {['ثبت گزارش با کنترل خودکار داده‌ها', 'تأیید یا بازگشت برای اصلاح توسط ناظر عالی', 'دسترسی جداگانه برای ناظر مقیم، ناظر عالی و ادمین اصلی'].map(item =>
              <li key={item} className="flex items-center gap-3"><span className="grid size-7 place-items-center rounded-lg bg-white/10 text-[#9fc7ff]"><Icon name="check" size={17}/></span>{item}</li>)}
          </ul>
        </div>
        <p className="text-sm text-[#9db4d6]">برای ورود از نام کاربری و رمز عبور خود استفاده کنید.</p>
      </aside>

      <main className="auth-main relative flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="relative z-10 w-full max-w-[460px]">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <img src={mark} alt="" className="size-12 rounded-xl border border-line object-cover"/>
            <div><p className="text-lg font-extrabold">سامانه گزارش روزانه نظارت</p><p className="text-sm text-muted">ورود به حساب کاربری</p></div>
          </div>
          <section className={`auth-card ${panel} p-5 sm:p-8`}>
            <div className="mb-5 flex items-center gap-3"><span className="grid size-12 place-items-center rounded-2xl bg-[#eaf1ff] text-brand"><Icon name="shield" size={25}/></span><div><p className="text-xs font-bold text-brand">ROADDEP · سامانه نظارت</p><h1 className="mt-1 text-[26px] font-extrabold tracking-tight">{mode === 'login' ? 'خوش آمدید' : 'ساخت حساب کاربری'}</h1></div></div>
            <p className="mt-1 text-sm text-muted">{mode === 'login' ? 'نام کاربری و رمز عبور خود را وارد کنید.' : 'حساب تازه با نقش «ناظر مقیم» ساخته می‌شود؛ ثبت گزارش بعد از تعیین ناظر عالی و قرارداد توسط ادمین اصلی فعال می‌شود.'}</p>

            <div role="tablist" aria-label="ورود یا ثبت‌نام" className="mt-5 flex gap-1 rounded-xl bg-[#edf2fa] p-1.5">{tab('login', 'ورود')}{tab('signup', 'ثبت‌نام')}</div>

            <form id="auth-form" role="tabpanel" aria-labelledby={`tab-${mode}`} onSubmit={submit} noValidate className="mt-5 grid gap-4">
              {notice && !error && !info && <Alert tone="warning">{notice}</Alert>}
              {info && <Alert tone="success">{info}</Alert>}
              {error && <Alert tone="error">{error}</Alert>}

              {mode === 'signup' && <label className="grid gap-1.5 text-sm font-semibold">نام و نام خانوادگی
                <span className="relative"><span className="pointer-events-none absolute start-3 top-3 text-muted"><Icon name="user" size={18}/></span>
                  <input className={`${inputStyle} ps-10`} value={fullName} maxLength={80} autoComplete="name" placeholder="نام و نام خانوادگی" onChange={e => setFullName(e.target.value)}/></span>
              </label>}

              <label className="grid gap-1.5 text-sm font-semibold">کد ملی
                <span className="relative"><span className="pointer-events-none absolute left-3 top-3 text-muted"><Icon name="user" size={18}/></span>
                  <input dir="ltr" className={`${inputStyle} pl-10 text-left`} value={username} maxLength={32} inputMode={mode === 'signup' ? 'numeric' : undefined} autoCapitalize="none" autoCorrect="off" spellCheck={false}
                    autoComplete="username" placeholder="0123456789" onChange={e => setUsername(e.target.value)}/></span>
              </label>
              {mode === 'signup' && <p className="-mt-2 text-xs text-muted">کد ملی شما همان نام کاربری شما برای ورود است.</p>}

              {mode === 'signup' && <label className="grid gap-1.5 text-sm font-semibold">شماره موبایل
                <span className="relative"><span className="pointer-events-none absolute left-3 top-3 text-muted"><Icon name="user" size={18}/></span>
                  <input dir="ltr" className={`${inputStyle} pl-10 text-left`} value={phone} maxLength={11} inputMode="tel" autoComplete="tel" placeholder="09123456789" onChange={e => setPhone(e.target.value)}/></span>
              </label>}

              <label className="grid gap-1.5 text-sm font-semibold">رمز عبور
                <span className="relative"><span className="pointer-events-none absolute left-3 top-3 text-muted"><Icon name="lock" size={18}/></span>
                  <input dir="ltr" className={`${inputStyle} pl-10 pr-11 text-left`} type={show ? 'text' : 'password'} value={password} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    placeholder={mode === 'signup' ? 'حداقل ۴ نویسه' : '••••••••'} onChange={e => setPassword(e.target.value)}/>
                  <button type="button" aria-label={show ? 'پنهان کردن رمز' : 'نمایش رمز'} aria-pressed={show} onClick={() => setShow(!show)} className="absolute right-1 top-1 grid size-9 place-items-center rounded-lg text-muted hover:bg-[#eef3fb] hover:text-ink"><Icon name={show ? 'eyeOff' : 'eye'} size={18}/></button></span>
              </label>

              {mode === 'signup' && <label className="grid gap-1.5 text-sm font-semibold">تکرار رمز عبور
                <span className="relative"><span className="pointer-events-none absolute left-3 top-3 text-muted"><Icon name="lock" size={18}/></span>
                  <input dir="ltr" className={`${inputStyle} pl-10 text-left`} type={show ? 'text' : 'password'} value={confirm} autoComplete="new-password" onChange={e => setConfirm(e.target.value)}/></span>
              </label>}

              <button type="submit" disabled={busy} className={`${primary} auth-submit mt-1 w-full shadow-[0_8px_20px_#2259c433]`}>{busy ? <><Spinner/>لطفاً صبر کنید…</> : mode === 'login' ? 'ورود' : 'ساخت حساب و ورود'}</button>
            </form>
          </section>
          <p className="mt-4 text-center text-sm text-muted">{mode === 'login' ? 'حساب ندارید؟' : 'قبلاً ثبت‌نام کرده‌اید؟'} <button type="button" className="font-bold text-brand hover:underline" onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}>{mode === 'login' ? 'ثبت‌نام کنید' : 'وارد شوید'}</button></p>
        </div>
      </main>
    </div>
  )
}
