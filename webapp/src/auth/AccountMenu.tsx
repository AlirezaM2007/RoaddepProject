import { useEffect, useRef, useState } from 'react'
import { useAuth, useSessionUser } from './AuthContext'
import HostPanel from './HostPanel'
import { Icon, roleBadge, roleLabel, secondary } from './ui'

// Sits in the dashboard header (passed to <App account={...}/>): who is signed in, host tools, sign out.
export default function AccountMenu() {
  const user = useSessionUser()
  const { logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [hostPanel, setHostPanel] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const initial = user.full_name.trim().charAt(0) || '?'
  return (
    <div ref={root} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} className={`${secondary} gap-2 ps-2 pe-3`}>
        <span className="grid size-8 place-items-center rounded-full bg-brand text-sm font-extrabold text-white">{initial}</span>
        <span className="hidden max-w-[140px] truncate sm:inline">{user.full_name}</span>
        <span className={`hidden rounded-full px-2 py-0.5 text-xs font-bold sm:inline ${roleBadge[user.role]}`}>{roleLabel[user.role]}</span>
        <Icon name="chevron" size={16}/>
      </button>
      {open && (
        <div role="menu" className="absolute end-0 top-[calc(100%+8px)] z-30 w-[260px] overflow-hidden rounded-2xl border border-line bg-white text-ink shadow-[0_12px_32px_#142b4b26]">
          <div className="border-b border-line px-4 py-3">
            <p className="truncate font-bold">{user.full_name}</p>
            <p dir="ltr" className="truncate text-start text-sm text-muted">@{user.username}</p>
            <span className={`mt-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${roleBadge[user.role]}`}>{roleLabel[user.role]}</span>
          </div>
          <div className="p-1.5">
            {user.role === 'host' && <button type="button" role="menuitem" onClick={() => { setOpen(false); setHostPanel(true) }} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold hover:bg-[#edf3fd]"><Icon name="users" size={19}/>مدیریت ادمین‌ها</button>}
            <button type="button" role="menuitem" onClick={() => void logout()} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-[#a3231c] hover:bg-[#fdeceb]"><Icon name="logout" size={19}/>خروج از حساب</button>
          </div>
        </div>
      )}
      {hostPanel && <HostPanel close={() => setHostPanel(false)}/>}
    </div>
  )
}
