import { request } from '../auth/api'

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
export type ApiStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'superseded'
export type ApiReport = {
  id: number; date: string; contract: string; supervisor: string; status: ApiStatus
  reason: string | null; reviewer: string | null; created: string; reviewed: string | null
  workshop_status?: 'active' | 'inactive'; inactive_reason?: string | null
  activities: ApiActivity[]
}

// What /api/meta returns: the lists the form needs (only contracts this user may use)
export type Meta = {
  name: string; username: string; role: string
  can_report: boolean; admin: { username: string; name: string } | null
  contracts: { number: string; contractor: string; consultant: string; title: string; axes: string[]; hoza: string }[]
  activities: { name: string; include: boolean }[]
  sides: string[]; lines: string[]
}

export type ReportPayload = Record<string, unknown>
export type SubmitResult = { ok: boolean; sid: number | null; errors: string[]; warnings: string[] }

export const reportsApi = {
  meta: () => request<Meta>('GET', '/api/meta'),
  list: (scope: 'mine' | 'all' | 'pending') => request<ApiReport[]>('GET', `/api/reports?scope=${scope}`),
  submit: (payload: ReportPayload) => request<SubmitResult>('POST', '/api/report', payload),
  review: (id: number, action: 'approve' | 'reject', reason = '') => request<{ ok: boolean; message: string }>('POST', '/api/review', { id, action, reason }),
  cancel: (id: number) => request<{ ok: boolean }>('POST', '/api/cancel', { id }),
}
