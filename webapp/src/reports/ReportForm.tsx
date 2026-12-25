import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError } from '../auth/api'
import { useSessionUser } from '../auth/AuthContext'
import { Alert, Icon, Spinner } from '../auth/ui'
import { reportsApi } from './api'
import type { Meta, ReportPayload, SubmitResult } from './api'
import { inputStyle, muted, panel, primary, secondary } from './styles'

type PendingReport = { id: string; payload: ReportPayload; files: Blob[]; names: string[] }
const ATTACHMENT_LIMIT = 200 * 1024 * 1024
const FILE_LIMIT = 50 * 1024 * 1024
const ALLOWED_FILES = ['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.docx', '.xlsx', '.csv']
function openAttachmentQueue(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('roaddep-attachments', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('queue', { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
async function savePendingReport(item: PendingReport): Promise<void> {
  const db = await openAttachmentQueue()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('queue', 'readwrite'); tx.objectStore('queue').put(item)
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error)
  })
  db.close()
}
async function readPendingReports(): Promise<PendingReport[]> {
  const db = await openAttachmentQueue()
  const items = await new Promise<PendingReport[]>((resolve, reject) => {
    const tx = db.transaction('queue', 'readonly'); const req = tx.objectStore('queue').getAll()
    req.onsuccess = () => resolve(req.result as PendingReport[]); req.onerror = () => reject(req.error)
  })
  db.close(); return items
}
async function deletePendingReport(id: string): Promise<void> {
  const db = await openAttachmentQueue()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('queue', 'readwrite'); tx.objectStore('queue').delete(id)
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error)
  })
  db.close()
}


// ---------- the form data ----------
type Act = { type: string; axis: string; county: string; km_start: string; km_end: string; side: string; line: string; length: string; width: string; area: string; tons: string; notes: string }
type Draft = { date: string; contract: string; progress: string; extras: Record<string, string>; acts: Act[] }
type Result = { sid?: number; errors: string[]; warnings: string[]; queued?: boolean }

const NO_WORK = 'بدون اجرا'
const weatherOptions = [
  'صاف',
  'آفتابی',
  'نیمه‌ابری',
  'ابری',
  'تمام‌ابری',
  'بارانی',
  'رگبار باران',
  'برفی',
  'باران و برف',
  'مه‌آلود',
  'طوفانی',
  'گردوخاکی',
  'غبارآلود'
]
const machineOptions = [
  'کامیون',
  'فینیشر',
  'غلطک چرخ لاستیکی',
  'غلطک چرخ آهنی',
  'بیل مکانیکی',
  'تراکتور',
  'میکسر',
  'لودر',
  'بولدوزر',
  'گریدر',
  'سواری',
  'سایر'
]
const counties = [
  'مشهد',
  'نیشابور',
  'سبزوار',
  'تربت حیدریه',
  'تربت جام',
  'قوچان',
  'کاشمر',
  'گناباد',
  'تایباد',
  'خواف',
  'سرخس',
  'فریمان',
  'درگز',
  'بردسکن',
  'چناران',
  'گلبهار',
  'کلات',
  'زاوه',
  'باخرز',
  'بجستان',
  'جغتای',
  'جوین',
  'خلیل‌آباد',
  'داورزن',
  'رشتخوار',
  'فیروزه',
  'مه‌ولات',
  'ششتمد',
  'صالح‌آباد',
  'زبرخان',
  'کوهسرخ',
  'میان‌جلگه',
  'طرقبه شاندیز',
  'خوشاب'
]
const extraFields: [string, string][] = [
  ['weather', 'وضعیت کارگاه و هوا'],
  ['temp', 'دما (حداکثر/حداقل)'],
  ['machines', 'ماشین‌آلات فعال'],
  ['workers', 'نیروی انسانی (نفر)'],
  ['materials', 'مصالح عمده وارده'],
  ['safety', 'ایمنی و حوادث'],
  ['events', 'رویدادها و پیشنهادها'],
]
const nf = new Intl.NumberFormat('fa-IR')
const faDigits = '۰۱۲۳۴۵۶۷۸۹'
const arDigits = '٠١٢٣٤٥٦٧٨٩'
const toEn = (s: string) => s.replace(/[۰-۹]/g, c => String(faDigits.indexOf(c))).replace(/[٠-٩]/g, c => String(arDigits.indexOf(c))).replace(/٫/g, '.').trim()

// 12+500 -> 12.5 ; null = empty ; NaN = not a number (same rules as the server)
function num(value: string): number | null {
  let t = toEn(value).replace(/,/g, '')
  if (!t) return null
  let m = t.match(/^(\d+)\s*\+\s*(\d{1,3})$/)
  if (m) return Number(m[1]) + Number(m[2]) / 1000
  t = t.replace(/(\d)\/(?=\d)/g, '$1.')
  m = t.match(/-?\d+(\.\d+)?/)
  return m ? Number(m[0]) : NaN
}
const valid = (v: number | null): v is number => v !== null && !Number.isNaN(v)
// ---------- مصالح عمده وارده ----------
type MaterialKey =
  | 'bitumen'
  | 'cement'
  | 'rebar'
  | 'sand'
  | 'lime'
  | 'base'

type MaterialEntry = {
  name: string
  quantity: string
}

type MaterialsData = Record<MaterialKey, string> & {
  custom: MaterialEntry[]
}

const materialDefinitions: {
  key: MaterialKey
  label: string
  en: string
  steps: number[]
}[] = [
  { key: 'bitumen', label: 'قیر', en: 'BITUMEN', steps: [1, 5, 10] },
  { key: 'cement', label: 'سیمان', en: 'CEMENT', steps: [1, 5, 10] },
  { key: 'rebar', label: 'میلگرد', en: 'REBAR', steps: [1, 5, 10] },
  { key: 'sand', label: 'شن و ماسه', en: 'AGGREGATE', steps: [5, 10, 20] },
  { key: 'lime', label: 'آهک', en: 'LIME', steps: [1, 5, 10] },
  { key: 'base', label: 'بیس و ساب‌بیس', en: 'BASE COURSE', steps: [10, 20, 50] },
]

