import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError } from '../auth/api'
import { useSessionUser } from '../auth/AuthContext'
import { Alert, Icon, Spinner } from '../auth/ui'
import { inputStyle, muted, panel, primary, secondary } from '../reports/styles'
import { adminApi } from './api'
import type { ContractInput, ContractRow, Person, Consultant } from './api'

const toEn = (s: string) => s.replace(/[۰-۹]/g, c => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))).replace(/[٠-٩]/g, c => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
const errorOf = (e: unknown, fallback: string) => e instanceof ApiError ? e.message : fallback

// the form for a new contract, or for editing one (host only)
function ContractForm({ initial, supervisors, admins, consultants, done, cancel }: { initial?: ContractRow; supervisors: Person[]; admins: Person[]; consultants: Consultant[]; done: (message: string) => void; cancel: () => void }) {
  const editing = initial !== undefined
  const [f, setF] = useState<ContractInput>(initial
    ? { number: initial.number, date: initial.date ?? '', title: initial.title, axes: initial.axes.join('\n'), contractor: initial.contractor, consultant: initial.consultant, consultant_id: initial.consultant_id ?? '', hoza: initial.hoza, supervisor: initial.supervisor }
    : { number: '', date: '', title: '', axes: '', contractor: '', consultant: '', consultant_id: '', hoza: '', supervisor: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [consultantSearch, setConsultantSearch] = useState('')
  const [consultantOpen, setConsultantOpen] = useState(false)
  const set = (key: keyof ContractInput, value: string) => setF(old => ({ ...old, [key]: value }))
  const label = 'grid gap-1.5 text-sm font-semibold'
  const adminOf = (username: string) => admins.find(a => a.username === supervisors.find(s => s.username === username)?.admin)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    if (!f.number.trim()) { setError('شماره قرارداد را وارد کنید.'); return }
    if (!f.title.trim()) { setError('موضوع قرارداد را وارد کنید.'); return }
    if (!f.axes.trim()) { setError('حداقل یک محور وارد کنید.'); return }
    setBusy(true); setError('')
    const body = { ...f, number: toEn(f.number).trim() }
    try {
      if (editing) await adminApi.updateContract(body); else await adminApi.createContract(body)
      done(editing ? 'قرارداد ذخیره شد.' : 'قرارداد ثبت شد.')
    } catch (err) { setError(errorOf(err, 'ذخیره نشد.')); setBusy(false) }
  }

  const chosenAdmin = f.supervisor ? adminOf(f.supervisor) : undefined
  return (
    <form onSubmit={submit} noValidate className="grid gap-4 p-4 sm:p-5" aria-label={editing ? 'ویرایش قرارداد' : 'افزودن قرارداد'}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>پیمانکار
          <input className={inputStyle} value={f.contractor} maxLength={120} placeholder="مثلاً شرکت قدرت ایمان کویر" onChange={e => set('contractor', e.target.value)}/>
        </label>
        <label className={label}>شماره قرارداد{editing && <span className={`text-xs font-normal ${muted}`}> (قابل تغییر نیست)</span>}
          <input dir="ltr" className={`${inputStyle} text-left`} value={f.number} disabled={editing} placeholder="31/29855" onChange={e => set('number', e.target.value)}/>
        </label>
        <label className={label}>تاریخ قرارداد
          <input type="date" dir="ltr" className={`${inputStyle} text-left`} value={f.date} onChange={e => set('date', e.target.value)}/>
        </label>
        <label className={label}>موضوع قرارداد
          <input className={inputStyle} value={f.title} maxLength={200} placeholder="مثلاً اجرای لکه‌گیری و روکش آسفالت" onChange={e => set('title', e.target.value)}/>
        </label>
      </div>
      <label className={label}>محور (هر محور در یک خط)
        <textarea rows={2} className={inputStyle} value={f.axes} placeholder="نیشابور - باغچه" onChange={e => set('axes', e.target.value)}/>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="relative grid gap-1.5 text-sm font-semibold">
          <span>مشاور پروژه</span>
          <input className={inputStyle} value={consultantOpen ? consultantSearch : (consultants.find(c => c.id === f.consultant_id)?.name ?? f.consultant)} maxLength={150} placeholder="جست‌وجو و انتخاب مشاور ثبت‌شده..." onFocus={() => { setConsultantSearch(''); setConsultantOpen(true) }} onChange={e => { setConsultantSearch(e.target.value); setConsultantOpen(true) }}/>
          {consultantOpen && <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border border-line bg-white p-1 shadow-xl dark:border-[#38516a] dark:bg-[#172b46]">
            {consultants.filter(c => [c.name, c.manager, c.national_id, c.field].join(' ').toLocaleLowerCase('fa').includes(consultantSearch.trim().toLocaleLowerCase('fa'))).map(c => <button key={c.id} type="button" className="flex w-full flex-col rounded-lg px-3 py-2 text-start hover:bg-[#edf3fd] dark:hover:bg-[#203652]" onClick={() => { set('consultant_id', c.id); set('consultant', c.name); setConsultantOpen(false); setConsultantSearch('') }}><strong className="text-sm">{c.name}</strong><span className="text-xs text-muted dark:text-[#bac9df]">{[c.manager, c.national_id, c.field].filter(Boolean).join(' · ')}</span></button>)}
            {!consultants.length && <p className="p-3 text-xs text-muted dark:text-[#bac9df]">هنوز مشاوری ثبت نشده است. ابتدا در مرکز نظارت کاربران مشاور تعریف کنید.</p>}
            {consultants.length > 0 && !consultants.some(c => [c.name, c.manager, c.national_id, c.field].join(' ').toLocaleLowerCase('fa').includes(consultantSearch.trim().toLocaleLowerCase('fa'))) && <p className="p-3 text-xs text-muted dark:text-[#bac9df]">مشاوری با این مشخصات پیدا نشد.</p>}
          </div>}
          {f.consultant_id && <button type="button" className="self-start text-xs font-bold text-brand" onClick={() => { set('consultant_id', ''); set('consultant', ''); setConsultantSearch('') }}>حذف انتخاب مشاور</button>}
        </div>
        <label className={label}>ناظر مقیم این قرارداد
          <select className={inputStyle} value={f.supervisor} onChange={e => set('supervisor', e.target.value)}>
            <option value="">تعیین نشده</option>
            {supervisors.map(s => <option key={s.username} value={s.username}>{s.name}</option>)}
          </select>
        </label>
        <label className={label}>توضیحات (اختیاری)<textarea rows={3} className={inputStyle} value={f.hoza} maxLength={1000} placeholder="توضیحات تکمیلی قرارداد..." onChange={e => set('hoza', e.target.value)}/></label>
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
  const [consultants, setConsultants] = useState<Consultant[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState<string | null>(null)   // a contract number, or 'new'
  const [armed, setArmed] = useState<string | null>(null)       // delete needs a second click

  const load = useCallback(async () => {
    try {
      setContracts(await adminApi.contracts())
      if (isHost) {
        const [peopleResult, consultantResult] = await Promise.all([adminApi.people(), adminApi.consultants()])
        setPeople(peopleResult)
        setConsultants(consultantResult)
      }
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
      {editing === 'new' && <section className={panel}><ContractForm supervisors={supervisors} admins={admins} consultants={consultants} done={finished} cancel={() => setEditing(null)}/></section>}
      {contracts === null && !error && <div className={`flex items-center justify-center gap-2 py-12 text-sm ${muted}`}><Spinner/>در حال بارگیری…</div>}
      {contracts !== null && contracts.length === 0 && editing !== 'new' && <p className={`${panel} p-6 text-center text-sm ${muted}`}>{isHost ? 'هنوز قراردادی ثبت نشده است. با «قرارداد جدید» شروع کنید.' : 'قراردادی برای ناظران شما ثبت نشده است.'}</p>}

      <ul className="space-y-4">
        {(contracts ?? []).map(c => <li key={c.number} className={panel}>
          {editing === c.number
            ? <ContractForm initial={c} supervisors={supervisors} admins={admins} done={finished} cancel={() => setEditing(null)}/>
            : <div className="grid gap-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold">{c.contractor || 'پیمانکار: —'}</p>
                    <p dir="ltr" className="mt-1 text-start text-sm font-bold text-brand dark:text-[#9fc7ff]">{c.number}</p>
                    <p className={`mt-1 text-sm ${muted}`}>تاریخ قرارداد: {c.date || '—'}</p>
                    <h2 className="mt-1 text-lg font-extrabold">{c.title}</h2>
                  </div>
                  {isHost && <div className="flex gap-2">
                    <button type="button" className={`${secondary} min-h-10`} onClick={() => { setNotice(''); setArmed(null); setEditing(c.number) }}>ویرایش</button>
                    <button type="button" className={`${secondary} min-h-10 ${armed === c.number ? 'border-[#e3a39e] bg-[#fdeceb] text-[#8f1f19]' : ''}`} onClick={() => void remove(c.number)}>{armed === c.number ? 'مطمئنید؟ حذف' : 'حذف'}</button>
                  </div>}
                </div>
                <dl className={`grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2 ${muted}`}>
                  <div><dt className="font-bold">محور</dt><dd>{c.axes.join('، ')}</dd></div>
                  <div><dt className="font-bold">مشاور</dt><dd>{c.consultant || '—'}</dd></div>
                  <div><dt className="font-bold">ناظر مقیم</dt><dd>{c.supervisor_name || 'تعیین نشده'}</dd></div>
                  <div><dt className="font-bold">ناظر عالی</dt><dd>{c.admin_name || 'تعیین نشده'}</dd></div>
                  {c.hoza && <div className="sm:col-span-2"><dt className="font-bold">توضیحات</dt><dd className="whitespace-pre-wrap">{c.hoza}</dd></div>}
                </dl>
              </div>}
        </li>)}
      </ul>
    </div>
  )
}
