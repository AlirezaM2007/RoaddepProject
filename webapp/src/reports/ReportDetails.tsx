import { useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, download } from '../auth/api'
import { Alert, Spinner } from '../auth/ui'
import { reportsApi } from './api'
import type { ApiReport } from './api'
import { inputStyle, muted, primary, secondary } from './styles'

const nf = new Intl.NumberFormat('fa-IR')
const n = (v: number | null) => v === null ? '—' : nf.format(v)

// Opens inside the dashboard dialog: the whole report, and the actions this user may take on it.
export default function ReportDetails({ report, badge, isAdmin, onChanged }: {
  report: ApiReport; badge: ReactNode; isAdmin: boolean; onChanged: (message: string) => void
}) {
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [downloading, setDownloading] = useState<string | null>(null)

  async function run(action: () => Promise<{ ok?: boolean; message?: string }>, done: string) {
    setBusy(true); setError('')
    try { await action(); onChanged(done) }
    catch (e) { setError(e instanceof ApiError ? (e.body?.message ?? e.message) : 'انجام نشد.') }
    finally { setBusy(false) }
  }
  const approve = () => run(() => reportsApi.review(report.id, 'approve'), 'گزارش تأیید شد.')
  const reject = () => {
    if (!reason.trim()) { setError('دلیل اصلاح را بنویسید.'); return }
    void run(() => reportsApi.review(report.id, 'reject', reason.trim()), 'گزارش برای اصلاح برگشت داده شد.')
  }
  const cancel = () => {
    if (!confirmCancel) { setConfirmCancel(true); return }
    void run(() => reportsApi.cancel(report.id), 'گزارش لغو شد.')
  }
  const canApprove = isAdmin && report.status === 'pending'
  const canReject = isAdmin && (report.status === 'pending' || report.status === 'approved')
  const canCancel = !isAdmin && report.status === 'pending'

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3"><h3 className="break-words text-lg font-bold">قرارداد {report.contract}</h3>{badge}</div>
    <dl className={`grid grid-cols-2 gap-3 text-sm ${muted}`}>
      <div><dt className="font-bold">تاریخ گزارش</dt><dd dir="ltr" className="text-start">{report.date}</dd></div>
      <div><dt className="font-bold">شماره گزارش</dt><dd>{nf.format(report.id)}</dd></div>
      <div><dt className="font-bold">ناظر</dt><dd>{report.supervisor}</dd></div>
      <div><dt className="font-bold">زمان ثبت</dt><dd dir="ltr" className="text-start">{report.created}</dd></div>
      {report.reviewer && <div className="col-span-2"><dt className="font-bold">بررسی‌کننده</dt><dd>{report.reviewer}</dd></div>}
      <div className="col-span-2">
        <dt className="font-bold">وضعیت کارگاه</dt>
        <dd className={report.workshop_status === 'inactive' ? 'font-bold text-red-600 dark:text-red-400' : 'font-bold text-emerald-700 dark:text-emerald-400'}>
          {report.workshop_status === 'inactive' ? 'غیرفعال' : 'فعال'}
        </dd>
      </div>
    </dl>
    {report.workshop_status === 'inactive' && report.inactive_reason && (
      <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm dark:border-red-900/60 dark:bg-red-950/20">
        <p className="font-bold text-red-700 dark:text-red-300">دلیل غیرفعال بودن کارگاه</p>
        <p className="mt-1 whitespace-pre-wrap text-red-800 dark:text-red-200">{report.inactive_reason}</p>
      </div>
    )}
    {report.status === 'rejected' && report.reason && <Alert tone="error">دلیل اصلاح: {report.reason}</Alert>}

    <div className="space-y-2">
      {report.activities.length === 0 && <p className="rounded-xl bg-[#f3f6fb] p-3 text-sm dark:bg-[#192e49]">{report.workshop_status === 'inactive' ? 'کارگاه غیرفعال بوده و فعالیت اجرایی ثبت نشده است.' : 'این گزارش فعالیتی ندارد (بدون اجرا).'}</p>}
      {report.activities.map((a, i) => <div key={i} className="rounded-xl bg-[#f3f6fb] p-3 text-sm dark:bg-[#192e49]">
        <p className="font-bold">
          {nf.format(i + 1)}) {a.type}
          {a.axis ? ` — ${a.axis}` : ''}
        </p>
        {a.county && (
          <p className={`mt-1 text-xs ${muted}`}>
            شهرستان: {a.county}
          </p>
        )}
        <p className={muted}>
          {a.km_start !== null && a.km_end !== null ? `کیلومتر ${n(a.km_start)} تا ${n(a.km_end)} · ` : ''}
          طول {n(a.length)} م · سطح {n(a.area)} م² · {n(a.tons)} تن
          {a.side ? ` · ${a.side}` : ''}{a.line ? ` · ${a.line}` : ''}
        </p>
        {a.notes && <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{a.notes}</p>}
      </div>)}
    </div>

    {report.attachments?.length ? <section className="space-y-2">
      <h4 className="font-bold">پیوست‌های گزارش</h4>
      {report.attachments.map(file => <div key={file.id} className="rounded-xl bg-[#f3f6fb] p-3 text-sm dark:bg-[#192e49]">
        <p className="break-all font-bold">{file.name}</p>
        <dl className={`mt-2 grid grid-cols-2 gap-2 text-xs ${muted}`}>
          <div><dt>نوع فایل</dt><dd>{file.mime || 'نامشخص'}</dd></div>
          <div><dt>حجم</dt><dd>{nf.format(Math.round(file.size / 1024))} کیلوبایت</dd></div>
          <div><dt>زمان بارگذاری</dt><dd dir="ltr" className="text-start">{file.uploaded_at}</dd></div>
          <div><dt>ارسال‌کننده</dt><dd>{file.uploader}</dd></div>
        </dl>
        <button type="button" disabled={downloading === file.id} className={`${secondary} mt-3`} onClick={async () => {
          setDownloading(file.id); setError('')
          try {
            const result = await download('/api/report/attachment?id=' + report.id + '&file=' + encodeURIComponent(file.id))
            const url = URL.createObjectURL(result.blob)
            const link = document.createElement('a')
            link.href = url; link.download = result.filename; link.click()
            URL.revokeObjectURL(url)
          } catch (e) { setError(e instanceof ApiError ? e.message : 'دانلود پیوست انجام نشد.') }
          finally { setDownloading(null) }
        }}>{downloading === file.id ? <Spinner/> : 'دانلود فایل'}</button>
      </div>)}
    </section> : null}

    {error && <Alert tone="error">{error}</Alert>}
    {rejecting && <label className="grid gap-1.5 text-sm font-semibold">دلیل اصلاح
      <textarea rows={3} className={inputStyle} value={reason} onChange={e => setReason(e.target.value)} placeholder="دلیل را برای ناظر بنویسید…"/></label>}
    {(canApprove || canReject || canCancel) && <div className="flex flex-wrap gap-2">
      {canApprove && <button type="button" disabled={busy} className={`${primary} bg-[#15803d] hover:bg-[#126b33]`} onClick={() => void approve()}>{busy ? <Spinner/> : 'تأیید گزارش'}</button>}
      {canReject && (rejecting
        ? <button type="button" disabled={busy} className={`${primary} bg-[#b42318] hover:bg-[#9b1c13]`} onClick={reject}>{busy ? <Spinner/> : 'ثبت برگشت برای اصلاح'}</button>
        : <button type="button" disabled={busy} className={secondary} onClick={() => setRejecting(true)}>برگشت برای اصلاح</button>)}
      {canCancel && <button type="button" disabled={busy} className={secondary} onClick={cancel}>{busy ? <Spinner/> : confirmCancel ? 'مطمئنید؟ تأیید لغو' : 'لغو گزارش'}</button>}
    </div>}
  </div>
}