const emptyMaterials = (): MaterialsData => ({
  bitumen: '',
  cement: '',
  rebar: '',
  sand: '',
  lime: '',
  base: '',
  custom: [],
})

function readMaterials(raw?: string): MaterialsData {
  const empty = emptyMaterials()

  if (!raw) return empty

  try {
    const parsed = JSON.parse(raw) as Partial<MaterialsData>

    return {
      bitumen: typeof parsed.bitumen === 'string' ? parsed.bitumen : '',
      cement: typeof parsed.cement === 'string' ? parsed.cement : '',
      rebar: typeof parsed.rebar === 'string' ? parsed.rebar : '',
      sand: typeof parsed.sand === 'string' ? parsed.sand : '',
      lime: typeof parsed.lime === 'string' ? parsed.lime : '',
      base: typeof parsed.base === 'string' ? parsed.base : '',
      custom: Array.isArray(parsed.custom)
        ? parsed.custom.filter(
            item =>
              item &&
              typeof item.name === 'string' &&
              typeof item.quantity === 'string'
          )
        : [],
    }
  } catch {
    // حفظ متن مصالح قدیمی برای جلوگیری از حذف اطلاعات قبلی
    return {
      ...empty,
      custom: [{ name: raw, quantity: '' }],
    }
  }
}

function materialNumber(value: string): number {
  const result = num(value)
  return result !== null && valid(result) && result >= 0
    ? result
    : 0
}

// live hints under each activity (the server checks the same things when you send)
function hints(a: Act): { text: string; warn: boolean }[] {
  const ks = num(a.km_start), ke = num(a.km_end), L = num(a.length), W = num(a.width), A = num(a.area), T = num(a.tons)
  const out: { text: string; warn: boolean }[] = []
  if (valid(ks) && valid(ke)) {
    const km = Math.abs(ke - ks) * 1000
    out.push({ text: `طول از کیلومتراژ: ${nf.format(Math.round(km))} متر`, warn: valid(L) && L > 0 && Math.abs(km - L) / L > 0.1 })
  }
  if (valid(L) && valid(W) && L > 0 && W > 0) out.push({ text: `طول × عرض: ${nf.format(Math.round(L * W))} متر مربع`, warn: valid(A) && A > 0 && Math.abs(L * W - A) / A > 0.05 })
  const area = valid(A) && A > 0 ? A : valid(L) && valid(W) ? L * W : 0
  if (valid(T) && T > 0 && area > 0) {
    const thickness = T / area / 2.35 * 100
    out.push({ text: `ضخامت معادل: ${nf.format(Number(thickness.toFixed(1)))} سانتی‌متر`, warn: thickness < 2 || thickness > 15 })
  }
  return out
}

function todayShamsi(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
    const get = (type: string) => parts.find(p => p.type === type)!.value
    return `${get('year')}/${get('month')}/${get('day')}`
  } catch { return '' }
}
const blankAct = (axes: string[]): Act => ({
  type: '',
  axis: axes.length === 1 ? axes[0]! : '',
  county: '',
  km_start: '',
  km_end: '',
  side: '',
  line: '',
  length: '',
  width: '',
  area: '',
  tons: '',
  notes: ''
})
const newDraft = (meta: Meta): Draft => {
  const c = meta.contracts[0]
  return { date: todayShamsi(), contract: c?.number ?? '', progress: '', extras: {}, acts: [blankAct(c?.axes ?? [])] }
}
const payloadOf = (d: Draft): ReportPayload => ({
  date: toEn(d.date),
  contract: d.contract,
  progress: toEn(d.progress),
  activities: d.acts,
  ...d.extras,

  machines: machineOptions
    .map(name => {
      const count = d.extras[`machine_count_${name}`]
      return count && Number(count) > 0
        ? `${name}: ${count} دستگاه`
        : ''
    })
    .filter(Boolean)
    .join('، ') || d.extras.machines || '',  

  temp: [
    d.extras.temp_max ? `حداکثر ${d.extras.temp_max}` : '',
    d.extras.temp_min ? `حداقل ${d.extras.temp_min}` : ''
  ].filter(Boolean).join('، ') || d.extras.temp || '',  

  // ذخیره ساعت شروع و پایان در فیلد قبلی بک‌اند
  hours: [
    d.extras.start_time,
    d.extras.end_time
  ].filter(Boolean).join(' تا ') || d.extras.hours || ''
})

// ---------- small browser storage helpers (a draft per user, and a queue for sends while offline) ----------
function readJson<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) as T : fallback } catch { return fallback }
}
function writeJson(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* private mode */ } }

