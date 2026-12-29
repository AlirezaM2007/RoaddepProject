import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError } from '../auth/api'
import { useSessionUser } from '../auth/AuthContext'
import { Alert, Icon, Spinner, roleBadge, roleLabel } from '../auth/ui'
import { inputStyle, muted, panel, primary, secondary } from '../reports/styles'
import { normalizeNationalCode, toEn, validPhone } from '../auth/validators'
import { adminApi } from './api'
import type { Person, PersonInput } from './api'

const errorOf = (e: unknown, fallback: string) => e instanceof ApiError ? e.message : fallback

type FormState = { password: string; full_name: string; role: 'supervisor' | 'approver'; phone: string; national_code: string; note: string; admin: string }
const blank: FormState = { password: '', full_name: '', role: 'approver', phone: '', national_code: '', note: '', admin: '' }

// the form for a new person, or for editing one (host only)
function PersonForm({ initial, admins, done, cancel }: { initial?: Person; admins: Person[]; done: (message: string) => void; cancel: () => void }) {
  const editing = initial !== undefined
  const [f, setF] = useState<FormState>(initial
    ? { password: '', full_name: initial.name, role: initial.role === 'approver' ? 'approver' : 'supervisor', phone: initial.phone, national_code: initial.national_code ?? '', note: initial.note ?? '', admin: initial.admin ?? '' }
    : blank)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (key: keyof FormState, value: string) => setF(old => ({ ...old, [key]: value }))
  const label = 'grid gap-1.5 text-sm font-semibold'
  const identity = editing && initial.username === initial.national_code   // the national code is his username: it cannot change

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    if (!f.full_name.trim()) { setError('نام و نام خانوادگی را وارد کنید.'); return }
    if (!editing && !normalizeNationalCode(f.national_code)) { setError('کد ملی نامعتبر است. کد ملی نام کاربری او می‌شود.'); return }
    if (f.phone.trim() && !validPhone(f.phone)) { setError('شماره تلفن نامعتبر است (۱۱ رقم، مثل ۰۹۱۲۳۴۵۶۷۸۹).'); return }
    if (!editing && f.password.length < 4) { setError('رمز عبور باید حداقل ۴ نویسه باشد.'); return }
    setBusy(true); setError('')
    const body: PersonInput = { full_name: f.full_name.trim(), role: f.role, phone: toEn(f.phone).trim(), national_code: toEn(f.national_code).trim(), note: f.note, admin: f.role === 'supervisor' ? f.admin : '' }
    try {
      if (editing) {
        const response = await adminApi.updatePerson(initial.username, { ...body, ...(f.password ? { password: f.password } : {}) })
        const unassigned = response.data?.unassigned ?? 0
        done(unassigned > 0 ? `ذخیره شد. ${unassigned} ناظر مقیم بدون ناظر عالی ماندند؛ برایشان ناظر عالی تعیین کنید.` : 'تغییرات ذخیره شد.')
      } else {
        await adminApi.createPerson({ ...body, password: f.password })
        done('کاربر ساخته شد.')
      }
    } catch (err) { setError(errorOf(err, 'ذخیره نشد.')); setBusy(false) }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 p-4 sm:p-5" aria-label={editing ? 'ویرایش کاربر' : 'افزودن کاربر'}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>نقش
          <select className={inputStyle} value={f.role} onChange={e => set('role', e.target.value)}>
            <option value="approver">ناظر عالی (بررسی و تأیید گزارش‌ها)</option>
            <option value="supervisor">ناظر مقیم (ثبت گزارش)</option>
          </select>
        </label>
        {f.role === 'supervisor' && <label className={label}>ناظر عالی این ناظر مقیم
          <select className={inputStyle} value={f.admin} onChange={e => set('admin', e.target.value)}>
            <option value="">تعیین نشده</option>
            {admins.map(a => <option key={a.username} value={a.username}>{a.name}</option>)}
          </select>
        </label>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>نام و نام خانوادگی<input className={inputStyle} value={f.full_name} maxLength={80} placeholder="نام و نام خانوادگی" onChange={e => set('full_name', e.target.value)}/></label>
        <label className={label}>کد ملی (نام کاربری){identity && <span className={`text-xs font-normal ${muted}`}> (قابل تغییر نیست)</span>}
          <input dir="ltr" inputMode="numeric" className={`${inputStyle} text-left`} value={f.national_code} disabled={identity} autoComplete="off" onChange={e => set('national_code', e.target.value)}/>
        </label>
        <label className={label}>شماره تلفن<input dir="ltr" inputMode="tel" className={`${inputStyle} text-left`} value={f.phone} placeholder="09123456789" onChange={e => set('phone', e.target.value)}/></label>
        <label className={label}>{editing ? 'رمز جدید (فقط برای تغییر)' : 'رمز عبور'}
          <input dir="ltr" type="password" autoComplete="new-password" className={`${inputStyle} text-left`} value={f.password} placeholder={editing ? 'خالی = بدون تغییر' : 'حداقل ۴ نویسه'} onChange={e => set('password', e.target.value)}/>
        </label>
        <label className={label}>توضیحات<input className={inputStyle} value={f.note} maxLength={500} onChange={e => set('note', e.target.value)}/></label>
      </div>
      {editing && initial.role !== f.role && <Alert tone="warning">{f.role === 'approver' ? 'با ناظر عالی‌شدن، ناظر مقیم نباید قراردادی داشته باشد.' : 'با برگشت به ناظر مقیم، ناظران مقیم زیر نظر او بدون ناظر عالی می‌مانند.'}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primary}>{busy ? <Spinner/> : editing ? 'ذخیره تغییرات' : 'ساخت کاربر'}</button>
        <button type="button" className={secondary} onClick={cancel}>انصراف</button>
      </div>
    </form>
  )
}

