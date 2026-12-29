import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import mark from '../public/icon-512.png?url'
import { useSessionUser } from './auth/AuthContext'
import { ApiError, download } from './auth/api'
import { reportsApi } from './reports/api'
import type { ApiReport } from './reports/api'
import ReportDetails from './reports/ReportDetails'
import ContractsPage from './admin/ContractsPage'
import UsersPage from './admin/UsersPage'
import ReportForm from './reports/ReportForm'
import AsphaltAnalytics from './reports/AsphaltAnalytics'

const icons = {
  grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.4"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.4"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.4"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.4"/></>,
  download: <path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>,
  users: <><path d="M16.5 20v-1.5a4 4 0 0 0-4-4h-6a4 4 0 0 0-4 4V20"/><circle cx="9.5" cy="7.5" r="3.5"/><path d="M21.5 20v-1.5a4 4 0 0 0-3-3.9M15.5 4.1a3.5 3.5 0 0 1 0 6.8"/></>,
  contract: <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8m-8 4h4"/></>,
  file: <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8m-8 4h6"/></>,
  plusFile: <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6m-8 3v6m-3-3h6"/></>,
  chart: <path d="M4 4v15a1 1 0 0 0 1 1h15M8 15v-3m5 3V8m5 7V5"/>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 10h18m-13 5h2m4 0h2"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  check: <><circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  edit: <><path d="m13 6 5 5M5 14l-1 6 6-1 10-10a2 2 0 0 0 0-3l-2-2a2 2 0 0 0-3 0z"/></>,
  arrow: <path d="M20 12H4m6-6-6 6 6 6"/>,
  chevron: <path d="m6 9 6 6 6-6"/>,
  left: <path d="m15 6-6 6 6 6"/>,
  moon: <path d="M20.7 14.5A9 9 0 0 1 9.5 3.3a9 9 0 1 0 11.2 11.2Z"/>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19"/></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  search: <><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/></>,
  eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/></>,
  shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
} satisfies Record<string, ReactNode>

type IconName = keyof typeof icons
function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} className="shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{icons[name]}</svg>
}

