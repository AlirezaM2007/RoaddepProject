import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError } from '../auth/api'
import { useSessionUser } from '../auth/AuthContext'
import { Alert, Icon, Spinner, roleBadge, roleLabel } from '../auth/ui'
import { inputStyle, muted, panel, primary, secondary } from '../reports/styles'
import { normalizeNationalCode, toEn, validPhone } from '../auth/validators'
import { adminApi } from './api'
import type { ContractRow, Person, PersonInput } from './api'
import { reportsApi } from '../reports/api'
import type { ApiReport } from '../reports/api'

const errorOf = (e: unknown, fallback: string) => e instanceof ApiError ? e.message : fallback

type FormState = { password: string; full_name: string; role: 'supervisor' | 'approver'; phone: string; national_code: string; note: string; admin: string; consultant_id: string }
const blank: FormState = { password: '', full_name: '', role: 'approver', phone: '', national_code: '', note: '', admin: '', consultant_id: '' }

// the form for a new person, or for editing one (host only)
function PersonForm({ initial, admins, done, cancel }: { initial?: Person; admins: Person[]; done: (message: string) => void; cancel: () => void }) {
  const editing = initial !== undefined
  const [f, setF] = useState<FormState>(initial
    ? { password: '', full_name: initial.name, role: initial.role === 'approver' ? 'approver' : 'supervisor', phone: initial.phone, national_code: initial.national_code ?? '', note: initial.note ?? '', admin: initial.admin ?? '', consultant_id: initial.consultant_id ?? '' }
    : blank)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [consultants, setConsultants] = useState<import('./api').Consultant[]>([])
  const [newConsultantName, setNewConsultantName] = useState('')
  useEffect(() => { void adminApi.consultants().then(setConsultants).catch(() => setConsultants([])) }, [])
  const set = (key: keyof FormState, value: string) => setF(old => ({ ...old, [key]: value }))
  const label = 'grid gap-1.5 text-sm font-semibold'
  const identity = editing && initial.username === initial.national_code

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
        if (initial.role === 'supervisor' && f.role !== 'supervisor') await adminApi.assignConsultant(initial.username, '')
        const response = await adminApi.updatePerson(initial.username, { ...body, ...(f.password ? { password: f.password } : {}) })
        const unassigned = response.data?.unassigned ?? 0
        if (f.role === 'supervisor') await adminApi.assignConsultant(initial.username, f.consultant_id)
        done(unassigned > 0 ? `ذخیره شد. ${unassigned} ناظر مقیم بدون ناظر عالی ماندند؛ برایشان ناظر عالی تعیین کنید.` : 'تغییرات ذخیره شد.')
      } else {
        await adminApi.createPerson({ ...body, password: f.password })
        if (f.role === 'supervisor') await adminApi.assignConsultant(toEn(f.national_code).trim(), f.consultant_id)
        done('کاربر ساخته شد.')
      }
    } catch (err) { setError(errorOf(err, 'ذخیره نشد.')); setBusy(false) }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 p-4 sm:p-5" aria-label={editing ? 'ویرایش کاربر' : 'افزودن کاربر'}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>نقش
          <select className={inputStyle} value={f.role} onChange={e => set('role', e.target.value as FormState['role'])}>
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
      {f.role === 'supervisor' && <section className="grid gap-3 rounded-xl border border-line bg-[#f8faff] p-3 dark:border-[#294058] dark:bg-[#172b46]">
        <div><h3 className="text-sm font-extrabold">مشاور پروژه</h3><p className="mt-1 text-xs text-muted dark:text-[#bac9df]">مشاور انتخاب‌شده به این ناظر مقیم متصل می‌شود و در تعیین قرارداد قابل استفاده است.</p></div>
        <label className={label}>انتخاب مشاور ثبت‌شده
          <select className={inputStyle} value={f.consultant_id} onChange={e => set('consultant_id', e.target.value)}>
            <option value="">بدون مشاور</option>
            {consultants.map(c => <option key={c.id} value={c.id}>{c.name}{c.manager ? ' — ' + c.manager : ''}</option>)}
          </select>
        </label>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]"><input className={inputStyle} value={newConsultantName} maxLength={150} placeholder="نام شرکت مشاور جدید" onChange={e => setNewConsultantName(e.target.value)}/>
          <button type="button" className={secondary} disabled={!newConsultantName.trim()} onClick={async () => {
            try {
              const created = await adminApi.createConsultant({ name: newConsultantName.trim(), national_id: '', manager: '', phone: '', field: '' })
              setConsultants(old => [...old.filter(item => item.id !== created.id), created])
              set('consultant_id', created.id)
              setNewConsultantName('')
            } catch (e) { setError(errorOf(e, 'ثبت مشاور انجام نشد.')) }
          }}>ثبت مشاور جدید</button>
        </div>
      </section>}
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

