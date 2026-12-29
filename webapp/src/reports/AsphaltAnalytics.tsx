import { useEffect, useMemo, useState } from 'react'
import { ApiError } from '../auth/api'
import { reportsApi } from './api'
import type { AsphaltAnalyticsData } from './api'

type Range = 'weekly' | 'monthly' | '6months' | 'yearly'
type Group = 'all' | 'contract' | 'axis'

const ranges: { id: Range; label: string; hint: string }[] = [
  { id: 'weekly', label: 'هفتگی', hint: '۷ روز اخیر' },
  { id: 'monthly', label: 'ماهانه', hint: '۳۰ روز اخیر' },
  { id: '6months', label: '۶ ماهه', hint: '۶ ماه اخیر' },
  { id: 'yearly', label: 'سالانه', hint: '۱۲ ماه اخیر' },
]
const groups: { id: Group; label: string }[] = [
  { id: 'all', label: 'کل قراردادها' },
  { id: 'contract', label: 'بر اساس قرارداد' },
  { id: 'axis', label: 'بر اساس محور' },
]
const numberFormat = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 })
const panel = 'rounded-2xl border border-line bg-white shadow-[0_2px_5px_#142b4b06] dark:border-[#294058] dark:bg-[#14253d]'
const button = 'rounded-xl px-3 py-2 text-sm font-bold transition-colors'
const emptyData: AsphaltAnalyticsData = { totalTons: 0, contractsCount: 0, series: [], byContract: [], byAxis: [] }

function tons(value: number) {
  return numberFormat.format(Number.isFinite(value) ? value : 0)
}

function chartLabel(value: string, range: Range) {
  const parts = value.split('-').map(Number)
  const valid = parts.length >= 2 && parts.every(Number.isFinite) && parts[0] >= 1900 && parts[1] >= 1 && parts[1] <= 12
  if (!valid) return value || '—'
  const date = range === 'weekly' || range === 'monthly'
    ? new Date(parts[0], parts[1] - 1, parts[2] || 1, 12)
    : new Date(parts[0], parts[1] - 1, 1, 12)
  if (Number.isNaN(date.getTime())) return value || '—'
  const options: Intl.DateTimeFormatOptions = range === 'weekly' || range === 'monthly'
    ? { day: 'numeric', month: 'short' }
    : { month: 'short', year: '2-digit' }
  return new Intl.DateTimeFormat('fa-IR', options).format(date)
}