const statuses = {
  approved: { label: 'تأیید شده', color: '#14896f', badge: 'bg-[#e4f7ef] text-[#11604e]', dot: 'bg-[#14896f]' },
  review: { label: 'در انتظار بررسی', color: '#e8a628', badge: 'bg-[#fff3d8] text-[#805008]', dot: 'bg-[#d89416]' },
  rejected: { label: 'نیازمند اصلاح', color: '#d6584f', badge: 'bg-[#fdeceb] text-[#8f1f19]', dot: 'bg-[#d6584f]' },
}
type Status = keyof typeof statuses
type Report = { id: number; title: string; unit: string; date: string; status: Status; api: ApiReport }
type View = 'overview' | 'reports' | 'analysis' | 'new' | 'users' | 'contracts'
const statusKeys = Object.keys(statuses) as Status[]
type NavItem = { title: string; icon: IconName; view: View }
// what each kind of user sees in the side menu
function navFor(role: string): NavItem[] {
  if (role === 'host') return [
    { title: 'نمای کلی', icon: 'grid', view: 'overview' },
    { title: 'همه گزارش‌ها', icon: 'file', view: 'reports' },
    { title: 'ناظران عالی و مقیم', icon: 'users', view: 'users' },
    { title: 'قراردادها', icon: 'contract', view: 'contracts' },
    { title: 'آمار و تحلیل', icon: 'chart', view: 'analysis' },
  ]
  if (role === 'approver') return [
    { title: 'نمای کلی', icon: 'grid', view: 'overview' },
    { title: 'گزارش‌های ناظران مقیم', icon: 'file', view: 'reports' },
    { title: 'ناظران مقیم من', icon: 'users', view: 'users' },
    { title: 'قراردادهای من', icon: 'contract', view: 'contracts' },
    { title: 'آمار و تحلیل', icon: 'chart', view: 'analysis' },
  ]
  return [
    { title: 'نمای کلی', icon: 'grid', view: 'overview' },
    { title: 'گزارش‌های من', icon: 'file', view: 'reports' },
    { title: 'ثبت گزارش جدید', icon: 'plusFile', view: 'new' },
    { title: 'آمار و تحلیل', icon: 'chart', view: 'analysis' },
  ]
}
const nf = new Intl.NumberFormat('fa-IR')
const dateFormat = new Intl.DateTimeFormat('fa-IR', { day: 'numeric', month: 'long', year: 'numeric' })
const weekday = new Intl.DateTimeFormat('fa-IR', { weekday: 'long' })
const shortWeekday = new Intl.DateTimeFormat('fa-IR', { weekday: 'short' })
function daysAgo(n: number) { const date = new Date(); date.setDate(date.getDate() - n); return date }
function dateKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` }
function showDate(date: string) { return dateFormat.format(new Date(`${date}T12:00:00`)) }
// every page has its own address (#/new, #/reports ...), so browser back works and a page can be opened in a new browser tab
function viewFromHash(allowed: View[]): View {
  const name = window.location.hash.replace(/^#\/?/, '')
  return allowed.find(view => view === name) ?? 'overview'
}
const rowStatus: Record<string, Status | undefined> = { pending: 'review', approved: 'approved', rejected: 'rejected' }
// one report from the server -> one row of the dashboard (cancelled / replaced reports are not shown)
function toRow(report: ApiReport): Report | null {
  const status = rowStatus[report.status]
  if (!status) return null
  return { id: report.id, title: `قرارداد ${report.contract} · ${report.date}`, unit: report.supervisor, date: report.created.slice(0, 10) || dateKey(new Date()), status, api: report }
}

const panel = 'rounded-2xl border border-line bg-white shadow-[0_2px_5px_#142b4b06] dark:border-[#294058] dark:bg-[#14253d]'
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-bold text-white transition-colors hover:bg-[#17479e]'
const secondary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-3 text-sm font-semibold text-ink transition-colors hover:bg-[#edf3fd] dark:border-[#38516a] dark:bg-[#172b46] dark:text-[#eaf1ff] dark:hover:bg-[#243b57]'
const inputStyle = 'min-h-11 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm dark:border-[#38516a] dark:bg-[#172b46]'

function HeroArt() {
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 hidden h-full w-[390px] sm:block" viewBox="0 0 390 184" fill="none">
      <defs>
        <pattern id="hero-grid" width="23" height="23" patternUnits="userSpaceOnUse"><path d="M23 0H0v23" stroke="#a4c6ff" strokeOpacity=".16"/></pattern>
        <radialGradient id="grid-fade"><stop stopColor="white"/><stop offset="1" stopColor="white" stopOpacity="0"/></radialGradient>
        <mask id="hero-mask"><ellipse cx="155" cy="91" rx="210" ry="143" fill="url(#grid-fade)"/></mask>
        <linearGradient id="hero-sheet" x1="89" y1="43" x2="225" y2="154" gradientUnits="userSpaceOnUse"><stop stopColor="#83adf7" stopOpacity=".57"/><stop offset="1" stopColor="#456eb7" stopOpacity=".29"/></linearGradient>
      </defs>
      <path d="M0 0h390v184H0z" fill="url(#hero-grid)" mask="url(#hero-mask)"/>
      <g stroke="#a9c8ff" strokeOpacity=".2"><circle cx="153" cy="96" r="69"/><circle cx="153" cy="96" r="97"/><circle cx="153" cy="96" r="125"/><path d="M14 132h52l18-18h27m106-55h44l18-18h42"/></g>
      <g fill="#a9c8ff"><circle cx="14" cy="132" r="2.5"/><circle cx="320" cy="41" r="2.5"/><circle cx="248" cy="118" r="3"/><circle cx="66" cy="55" r="2.5"/></g>
      <g transform="rotate(-10 156 91)">
        <rect x="103" y="34" width="106" height="122" rx="14" fill="#132f66" fillOpacity=".76" stroke="#6897ec" transform="translate(10 6)"/>
        <path d="M115 29h63l29 28v79c0 7-5 12-12 12h-80c-7 0-12-5-12-12V41c0-7 5-12 12-12Z" fill="url(#hero-sheet)" stroke="#a9caff" strokeWidth="1.4"/>
        <path d="M178 29v20c0 5 4 8 8 8h21" stroke="#a9caff" strokeWidth="1.4"/>
        <path d="M123 70h48m-48 13h61m-61 13h52m-52 13h31" stroke="#b6d1ff" strokeWidth="3" strokeLinecap="round" opacity=".85"/>
      </g>
      <circle cx="204" cy="124" r="24" fill="#3170cd" stroke="#9dc4ff" strokeWidth="1.4"/><path d="m193 124 7 7 13-14" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M82 111v10m-5-5h10m151-86v12m-6-6h12m-6 110v8m-4-4h8" stroke="#a9caff" strokeLinecap="round"/>
    </svg>
  )
}

function BrandMark() {
  const [failed, setFailed] = useState(false)
  return <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-[#6384aa] bg-[#1f4e78] text-white">{failed ? <Icon name="file" size={26}/> : <img src={mark} alt="" className="size-full object-cover" onError={() => setFailed(true)}/>}</span>
}

function AnimatedValue({ value }: { value: number }) {
  const [shown, setShown] = useState(0)
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) { setShown(value); return }
    let frame = 0
    const started = performance.now()
    const duration = 720
    const animate = (now: number) => {
      const progress = Math.min(1, (now - started) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setShown(Math.round(value * eased))
      if (progress < 1) frame = requestAnimationFrame(animate)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <>{nf.format(shown)}</>
}

function Metric({ label, value, icon, tone, detail, trend, index }: { label: string; value: number; icon: IconName; tone: string; detail: string; trend: number[]; index: number }) {
  const max = Math.max(1, ...trend)
  const points = trend.map((v, i) => `${i * 100 / Math.max(1, trend.length - 1)},${28 - v / max * 23}`).join(' ')
  return <article className={`${panel} analytics-metric group flex items-start justify-between gap-2 p-4 xl:p-5`} style={{ animationDelay: `${index * 75}ms` }}>
    <div className="relative z-[1] min-w-0">
      <h3 className="text-sm font-semibold text-muted dark:text-[#bac9df]">{label}</h3>
      <p className="mt-1 text-[32px] leading-[1.15] font-extrabold tabular-nums"><AnimatedValue value={value}/></p>
      <p className="mt-2 text-sm text-muted dark:text-[#bac9df]">{detail}</p>
    </div>
    <div className="relative z-[1] flex shrink-0 flex-col items-end gap-3">
      <span className={`grid size-11 place-items-center rounded-xl transition-transform duration-300 group-hover:scale-110 ${tone}`}><Icon name={icon} size={22}/></span>
      <svg aria-hidden="true" viewBox="0 0 100 32" className="h-7 w-[76px] overflow-visible opacity-65">
        <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-brand analytics-sparkline"/>
      </svg>
    </div>
  </article>
}

function Trend({ reports, range, onRange }: { reports: Report[]; range: number; onRange: (n: number) => void }) {
  const days = Array.from({ length: range }, (_, i) => daysAgo(range - 1 - i))
  const values = days.map(day => reports.filter(report => report.date === dateKey(day)).length)
  const step = Math.max(1, Math.ceil(Math.max(...values, 4) / 4))
  const yAt = (value: number) => 154 - 134 * value / (step * 4)
  const points = values.map((v, i) => [18 + 544 * i / (range - 1), yAt(v)])
  const line = points.map(([x, y], i) => {
    if (!i) return `M${x} ${y}`
    const [px, py] = points[i - 1]!
    return `C${(px! + x!) / 2} ${py},${(px! + x!) / 2} ${y},${x} ${y}`
  }).join(' ')
  return <section className={`${panel} analytics-panel min-w-0 p-4 sm:p-5`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="text-lg font-extrabold">روند ثبت گزارش‌ها</h2><p className="mt-0.5 text-sm text-muted dark:text-[#bac9df]">تعداد گزارش‌های ثبت‌شده به تفکیک روز</p></div>
      <label className="relative">
        <span className="sr-only">بازه زمانی نمودار</span>
        <select className={`${secondary} appearance-none ps-3 pe-9`} value={range} onChange={e => onRange(Number(e.target.value))}>
          <option value={7}>۷ روز اخیر</option><option value={30}>۳۰ روز اخیر</option><option value={90}>۳ ماه اخیر</option>
        </select>
        <span className="pointer-events-none absolute end-3 top-3.5"><Icon name="chevron" size={16}/></span>
      </label>
    </div>
    <div className="mt-4">
      <div dir="ltr" className="flex h-[155px] gap-2">
        <div aria-hidden="true" className="relative w-6 shrink-0 text-right text-xs text-muted dark:text-[#bac9df]">
          {[4, 3, 2, 1, 0].map(n => <span key={n} className="absolute right-0 -translate-y-1/2" style={{ top: `${yAt(n * step) / 1.72}%` }}>{nf.format(n * step)}</span>)}
        </div>
        <svg role="img" aria-label={days.map((day, i) => `${dateFormat.format(day)}: ${nf.format(values[i]!)} گزارش`).join('، ')} className="analytics-trend min-w-0 flex-1 overflow-visible" viewBox="0 0 580 172" preserveAspectRatio="none">
          <defs><linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#4c81e8" stopOpacity=".27"/><stop offset="1" stopColor="#4c81e8" stopOpacity=".02"/></linearGradient></defs>
          {[4, 3, 2, 1, 0].map(n => <line key={n} x1="0" x2="580" y1={yAt(n * step)} y2={yAt(n * step)} className="stroke-[#dee7f4] dark:stroke-[#34506e]" strokeDasharray={n ? '4 4' : undefined} vectorEffect="non-scaling-stroke"/>)}
          <path d={`${line} L562 154 H18 Z`} fill="url(#trend-fill)"/>
          <path className="analytics-trend-line" d={line} fill="none" stroke="#4b7ce2" strokeWidth="2.7" vectorEffect="non-scaling-stroke"/>
          {points.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={range === 7 ? 4 : 2.8} fill="#fff" stroke="#3c70da" strokeWidth="2" vectorEffect="non-scaling-stroke"><title>{nf.format(values[i]!)}</title></circle>)}
        </svg>
      </div>
      <div aria-hidden="true" dir="ltr" className="relative ms-8 h-5 text-xs text-muted dark:text-[#bac9df]">
        {days.map((day, i) => (range === 7 || i % 3 === 0 || i === range - 1) && <span className="absolute -translate-x-1/2 whitespace-nowrap" key={dateKey(day)} style={{ left: `${points[i]![0]! / 5.8}%` }}>{shortWeekday.format(day)}</span>)}
      </div>
    </div>
  </section>
}

function Breakdown({ counts, total, onSelect }: { counts: Record<Status, number>; total: number; onSelect: (status: Status) => void }) {
  const [active, setActive] = useState<Status | null>(null)
  let offset = 0
  const segments = statusKeys.map(status => { const start = offset; offset += total ? counts[status] * 100 / total : 0; return { status, start, end: offset } })
  const activeCount = active ? counts[active] : total
  const activePercent = active && total ? Math.round(counts[active] * 100 / total) : 100
  return <section className={`${panel} analytics-panel p-4 sm:p-5`}>
    <h2 className="text-lg font-extrabold">وضعیت گزارش‌ها</h2>
    <p className="mt-0.5 text-sm text-muted dark:text-[#bac9df]">برای مشاهده جزئیات، نشانگر را روی هر وضعیت ببرید</p>
    <div className="mt-6 flex min-h-[156px] flex-wrap items-center justify-center gap-4 xl:flex-nowrap xl:gap-5">
      <div className="analytics-donut grid size-[148px] shrink-0 place-items-center rounded-full" style={{ background: total ? `conic-gradient(${segments.map(({ status, start, end }) => `${statuses[status].color} ${start}% ${end}%`).join(',')})` : '#e2e9f2' }}>
        <div className="grid size-[112px] content-center rounded-full bg-white text-center dark:bg-[#14253d]">
          <strong className="text-[29px] leading-tight tabular-nums">{nf.format(activeCount)}</strong>
          <span className="text-xs font-semibold text-muted dark:text-[#bac9df]">{active ? statuses[active].label : 'کل گزارش‌ها'}</span>
          {active && <span className="mt-0.5 text-xs font-bold text-brand">{nf.format(activePercent)}٪</span>}
        </div>
      </div>
      <div className="min-w-[136px] flex-1">
        {statusKeys.map(status => <button key={status} type="button" onMouseEnter={() => setActive(status)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(status)} onBlur={() => setActive(null)} onClick={() => onSelect(status)} aria-label={`${statuses[status].label}: ${nf.format(counts[status])} گزارش؛ مشاهده فهرست`} className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-start text-sm transition-colors hover:bg-[#eef4ff] focus-visible:bg-[#eef4ff] dark:hover:bg-[#203652] dark:focus-visible:bg-[#203652] ${active === status ? 'font-bold text-brand' : ''}`}>
          <span className={`size-2.5 shrink-0 rounded-full ${statuses[status].dot}`}/><span className="flex-1">{statuses[status].label}</span><strong>{nf.format(counts[status])}</strong>
        </button>)}
      </div>
    </div>
  </section>
}

