import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, userAdminApi } from './api'
import type { ManagedUser } from './api'
import { Alert, Icon, Spinner, inputStyle, panel, roleBadge, roleLabel, secondary } from './ui'

// Host-only dialog: make a user an admin, or take admin away.
export default function HostPanel({ close }: { close: () => void }) {
  const [users, setUsers] = useState<ManagedUser[] | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [pending, setPending] = useState<string | null>(null)   // username being changed
  const [armed, setArmed] = useState<string | null>(null)       // demote needs a second click
  const dialog = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    setError('')
    try { setUsers(await userAdminApi.list()) }
    catch (e) { setError(e instanceof ApiError ? e.message : 'دریافت فهرست ممکن نشد.') }
  }, [])
  useEffect(() => { void load() }, [load])

  useEffect(() => {
    dialog.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])

  async function change(user: ManagedUser, role: 'supervisor' | 'approver') {
    if (role === 'supervisor' && armed !== user.username) { setArmed(user.username); return }
    setArmed(null); setPending(user.username); setError(''); setNotice('')
    try {
      await userAdminApi.setRole(user.username, role)
      setNotice(role === 'approver' ? `«${user.name}» ادمین شد.` : `«${user.name}» از ادمینی برکنار شد.`)
      await load()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'تغییر نقش انجام نشد.')
    } finally { setPending(null) }
  }

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (users ?? []).filter(u => !q || `${u.name} ${u.username}`.toLowerCase().includes(q))
  }, [users, query])
  const admins = (users ?? []).filter(u => u.role !== 'supervisor').length

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-[#0a1a33]/55 p-3 sm:p-6" onMouseDown={e => { if (e.target === e.currentTarget) close() }}>
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="host-title" dir="rtl"
        className={`${panel} flex max-h-[88vh] w-full max-w-[640px] flex-col overflow-hidden text-ink outline-none`}>
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 id="host-title" className="text-lg font-extrabold">مدیریت ادمین‌ها</h2>
            <p className="mt-0.5 text-sm text-muted">فقط شما (هاست) می‌توانید ادمین بسازید یا ادمینی را بردارید. {users && <>اکنون {new Intl.NumberFormat('fa-IR').format(admins)} نفر ادمین یا هاست هستند.</>}</p>
          </div>
          <button type="button" aria-label="بستن" onClick={close} className={`${secondary} size-10 p-0`}><Icon name="close" size={18}/></button>
        </div>

        <div className="flex gap-2 px-5 pt-4">
          <label className="relative min-w-0 flex-1"><span className="sr-only">جستجوی کاربر</span>
            <span className="pointer-events-none absolute start-3 top-3 text-muted"><Icon name="search" size={18}/></span>
            <input className={`${inputStyle} ps-10`} value={query} placeholder="جستجوی نام یا نام کاربری" onChange={e => setQuery(e.target.value)}/>
          </label>
          <button type="button" aria-label="بارگیری دوباره" onClick={() => void load()} className={`${secondary} size-11 p-0`}><Icon name="refresh" size={18}/></button>
        </div>

        <div className="grid gap-2 px-5 pt-3">{error && <Alert tone="error">{error}</Alert>}{notice && <Alert tone="success">{notice}</Alert>}</div>

        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-4" aria-busy={users === null}>
          {users === null && !error && <li className="flex items-center justify-center gap-2 py-10 text-sm text-muted"><Spinner/>در حال بارگیری…</li>}
          {users !== null && shown.length === 0 && <li className="py-10 text-center text-sm text-muted">کاربری پیدا نشد.</li>}
          {shown.map(user => (
            <li key={user.username} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-[#fafcff] px-3 py-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#2259c4] font-extrabold text-white">{user.name.trim().charAt(0) || '?'}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{user.name}{user.me && <span className="ms-2 text-xs font-semibold text-muted">(شما)</span>}</p>
                <p dir="ltr" className="truncate text-start text-sm text-muted">@{user.username}</p>
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${roleBadge[user.role]}`}>{roleLabel[user.role]}</span>
              {user.can_set_role && (user.role === 'supervisor'
                ? <button type="button" disabled={pending === user.username} onClick={() => void change(user, 'approver')} className={`${secondary} min-h-10 border-[#9fbdf1] text-[#1a468f]`}>{pending === user.username ? <Spinner/> : 'ارتقا به ادمین'}</button>
                : <button type="button" disabled={pending === user.username} onClick={() => void change(user, 'supervisor')} className={`${secondary} min-h-10 ${armed === user.username ? 'border-[#e3a39e] bg-[#fdeceb] text-[#8f1f19]' : ''}`}>{pending === user.username ? <Spinner/> : armed === user.username ? 'مطمئنید؟ تأیید برکناری' : 'برکناری از ادمینی'}</button>)}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