export default function AsphaltAnalytics() {
  const [range, setRange] = useState<Range>('monthly')
  const [group, setGroup] = useState<Group>('all')
  const [data, setData] = useState<AsphaltAnalyticsData>(emptyData)
  const [selectedContracts, setSelectedContracts] = useState<string[]>([])
  const [selectedAxes, setSelectedAxes] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    reportsApi.asphaltAnalytics(range)
      .then(result => { if (active) setData(result) })
      .catch(reason => { if (active) setError(reason instanceof ApiError ? reason.message : 'دریافت آمار مصرف آسفالت ممکن نشد.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [range])

  const list = group === 'axis' ? data.byAxis : data.byContract
  const selected = group === 'axis' ? selectedAxes : selectedContracts
  const selectedTons = useMemo(() => {
    if (group === 'all' || selected.length === 0) return 0
    return list.filter(item => selected.includes(item.id)).reduce((sum, item) => sum + item.tons, 0)
  }, [group, list, selected])
  const maxTons = Math.max(1, ...data.series.map(item => item.tons))
  const peak = data.series.reduce((best, item) => item.tons > best.tons ? item : best, { label: '', tons: 0 })
  const selectedShare = data.totalTons > 0 ? selectedTons / data.totalTons * 100 : 0

  function toggle(id: string) {
    if (group === 'axis') setSelectedAxes(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])
    else setSelectedContracts(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])
  }

  function clearSelection() {
    if (group === 'axis') setSelectedAxes([])
    else setSelectedContracts([])
  }

  return (
    <section className={`${panel} overflow-hidden p-4 sm:p-5`} aria-labelledby="asphalt-analytics-title">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4 dark:border-[#294058]">
        <div>
          <h2 id="asphalt-analytics-title" className="text-lg font-extrabold">پایش مصرف آسفالت</h2>
          <p className="mt-1 text-sm text-muted dark:text-[#bac9df]">مجموع تناژ آسفالت ثبت‌شده در گزارش‌های تأییدشده، بر حسب تن</p>
        </div>
        <div className="flex flex-wrap gap-1 rounded-xl bg-[#f1f5f9] p-1 dark:bg-[#192e49]" role="group" aria-label="بازه زمانی">
          {ranges.map(item => <button key={item.id} type="button" aria-pressed={range === item.id} onClick={() => setRange(item.id)} className={`${button} min-w-[68px] ${range === item.id ? 'bg-white text-brand shadow-sm dark:bg-[#29466e]' : 'text-muted dark:text-[#bac9df]'}`}>
            <span className="block">{item.label}</span><span className="mt-0.5 block text-[10px] font-medium opacity-70">{item.hint}</span>
          </button>)}
        </div>
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl border border-[#f2c4c0] bg-[#fdeceb] px-3 py-2 text-sm font-semibold text-[#8f1f19]">{error}</p>}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <article className="relative overflow-hidden rounded-xl border border-[#c9d9f3] bg-[#f2f6fd] p-4 dark:border-[#38516a] dark:bg-[#1a3150]">
          <span className="text-sm font-semibold text-muted dark:text-[#c2d1e5]">مجموع کل پروژه‌ها</span>
          <div className="mt-2 flex items-baseline gap-2"><strong className="text-3xl font-extrabold tabular-nums text-[#173f7c] dark:text-[#a9c8ff]">{tons(data.totalTons)}</strong><span className="text-sm text-muted">تن</span></div>
          <p className="mt-2 text-xs text-muted dark:text-[#bac9df]">در {numberFormat.format(data.contractsCount)} قرارداد دارای مصرف</p>
        </article>
        <article className="relative overflow-hidden rounded-xl border border-[#d8e3f2] bg-[#f8fafd] p-4 dark:border-[#38516a] dark:bg-[#192e49]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-muted dark:text-[#c2d1e5]">مجموع موارد منتخب</span>
            {group !== 'all' && selected.length > 0 && <span className="rounded-full bg-[#e2edff] px-2 py-1 text-xs font-bold text-[#2459b9] dark:bg-[#29466e] dark:text-[#c8dcff]">{tons(selectedShare)}٪ از کل</span>}
          </div>
          <div className="mt-2 flex items-baseline gap-2"><strong className="text-3xl font-extrabold tabular-nums text-brand">{tons(selectedTons)}</strong><span className="text-sm text-muted">تن</span></div>
          <p className="mt-2 text-xs text-muted dark:text-[#bac9df]">{group === 'all' ? 'برای محاسبه موارد خاص، تفکیک قرارداد یا محور را انتخاب کنید.' : selected.length ? `${numberFormat.format(selected.length)} مورد انتخاب شده` : 'یک یا چند مورد را از فهرست پایین انتخاب کنید.'}</p>
        </article>
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(220px,.8fr)]">
        <section className="rounded-xl border border-line p-3 sm:p-4 dark:border-[#294058]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h3 className="font-extrabold">روند مصرف</h3><p className="mt-1 text-xs text-muted dark:text-[#bac9df]">تناژ آسفالت در بازه انتخاب‌شده</p></div>
            <span className="text-xs text-muted dark:text-[#bac9df]">{loading ? 'در حال بروزرسانی…' : `بیشترین مصرف: ${tons(peak.tons)} تن`}</span>
          </div>
          {data.series.length === 0 ? <p className="grid min-h-44 place-items-center text-sm text-muted dark:text-[#bac9df]">{loading ? 'در حال دریافت اطلاعات…' : 'در این بازه مصرف تأییدشده‌ای ثبت نشده است.'}</p> :
            <div className="mt-5 flex h-48 items-end gap-1.5 sm:gap-2" role="img" aria-label="نمودار ستونی مصرف آسفالت">
              {data.series.map((item, index) => <div key={item.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                <span className="text-[10px] font-bold tabular-nums text-muted dark:text-[#bac9df]">{item.tons > 0 ? tons(item.tons) : ''}</span>
                <div className="flex h-[68%] w-full items-end justify-center rounded-t-md bg-[#edf2fa] dark:bg-[#203751]">
                  <div className="w-full rounded-t-md bg-linear-to-t from-[#174b9a] to-[#6c9be8] transition-[height] duration-500" style={{ height: `${item.tons / maxTons * 100}%` }} title={`${chartLabel(item.label, range)}: ${tons(item.tons)} تن`}/>
                </div>
                <span className="w-full truncate text-center text-[9px] text-muted dark:text-[#bac9df]" title={chartLabel(item.label, range)}>{chartLabel(item.label, range)}</span>
              </div>)}
            </div>}
        </section>

        <section className="rounded-xl border border-line p-3 sm:p-4 dark:border-[#294058]">
          <h3 className="font-extrabold">بالاترین مصرف</h3>
          <p className="mt-1 text-xs text-muted dark:text-[#bac9df]">بیشترین مقدار در یک بازه نمودار</p>
          <p className="mt-4 text-2xl font-extrabold tabular-nums text-brand">{tons(peak.tons)} <span className="text-sm font-semibold text-muted">تن</span></p>
          <p className="mt-1 text-sm text-muted dark:text-[#bac9df]">{peak.label ? chartLabel(peak.label, range) : '—'}</p>
          <div className="mt-5 rounded-lg bg-[#f4f7fb] p-3 text-xs leading-6 text-muted dark:bg-[#192e49] dark:text-[#bac9df]">آمار فقط از تناژ ثبت‌شده در فعالیت‌های گزارش‌های تأییدشده محاسبه می‌شود؛ گزارش‌های در انتظار بررسی یا برگشت‌خورده در جمع مصرف لحاظ نمی‌شوند.</div>
        </section>
      </div>

      <div className="mt-5 border-t border-line pt-4 dark:border-[#294058]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="font-extrabold">تفکیک مصرف</h3><p className="mt-1 text-xs text-muted dark:text-[#bac9df]">موارد را انتخاب کنید تا مجموع تناژ آن‌ها در کارت بالا محاسبه شود.</p></div>
          <div className="flex flex-wrap gap-1 rounded-xl bg-[#f1f5f9] p-1 dark:bg-[#192e49]" role="group" aria-label="نوع تفکیک">
            {groups.map(item => <button key={item.id} type="button" aria-pressed={group === item.id} onClick={() => setGroup(item.id)} className={`${button} ${group === item.id ? 'bg-white text-brand shadow-sm dark:bg-[#29466e]' : 'text-muted dark:text-[#bac9df]'}`}>{item.label}</button>)}
          </div>
        </div>
        {group === 'all' ? <div className="mt-3 rounded-xl bg-[#f6f8fc] p-3 text-sm text-muted dark:bg-[#192e49] dark:text-[#bac9df]">کل قراردادهای مجاز شما در عدد مجموع کل پروژه‌ها محاسبه شده‌اند. برای مشاهده و انتخاب سهم هر قرارداد یا محور، یکی از دو تفکیک را انتخاب کنید.</div> :
          <div className="mt-3 space-y-2">
            {list.length === 0 ? <p className="rounded-xl bg-[#f6f8fc] p-4 text-center text-sm text-muted dark:bg-[#192e49] dark:text-[#bac9df]">{loading ? 'در حال دریافت اطلاعات…' : 'در این بازه موردی با مصرف آسفالت وجود ندارد.'}</p> :
              list.map(item => {
                const checked = selected.includes(item.id)
                const share = data.totalTons > 0 ? item.tons / data.totalTons * 100 : 0
                return <label key={item.id} className={`block cursor-pointer rounded-xl border p-3 transition-colors ${checked ? 'border-[#8db4ed] bg-[#f1f6ff] dark:border-[#456b9b] dark:bg-[#1c3555]' : 'border-line bg-white hover:bg-[#f8fafd] dark:border-[#294058] dark:bg-[#172b46] dark:hover:bg-[#203751]'}`}>
                  <div className="flex items-center gap-3">
                    <input type="checkbox" checked={checked} onChange={() => toggle(item.id)} className="size-4 accent-[#2563eb]"/>
                    <span className="min-w-0 flex-1"><strong className="block truncate text-sm">{item.name}</strong>{'axis' in item && item.axis && <span className="mt-0.5 block text-xs text-muted dark:text-[#bac9df]">محور: {item.axis}</span>}</span>
                    <span className="shrink-0 text-end"><strong className="block text-sm tabular-nums">{tons(item.tons)} تن</strong><span className="text-xs text-muted dark:text-[#bac9df]">{tons(share)}٪ از کل</span></span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e8eef7] dark:bg-[#294058]"><div className="h-full rounded-full bg-[#477bd8] transition-[width] duration-500" style={{ width: `${share}%` }}/></div>
                </label>
              })
            }
            {selected.length > 0 && <button type="button" onClick={clearSelection} className="mt-1 text-xs font-bold text-[#b54747] hover:underline">پاک کردن انتخاب‌ها</button>}
          </div>}
      </div>
    </section>
  )
}