function Details({ person, showPrivate }: { person: Person; showPrivate: boolean }) {
  const row = (title: string, value: string | undefined) => value ? <div><dt className="font-bold">{title}</dt><dd dir="ltr" className="text-start">{value}</dd></div> : null
  return <dl className={`grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3 ${muted}`}>
    {showPrivate && (person.national_code === person.username ? row('کد ملی (نام کاربری)', person.national_code) : <>
      {row('نام کاربری', `@${person.username}`)}
      {row('کد ملی', person.national_code)}
    </>)}
    {row('شماره تلفن', person.phone)}
    {person.contracts.length > 0 && <div><dt className="font-bold">قراردادها</dt><dd dir="ltr" className="text-start">{person.contracts.join('، ')}</dd></div>}
    {showPrivate && person.note && <div className="col-span-2 sm:col-span-3"><dt className="font-bold">توضیحات</dt><dd className="whitespace-pre-wrap">{person.note}</dd></div>}
  </dl>
}

export default function UsersPage() {
  const me = useSessionUser()
  const isHost = me.role === 'host'
  const [people, setPeople] = useState<Person[] | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState<string | null>(null)   // a username, or 'new'

  const load = useCallback(async () => {
    try { setPeople(await adminApi.people()); setError('') } catch (e) { setError(errorOf(e, 'دریافت فهرست ممکن نشد.')) }
  }, [])
  useEffect(() => { void load() }, [load])

  const finished = (message: string) => { setEditing(null); setNotice(message); void load() }
  const admins = (people ?? []).filter(p => p.role === 'approver')
  const supervisors = (people ?? []).filter(p => p.role === 'supervisor')
  const known = new Set(admins.map(a => a.username))
  const orphans = supervisors.filter(s => !s.admin || !known.has(s.admin))

  const card = (person: Person, nested = false) => (
    <li key={person.username} className={`${nested ? 'rounded-xl border border-line bg-[#fafcff] dark:border-[#294058] dark:bg-[#172b46]' : panel}`}>
      {editing === person.username
        ? <PersonForm initial={person} admins={admins} done={finished} cancel={() => setEditing(null)}/>
        : <div className="grid gap-3 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand font-extrabold text-white">{person.name.trim().charAt(0) || '?'}</span>
              <div className="min-w-0 flex-1"><p className="truncate font-extrabold">{person.name}{person.me && <span className={`ms-2 text-xs font-semibold ${muted}`}>(شما)</span>}</p></div>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${roleBadge[person.role]}`}>{roleLabel[person.role]}</span>
              {person.can_edit && <button type="button" className={`${secondary} min-h-10`} onClick={() => { setNotice(''); setEditing(person.username) }}>ویرایش</button>}
            </div>
            <Details person={person} showPrivate={isHost}/>
          </div>}
    </li>)

  return (
    <div className="users-page mx-auto max-w-[980px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">{isHost ? 'ناظران عالی و ناظران مقیم' : 'ناظران مقیم من'}</h1>
          <p className={`mt-1 text-sm ${muted}`}>{isHost ? 'مشخصات هر ناظر عالی را وارد کنید و ناظران مقیم را زیر نظر او قرار دهید.' : 'ناظران مقیمی که گزارش‌هایشان را شما بررسی می‌کنید.'}</p>
        </div>
        {isHost && editing !== 'new' && <button type="button" className={primary} onClick={() => { setNotice(''); setEditing('new') }}><Icon name="plus" size={18}/>افزودن کاربر</button>}
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {editing === 'new' && <section className={panel}><PersonForm admins={admins} done={finished} cancel={() => setEditing(null)}/></section>}
      {people === null && !error && <div className={`flex items-center justify-center gap-2 py-12 text-sm ${muted}`}><Spinner/>در حال بارگیری…</div>}

      {people !== null && isHost && <>
        <h2 className={`px-1 text-sm font-bold ${muted}`}>ناظران عالی</h2>
        {admins.length === 0 && <p className={`${panel} p-6 text-center text-sm ${muted}`}>هنوز ناظر عالی ثبت نشده است. با «افزودن کاربر» شروع کنید.</p>}
        <ul className="space-y-4">
          {admins.map(admin => {
            const mine = supervisors.filter(s => s.admin === admin.username)
            return <li key={admin.username} className="space-y-3">
              <ul>{card(admin)}</ul>
              {editing !== admin.username && <ul className="space-y-2 pe-4 ps-4 sm:ps-12">
                {mine.length === 0 && <li className={`text-sm ${muted}`}>ناظر مقیمی زیر نظر او نیست.</li>}
                {mine.map(s => card(s, true))}
              </ul>}
            </li>
          })}
        </ul>
        {orphans.length > 0 && <>
          <h2 className={`px-1 text-sm font-bold ${muted}`}>ناظران مقیم بدون ناظر عالی</h2>
          <Alert tone="warning">این افراد تا تعیین ناظر عالی و قرارداد نمی‌توانند گزارش ثبت کنند.</Alert>
          <ul className="space-y-3">{orphans.map(s => card(s))}</ul>
        </>}
      </>}

      {people !== null && !isHost && <ul className="space-y-3">
        {supervisors.length === 0 && <li className={`${panel} p-6 text-center text-sm ${muted}`}>ناظر مقیمی به شما اختصاص داده نشده است.</li>}
        {supervisors.map(s => card(s))}
      </ul>}
    </div>
  )
}