function ReportTable({ rows, open, empty }: { rows: Report[]; open: (report: Report) => void; empty: string }) {
  return <table className="w-full table-fixed border-collapse text-start text-sm">
    <thead className="bg-[#f5f8fd] text-muted dark:bg-[#192e49] dark:text-[#bac9df]">
      <tr><th scope="col" className="w-[47%] px-3 py-3 text-start sm:w-[36%] sm:px-5">عنوان گزارش</th><th scope="col" className="hidden w-[19%] px-2 text-start sm:table-cell">ناظر</th><th scope="col" className="hidden w-[18%] px-2 text-start md:table-cell">تاریخ ثبت</th><th scope="col" className="px-1 text-start">وضعیت</th><th scope="col" className="w-12 text-center sm:w-16"><span className="sr-only">جزئیات</span></th></tr>
    </thead>
    <tbody>
      {rows.map(report => <tr key={report.id} className="border-t border-line dark:border-[#294058]">
        <th scope="row" className="px-3 py-2.5 text-start font-semibold sm:px-5"><span className="flex items-center gap-2.5"><span className="hidden size-9 shrink-0 place-items-center rounded-lg bg-[#edf3ff] text-brand sm:grid"><Icon name="file" size={17}/></span><span>{report.title}<span className="mt-0.5 block text-sm font-normal text-muted dark:text-[#bac9df] md:hidden">{showDate(report.date)}</span></span></span></th>
        <td className="hidden px-2 text-muted sm:table-cell dark:text-[#bac9df]">{report.unit}</td><td className="hidden px-2 text-muted md:table-cell dark:text-[#bac9df]">{showDate(report.date)}</td>
        <td className="px-1"><Badge status={report.status}/></td>
        <td className="text-center"><button type="button" onClick={() => open(report)} aria-label={`مشاهده ${report.title}`} className="inline-grid size-11 place-items-center rounded-lg text-brand hover:bg-[#edf3ff] dark:text-[#b0ceff] dark:hover:bg-[#203652]"><Icon name="eye" size={19}/></button></td>
      </tr>)}
      {!rows.length && <tr><td colSpan={5} className="py-10 text-center text-muted dark:text-[#bac9df]">{empty}</td></tr>}
    </tbody>
  </table>
}

