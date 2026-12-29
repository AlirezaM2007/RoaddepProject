import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError } from '../auth/api'
import { useSessionUser } from '../auth/AuthContext'
import { Alert, Icon, Spinner } from '../auth/ui'
import { inputStyle, muted, panel, primary, secondary } from '../reports/styles'
import { adminApi } from './api'
import type { ContractInput, ContractRow, Person } from './api'

const toEn = (s: string) => s.replace(/[۰-۹]/g, c => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
const errorOf = (e: unknown, fallback: string) => e instanceof ApiError ? e.message : fallback

// the form for a new contract, or for editing one (host only)
function ContractForm({ initial, supervisors, admins, done, cancel }: { initial?: ContractRow; supervisors: Person[]; admins: Person[]; done: (message: string) => void; cancel: () => void }) {
  const editing = initial !== undefined
  const [f, setF] = useState<ContractInput>(initial
    ? { number: initial.number, title: initial.title, axes: initial.axes.join('\n'), contractor: initial.contractor, consultant: initial.consultant, hoza: initial.hoza, supervisor: initial.supervisor, total_asphalt_tons: String(initial.total_asphalt_tons ?? 0) }
    : { number: '', title: '', axes: '', contractor: '', consultant: '', hoza: '', supervisor: '', total_asphalt_tons: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (key: keyof ContractInput, value: string) => setF(old => ({ ...old, [key]: value }))
  const label = 'grid gap-1.5 text-sm font-semibold'
  const adminOf = (username: string) => admins.find(a => a.username === supervisors.find(s => s.username === username)?.admin)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    if (!f.number.trim()) { setError('شماره قرارداد را وارد کنید.'); return }
    if (!f.title.trim()) { setError('نوع یا عنوان قرارداد را وارد کنید.'); return }
    if (!f.axes.trim()) { setError('حداقل یک محور وارد کنید.'); return }
    const asphaltTons = Number(toEn(f.total_asphalt_tons).replace(/,/g, '').trim())
    if (!f.total_asphalt_tons.trim() || !Number.isFinite(asphaltTons) || asphaltTons <= 0) { setError('مقدار کل آسفالت قرارداد را به تن و بیشتر از صفر وارد کنید.'); return }
    setBusy(true); setError('')
    const body = { ...f, number: toEn(f.number).trim(), total_asphalt_tons: String(asphaltTons) }
    try {
      if (editing) await adminApi.updateContract(body); else await adminApi.createContract(body)
      done(editing ? 'قرارداد ذخیره شد.' : 'قرارداد ثبت شد.')
    } catch (err) { setError(errorOf(err, 'ذخیره نشد.')); setBusy(false) }
  }

  const chosenAdmin = f.supervisor ? adminOf(f.supervisor) : undefined
  return (
    <form onSubmit={submit} noValidate className="grid gap-4 p-4 sm:p-5" aria-label={editing ? 'ویرایش قرارداد' : 'افزودن قرارداد'}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>شماره قرارداد{editing && <span className={`text-xs font-normal ${muted}`}> (قابل تغییر نیست)</span>}
          <input dir="ltr" className={`${inputStyle} text-left`} value={f.number} disabled={editing} placeholder="31/29855" onChange={e => set('number', e.target.value)}/>
        </label>
        <label className={label}>نوع قرارداد
          <input className={inputStyle} value={f.title} maxLength={200} placeholder="مثلاً اجرای لکه‌گیری و روکش آسفالت" onChange={e => set('title', e.target.value)}/>
        </label>
      </div>
      <label className={label}>محور (هر محور در یک خط)
        <textarea rows={2} className={inputStyle} value={f.axes} placeholder="نیشابور - باغچه" onChange={e => set('axes', e.target.value)}/>
      </label>
      <label className={label}>مقدار کل آسفالت قرارداد (تن)
        <input dir="ltr" inputMode="decimal" type="number" min="0.01" step="0.01" className={inputStyle} value={f.total_asphalt_tons} placeholder="مثلاً 12500" onChange={e => set('total_asphalt_tons', e.target.value)}/>
        <span className={`text-xs font-normal ${muted}`}>مقدار کل آسفالت مصوب/پیش‌بینی‌شده برای این قرارداد</span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>پیمانکار<input className={inputStyle} value={f.contractor} maxLength={120} placeholder="مثلاً شرکت قدرت ایمان کویر" onChange={e => set('contractor', e.target.value)}/></label>
        <label className={label}>مشاور<input className={inputStyle} value={f.consultant} maxLength={120} onChange={e => set('consultant', e.target.value)}/></label>
        <label className={label}>ناظر مقیم این قرارداد
          <select className={inputStyle} value={f.supervisor} onChange={e => set('supervisor', e.target.value)}>
            <option value="">تعیین نشده</option>
            {supervisors.map(s => <option key={s.username} value={s.username}>{s.name}</option>)}
          </select>
        </label>
        <label className={label}>حوزه (اختیاری)<input className={inputStyle} value={f.hoza} maxLength={120} onChange={e => set('hoza', e.target.value)}/></label>
      </div>
      {f.supervisor && (chosenAdmin
        ? <p className={`text-sm ${muted}`}>ناظر عالی این قرارداد: <b>{chosenAdmin.name}</b></p>
        : <Alert tone="warning">این ناظر مقیم ناظر عالی ندارد و نمی‌تواند گزارش ثبت کند. در صفحه‌ی «ناظران» ناظر عالی او را تعیین کنید.</Alert>)}
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primary}>{busy ? <Spinner/> : editing ? 'ذخیره قرارداد' : 'ثبت قرارداد'}</button>
        <button type="button" className={secondary} onClick={cancel}>انصراف</button>
      </div>
    </form>
  )
}

export default function ContractsPage() {
  const me = useSessionUser()
  const isHost = me.role === 'host'
  const [contracts, setContracts] = useState<ContractRow[] | null>(null)
  const [people, setPeople] = useState<Person[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState<string | null>(null)   // a contract number, or 'new'
  const [armed, setArmed] = useState<string | null>(null)       // delete needs a second click

  const load = useCallback(async () => {
    try {
      setContracts(await adminApi.contracts())
      if (isHost) setPeople(await adminApi.people())
      setError('')
    } catch (e) { setError(errorOf(e, 'دریافت قراردادها ممکن نشد.')) }
  }, [isHost])
  useEffect(() => { void load() }, [load])

  const finished = (message: string) => { setEditing(null); setNotice(message); void load() }
  const supervisors = people.filter(p => p.role === 'supervisor')
  const admins = people.filter(p => p.role === 'approver')

  async function remove(number: string) {
    if (armed !== number) { setArmed(number); return }
    setArmed(null)
    try { await adminApi.deleteContract(number); setNotice('قرارداد حذف شد.'); await load() }
    catch (e) { setError(errorOf(e, 'حذف نشد.')) }
  }

  return (
    <div className="mx-auto max-w-[980px] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">{isHost ? 'قراردادها' : 'قراردادهای ناظران من'}</h1>
          <p className={`mt-1 text-sm ${muted}`}>{isHost ? 'هر قرارداد به یک ناظر مقیم وصل می‌شود و او فقط همین قراردادها را برای ثبت گزارش می‌بیند.' : 'قراردادهای ناظران مقیمی که زیر نظر شما هستند.'}</p>
        </div>
        {isHost && editing !== 'new' && <button type="button" className={primary} onClick={() => { setNotice(''); setEditing('new') }}><Icon name="plus" size={18}/>قرارداد جدید</button>}
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {editing === 'new' && <section className={panel}><ContractForm supervisors={supervisors} admins={admins} done={finished} cancel={() => setEditing(null)}/></section>}
      {contracts === null && !error && <div className={`flex items-center justify-center gap-2 py-12 text-sm ${muted}`}><Spinner/>در حال بارگیری…</div>}
      {contracts !== null && contracts.length === 0 && editing !== 'new' && <p className={`${panel} p-6 text-center text-sm ${muted}`}>{isHost ? 'هنوز قراردادی ثبت نشده است. با «قرارداد جدید» شروع کنید.' : 'قراردادی برای ناظران شما ثبت نشده است.'}</p>}

      <ul className="space-y-4">
        {(contracts ?? []).map(c => <li key={c.number} className={panel}>
          {editing === c.number
            ? <ContractForm initial={c} supervisors={supervisors} admins={admins} done={finished} cancel={() => setEditing(null)}/>
            : <div className="grid gap-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p dir="ltr" className="text-start text-sm font-bold text-brand dark:text-[#9fc7ff]">{c.number}</p>
                    <h2 className="mt-0.5 text-lg font-extrabold">{c.title}</h2>
                  </div>
                  {isHost && <div className="flex gap-2">
                    <button type="button" className={`${secondary} min-h-10`} onClick={() => { setNotice(''); setArmed(null); setEditing(c.number) }}>ویرایش</button>
                    <button type="button" className={`${secondary} min-h-10 ${armed === c.number ? 'border-[#e3a39e] bg-[#fdeceb] text-[#8f1f19]' : ''}`} onClick={() => void remove(c.number)}>{armed === c.number ? 'مطمئنید؟ حذف' : 'حذف'}</button>
                  </div>}
                </div>
                <dl className={`grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2 ${muted}`}>
                  <div><dt className="font-bold">محور</dt><dd>{c.axes.join('، ')}</dd></div>
                  <div><dt className="font-bold">مقدار کل آسفالت قرارداد</dt><dd className="font-bold text-brand dark:text-[#9fc7ff]">{new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 }).format(c.total_asphalt_tons)} تن</dd></div>
                  <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <dt className="font-bold">مصرف آسفالت قرارداد</dt>
                        <dd className="mt-1 text-xs">مصرف‌شده: {new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 }).format(c.consumed_asphalt_tons ?? 0)} از {new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 }).format(c.total_asphalt_tons)} تن</dd>
                      </div>
                      <strong className={c.over_limit ? 'text-red-600 dark:text-red-400' : 'text-brand dark:text-[#9fc7ff]'}>
                        {c.over_limit ? 'بیش از ۱۲۵٪' : `${new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 1 }).format(c.consumption_percent ?? 0)}٪`}
                      </strong>
                    </div>
                    <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" role="progressbar" aria-valuemin={0} aria-valuemax={125} aria-valuenow={Math.min(c.consumption_percent ?? 0, 125)} aria-label="درصد مصرف آسفالت قرارداد">
                      <div className={`h-full rounded-full transition-all duration-500 ${c.over_limit ? 'bg-red-500' : (c.consumption_percent ?? 0) >= 100 ? 'bg-amber-500' : 'bg-blue-600'}`} style={{ width: `${Math.min(Math.max(c.consumption_percent ?? 0, 0), 125) / 125 * 100}%` }}/>
                    </div>
                    {c.over_limit && <p role="alert" className="mt-2 text-sm font-bold text-red-600 dark:text-red-400">هشدار: مقدار آسفالت مصرفی این قرارداد بیش از ۱۲۵ درصد سهم تعیین‌شده است؛ لطفاً میزان مصرف را بررسی کنید.</p>}
                  </div>
                  <div><dt className="font-bold">پیمانکار</dt><dd>{c.contractor || '—'}</dd></div>
                  <div><dt className="font-bold">مشاور</dt><dd>{c.consultant || '—'}</dd></div>
                  <div><dt className="font-bold">ناظر مقیم</dt><dd>{c.supervisor_name || 'تعیین نشده'}</dd></div>
                  <div><dt className="font-bold">ناظر عالی</dt><dd>{c.admin_name || 'تعیین نشده'}</dd></div>
                  {c.hoza && <div><dt className="font-bold">حوزه</dt><dd>{c.hoza}</dd></div>}
                </dl>
              </div>}
        </li>)}
      </ul>
    </div>
  )
}