type TreePerson = Person & { children: TreePerson[]; reports: ApiReport[]; contractInfo: ContractRow[]; todayCount: number; monthCount: number; pendingCount: number; lastActivity: string }
type TreeFilter = 'all' | 'admins' | 'supervisors' | 'reported' | 'missing' | 'unassigned' | 'no-contract'
type TreeView = 'tree' | 'table'

const dateKeyInTehran = (value: Date) => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(value)
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}
const localDay = (value: string) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : dateKeyInTehran(date)
}
const todayKey = () => dateKeyInTehran(new Date())
const monthKey = () => todayKey().slice(0, 7)
const faNumber = (value: number) => value.toLocaleString('fa-IR')
const exportSupervisionCsv = (people: Array<{ name: string; username: string; admin_name?: string; consultant_name?: string; contracts: string[]; todayCount: number; contractInfo: ContractRow[] }>) => {
  const escapeCell = (value: string | number) => '"' + String(value ?? '').replace(/"/g, '""') + '"'
  const rows = [['نام ناظر مقیم', 'نام کاربری', 'ناظر عالی', 'مشاور', 'شماره قراردادها', 'تعداد گزارش امروز'], ...people.map(person => [person.name, person.username, person.admin_name ?? '', person.consultant_name ?? '', person.contractInfo.map(contract => contract.number).join('، ') || person.contracts.join('، '), String(person.todayCount)])]
  const csv = '\uFEFF' + rows.map(row => row.map(escapeCell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
  const link = document.createElement('a'); link.href = url; link.download = 'roaddep-supervision.csv'; link.click(); URL.revokeObjectURL(url)
}
const normalize = (value: string) => value.toLocaleLowerCase('fa').replace(/[\u200c\s]/g, '')

function Stat({ label, value, hint, active, onClick, tone = 'navy' }: { label: string; value: number; hint: string; active: boolean; onClick: () => void; tone?: 'navy' | 'amber' | 'blue' }) {
  const accent = tone === 'amber' ? 'border-r-amber-500' : tone === 'blue' ? 'border-r-blue-600' : 'border-r-[#193b66]'
  return <button type="button" aria-pressed={active} onClick={onClick} className={`group relative min-w-0 overflow-hidden rounded-xl border border-r-[3px] ${accent} bg-white p-4 text-start shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand dark:border-[#294058] dark:bg-[#14253d] ${active ? 'ring-2 ring-brand/30 bg-[#f7faff] dark:bg-[#1b3554]' : ''}`}>
    <p className={`text-xs font-semibold ${muted}`}>{label}</p>
    <p className="mt-2 text-3xl font-black tabular-nums tracking-tight">{faNumber(value)}</p>
    <p className={`mt-1.5 text-[11px] ${muted}`}>{hint}</p>
  </button>
}

function TreeNode({ node, level, expanded, onToggle, selected, onSelect, query }: {
  node: TreePerson; level: number; expanded: Set<string>; onToggle: (id: string) => void; selected: string | null; onSelect: (person: TreePerson) => void; query: string
}) {
  const open = expanded.has(node.username) || Boolean(query && node.children.length)
  const hasChildren = node.children.length > 0
  const reported = node.todayCount > 0
  const isOrphan = node.role === 'supervisor' && (!node.admin || !node.admin_name)
  return <li className="relative">
    <div className="flex items-stretch gap-2">
      {level > 0 && <span aria-hidden="true" className="absolute -right-4 top-6 h-px w-4 bg-[#cbd5e1] dark:bg-[#38516a]"/>}
      <button type="button" onClick={() => onSelect(node)} aria-pressed={selected === node.username}
        className={`group flex min-h-[88px] min-w-0 flex-1 items-center gap-3 rounded-2xl border px-4 py-3 text-start shadow-[0_3px_12px_rgba(20,50,90,0.035)] transition-all duration-200 ${selected === node.username ? 'border-[#6f9ee8] bg-gradient-to-l from-[#edf4ff] to-white shadow-[0_8px_22px_rgba(37,89,185,0.12)] ring-1 ring-[#8bb2ef]/40 dark:border-[#527db7] dark:from-[#1c3b60] dark:to-[#172b46]' : 'border-[#e1e9f3] bg-white hover:-translate-y-0.5 hover:border-[#a9bfdc] hover:shadow-[0_8px_20px_rgba(20,50,90,0.08)] dark:border-[#294058] dark:bg-[#14253d] dark:hover:bg-[#192e49]'}`}>
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#dceaff] to-[#f0f5ff] text-base font-black text-[#2459b9] shadow-inner dark:from-[#294d78] dark:to-[#203b60] dark:text-[#c7dcff]">{node.name.trim().charAt(0) || '?'}</span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2"><strong className="truncate text-sm">{node.name}</strong><span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${roleBadge[node.role]}`}>{roleLabel[node.role]}</span></span>
          <span className={`mt-1 block truncate text-xs ${muted}`}>{node.role === 'supervisor' ? (node.contractInfo.map(c => c.hoza || c.axes.join('، ')).filter(Boolean).slice(0, 2).join(' · ') || 'حوزه ثبت نشده') : `${node.children.length.toLocaleString('fa-IR')} ناظر مقیم زیرمجموعه`}</span>
          <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted dark:text-[#bac9df]">
            <span>{node.reports.length.toLocaleString('fa-IR')} گزارش</span>
            <span>{node.pendingCount.toLocaleString('fa-IR')} در انتظار</span>
            {node.lastActivity && <span>آخرین فعالیت: {node.lastActivity}</span>}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          {node.role === 'supervisor' && <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${isOrphan ? 'bg-[#fff3d8] text-[#805008] dark:bg-[#49391d] dark:text-[#ffd58a]' : reported ? 'bg-[#e4f7ef] text-[#11604e] dark:bg-[#173e38] dark:text-[#8be0c2]' : 'bg-[#fff3d8] text-[#805008] dark:bg-[#49391d] dark:text-[#ffd58a]'}`}>{isOrphan ? 'بدون ناظر عالی' : reported ? `گزارش امروز: ${node.todayCount}` : 'بدون گزارش امروز'}</span>}
          {node.role === 'supervisor' && <span className={`size-2 rounded-full ${isOrphan ? 'bg-slate-400' : reported ? 'bg-emerald-500' : 'bg-amber-500'}`}/>}
        </span>
      </button>
      {hasChildren && <button type="button" onClick={() => onToggle(node.username)} aria-label={open ? 'بستن زیرمجموعه‌ها' : 'باز کردن زیرمجموعه‌ها'} aria-expanded={open}
        className="grid size-10 shrink-0 self-center place-items-center rounded-lg border border-line bg-white text-muted hover:bg-[#edf3fd] dark:border-[#38516a] dark:bg-[#172b46] dark:text-[#d4e0f2]">
        <span className={`transition-transform ${open ? 'rotate-180' : ''}`}><Icon name="chevron" size={17}/></span>
      </button>}
    </div>
    {hasChildren && open && <ul className="relative me-5 mt-2 space-y-2 border-r border-[#cbd5e1] pe-5 dark:border-[#38516a]">{node.children.map(child =>
      <TreeNode key={child.username} node={child} level={level + 1} expanded={expanded} onToggle={onToggle} selected={selected} onSelect={onSelect} query={query}/>
    )}</ul>}
  </li>
}

function SupervisionTree({ admins, supervisors, reports, contracts, onEdit, onRefresh }: {
  admins: Person[]; supervisors: Person[]; reports: ApiReport[]; contracts: ContractRow[]; onEdit: (person: Person) => void; onRefresh: () => void
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<TreeFilter>('all')
  const [view, setView] = useState<TreeView>('tree')
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(admins.map(a => a.username)))
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [consultants, setConsultants] = useState<import('./api').Consultant[]>([])
  const [quickConsultantId, setQuickConsultantId] = useState('')
  const [quickContractNumber, setQuickContractNumber] = useState('')
  const [assigningConsultant, setAssigningConsultant] = useState(false)
  const [assignmentMessage, setAssignmentMessage] = useState('')
  useEffect(() => { void adminApi.consultants().then(setConsultants).catch(() => setConsultants([])) }, [])

  const nodes = useMemo(() => {
    const enriched = (person: Person, reportSet?: ApiReport[]): TreePerson => {
      const personReports = reportSet ?? reports.filter(r => r.supervisor === person.username || r.supervisor === person.name)
      const reportDates = personReports.map(r => r.created).filter(Boolean).sort()
      return {
        ...person, children: [], reports: personReports,
        contractInfo: contracts.filter(c => c.supervisor === person.username),
        todayCount: personReports.filter(r => localDay(r.created) === todayKey()).length,
        monthCount: personReports.filter(r => localDay(r.created).slice(0, 7) === monthKey()).length,
        pendingCount: personReports.filter(r => r.status === 'pending').length,
        lastActivity: reportDates.length ? new Date(reportDates[reportDates.length - 1]!).toLocaleString('fa-IR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '',
      }
    }
    const adminNodes = admins.map(a => { const children = supervisors.filter(s => s.admin === a.username); const usernames = new Set(children.flatMap(s => [s.username, s.name])); const adminReports = reports.filter(r => r.supervisor === a.username || r.supervisor === a.name || usernames.has(r.supervisor)); return { ...enriched(a, adminReports), children: children.map(person => enriched(person)) } })
    const orphans = supervisors.filter(s => !s.admin || !admins.some(a => a.username === s.admin)).map(person => enriched(person))
    return [...adminNodes, ...orphans]
  }, [admins, supervisors, reports, contracts])

  const filtered = useMemo(() => {
    const q = normalize(query.trim())
    const visit = (items: TreePerson[]): TreePerson[] => items.flatMap(node => {
      const children = visit(node.children)
      const searchable = normalize([node.name, node.username, node.admin_name, node.consultant_name, ...node.contracts, ...node.contractInfo.map(c => [c.hoza, c.number, c.title, c.consultant, c.contractor, ...c.axes].join(' '))].join(' '))
      const matchText = !q || searchable.includes(q)
      const isOrphan = node.role === 'supervisor' && (!node.admin || !admins.some(a => a.username === node.admin))
      const hasNoContract = node.role === 'supervisor' && node.contractInfo.length === 0 && node.contracts.length === 0
      const matchFilter = filter === 'all' || (filter === 'admins' && node.role === 'approver') || (filter === 'supervisors' && node.role === 'supervisor') || (filter === 'reported' && node.todayCount > 0) || (filter === 'missing' && node.role === 'supervisor' && node.todayCount === 0) || (filter === 'unassigned' && isOrphan) || (filter === 'no-contract' && hasNoContract)
      return (matchText && matchFilter) || children.length ? [{ ...node, children }] : []
    })
    return visit(nodes)
  }, [nodes, query, filter, admins])

  const allIds = useMemo(() => {
    const ids = new Set<string>()
    const walk = (items: TreePerson[]) => items.forEach(n => { if (n.children.length) { ids.add(n.username); walk(n.children) } })
    walk(nodes); return ids
  }, [nodes])
  const visibleUsers = [ ...admins, ...supervisors ]
  const selected = visibleUsers.find(p => p.username === selectedId)
  useEffect(() => { setQuickConsultantId(selected?.consultant_id ?? ''); setQuickContractNumber(''); setAssignmentMessage('') }, [selectedId, selected?.consultant_id])
  const selectedNode = nodes.flatMap(n => [n, ...n.children]).find(n => n.username === selectedId)
  const flatNodes = nodes.flatMap(n => [n, ...n.children])
  const noContract = supervisors.filter(s => !contracts.some(c => c.supervisor === s.username) && s.contracts.length === 0).length
  const orphansCount = supervisors.filter(s => !s.admin || !admins.some(a => a.username === s.admin)).length
  const totalReports = reports.length
  const todayReports = reports.filter(r => localDay(r.created) === todayKey()).length
  const noReport = supervisors.filter(s => !reports.some(r => (r.supervisor === s.username || r.supervisor === s.name) && localDay(r.created) === todayKey())).length

  const toggle = (id: string) => setExpanded(old => { const next = new Set(old); next.has(id) ? next.delete(id) : next.add(id); return next })
  const expandAll = () => setExpanded(new Set(allIds))
  const collapseAll = () => setExpanded(new Set())
  const setQuickFilter = (value: TreeFilter) => { setFilter(value); if (value !== 'all') setView('tree'); if (value === 'unassigned' || value === 'no-contract' || value === 'missing' || value === 'reported') expandAll() }

  return <section className="space-y-4">
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Stat label="ناظران عالی" value={admins.length} hint="مدیران حوزه‌های نظارت" active={filter === 'admins'} onClick={() => setQuickFilter('admins')}/>
      <Stat label="ناظران مقیم" value={supervisors.length} hint="تمام ناظران مقیم" active={filter === 'supervisors'} onClick={() => setQuickFilter('supervisors')}/>
      <Stat label="بدون تخصیص قرارداد" value={noContract} hint="نیازمند تعیین قرارداد" active={filter === 'no-contract'} onClick={() => setQuickFilter('no-contract')} tone="amber"/>
      <Stat label="بدون گزارش امروز" value={noReport} hint="ناظر مقیم نیازمند پیگیری" active={filter === 'missing'} onClick={() => setQuickFilter('missing')} tone="blue"/>
    </div>

    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 rounded-2xl border border-[#dce6f3] bg-white p-3 shadow-[0_10px_30px_rgba(25,55,100,0.06)] sm:p-5 dark:border-[#294058] dark:bg-[#14253d]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-extrabold">ساختار سلسله‌مراتب نظارت</h2><p className={`mt-1 text-xs ${muted}`}>پرونده هر کاربر با انتخاب کارت نمایش داده می‌شود.</p></div>
          <div className="flex flex-wrap items-center gap-2"><button type="button" className={secondary} onClick={() => exportSupervisionCsv(flatNodes.filter(n => n.role === 'supervisor'))}>خروجی CSV (قابل باز شدن در اکسل)</button><span className={`text-xs ${muted}`}>{faNumber(visibleUsers.length)} کاربر · {faNumber(totalReports)} گزارش</span><div className="inline-flex rounded-lg border border-line p-1 dark:border-[#38516a]"><button type="button" onClick={() => setView('tree')} className={`rounded-md px-3 py-1.5 text-xs font-bold ${view === 'tree' ? 'bg-brand text-white' : muted}`}>نمای درختی</button><button type="button" onClick={() => setView('table')} className={`rounded-md px-3 py-1.5 text-xs font-bold ${view === 'table' ? 'bg-brand text-white' : muted}`}>نمای جدولی</button></div></div>
        </div>
        <div className="mt-4 grid gap-2">
          <label className="relative block">
            <span className="absolute inset-y-0 right-3 flex items-center text-muted"><Icon name="search" size={17}/></span>
            <input className={`${inputStyle} pr-10`} value={query} onChange={e => setQuery(e.target.value)} placeholder="جست‌وجوی نام، نام کاربری، شهرستان یا محور..." aria-label="جست‌وجوی کاربران"/>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {([{ id: 'all', label: 'همه کاربران' }, { id: 'admins', label: 'ناظران عالی' }, { id: 'supervisors', label: 'ناظران مقیم' }, { id: 'reported', label: 'گزارش امروز' }, { id: 'missing', label: 'بدون گزارش امروز' }, { id: 'unassigned', label: 'بدون ناظر عالی' }, { id: 'no-contract', label: 'بدون قرارداد' }] as const).map(item =>
              <button key={item.id} type="button" onClick={() => setQuickFilter(item.id)} className={`min-h-9 rounded-lg border px-3 text-xs font-bold transition-colors ${filter === item.id ? 'border-brand bg-brand text-white' : 'border-line bg-white text-muted hover:bg-[#edf3fd] dark:border-[#38516a] dark:bg-[#172b46] dark:text-[#d4e0f2]'}`}>{item.label}</button>
            )}
            <span className="flex-1"/>
            <button type="button" className={secondary} onClick={expandAll}>باز کردن همه</button>
            <button type="button" className={secondary} onClick={collapseAll}>بستن همه</button>
          </div>
        </div>
        <div className="mt-4 rounded-xl border border-[#f1dfb8] bg-[#fffaf0] p-3 dark:border-[#594725] dark:bg-[#30291d]"><div className="flex items-center gap-2 text-sm font-extrabold text-[#805008]"><Icon name="clock" size={16}/>موارد نیازمند پیگیری</div><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#805008]"><span>{faNumber(noContract)} ناظر مقیم بدون قرارداد</span><span>{faNumber(orphansCount)} ناظر مقیم بدون ناظر عالی</span><span>{faNumber(noReport)} ناظر مقیم بدون گزارش امروز</span></div></div>
        <div className="mt-4 space-y-3">
          {filtered.length ? view === 'tree' ? <ul className="space-y-3">{filtered.map(node =>
            <TreeNode key={node.username} node={node} level={0} expanded={expanded} onToggle={toggle} selected={selectedId} onSelect={p => setSelectedId(p.username)} query={query.trim()}/>
          )}</ul> : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-right text-sm"><thead className="bg-[#f5f8fd] text-xs text-muted dark:bg-[#192e49]"><tr><th className="p-3">ناظر مقیم</th><th className="p-3">ناظر عالی</th><th className="p-3">مشاور</th><th className="p-3">قرارداد</th><th className="p-3">گزارش امروز</th><th className="p-3">عملیات</th></tr></thead><tbody>{flatNodes.filter(n => n.role === 'supervisor').filter(n => { const q = normalize(query.trim()); const ok = filter === 'all' || (filter === 'admins' && n.role === 'approver') || (filter === 'supervisors' && n.role === 'supervisor') || (filter === 'reported' && n.todayCount > 0) || (filter === 'missing' && n.todayCount === 0) || (filter === 'unassigned' && (!n.admin || !admins.some(a => a.username === n.admin))) || (filter === 'no-contract' && n.contractInfo.length === 0 && n.contracts.length === 0); return ok && (!q || normalize([n.name,n.username,n.admin_name,n.consultant_name,...n.contracts].join(' ')).includes(q)) }).map(n => <tr key={n.username} className={`border-t border-line dark:border-[#294058] ${selectedId === n.username ? 'bg-[#f1f6ff] dark:bg-[#1b3554]' : ''}`}><td className="p-3 font-bold">{n.name}</td><td className="p-3">{n.admin_name || admins.find(a => a.username === n.admin)?.name || 'تعیین نشده'}</td><td className="p-3">{n.consultant_name || 'ثبت نشده'}</td><td className="p-3">{faNumber(n.contractInfo.length || n.contracts.length)}</td><td className="p-3">{n.todayCount ? <span className="text-emerald-700">{faNumber(n.todayCount)} گزارش</span> : <span className="text-amber-700">بدون گزارش</span>}</td><td className="p-3"><button type="button" className={secondary} onClick={() => setSelectedId(n.username)}>پرونده</button></td></tr>)}</tbody></table></div> : <div className="rounded-xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted dark:border-[#38516a]">کاربری با این جست‌وجو یا فیلتر پیدا نشد.</div>}
        </div>
        <div className={`mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-line pt-3 text-[11px] ${muted} dark:border-[#294058]`}>
          <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-emerald-500"/>گزارش ثبت‌شده امروز</span>
          <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-amber-500"/>بدون گزارش امروز</span>
          <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-slate-400"/>بدون ناظر عالی</span>
        </div>
      </div>

      <aside className="min-w-0 overflow-hidden rounded-2xl border border-[#dce6f3] bg-white shadow-[0_10px_30px_rgba(25,55,100,0.06)] xl:sticky xl:top-24 dark:border-[#294058] dark:bg-[#14253d]">
        <div className="border-b border-[#e5edf7] bg-gradient-to-l from-[#edf4ff] to-white p-4 dark:border-[#294058] dark:from-[#1d3a5e] dark:to-[#14253d]"><h2 className="font-extrabold">پرونده نظارتی کاربر</h2><p className={`mt-1 text-xs ${muted}`}>مشخصات، مسئولیت‌ها و عملکرد گزارش‌دهی</p></div>
        {!selected || !selectedNode ? <div className={`p-5 text-sm leading-7 ${muted}`}>یک ناظر عالی یا ناظر مقیم را از درخت انتخاب کنید تا مشخصات، حوزه فعالیت و آمار گزارش‌های او اینجا نمایش داده شود.</div> : <div className="space-y-4 p-4">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#eaf1ff] text-lg font-extrabold text-[#2459b9] dark:bg-[#203b60] dark:text-[#b9d2ff]">{selected.name.trim().charAt(0) || '?'}</span>
            <div className="min-w-0 flex-1"><h3 className="truncate font-extrabold">{selected.name}</h3><span className={`mt-1 inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold ${roleBadge[selected.role]}`}>{roleLabel[selected.role]}</span></div>
          </div>
          <Details person={selected} showPrivate/>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-[#f5f8fd] p-3 dark:bg-[#192e49]"><p className={`text-[11px] ${muted}`}>گزارش این ماه</p><p className="mt-1 text-xl font-extrabold">{selectedNode.monthCount.toLocaleString('fa-IR')}</p></div>
            <div className="rounded-xl bg-[#f5f8fd] p-3 dark:bg-[#192e49]"><p className={`text-[11px] ${muted}`}>در انتظار بررسی</p><p className="mt-1 text-xl font-extrabold">{selectedNode.pendingCount.toLocaleString('fa-IR')}</p></div>
          </div>
          {selected.role === 'supervisor' && <div className="rounded-xl border border-line p-3 text-sm dark:border-[#38516a]">
            <p className={muted}>ناظر عالی بالادست</p><p className="mt-1 font-bold">{selected.admin_name || admins.find(a => a.username === selected.admin)?.name || 'تعیین نشده'}</p>
            <p className={`mt-3 ${muted}`}>مشاور پروژه</p><p className="mt-1 font-semibold">{selected.consultant_name || 'مشاوری تخصیص داده نشده'}</p>
            <div className="mt-3 grid gap-2"><label className={`text-xs font-bold ${muted}`}>تخصیص سریع مشاور</label><select className={inputStyle} value={quickConsultantId} onChange={e => setQuickConsultantId(e.target.value)}><option value="">بدون مشاور</option>{consultants.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select><button type="button" className={secondary} disabled={assigningConsultant || quickConsultantId === (selected.consultant_id ?? '')} onClick={async () => { setAssigningConsultant(true); setAssignmentMessage(''); try { await adminApi.assignConsultant(selected.username, quickConsultantId); setAssignmentMessage('تخصیص مشاور با موفقیت ذخیره شد.'); onRefresh() } catch (e) { setAssignmentMessage(errorOf(e, 'تخصیص مشاور انجام نشد.')) } finally { setAssigningConsultant(false) } }}>{assigningConsultant ? <Spinner/> : 'ثبت تخصیص مشاور'}</button>{assignmentMessage && <p role="status" className={`text-xs ${muted}`}>{assignmentMessage}</p>}</div>
            <div className="mt-4 grid gap-2 border-t border-line pt-3 dark:border-[#294058]"><label className={`text-xs font-bold ${muted}`}>تخصیص سریع قرارداد موجود</label><select className={inputStyle} value={quickContractNumber} onChange={e => setQuickContractNumber(e.target.value)}><option value="">انتخاب قرارداد برای تخصیص</option>{contracts.map(c => <option key={c.number} value={c.number}>{c.number} — {c.title || c.contractor || 'بدون عنوان'}{c.supervisor === selected.username ? ' (تخصیص‌یافته به همین ناظر)' : c.supervisor_name ? ` (فعلاً: ${c.supervisor_name})` : ''}</option>)}</select><button type="button" className={secondary} disabled={!quickContractNumber || assigningConsultant} onClick={async () => { const contract = contracts.find(c => c.number === quickContractNumber); if (!contract) return; setAssigningConsultant(true); setAssignmentMessage(''); try { await adminApi.updateContract({ number: contract.number, date: contract.date ?? '', title: contract.title, axes: contract.axes.join('، '), contractor: contract.contractor, consultant: contract.consultant, consultant_id: contract.consultant_id, hoza: contract.hoza, supervisor: selected.username, total_asphalt_tons: String(contract.total_asphalt_tons ?? 0) }); setAssignmentMessage('قرارداد با موفقیت به این ناظر مقیم تخصیص یافت.'); setQuickContractNumber(''); onRefresh() } catch (e) { setAssignmentMessage(errorOf(e, 'تخصیص قرارداد انجام نشد.')) } finally { setAssigningConsultant(false) } }}>{assigningConsultant ? <Spinner/> : 'ثبت تخصیص قرارداد'}</button></div>
            <p className={`mt-3 ${muted}`}>قراردادهای تخصیص‌یافته</p>{selectedNode.contractInfo.length ? <ul className="mt-1 space-y-2">{selectedNode.contractInfo.map(c => <li key={c.number} className="rounded-lg bg-[#f5f8fd] p-2 dark:bg-[#192e49]"><strong>{c.number}</strong><span className="ms-2 text-xs text-muted">{c.title || c.hoza || c.axes.join('، ')}</span></li>)}</ul> : <p className="mt-1 font-semibold text-amber-700">قراردادی تخصیص داده نشده است.</p>}
            <p className={`mt-3 ${muted}`}>حوزه / محور</p><p className="mt-1 font-semibold">{selectedNode.contractInfo.map(c => c.hoza || c.axes.join('، ')).filter(Boolean).join(' · ') || 'اطلاعات حوزه ثبت نشده'}</p>
          </div>}
          <div className="rounded-xl border border-line p-3 text-sm dark:border-[#38516a]"><p className="font-bold">آخرین گزارش‌ها</p>{selectedNode.reports.length ? <ul className="mt-2 space-y-2">{[...selectedNode.reports].sort((a,b) => new Date(b.created).getTime() - new Date(a.created).getTime()).slice(0,3).map((r,i) => <li key={`${r.created}-${i}`} className="flex items-center justify-between gap-2 border-b border-line pb-2 last:border-0 dark:border-[#294058]"><span className="min-w-0 truncate">{r.created ? new Date(r.created).toLocaleString('fa-IR',{timeZone:'Asia/Tehran',dateStyle:'short',timeStyle:'short'}) : 'بدون تاریخ'}</span><span className="shrink-0 text-xs text-muted">{r.status === 'pending' ? 'در انتظار بررسی' : r.status === 'approved' ? 'تأییدشده' : r.status === 'rejected' ? 'ردشده' : r.status}</span></li>)}</ul> : <p className={`mt-2 text-xs ${muted}`}>گزارشی برای نمایش وجود ندارد.</p>}</div>
          <div className="flex flex-wrap gap-2">
            {selected.can_edit && <button type="button" className={`${primary} flex-1`} onClick={() => onEdit(selected)}><Icon name="user" size={16}/>ویرایش مشخصات</button>}
            <button type="button" className={`${secondary} flex-1`} onClick={() => setSelectedId(null)}>بستن جزئیات</button>
          </div>
          <p className={`text-[11px] leading-6 ${muted}`}>وضعیت فعال یا غیرفعال حساب در API فعلی ذخیره نمی‌شود؛ بنابراین این نما فقط وضعیت واقعی گزارش‌دهی را نشان می‌دهد و وضعیت حساب را حدس نمی‌زند.</p>
        </div>}
      </aside>
    </div>
  </section>
}

export default function UsersPage() {
  const me = useSessionUser()
  const isHost = me.role === 'host'
  const [people, setPeople] = useState<Person[] | null>(null)
  const [reports, setReports] = useState<ApiReport[]>([])
  const [contracts, setContracts] = useState<ContractRow[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const peopleResult = await adminApi.people()
      setPeople(peopleResult)
      if (isHost) {
        const [reportResult, contractResult] = await Promise.all([reportsApi.list('all'), adminApi.contracts()])
        setReports(reportResult)
        setContracts(contractResult)
      }
      setError('')
    } catch (e) { setError(errorOf(e, 'دریافت اطلاعات ممکن نشد.')) }
  }, [isHost])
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
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="relative overflow-hidden rounded-2xl border border-[#d9e5f5] bg-gradient-to-l from-[#eaf2ff] via-white to-[#f7faff] px-5 py-5 shadow-[0_10px_28px_rgba(28,66,125,0.07)] dark:border-[#294058] dark:from-[#1c3b60] dark:via-[#172b46] dark:to-[#14253d] sm:px-6">
        <span className="pointer-events-none absolute -left-8 -top-12 size-40 rounded-full bg-[#b8d2ff]/35 blur-3xl dark:bg-[#4778b8]/20"/>
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight sm:text-[28px]">{isHost ? 'مرکز نظارت کاربران' : 'ناظران مقیم من'}</h1>
          <p className={`mt-1 text-sm ${muted}`}>{isHost ? 'نمای یکپارچه ساختار ناظران، حوزه‌های فعالیت و عملکرد گزارش‌دهی.' : 'ناظران مقیمی که گزارش‌هایشان را شما بررسی می‌کنید.'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isHost && <button type="button" className={secondary} onClick={() => void load()}><Icon name="refresh" size={17}/>به‌روزرسانی</button>}
          {isHost && editing !== 'new' && <button type="button" className={primary} onClick={() => { setNotice(''); setEditing('new') }}><Icon name="plus" size={18}/>افزودن کاربر</button>}
        </div>
      </div>
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {editing === 'new' && <section className={panel}><PersonForm admins={admins} done={finished} cancel={() => setEditing(null)}/></section>}
      {isHost && editing !== null && editing !== 'new' && (() => {
        const person = people?.find(p => p.username === editing)
        return person ? <section className={panel}>
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 dark:border-[#294058]">
            <h2 className="font-extrabold">ویرایش مشخصات کاربر: {person.name}</h2>
            <button type="button" className={secondary} onClick={() => setEditing(null)}>بستن</button>
          </div>
          <PersonForm key={person.username} initial={person} admins={admins} done={finished} cancel={() => setEditing(null)}/>
        </section> : null
      })()}
      {people === null && !error && <div className={`flex items-center justify-center gap-2 py-12 text-sm ${muted}`}><Spinner/>در حال بارگیری…</div>}

      {people !== null && isHost && <SupervisionTree admins={admins} supervisors={supervisors} reports={reports} contracts={contracts} onRefresh={() => void load()} onEdit={person => { setNotice(''); setEditing(person.username); window.scrollTo({ top: 0, behavior: 'smooth' }) }}/>}
      {people !== null && !isHost && <>
        <h2 className={`px-1 text-sm font-bold ${muted}`}>ناظران مقیم</h2>
        <ul className="space-y-3">
          {supervisors.length === 0 && <li className={`${panel} p-6 text-center text-sm ${muted}`}>ناظر مقیمی به شما اختصاص داده نشده است.</li>}
          {supervisors.map(s => card(s))}
        </ul>
      </>}
      {people !== null && isHost && editing === null && orphans.length > 0 && <p className="text-xs text-muted dark:text-[#bac9df]">{orphans.length.toLocaleString('fa-IR')} ناظر مقیم بدون ناظر عالی در شاخه مستقل نمایش داده شده‌اند.</p>}
    </div>
  )
}