function Badge({ status }: { status: Status }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-bold ${statuses[status].badge}`}><span className={`size-1.5 shrink-0 rounded-full ${statuses[status].dot}`}/>{statuses[status].label}</span>
}

function Modal({ title, children, close, dark }: { title: string; children: ReactNode; close: () => void; dark: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => { dialog?.close() } }, [])
  return <dialog ref={ref} data-theme={dark ? 'dark' : 'light'} aria-labelledby="dialog-title" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === e.currentTarget) close() }} className="fixed inset-0 m-auto max-h-[88dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-white p-0 text-ink shadow-2xl backdrop:bg-[#0c1a30]/60 dark:bg-[#14253d] dark:text-[#eaf1ff]">
    <div className="p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3"><h2 id="dialog-title" className="text-xl font-extrabold">{title}</h2><button className={`${secondary} size-11 p-0`} aria-label="بستن" onClick={close}><Icon name="close"/></button></div>
      {children}
    </div>
  </dialog>
}

export default function App({ account }: { account?: ReactNode } = {}) {
  const user = useSessionUser()
  const isAdmin = user.role !== 'supervisor'
  const [reports, setReports] = useState<Report[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const items = navFor(user.role)
  const allowed = items.map(item => item.view)
  const [view, setView] = useState<View>(() => viewFromHash(allowed))
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem('roaddep-theme') === 'dark' }
    catch { return false }
  })

  useEffect(() => {
    const theme = dark ? 'dark' : 'light'
    document.documentElement.dataset.theme = theme
    document.body.dataset.theme = theme
    try { localStorage.setItem('roaddep-theme', theme) } catch { /* storage may be unavailable */ }
  }, [dark])
  const [menu, setMenu] = useState(false)
  const [range, setRange] = useState(7)
  const [filter, setFilter] = useState<Status | 'all'>('all')
  const [query, setQuery] = useState('')
  const [modal, setModal] = useState<Report | null>(null)
  const [notice, setNotice] = useState('')
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const counts = { approved: 0, review: 0, rejected: 0 }
  for (const report of reports) counts[report.status]++
  const viewTitle = items.find(item => item.view === view)?.title ?? ''
  const sorted = [...reports].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
  const search = query.trim().replace(/[۰-۹]/g, c => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))
  const filtered = sorted.filter(report => (filter === 'all' || report.status === filter) && `${report.title} ${report.unit}`.includes(search))
  const today = new Date()

  // real reports from the server: a user sees their own, admins and the host see everyone's
  const load = useCallback(async () => {
    try {
      const list = await reportsApi.list(isAdmin ? 'all' : 'mine')
      setReports(list.map(toRow).filter((row): row is Report => row !== null))
      setLoadError('')
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) setLoadError(e instanceof ApiError ? e.message : 'دریافت گزارش‌ها ممکن نشد.')
    } finally { setLoading(false) }
  }, [isAdmin])
  useEffect(() => { if (view === 'overview' || view === 'reports' || view === 'analysis') void load() }, [load, view])

  useEffect(() => {
    const onHash = () => { setView(viewFromHash(allowed)); setMenu(false); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [user.role])   // eslint-disable-line react-hooks/exhaustive-deps

  // one Excel file with all the reports this person may see (the host: all of them; a senior supervisor: his own supervisors')
  async function exportExcel() {
    if (exporting) return
    setExporting(true); setExportError(''); setNotice('')
    try {
      const { blob, filename } = await download('/api/export?format=xlsx')
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url; link.download = filename
      document.body.appendChild(link); link.click(); link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 2000)
      setNotice('فایل Excel گزارش‌ها دریافت شد.')
    } catch (e) { setExportError(e instanceof ApiError ? e.message : 'دریافت فایل ممکن نشد.') }
    finally { setExporting(false) }
  }

  function navigate(to: View) {
    setMenu(false)
    setNotice('')
    if (to === 'reports') { setFilter('all'); setQuery('') }
    if (window.location.hash === `#/${to}`) window.scrollTo(0, 0)
    else window.location.hash = `#/${to}`
  }

  const sparkDays = Array.from({ length: 7 }, (_, i) => daysAgo(6 - i))
  const spark = (status?: Status) => sparkDays.map(day => reports.filter(report => report.date === dateKey(day) && (!status || report.status === status)).length)
  const metrics = [
    { label: 'کل گزارش‌ها', value: reports.length, icon: 'file' as IconName, tone: 'bg-[#eaf1ff] text-[#2459b9]', detail: isAdmin ? 'گزارش در سامانه' : 'گزارش‌های شما', trend: spark() },
    { label: 'گزارش‌های تأیید شده', value: counts.approved, icon: 'check' as IconName, tone: 'bg-[#e5f7ef] text-[#10654f]', detail: 'بررسی تکمیل شده', trend: spark('approved') },
    { label: 'در انتظار بررسی', value: counts.review, icon: 'clock' as IconName, tone: 'bg-[#fff3d8] text-[#805008]', detail: 'نیازمند پیگیری', trend: spark('review') },
    { label: 'نیازمند اصلاح', value: counts.rejected, icon: 'edit' as IconName, tone: 'bg-[#fdeceb] text-[#8f1f19]', detail: 'برگشت‌خورده برای اصلاح', trend: spark('rejected') },
  ]
  return (
    <div dir="rtl" lang="fa" data-theme={dark ? 'dark' : 'light'} className="dashboard-shell min-h-screen bg-canvas text-ink dark:bg-[#0d192b] dark:text-[#eaf1ff]">
      <div className="dashboard-sidebar fixed inset-y-0 right-0 z-20 hidden w-[244px] flex-col border-l border-[#233e64] bg-[#142b4b] text-white shadow-[8px_0_32px_#10254212] lg:flex xl:w-[256px]">
        <div className="flex items-center gap-3 border-b border-[#2d476b] px-5 py-5">
          <BrandMark/><div><p className="text-[17px] font-extrabold">سامانه نظارت</p><p className="text-sm text-[#c5d4eb]">مدیریت گزارش‌های روزانه</p></div>
        </div>
        <p className="px-6 pb-2 pt-7 text-sm font-semibold text-[#b8cbe5]">منوی اصلی</p>
        <NavButtons items={items} view={view} navigate={navigate}/>
      </div>
      <div className="lg:mr-[244px] xl:mr-[256px]">
        <header className="dashboard-header sticky top-0 relative z-10 flex min-h-[70px] flex-wrap items-center justify-between gap-x-2 border-b border-line bg-white/95 px-4 shadow-[0_4px_20px_#142b4b08] backdrop-blur-xl sm:px-7 dark:border-[#294058] dark:bg-[#14253d]/95">
          <div className="flex items-center gap-2 sm:gap-3">
            <button type="button" className={`${secondary} size-11 p-0 lg:hidden`} aria-label="منوی اصلی" aria-expanded={menu} aria-controls="mobile-menu" onClick={() => setMenu(!menu)}><Icon name={menu ? 'close' : 'menu'}/></button>
            <span className="hidden text-sm text-muted sm:inline dark:text-[#bac9df]">سامانه نظارت</span><span className="hidden text-[#798ca7] sm:inline"><Icon name="left" size={15}/></span><span className="text-sm font-bold">{viewTitle}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden min-h-11 items-center gap-2 rounded-xl bg-[#f3f6fb] px-3 text-sm font-semibold text-muted sm:inline-flex dark:bg-[#192e49] dark:text-[#d4e0f2]"><Icon name="calendar" size={17}/>{weekday.format(today)}، {dateFormat.format(today)}</span>
            <button type="button" className={`${secondary} size-11 p-0`} aria-label="حالت تیره" aria-pressed={dark} onClick={() => setDark(!dark)}><Icon name={dark ? 'sun' : 'moon'} size={19}/></button>
            {account}
          </div>
          {menu && <div id="mobile-menu" className="w-full rounded-xl bg-[#142b4b] py-2 text-white lg:hidden"><NavButtons items={items} view={view} navigate={navigate}/></div>}
        </header>
        <main key={view} className="dashboard-main page-enter mx-auto max-w-[1550px] space-y-5 px-4 py-5 sm:px-7 sm:py-7 xl:px-8">
          {notice && <p role="status" className="rounded-xl border border-[#badfce] bg-[#e5f7ef] px-4 py-2 text-sm font-bold text-[#11604e]">{notice}</p>}
          {exportError && <p role="alert" className="rounded-xl border border-[#f2c4c0] bg-[#fdeceb] px-4 py-2 text-sm font-bold text-[#8f1f19]">{exportError}</p>}
          {view === 'new' ? <ReportForm onSaved={load} goReports={() => navigate('reports')}/> : view === 'users' ? <UsersPage/> : view === 'contracts' ? <ContractsPage/> : <>
          {view === 'overview' ? <section className="relative isolate overflow-hidden rounded-[20px] bg-linear-to-l from-[#1e3f75] via-[#234d90] to-[#142e59] px-5 py-5 text-white sm:px-7">
            <HeroArt/>
            <div className="relative max-w-full sm:max-w-[65%]">
              <p className="inline-flex items-center gap-2 rounded-full border border-[#86aae1] bg-[#365b95] px-2.5 py-0.5 text-xs font-bold text-white"><span className="size-1.5 rounded-full bg-[#97c3ff]"/>داشبورد نظارت</p>
              <h1 className="mt-2 text-[25px] leading-tight font-extrabold sm:text-[32px]">سامانه گزارش روزانه نظارت</h1>
              <p className="mt-2 text-sm leading-relaxed text-[#e2edff]">ثبت، پیگیری و تحلیل گزارش‌های نظارتی در یک نگاه</p>
              <button type="button" onClick={() => navigate(user.role === 'supervisor' ? 'new' : 'reports')} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 text-sm font-extrabold text-[#1a468f] transition-colors hover:bg-[#e6efff]"><Icon name={user.role === 'supervisor' ? 'plus' : 'file'} size={18}/>{user.role === 'supervisor' ? 'ثبت گزارش جدید' : 'مشاهده گزارش‌ها'}</button>
              {user.role !== 'supervisor' && <button type="button" disabled={exporting} onClick={() => void exportExcel()} className="ms-3 mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/50 px-4 text-sm font-extrabold text-white transition-colors hover:bg-white/10 disabled:cursor-wait disabled:opacity-70"><Icon name="download" size={18}/>{exporting ? 'در حال ساخت فایل…' : 'دریافت فایل Excel'}</button>}
            </div>
          </section> : <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h1 className="text-2xl font-extrabold">{viewTitle}</h1><p className="mt-1 text-sm text-muted dark:text-[#bac9df]">{view === 'analysis' ? 'روند ثبت و وضعیت گزارش‌های نظارتی' : 'جستجو و مشاهده گزارش‌های روزانه'}</p></div>
            {view === 'reports' && user.role === 'supervisor' && <button type="button" className={primary} onClick={() => navigate('new')}><Icon name="plus" size={18}/>ثبت گزارش جدید</button>}
            {view === 'reports' && user.role !== 'supervisor' && <button type="button" className={primary} disabled={exporting} onClick={() => void exportExcel()}><Icon name="download" size={18}/>{exporting ? 'در حال ساخت فایل…' : 'دریافت فایل Excel'}</button>}
          </div>}
          {view === 'analysis' && <AsphaltAnalytics />}
          {view !== 'reports' && <>
            <section aria-label="خلاصه گزارش‌ها" className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
              {metrics.map((metric, index) => <Metric key={metric.label} {...metric} index={index}/>)}
            </section>
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(325px,1fr)]">
              <Trend reports={reports} range={range} onRange={setRange}/>
              <Breakdown counts={counts} total={reports.length} onSelect={status => { navigate('reports'); setFilter(status) }}/>
            </div>
          </>}
          {view !== 'analysis' && <section className={`${panel} overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-5">
              <div><h2 className="text-lg font-extrabold">{view === 'overview' ? 'آخرین گزارش‌ها' : 'فهرست گزارش‌ها'}</h2><p className="mt-0.5 text-sm text-muted dark:text-[#bac9df]">{view === 'overview' ? 'گزارش‌هایی که به‌تازگی ثبت شده‌اند' : `${nf.format(filtered.length)} گزارش`}</p></div>
              {view === 'overview' ? <button type="button" className={secondary} onClick={() => navigate('reports')}>مشاهده همه<Icon name="arrow" size={17}/></button> :
                <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                  <label className="relative min-w-0 flex-1">
                    <span className="sr-only">جستجوی قرارداد، تاریخ یا ناظر</span><span className="pointer-events-none absolute start-3 top-3 text-muted dark:text-[#bac9df]"><Icon name="search" size={18}/></span>
                    <input className={`${inputStyle} ps-9`} value={query} placeholder="قرارداد، تاریخ یا ناظر" onChange={e => setQuery(e.target.value)}/>
                  </label>
                  <label><span className="sr-only">فیلتر وضعیت</span><select value={filter} onChange={e => setFilter(e.target.value as Status | 'all')} className={inputStyle}><option value="all">همه وضعیت‌ها</option>{statusKeys.map(status => <option key={status} value={status}>{statuses[status].label}</option>)}</select></label>
                </div>}
            </div>
            <ReportTable rows={view === 'overview' ? sorted.slice(0, 4) : filtered} open={setModal} empty={loading ? 'در حال بارگیری…' : loadError || (reports.length ? 'گزارشی با این مشخصات پیدا نشد.' : user.role === 'supervisor' ? 'هنوز گزارشی ثبت نشده است. با «ثبت گزارش جدید» شروع کنید.' : 'هنوز گزارشی از ناظران مقیم برای بررسی ثبت نشده است.')}/>
          </section>}
          </>}
        </main>
      </div>
      {modal && <Modal title="جزئیات گزارش" dark={dark} close={() => setModal(null)}>
        <ReportDetails report={modal.api} badge={<Badge status={modal.status}/>} isAdmin={isAdmin} onChanged={message => { setModal(null); setNotice(message); void load() }}/>
      </Modal>}
    </div>
  )
}

function NavButtons({ items, view, navigate }: { items: NavItem[]; view: View; navigate: (view: View) => void }) {
  return <nav aria-label="ناوبری اصلی" className="space-y-1.5 px-3.5">
    {items.map(item => <a key={item.view} href={`#/${item.view}`} onClick={e => { if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); navigate(item.view) }} aria-current={view === item.view ? 'page' : undefined} className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 text-start text-sm font-semibold transition-colors ${view === item.view ? 'border-[#486ea6] bg-[#284b7d] text-white' : 'border-transparent text-[#d4e0f3] hover:bg-[#1d395d]'}`}>
      <Icon name={item.icon}/><span className="flex-1">{item.title}</span>{view === item.view && <span aria-hidden="true" className="size-1.5 rounded-full bg-[#9fc7ff]"/>}
    </a>)}
  </nav>
}
