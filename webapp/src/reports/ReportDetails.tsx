import { useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError } from '../auth/api'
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
    </dl>
    {report.status === 'rejected' && report.reason && <Alert tone="error">دلیل اصلاح: {report.reason}</Alert>}

    <div className="space-y-2">
      {report.activities.length === 0 && <p className="rounded-xl bg-[#f3f6fb] p-3 text-sm dark:bg-[#192e49]">این گزارش فعالیتی ندارد (بدون اجرا).</p>}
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