export default function ReportForm({ onSaved, goReports }: { onSaved: () => void; goReports: () => void }) {
  const user = useSessionUser()
  const draftKey = `roaddep.draft:${user.username}`
  const queueKey = `roaddep.queue:${user.username}`
  const [meta, setMeta] = useState<Meta | null>(null)
  const [metaError, setMetaError] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [queued, setQueued] = useState(() => readJson<ReportPayload[]>(queueKey, []).length)
  const [customMaterialName, setCustomMaterialName] = useState('')
  const [customMaterialQuantity, setCustomMaterialQuantity] = useState('')
  const [attachments, setAttachments] = useState<File[]>([])
  const [attachmentError, setAttachmentError] = useState('')
  const [draggingFiles, setDraggingFiles] = useState(false)

  useEffect(() => {
    let alive = true
    reportsApi.meta().then(m => {
      if (!alive) return
      setMeta(m)
      const saved = readJson<Draft | null>(draftKey, null)
      setDraft(saved && m.contracts.some(c => c.number === saved.contract) && Array.isArray(saved.acts) && saved.acts.length ? saved : newDraft(m))
    }).catch(e => { if (alive) setMetaError(e instanceof ApiError ? e.message : 'دریافت اطلاعات فرم ممکن نشد.') })
    return () => { alive = false }
  }, [draftKey])

  useEffect(() => { if (draft) writeJson(draftKey, draft) }, [draft, draftKey])

  // Send both older JSON-only queued reports and new reports with attachments.
  useEffect(() => {
    let running = false
    async function flush() {
      if (running) return
      running = true
      try {
        const legacy = readJson<ReportPayload[]>(queueKey, [])
        const legacyLeft: ReportPayload[] = []
        let sent = 0
        for (const payload of legacy) {
          try { await reportsApi.submit(payload); sent++ }
          catch (e) {
            if (!(e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401)) legacyLeft.push(payload)
          }
        }
        writeJson(queueKey, legacyLeft)
        const items = await readPendingReports()
        for (const item of items) {
          try {
            const files = item.files.map((blob, index) => new File([blob], item.names[index] ?? 'attachment', { type: blob.type }))
            await reportsApi.submitWithFiles(item.payload, files)
            await deletePendingReport(item.id); sent++
          } catch (e) {
            if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401) await deletePendingReport(item.id)
            else break
          }
        }
        setQueued(legacyLeft.length + (await readPendingReports()).length)
        if (sent) onSaved()
      } catch { /* IndexedDB may be unavailable */ }
      finally { running = false }
    }
    void flush()
    window.addEventListener('online', flush)
    return () => window.removeEventListener('online', flush)
  }, [queueKey, onSaved])

  // reports that were written without internet are sent when the connection is back
  useEffect(() => {
    let running = false
    async function flush() {
      const queue = readJson<ReportPayload[]>(queueKey, [])
      if (!queue.length || running) return
      running = true
      const left: ReportPayload[] = []
      for (const payload of queue) {
        try { await reportsApi.submit(payload) }
        catch (e) { if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401) continue; left.push(payload) }
      }
      writeJson(queueKey, left)
      setQueued(left.length)
      if (left.length < queue.length) onSaved()
      running = false
    }
    void flush()
    window.addEventListener('online', flush)
    return () => window.removeEventListener('online', flush)
  }, [queueKey, onSaved])

  if (metaError) return <div className="mx-auto max-w-[860px]"><Alert tone="error">{metaError}</Alert></div>
  if (!meta || !draft) return <div className={`flex items-center justify-center gap-2 py-16 text-sm ${muted}`}><Spinner/>در حال بارگیری فرم…</div>
  const notice = (title: string, text: string) => <div className={`${panel} mx-auto max-w-[860px] p-6 text-center`}>
    <h1 className="text-xl font-extrabold">{title}</h1>
    <p className={`mt-2 text-sm ${muted}`}>{text}</p>
  </div>
  if (!meta.can_report) return notice('فقط ناظر مقیم گزارش ثبت می‌کند', 'ناظر عالی گزارش‌های ناظران مقیم را بررسی می‌کند و ادمین اصلی کاربران و قراردادها را مدیریت می‌کند.')
  if (!meta.admin) return notice('ناظر عالی برای شما تعیین نشده است', 'ادمین اصلی باید ناظر عالی شما را تعیین کند. بعد از آن می‌توانید گزارش ثبت کنید.')
  if (!meta.contracts.length) return notice('قراردادی به شما اختصاص داده نشده است', 'ادمین اصلی باید قرارداد را به نام شما ثبت کند. بعد از آن شماره قرارداد در همین فرم نشان داده می‌شود.')

  const contract = meta.contracts.find(c => c.number === draft.contract) ?? meta.contracts[0]!
  const setGeneral = (key: 'date' | 'progress', value: string) => setDraft(d => d && { ...d, [key]: value })
  const setContract = (number: string) => setDraft(d => {
    if (!d) return d
    const axes = meta.contracts.find(c => c.number === number)?.axes ?? []
    return { ...d, contract: number, acts: d.acts.map(a => ({ ...a, axis: axes.length === 1 ? axes[0]! : '' })) }
  })
  const setAct = (index: number, key: keyof Act, value: string) => setDraft(d => d && { ...d, acts: d.acts.map((a, i) => i === index ? { ...a, [key]: value } : a) })
  const setExtra = (key: string, value: string) => setDraft(d => d && { ...d, extras: { ...d.extras, [key]: value } })

  const addAttachmentFiles = (picked: File[]) => {
    if (!picked.length) return
    const next = [...attachments, ...picked]
    const total = next.reduce((sum, file) => sum + file.size, 0)
    const invalid = next.find(file => {
      const dot = file.name.lastIndexOf('.')
      return dot < 0 || !ALLOWED_FILES.includes(file.name.slice(dot).toLowerCase()) || file.size > FILE_LIMIT
    })
    if (next.length > 20) setAttachmentError('حداکثر ۲۰ فایل می‌توانید انتخاب کنید.')
    else if (invalid) setAttachmentError('فرمت یا حجم فایل «' + invalid.name + '» مجاز نیست.')
    else if (total > ATTACHMENT_LIMIT) setAttachmentError('حجم مجموع پیوست‌ها نباید بیشتر از ۲۰۰ مگابایت باشد.')
    else { setAttachments(next); setAttachmentError('') }
  }

  const completion = [
    Boolean(draft.date && draft.contract),
    Boolean(draft.extras.workshop_status),
    draft.extras.workshop_status === 'inactive' || draft.acts.some(a => Boolean(a.type)),
    Boolean(machineOptions.some(name => Number(draft.extras[`machine_count_${name}`] ?? 0) > 0) || draft.extras.workers),
    Boolean((() => { const m = readMaterials(draft.extras.materials); return materialDefinitions.some(item => materialNumber(m[item.key]) > 0) || m.custom.length > 0 })()),
    Boolean(draft.extras.weather || draft.extras.safety || draft.extras.events || attachments.length),
  ]
  const completedSections = completion.filter(Boolean).length
  const completionPercent = Math.round(completedSections / completion.length * 100)
  // ساعت شروع و پایان
  const startTime = draft.extras.start_time ?? ''
  const endTime = draft.extras.end_time ?? ''
  // محاسبه مدت کارکرد
  let durationMinutes = 0
  if (startTime && endTime) {
    const [sh, sm] = startTime.split(':').map(Number)
    const [eh, em] = endTime.split(':').map(Number)
    durationMinutes = (eh * 60 + em) - (sh * 60 + sm)
    // پشتیبانی از شیفت شب
    if (durationMinutes < 0) {
      durationMinutes += 24 * 60
    }
  }
  const durationHours = Math.floor(durationMinutes / 60)
  const remainingMinutes = durationMinutes % 60
  // تنظیم پایان کار روی ساعت فعلی
  const setCurrentHour = () => {
    const now = new Date()
    const hours = String(now.getHours()).padStart(2, '0')
    const minutes = String(now.getMinutes()).padStart(2, '0')
    setExtra('end_time', `${hours}:${minutes}`)
  }
  const addAct = () => setDraft(d => d && { ...d, acts: [...d.acts, blankAct(contract.axes)] })
  const removeAct = (index: number) => setDraft(d => d && { ...d, acts: d.acts.filter((_, i) => i !== index) })

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || !draft || !meta) return
    if (draft.extras.workshop_status === 'inactive' &&
        !draft.extras.inactive_reason?.trim()) {
      setResult({
        errors: ['لطفاً دلیل غیرفعال بودن کارگاه را وارد کنید.'],
        warnings: [],
      })
      return
    }

    setBusy(true)
    setResult(null)

    const payload = payloadOf({
      ...draft,
      acts: draft.extras.workshop_status === 'inactive'
        ? []
        : draft.acts,
    })
    try {
      const response: SubmitResult = await reportsApi.submitWithFiles(payload, attachments)
      setAttachments([])
      setDraft(newDraft(meta))
      setResult({ sid: response.sid ?? undefined, errors: [], warnings: response.warnings ?? [] })
      onSaved()
      window.scrollTo(0, 0)
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        try {
          await savePendingReport({ id: String(Date.now()) + '-' + Math.random().toString(16).slice(2), payload, files: attachments.map(file => file.slice()), names: attachments.map(file => file.name) })
          setQueued((await readPendingReports()).length)
          setAttachments([])
          setDraft(newDraft(meta))
          setResult({ errors: [], warnings: [], queued: true })
        } catch {
          setResult({ errors: ['ذخیره آفلاین پیوست‌ها ممکن نشد؛ فضای ذخیره‌سازی مرورگر را بررسی کنید.'], warnings: [] })
        }
        window.scrollTo(0, 0)
      } else if (err instanceof ApiError) {
        const body = (err.body ?? {}) as Partial<SubmitResult>
        setResult({ errors: body.errors?.length ? body.errors : [err.message], warnings: body.warnings ?? [] })
        window.scrollTo(0, 0)
      }
    } finally { setBusy(false) }
  }

  const label = 'grid gap-1.5 text-sm font-semibold'
  const select = (value: string, onChange: (v: string) => void, options: string[], placeholder = 'انتخاب کنید') =>
    <select className={inputStyle} value={value} onChange={e => onChange(e.target.value)}><option value="">{placeholder}</option>{options.map(o => <option key={o} value={o}>{o}</option>)}</select>

  return (
    <form onSubmit={send} noValidate className="report-form mx-auto max-w-[1180px] space-y-6">
      <datalist id="khorasan-counties">
        {counties.map(county => (
          <option key={county} value={county} />
        ))}
      </datalist>
      <header className="report-form-header rounded-2xl border border-[#dce6f4] bg-white p-5 shadow-[0_8px_28px_rgba(20,43,75,.05)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-bold tracking-wide text-brand">سامانه نظارت و مدیریت پروژه‌های عمرانی</p>
            <h1 className="text-2xl font-extrabold sm:text-[28px]">ثبت گزارش روزانه</h1>
            <p className={`mt-2 max-w-2xl text-sm leading-7 ${muted}`}>اطلاعات عملکرد روزانه کارگاه را ثبت کنید. پیش‌نویس شما به‌صورت خودکار ذخیره می‌شود.</p>
          </div>
          <div className="min-w-[150px] rounded-xl border border-[#e4ebf5] bg-[#f7f9fd] px-4 py-3 text-left">
            <strong className="block text-2xl font-extrabold tabular-nums text-brand">{nf.format(completionPercent)}٪</strong>
            <span className={`mt-1 block text-xs ${muted}`}>میزان تکمیل فرم</span>
          </div>
        </div>
        <div className="mt-5 h-2 overflow-hidden rounded-full bg-[#e9eef6]" role="progressbar" aria-label="میزان تکمیل فرم" aria-valuemin={0} aria-valuemax={100} aria-valuenow={completionPercent}>
          <div className="report-progress-fill h-full rounded-full bg-gradient-to-l from-[#1e4f9b] to-[#4383e6]" style={{ width: `${completionPercent}%` }}/>
        </div>
        <div className="mt-2 flex items-center justify-between text-xs text-muted">
          <span>{nf.format(completedSections)} بخش از ۶ بخش دارای اطلاعات است</span>
          <span>پیش‌نویس خودکار</span>
        </div>
      </header>

      {result?.sid !== undefined && <div className="grid gap-2">
        <Alert tone="success">گزارش ثبت شد (شماره {nf.format(result.sid)}) و در انتظار تأیید ادمین است.</Alert>
        {result.warnings.length > 0 && <Alert tone="warning">{result.warnings.join(' — ')}</Alert>}
        <div><button type="button" className={secondary} onClick={goReports}>مشاهده گزارش‌ها</button></div>
      </div>}
      {result?.queued && <Alert tone="warning">اتصال برقرار نیست. گزارش روی همین دستگاه ذخیره شد و پس از اتصال خودکار ارسال می‌شود.</Alert>}
      {result && result.errors.length > 0 && <div className="grid gap-2">
        <Alert tone="error">{result.errors.length === 1 ? result.errors[0] : 'گزارش ثبت نشد. این موارد را اصلاح کنید:'}</Alert>
        {result.errors.length > 1 && <ul className="list-disc space-y-1 ps-6 text-sm font-semibold text-[#8f1f19] dark:text-[#ffb4ae]">{result.errors.map(x => <li key={x}>{x}</li>)}</ul>}
        {result.warnings.length > 0 && <Alert tone="warning">{result.warnings.join(' — ')}</Alert>}
      </div>}
      {queued > 0 && !result?.queued && <Alert tone="warning">{nf.format(queued)} گزارش در صف ارسال است و با برقراری اتصال فرستاده می‌شود.</Alert>}

      <section className={`${panel} grid gap-4 p-4 sm:p-5`}>
        <div className="flex items-center gap-3"><span className="report-section-number">۰۱</span><div><h2 className="text-lg font-extrabold">مشخصات کلی گزارش</h2><p className={`mt-1 text-xs ${muted}`}>تاریخ، قرارداد و مشخصات عوامل اجرایی</p></div></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>تاریخ (شمسی)<input dir="ltr" inputMode="numeric" className={`${inputStyle} text-left`} value={draft.date} placeholder="1405/09/04" onChange={e => setGeneral('date', e.target.value)}/></label>
          <label className={label}>پیشرفت فیزیکی (٪)<input dir="ltr" inputMode="decimal" className={`${inputStyle} text-left`} value={draft.progress} placeholder="84" onChange={e => setGeneral('progress', e.target.value)}/></label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>ناظر عالی<input className={inputStyle} value={meta.admin.name} readOnly disabled/></label>
          <label className={label}>ناظر مقیم<input className={inputStyle} value={meta.name} readOnly disabled/></label>
        </div>
        <label className={label}>شماره قرارداد
          <select className={inputStyle} value={contract.number} onChange={e => setContract(e.target.value)}>{meta.contracts.map(c => <option key={c.number} value={c.number}>{c.number} — {c.title}</option>)}</select>
        </label>
        <dl className={`grid gap-x-4 gap-y-2 rounded-xl bg-[#f3f6fb] p-3 text-sm dark:bg-[#192e49] sm:grid-cols-2 ${muted}`}>
          <div><dt className="font-bold">نوع قرارداد</dt><dd>{contract.title}</dd></div>
          <div><dt className="font-bold">محور</dt><dd>{contract.axes.join('، ')}</dd></div>
          <div><dt className="font-bold">پیمانکار</dt><dd>{contract.contractor || '—'}</dd></div>
          <div><dt className="font-bold">مشاور</dt><dd>{contract.consultant || '—'}</dd></div>
        </dl>
        {/* وضعیت فعالیت کارگاه */}
        <div className="sm:col-span-2 rounded-2xl border border-[#dce5f2] bg-[#f8fafd] p-4 dark:border-[#38516a] dark:bg-[#192e49]">
          <div className="mb-3">
            <h3 className="text-sm font-extrabold">وضعیت فعالیت کارگاه</h3>
            <p className={`mt-1 text-xs ${muted}`}>
              وضعیت فعالیت کارگاه را در تاریخ این گزارش مشخص کنید.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                setExtra('workshop_status', 'active')
                setExtra('inactive_reason', '')
              }}
              className={`rounded-xl border-2 p-3 text-right transition-all ${
                draft.extras.workshop_status !== 'inactive'
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300'
                  : 'border-[#dce5f2] bg-white dark:border-[#38516a] dark:bg-[#203751]'
              }`}
            >
              <span className="block text-sm font-extrabold">کارگاه فعال است</span>
              <span className="mt-1 block text-xs opacity-70">
                امکان ثبت فعالیت‌های اجرایی
              </span>
            </button>

            <button
              type="button"
              onClick={() => setExtra('workshop_status', 'inactive')}
              className={`rounded-xl border-2 p-3 text-right transition-all ${
                draft.extras.workshop_status === 'inactive'
                  ? 'border-red-500 bg-red-50 text-red-800 dark:bg-red-950/30 dark:text-red-300'
                  : 'border-[#dce5f2] bg-white dark:border-[#38516a] dark:bg-[#203751]'
              }`}
            >
              <span className="block text-sm font-extrabold">کارگاه فعال نیست</span>
              <span className="mt-1 block text-xs opacity-70">
                ثبت گزارش عدم فعالیت
              </span>
            </button>
          </div>

          {draft.extras.workshop_status === 'inactive' && (
            <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/20">
              <label className="mb-3 block text-sm font-extrabold text-red-800 dark:text-red-300">
                دلیل غیرفعال بودن کارگاه *
              </label>

              <div className="mb-3 flex flex-wrap gap-2">
                {[
                  'شرایط نامساعد جوی و بارندگی',
                  'یخبندان و برودت هوا',
                  'عدم تأمین مصالح',
                  'نقص فنی ماشین‌آلات',
                  'تعطیلات رسمی',
                  'دستور کارفرما',
                  'عدم تخصیص اعتبار',
                  'سایر موارد',
                ].map(reason => (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => {
                      const current = draft.extras.inactive_reason ?? ''
                      setExtra(
                        'inactive_reason',
                        current
                          ? `${current}، ${reason}`
                          : reason
                      )
                    }}
                    className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-800 transition hover:border-red-400 hover:bg-red-100 dark:border-red-900 dark:bg-[#291d27] dark:text-red-300"
                  >
                    {reason}
                  </button>
                ))}
              </div>

              <textarea
                className={`${inputStyle} min-h-24 resize-y`}
                placeholder="دلیل عدم فعالیت و توضیحات تکمیلی را بنویسید..."
                value={draft.extras.inactive_reason ?? ''}
                onChange={e => setExtra('inactive_reason', e.target.value)}
              />

            </div>
          )}
        </div>
      </section>

      {draft.extras.workshop_status !== 'inactive' && (
        <>
      <div className="report-section-heading"><span className="report-section-number">۰۲</span><div><h2 className="text-lg font-extrabold">فعالیت‌های اجرایی روز</h2><p className={`mt-1 text-xs ${muted}`}>فعالیت‌های انجام‌شده و مشخصات محل اجرا را وارد کنید.</p></div></div>
      {draft.acts.map((a, i) => {
        const noWork = a.type === NO_WORK
        const needsKm = meta.activities.find(x => x.name === a.type)?.include
        const live = hints(a)
        return <section key={i} className={`${panel} grid gap-4 p-4 sm:p-5`} aria-label={`فعالیت ${nf.format(i + 1)}`}>
          <div className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-full bg-brand text-sm font-bold text-white">{nf.format(i + 1)}</span>
            <h3 className="flex-1 text-base font-extrabold">فعالیت</h3>
            {draft.acts.length > 1 && <button type="button" className={`${secondary} size-10 min-h-10 p-0`} aria-label={`حذف فعالیت ${nf.format(i + 1)}`} onClick={() => removeAct(i)}><Icon name="trash" size={18}/></button>}
          </div>
          <label className={label}>نوع فعالیت <span className="sr-only">(الزامی)</span>
            {select(a.type, v => setAct(i, 'type', v), [...meta.activities.map(x => x.name), NO_WORK])}
          </label>
          {a.type && !noWork && <>
            <label className={label}>محور {select(a.axis, v => setAct(i, 'axis', v), contract.axes)}</label>
            <label className={label}>شهرستان
             <input
                className={inputStyle}
                list="khorasan-counties"
                value={a.county}
                onChange={e => setAct(i, 'county', e.target.value)}
                placeholder="نام شهرستان را تایپ یا انتخاب کنید"
                autoComplete="off"
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>کیلومتر شروع{needsKm ? ' *' : ''}<input dir="ltr" inputMode="decimal" className={`${inputStyle} text-left`} value={a.km_start} placeholder="12+500" onChange={e => setAct(i, 'km_start', e.target.value)}/></label>
              <label className={label}>کیلومتر پایان{needsKm ? ' *' : ''}<input dir="ltr" inputMode="decimal" className={`${inputStyle} text-left`} value={a.km_end} placeholder="12.76" onChange={e => setAct(i, 'km_end', e.target.value)}/></label>
            </div>
            <p className={`-mt-2 text-xs ${muted}`}>کیلومتراژ را به‌صورت 12+500 یا 12.5 بنویسید.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>سمت {select(a.side, v => setAct(i, 'side', v), meta.sides)}</label>
              <label className={label}>خط {select(a.line, v => setAct(i, 'line', v), meta.lines)}</label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>طول (متر)<input dir="ltr" inputMode="decimal" className={`${inputStyle} text-left`} value={a.length} onChange={e => setAct(i, 'length', e.target.value)}/></label>
              <label className={label}>عرض متوسط (متر)<input dir="ltr" inputMode="decimal" className={`${inputStyle} text-left`} value={a.width} onChange={e => setAct(i, 'width', e.target.value)}/></label>
              <label className={label}>سطح (متر مربع)<input dir="ltr" inputMode="decimal" className={`${inputStyle} text-left`} value={a.area} onChange={e => setAct(i, 'area', e.target.value)}/></label>
              <label className={label}>آسفالت (تن)<input dir="ltr" inputMode="decimal" className={`${inputStyle} text-left`} value={a.tons} onChange={e => setAct(i, 'tons', e.target.value)}/></label>
            </div>
          </>}
          <label className={label}>توضیح{noWork ? ' (دلیل بدون اجرا)' : ''}<input className={inputStyle} value={a.notes} onChange={e => setAct(i, 'notes', e.target.value)}/></label>
          {live.length > 0 && <div className="flex flex-wrap gap-2" aria-live="polite">{live.map(h =>
            <span key={h.text} className={`rounded-full px-3 py-1 text-xs font-bold ${h.warn ? 'bg-[#fff3d8] text-[#805008]' : 'bg-[#e6eefc] text-[#1d4ed8]'}`}>{h.warn ? 'توجه: ' : ''}{h.text}</span>)}</div>}
        </section>
      })}
      <button type="button" className={`${secondary} w-full`} onClick={addAct}><Icon name="plus" size={18}/>افزودن فعالیت</button>
        </>
      )}

      <div className="report-section-heading"><span className="report-section-number">۰۳</span><div><h2 className="text-lg font-extrabold">اطلاعات تکمیلی کارگاه</h2><p className={`mt-1 text-xs ${muted}`}>وضعیت محیط، تجهیزات، نیروی انسانی و مصالح</p></div></div>

      <section className={`${panel} grid gap-4 p-4 sm:grid-cols-2 sm:p-5`}>

        {/* بخش مدرن ساعت کاری */}
        <div className="sm:col-span-2 rounded-2xl border border-[#dce5f2] bg-[#f7f9fd] p-4 dark:border-[#38516a] dark:bg-[#192e49]">

          <div className="mb-4 flex items-center gap-2">
            <span className="grid size-10 place-items-center rounded-xl bg-[#e5edff] text-brand dark:bg-[#29466e]">
              <Icon name="clock" size={20}/>
            </span>

            <div>
              <h3 className="font-extrabold">ساعت کاری</h3>
              <p className={`mt-0.5 text-xs ${muted}`}>
                ساعت شروع و پایان فعالیت امروز را مشخص کنید.
              </p>
            </div>
          </div>

          {/* ساعت شروع و پایان */}
          <div className="grid gap-3 sm:grid-cols-2">

            <label className={label}>
              ساعت شروع

              <input
                type="time"
                dir="ltr"
                className={`${inputStyle} text-center text-lg font-bold`}
                value={startTime}
                onChange={e => setExtra('start_time', e.target.value)}
              />
            </label>

            <label className={label}>
              ساعت پایان

              <input
                type="time"
                dir="ltr"
                className={`${inputStyle} text-center text-lg font-bold`}
                value={endTime}
                onChange={e => setExtra('end_time', e.target.value)}
              />
            </label>

          </div>

        {/* انتخاب سریع شیفت */}
        {/* تنظیم ساعت پایان با ساعت فعلی */}
        <div className="mt-4 flex justify-start">
          <button
            type="button"
            onClick={setCurrentHour}
            className={secondary}
          >
            <Icon name="clock" size={17}/>
            ثبت ساعت فعلی
          </button>
        </div>

          {/* نمایش مدت کارکرد */}
          {startTime && endTime && durationMinutes > 0 && (

            <div
              aria-live="polite"
              className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#b9e5d5] bg-[#e9f8f1] p-3 text-[#12664e] dark:border-[#276c59] dark:bg-[#153d37] dark:text-[#a6ebd2]"
            >

              <div className="flex items-center gap-2">
                <Icon name="check" size={20}/>

                <div>
                  <p className="text-xs font-semibold">
                    مدت زمان کارکرد
                  </p>

                  <p className="mt-1 text-lg font-extrabold">
                    {nf.format(durationHours)} ساعت
                    {remainingMinutes > 0 &&
                      ` و ${nf.format(remainingMinutes)} دقیقه`
                    }
                  </p>
                </div>
              </div>

              <Icon name="timer" size={22}/>

            </div>

          )}

        </div>

        {/* سایر اطلاعات */}

        {extraFields.map(([key, title]) => {
          if (key === 'materials') {
            const materials = readMaterials(draft.extras.materials)

            const updateMaterials = (next: MaterialsData) => {
              setExtra('materials', JSON.stringify(next))
            }

            const addCustomMaterial = () => {
              const name = customMaterialName.trim()
              const quantity = customMaterialQuantity.trim()

              if (!name || !quantity || materialNumber(quantity) <= 0) return

              updateMaterials({
                ...materials,
                custom: [
                  ...materials.custom,
                  { name, quantity: toEn(quantity) },
                ],
              })

              setCustomMaterialName('')
              setCustomMaterialQuantity('')
            }

            return (
              <section
                key={key}
                className="sm:col-span-2 overflow-hidden rounded-2xl border border-[#dce5f2] bg-white dark:border-[#38516a] dark:bg-[#14253d]"
              >
                {/* عنوان بخش */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8edf5] p-4 dark:border-[#38516a]">
                  <div>
                    <h3 className="text-base font-extrabold">
                      مصالح عمده وارده
                    </h3>
                    <p className={`mt-1 text-xs ${muted}`}>
                      مقدار مصالح ورودی کارگاه را برحسب تن وارد کنید.
                    </p>
                  </div>

                  <span className="rounded-lg border border-[#dce5f2] bg-[#f5f8fd] px-3 py-1.5 text-xs font-bold text-brand dark:border-[#38516a] dark:bg-[#203751]">
                    واحد اندازه‌گیری: تن
                  </span>
                </div>

                {/* کارت‌های مصالح */}
                <div className="grid gap-3 p-3 sm:grid-cols-2 sm:p-4 lg:grid-cols-3">
                  {materialDefinitions.map(item => (
                    <div
                      key={item.key}
                      className={`report-material-card group grid gap-3 rounded-xl border p-3 transition-all duration-200 ${materialNumber(materials[item.key]) > 0 ? "is-filled border-[#8eb2ed] bg-[#f3f7ff] dark:bg-[#1b3150]" : "border-[#e2e8f0] bg-[#f8fafd] dark:border-[#38516a] dark:bg-[#192e49]"}`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <h4 className="text-sm font-extrabold text-[#26364d] dark:text-white">
                            {item.label}
                          </h4>
                          <p className="mt-1 text-xs text-muted">واحد اندازه‌گیری: تن</p>
                        </div>

                        <span className={`mt-1 size-2 rounded-full transition-colors ${materialNumber(materials[item.key]) > 0 ? "bg-brand" : "bg-[#cbd5e1]"}`} />
                      </div>

                      {/* ورودی مقدار */}
                      <div className="relative">
                        <input
                          type="text"
                          dir="ltr"
                          inputMode="decimal"
                          className={`${inputStyle} pe-12 text-left font-bold tabular-nums`}
                          placeholder="۰"
                          value={materials[item.key]}
                          onChange={e =>
                            updateMaterials({
                              ...materials,
                              [item.key]: e.target.value,
                            })
                          }
                        />

                        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-semibold text-muted">
                          تن
                        </span>
                      </div>

                      {/* افزایش سریع */}
                      <div className="grid grid-cols-3 gap-1.5">
                        {item.steps.map(step => (
                          <button
                            key={step}
                            type="button"
                            onClick={() => {
                              const current = materialNumber(materials[item.key])
                              const next = Number((current + step).toFixed(2))

                              updateMaterials({
                                ...materials,
                                [item.key]: String(next),
                              })
                            }}
                            className="rounded-lg border border-[#dce5f2] bg-white py-1.5 text-xs font-bold text-[#52647e] transition-all hover:border-brand hover:bg-[#edf3fd] hover:text-brand dark:border-[#38516a] dark:bg-[#203751] dark:text-[#d4e0f2] dark:hover:bg-[#29466e]"
                          >
                            +{nf.format(step)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* سایر مصالح */}
                <div className="mx-3 mb-3 rounded-xl border border-dashed border-[#cbd6e5] p-3 dark:border-[#38516a] sm:mx-4 sm:mb-4 sm:p-4">
                  <div className="mb-3">
                    <h4 className="text-sm font-extrabold">
                      سایر مصالح
                    </h4>
                    <p className={`mt-1 text-xs ${muted}`}>
                      مصالحی که در فهرست بالا وجود ندارند اضافه کنید.
                    </p>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_140px_auto]">
                    <input
                      className={inputStyle}
                      placeholder="نام مصالح"
                      value={customMaterialName}
                      onChange={e => setCustomMaterialName(e.target.value)}
                    />

                    <div className="relative">
                      <input
                        type="text"
                        dir="ltr"
                        inputMode="decimal"
                        className={`${inputStyle} pe-12 text-left`}
                        placeholder="مقدار"
                        value={customMaterialQuantity}
                        onChange={e => setCustomMaterialQuantity(e.target.value)}
                      />
                      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted">
                        تن
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={
                        !customMaterialName.trim() ||
                        materialNumber(customMaterialQuantity) <= 0
                      }
                      onClick={addCustomMaterial}
                      className={`${primary} disabled:opacity-40`}
                    >
                      <Icon name="plus" size={17} />
                      افزودن
                    </button>
                  </div>

                  {/* فهرست مصالح اختصاصی ثبت‌شده */}
                  {materials.custom.length > 0 && (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {materials.custom.map((item, index) => (
                        <div
                          key={index}
                          className="flex items-center justify-between gap-3 rounded-lg border border-[#dce5f2] bg-[#f8fafd] p-3 dark:border-[#38516a] dark:bg-[#203751]"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold">
                              {item.name}
                            </p>
                            <p className={`mt-1 text-xs ${muted}`}>
                              {item.quantity
                                ? `${nf.format(materialNumber(item.quantity))} تن`
                                : 'مقدار ثبت نشده'}
                            </p>
                          </div>

                          <button
                            type="button"
                            aria-label={`حذف ${item.name}`}
                            onClick={() =>
                              updateMaterials({
                                ...materials,
                                custom: materials.custom.filter(
                                  (_, i) => i !== index
                                ),
                              })
                            }
                            className="grid size-9 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30"
                          >
                            <Icon name="trash" size={17} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

              </section>
            )
          }
          if (key === 'machines') {
            return (
              <div
                key={key}
                className="sm:col-span-2 rounded-2xl border border-[#dce5f2] bg-[#f7f9fd] p-4 dark:border-[#38516a] dark:bg-[#192e49]"
              >
                <div className="mb-4">
                  <h3 className="font-extrabold">ماشین‌آلات فعال</h3>
                  <p className={`mt-1 text-xs ${muted}`}>
                    ماشین‌آلات مورد استفاده را انتخاب و تعداد هرکدام را وارد کنید.
                  </p>
                </div>

                <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-4">
                  {machineOptions.map(name => {
                    const countKey = `machine_count_${name}`
                    const count = draft.extras[countKey] ?? ''

                    return (
                      <div key={name} className="rounded-xl border border-[#dce5f2] bg-white p-3 dark:border-[#38516a] dark:bg-[#203751]">
                        <label className="flex cursor-pointer items-center gap-2 font-semibold">
                          <input
                            type="checkbox"
                            checked={!!count}
                            onChange={e => setExtra(countKey, e.target.checked ? '1' : '')}
                            className="size-4 accent-blue-600"
                          />
                          {name}
                        </label>

                        {!!count && (
                          <div className="mt-3">
                            <label className={label}>
                              تعداد دستگاه
                              <input
                                type="number"
                                min="1"
                                step="1"
                                dir="ltr"
                                inputMode="numeric"
                                className={`${inputStyle} text-left`}
                                value={count}
                                onChange={e => {
                                  const value = e.target.value
                                  setExtra(countKey, value === '' ? '' : String(Math.max(1, Math.floor(Number(value) || 1))))
                                }}
                                placeholder="تعداد را وارد کنید"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          }

          if (key === 'temp') {
            return (
              <div key={key} className="sm:col-span-2 rounded-2xl border border-[#dce5f2] bg-[#f7f9fd] p-4 dark:border-[#38516a] dark:bg-[#192e49]">
                <h3 className="mb-4 font-extrabold">دمای محیط</h3>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={label}>
                    حداکثر دما
                    <input
                      type="number"
                      dir="ltr"
                      className={inputStyle}
                      value={draft.extras.temp_max ?? ''}
                      onChange={e => setExtra('temp_max', e.target.value)}
                      placeholder="درجه سانتی‌گراد"
                    />
                  </label>

                  <label className={label}>
                    حداقل دما
                    <input
                      type="number"
                      dir="ltr"
                      className={inputStyle}
                      value={draft.extras.temp_min ?? ''}
                      onChange={e => setExtra('temp_min', e.target.value)}
                      placeholder="درجه سانتی‌گراد"
                    />
                  </label>
                </div>
              </div>
            )
          }

          return (
            <label key={key} className={label}>
              {title}

              {key === 'weather' ? (
                <select
                  className={inputStyle}
                  value={draft.extras[key] ?? ''}
                  onChange={e => setExtra(key, e.target.value)}
                >
                  <option value="">وضعیت هوا را انتخاب کنید</option>
                  {weatherOptions.map(option => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              ) : (
                <input
                  className={inputStyle}
                  value={draft.extras[key] ?? ''}
                  onChange={e => setExtra(key, e.target.value)}
                />
              )}
            </label>
          )
        })}

      </section>

      <section className={`${panel} report-attachments grid gap-4 p-4 sm:p-5`}>
        <div className="flex items-center gap-3">
          <span className="report-section-number">۰۴</span>
          <div>
            <h2 className="text-base font-extrabold">پیوست‌های گزارش</h2>
            <p className={`${muted} mt-1 text-xs leading-6`}>حداکثر ۲۰ فایل؛ هر فایل تا ۵۰ مگابایت و مجموع فایل‌ها تا ۲۰۰ مگابایت. فرمت‌های مجاز: JPG، PNG، WEBP، PDF، DOCX، XLSX و CSV.</p>
          </div>
        </div>
        <label
          htmlFor="report-attachments"
          className={`report-dropzone flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-all ${draggingFiles ? 'is-dragging' : ''}`}
          onDragOver={e => { e.preventDefault(); setDraggingFiles(true) }}
          onDragLeave={() => setDraggingFiles(false)}
          onDrop={e => { e.preventDefault(); setDraggingFiles(false); addAttachmentFiles(Array.from(e.dataTransfer.files)) }}
        >
          <span className="grid size-11 place-items-center rounded-xl bg-[#eaf1ff] text-brand"><Icon name="upload" size={22}/></span>
          <span className="text-sm font-bold">فایل‌ها را اینجا رها کنید یا برای انتخاب کلیک کنید</span>
          <span className={`text-xs ${muted}`}>تصویر، سند و فایل‌های صفحه‌گسترده</span>
        </label>
        <input id="report-attachments" type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,.docx,.xlsx,.csv" className="sr-only" onChange={e => { addAttachmentFiles(Array.from(e.target.files ?? [])); e.currentTarget.value = '' }}/>
        {attachmentError && <Alert tone="error">{attachmentError}</Alert>}
        {attachments.length > 0 && <ul className="grid gap-2 text-sm sm:grid-cols-2">
          {attachments.map((file, index) => <li key={index} className="report-file-item flex min-w-0 items-center justify-between gap-3 rounded-xl border border-[#e3eaf4] bg-[#f7f9fd] p-3 dark:border-[#38516a] dark:bg-[#192e49]">
            <span className="min-w-0 break-all"><strong className="block truncate">{file.name}</strong><span className={muted}>{(file.size / 1024 / 1024).toFixed(2)} مگابایت</span></span>
            <button type="button" className={secondary} onClick={() => setAttachments(items => items.filter((_, i) => i !== index))}>حذف</button>
          </li>)}
        </ul>}
      </section>

      <p className={`text-center text-xs ${muted}`}>پیش‌نویس به‌صورت خودکار روی همین دستگاه ذخیره می‌شود.</p>
      <button type="submit" disabled={busy} className={`${primary} w-full`}>{busy ? <><Spinner/>در حال ارسال…</> : 'ثبت و ارسال گزارش'}</button>
    </form>
  )
}
