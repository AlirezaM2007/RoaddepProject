import type { ReactNode } from 'react'

// Same look as the dashboard (class strings copied from App.tsx so the two stay consistent)
export const panel = 'rounded-2xl border border-line bg-white shadow-[0_2px_5px_#142b4b06]'
export const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-bold text-white transition-colors hover:bg-[#17479e] disabled:cursor-wait disabled:opacity-70'
export const secondary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-3 text-sm font-semibold text-ink transition-colors hover:bg-[#edf3fd] disabled:cursor-wait disabled:opacity-70'
export const inputStyle = 'min-h-11 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-brand/20'

const icons = {
  eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/></>,
  eyeOff: <><path d="M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.9M6.6 7.6A17 17 0 0 0 2 12s3.5 6 10 6a10 10 0 0 0 4-.8"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></>,
  shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
  user: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
  lock: <><rect x="4" y="10.5" width="16" height="10.5" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></>,
  logout: <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9"/>,
  users: <><path d="M16.5 20v-1.5a4 4 0 0 0-4-4h-6a4 4 0 0 0-4 4V20"/><circle cx="9.5" cy="7.5" r="3.5"/><path d="M21.5 20v-1.5a4 4 0 0 0-3-3.9M15.5 4.1a3.5 3.5 0 0 1 0 6.8"/></>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  check: <><circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/></>,
  alert: <><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 4h.01"/></>,
  search: <><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/></>,
  refresh: <path d="M20 5v5h-5M4 19v-5h5M5.6 9A7.5 7.5 0 0 1 19 7l1 3M18.4 15A7.5 7.5 0 0 1 5 17l-1-3"/>,
  chevron: <path d="m6 9 6 6 6-6"/>,
  plus: <path d="M12 5v14M5 12h14"/>,
  trash: <path d="M4 7h16M9 7V4.5h6V7m3 0-1 13H7L6 7m4 4v6m4-6v6"/>,
  road: <path d="M8 3 4 21M16 3l4 18M12 4v3m0 4v3m0 4v3"/>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  timer: <><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M9 2h6m-3 0v3m5.5 1.5 1.5-1.5"/></>,
  upload: <><path d="M12 16V4m-4 4 4-4 4 4"/><path d="M4 16v4h16v-4"/></>,
}
export type IconName = keyof typeof icons

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} className="shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{icons[name]}</svg>
}

export const roleLabel = { supervisor: 'ناظر مقیم', approver: 'ناظر عالی', host: 'ادمین اصلی' } as const
export const roleBadge = {
  supervisor: 'bg-[#ecf0f7] text-[#435675]',
  approver: 'bg-[#e5efff] text-[#1a468f]',
  host: 'bg-[#fff3d8] text-[#805008]',
} as const

export function Spinner() {
  return <span aria-hidden="true" className="inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent"/>
}

export function Alert({ tone, children }: { tone: 'error' | 'success' | 'warning'; children: ReactNode }) {
  const style = {
    error: 'border-[#f2c4c0] bg-[#fdeceb] text-[#8f1f19]',
    success: 'border-[#badfce] bg-[#e5f7ef] text-[#11604e]',
    warning: 'border-[#f1dba3] bg-[#fff6dc] text-[#805008]',
  }[tone]
  return <p role={tone === 'error' ? 'alert' : 'status'} className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold ${style}`}><Icon name={tone === 'success' ? 'check' : 'alert'} size={18}/><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{children}</span></p>
}
