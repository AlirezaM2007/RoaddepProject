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
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'approver' | 'supervisor' | 'unassigned'>('all')
  const [expanded, setExpanded] = useState<string[]>([])

  const load = useCallback(async () => {
    try { setPeople(await adminApi.people()); setError('') } catch (e) { setError(errorOf(e, 'دریافت فهرست ممکن نشد.')) }
  }, [])
  useEffect(() => { void load() }, [load])

  const finished = (message: string) => { setEditing(null); setNotice(message); void load() }
  const admins = (people ?? []).filter(p => p.role === 'approver')
  const supervisors = (people ?? []).filter(p => p.role === 'supervisor')
  const known = new Set(admins.map(a => a.username))
  const orphans = supervisors.filter(s => !s.admin || !known.has(s.admin))

  const card = (person: Person, subordinateCount = 0) => {
    const isAdmin = person.role === 'approver'
    const isExpanded = expanded.includes(person.username)
    const children = isAdmin ? supervisors.filter(s => s.admin === person.username) : []
    return (
      <li key={person.username} className={\`\${panel} overflow-hidden transition-shadow hover:shadow-md\`}>
        {editing === person.username
          ? <PersonForm initial={person} admins={admins} done={finished} cancel={() => setEditing(null)}/>
          : <div className="flex min-h-[76px] items-center gap-3 px-3 py-3 sm:px-4">
              {isAdmin
                ? <button type="button" aria-label={isExpanded ? 'بستن ناظران مقیم' : 'نمایش ناظران مقیم'} aria-expanded={isExpanded} className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-slate-50 text-lg font-bold text-muted transition hover:border-brand/40 hover:bg-brand/5 dark:border-slate-600 dark:bg-slate-800 dark:hover:bg-slate-700" onClick={() => setExpanded(old => old.includes(person.username) ? old.filter(x => x !== person.username) : [...old, person.username])}>{isExpanded ? '−' : '+'}</button>
                : <span className="size-9 shrink-0"/>}
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-base font-extrabold text-brand dark:bg-blue-400/15 dark:text-blue-200">{person.name.trim().charAt(0) || '?'}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-sm font-extrabold">{person.name}{person.me && <span className={\`\${muted} ms-2 text-xs font-normal\`}>(شما)</span>}</p>
                  <span className={\`rounded-full px-2.5 py-1 text-[10px] font-bold \${roleBadge[person.role]}\`}>{roleLabel[person.role]}</span>
                </div>
                <p className={\`mt-1 text-xs \${muted}\`}>{isAdmin ? \`\${subordinateCount.toLocaleString('fa-IR')} ناظر مقیم زیرمجموعه\` : person.contracts.length ? \`\${person.contracts.length.toLocaleString('fa-IR')} قرارداد تخصیص‌یافته\` : 'بدون قرارداد تخصیص‌یافته'}</p>
              </div>
              {person.can_edit && <button type="button" className={\`\${secondary} min-h-9 shrink-0 px-3 text-xs\`} onClick={() => { setNotice(''); setEditing(person.username) }}>ویرایش</button>}
            </div>}
        {!isAdmin && editing !== person.username && <div className="border-t border-line/70 bg-slate-50/60 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-900/20"><Details person={person} showPrivate={isHost}/></div>}
        {isAdmin && isExpanded && <div className="border-t border-line/70 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/30">
          {children.length ? <div className="grid gap-2 sm:grid-cols-2">{children.map(s => <div key={s.username} className="flex items-center gap-3 rounded-xl border border-line bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-800">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-200">{s.name.trim().charAt(0) || '?'}</span>
            <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold">{s.name}</p><p className={\`mt-1 truncate text-[11px] \${muted}\`}>{s.contracts.length ? \`\${s.contracts.length} قرارداد\` : 'بدون قرارداد'}</p></div>
            {s.can_edit && <button type="button" className={\`\${secondary} min-h-8 px-2 text-[11px]\`} onClick={() => { setNotice(''); setEditing(s.username) }}>ویرایش</button>}
          </div>)}</div> : <p className={\`py-3 text-center text-xs \${muted}\`}>هنوز ناظر مقیمی به این ناظر عالی اختصاص داده نشده است.</p>}
        </div>}
      </li>
    )
  }

  const normalizedQuery = query.trim().toLocaleLowerCase()
  const matches = (person: Person) => !normalizedQuery || [person.name, person.username, person.phone, ...person.contracts].some(value => value.toLocaleLowerCase().includes(normalizedQuery))
  const visibleAdmins = admins.filter(a => (filter === 'all' || filter === 'approver') && matches(a))
  const visibleSupervisors = supervisors.filter(s => (filter === 'all' || filter === 'supervisor' || (filter === 'unassigned' && s.contracts.length === 0)) && matches(s))
  const noContractCount = supervisors.filter(s => s.contracts.length === 0).length

  return (
    <div className="mx-auto max-w-[1180px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold">{isHost ? 'ناظران عالی و ناظران مقیم' : 'ناظران مقیم من'}</h1><p className={`mt-1 text-sm ${muted}`}>{isHost ? 'مدیریت ساختار نظارت و ارتباط ناظران عالی با ناظران مقیم.' : 'ناظران مقیمی که گزارش‌هایشان را شما بررسی می‌کنید.'}</p></div>
        {isHost && editing !== 'new' && <button type="button" className={primary} onClick={() => { setNotice(''); setEditing('new') }}><Icon name="plus" size={18}/>افزودن کاربر</button>}
      </div>
      {notice && <Alert tone="success">{notice}</Alert>}{error && <Alert tone="error">{error}</Alert>}
      {editing === 'new' && <section className={panel}><PersonForm admins={admins} done={finished} cancel={() => setEditing(null)}/></section>}
      {people === null && !error && <div className={`flex items-center justify-center gap-2 py-12 text-sm ${muted}`}><Spinner/>در حال بارگیری…</div>}
      {people !== null && isHost && <>
        <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
          {[
            {title:'ناظران عالی',value:admins.length,sub:'مدیران حوزه‌های نظارت'},
            {title:'ناظران مقیم',value:supervisors.length,sub:'افراد ثبت‌شده در سامانه'},
            {title:'بدون قرارداد',value:noContractCount,sub:'ناظر مقیم نیازمند تخصیص'},
            {title:'کل کاربران',value:people.length,sub:'مجموع کاربران نظارتی'}
          ].map(item => <div key={item.title} className={`${panel} p-3 sm:p-3.5`}><p className={`text-xs font-semibold ${muted}`}>{item.title}</p><p className="mt-1 text-2xl font-extrabold tabular-nums">{item.value.toLocaleString('fa-IR')}</p><p className={`mt-1 text-[11px] ${muted}`}>{item.sub}</p></div>)}
        </div>
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_230px]">
          <section className={`${panel} overflow-hidden`}>
            <div className="border-b border-line bg-slate-50/60 p-3.5 dark:border-slate-700 dark:bg-slate-900/20 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-extrabold">ساختار سلسله‌مراتب نظارت</h2><p className={`mt-1 text-xs ${muted}`}>ناظران عالی و ناظران مقیم زیرمجموعه را مدیریت کنید.</p></div><span className={`text-xs ${muted}`}>{people.length.toLocaleString('fa-IR')} کاربر</span></div>
              <input className={`${inputStyle} mt-3`} value={query} onChange={e => setQuery(e.target.value)} placeholder="جست‌وجوی نام، نام کاربری، شماره تلفن یا قرارداد…" aria-label="جست‌وجوی کاربران"/>
              <div className="mt-2 flex flex-wrap gap-2">
                {([{id:'all',label:'همه کاربران'},{id:'approver',label:'ناظران عالی'},{id:'supervisor',label:'ناظران مقیم'},{id:'unassigned',label:'بدون قرارداد'}] as const).map(item => <button key={item.id} type="button" onClick={() => setFilter(item.id)} className={`rounded-lg border px-3 py-2 text-xs font-bold transition ${filter === item.id ? 'border-brand bg-brand text-white' : 'border-line bg-transparent hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-700'}`}>{item.label}</button>)}
                <button type="button" className="ms-auto rounded-lg border border-line px-3 py-2 text-xs font-semibold dark:border-slate-600" onClick={() => setExpanded(admins.map(a => a.username))}>باز کردن همه</button>
                <button type="button" className="rounded-lg border border-line px-3 py-2 text-xs font-semibold dark:border-slate-600" onClick={() => setExpanded([])}>بستن همه</button>
              </div>
            </div>
            <ul className="space-y-2 p-3 sm:p-3.5">
              {visibleAdmins.map(a => card(a, supervisors.filter(s => s.admin === a.username).length))}
              {filter !== 'approver' && visibleSupervisors.filter(s => !s.admin || !known.has(s.admin)).map(s => card(s))}
              {visibleAdmins.length === 0 && visibleSupervisors.length === 0 && <li className={`py-8 text-center text-sm ${muted}`}>کاربری با این مشخصات پیدا نشد.</li>}
            </ul>
          </section>
          <aside className={`${panel} p-4`}><h3 className="font-extrabold">چیت‌شیت نظارت</h3><p className={`mt-1 text-xs ${muted}`}>خلاصه عملکرد و اطلاعات کاربر انتخاب‌شده</p><div className={`mt-3 border-t border-line pt-3 text-sm leading-7 ${muted} dark:border-slate-700`}>یک ناظر عالی را از درخت انتخاب کنید تا ناظران مقیم زیرمجموعه‌اش نمایش داده شوند. با جست‌وجو می‌توانید افراد یا قراردادها را سریع پیدا کنید.</div></aside>
        </div>
        {orphans.length > 0 && <Alert tone="warning">{orphans.length.toLocaleString('fa-IR')} ناظر مقیم بدون ناظر عالی هستند؛ برایشان ناظر عالی تعیین کنید.</Alert>}
      </>}
      {people !== null && !isHost && <ul className="space-y-3">{supervisors.length === 0 && <li className={`${panel} p-6 text-center text-sm ${muted}`}>ناظر مقیمی به شما اختصاص داده نشده است.</li>}{supervisors.map(s => card(s))}</ul>}
    </div>
  )
}
