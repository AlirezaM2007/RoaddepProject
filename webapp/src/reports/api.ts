import { request, tokenStore, ApiError } from '../auth/api'

// What /api/reports returns for one report
export type ApiActivity = {
  type: string
  axis: string
  county?: string
  km_start: number | null
  km_end: number | null
  length: number | null
  area: number | null
  tons: number | null
  side: string
  line: string
  notes: string
}
export type ApiAttachment = { id: string; name: string; mime: string; size: number; uploaded_at: string; uploader: string }
export type ApiStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'superseded'
export type ApiReport = {
  id: number; date: string; contract: string; supervisor: string; status: ApiStatus
  reason: string | null; reviewer: string | null; created: string; reviewed: string | null
  workshop_status?: 'active' | 'inactive'; inactive_reason?: string | null
  activities: ApiActivity[]
  attachments?: ApiAttachment[]
}

// What /api/meta returns: the lists the form needs (only contracts this user may use)
export type Meta = {
  name: string; username: string; role: string
  can_report: boolean; admin: { username: string; name: string } | null
  contracts: { number: string; contractor: string; consultant: string; title: string; axes: string[]; hoza: string }[]
  activities: { name: string; include: boolean }[]
  sides: string[]; lines: string[]
}

export type AsphaltAnalyticsData = {
  totalTons: number
  contractsCount: number
  series: { label: string; tons: number }[]
  byContract: { id: string; name: string; axis: string; tons: number }[]
  byAxis: { id: string; name: string; tons: number }[]
}

export type ReportPayload = Record<string, unknown>
export type SubmitResult = { ok: boolean; sid: number | null; errors: string[]; warnings: string[] }

export const reportsApi = {
  meta: () => request<Meta>('GET', '/api/meta'),
  list: (scope: 'mine' | 'all' | 'pending') => request<ApiReport[]>('GET', `/api/reports?scope=${scope}`),
  asphaltAnalytics: (range: 'weekly' | 'monthly' | '6months' | 'yearly') => request<AsphaltAnalyticsData>('GET', `/api/analytics/asphalt?range=${range}`),
  submit: (payload: ReportPayload) => request<SubmitResult>('POST', '/api/report', payload),
  submitWithFiles: async (payload: ReportPayload, files: File[]) => {
    const form = new FormData()
    form.append('payload', new Blob([JSON.stringify(payload)], { type: 'application/json' }))
    files.forEach((file, index) => form.append('file_' + index, file, file.name))
    const token = tokenStore.get()
    let response: Response
    try {
      response = await fetch('/api/report/with-attachments', { method: 'POST', headers: token ? { Authorization: 'Bearer ' + token } : {}, body: form })
    } catch { throw new ApiError(0, 'اتصال به سرور برقرار نشد.') }
    let body: any = null
    try { body = await response.json() } catch { /* empty response */ }
    if (!response.ok) throw new ApiError(response.status, body?.error ?? body?.errors?.join('، ') ?? 'ارسال گزارش ناموفق بود.', body)
    return body as SubmitResult
  },
  review: (id: number, action: 'approve' | 'reject', reason = '') => request<{ ok: boolean; message: string }>('POST', '/api/review', { id, action, reason }),
  cancel: (id: number) => request<{ ok: boolean }>('POST', '/api/cancel', { id }),
}
