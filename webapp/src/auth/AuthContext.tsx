import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, authApi, setUnauthorizedHandler, tokenStore } from './api'
import type { SessionUser } from './api'

type AuthState =
  | { status: 'loading' }
  | { status: 'anonymous'; notice?: string }
  | { status: 'authenticated'; user: SessionUser }

type AuthContextValue = {
  state: AuthState
  signup: (nationalCode: string, phone: string, password: string, fullName: string) => Promise<void>
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}

export function useSessionUser() {
  const { state } = useAuth()
  if (state.status !== 'authenticated') throw new Error('No signed-in user')
  return state.user
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' })
  const lastActivity = useRef(Date.now())
  const lastPing = useRef(Date.now())

  // any 401 from an authenticated call sends the user back to the login page
  useEffect(() => {
    setUnauthorizedHandler(message => { tokenStore.clear(); setState({ status: 'anonymous', notice: message }) })
  }, [])

  // restore the session after a page reload
  useEffect(() => {
    if (!tokenStore.get()) { setState({ status: 'anonymous' }); return }
    authApi.me()
      .then(response => setState({ status: 'authenticated', user: response.data }))
      .catch(error => {
        if (!(error instanceof ApiError) || error.status !== 401) setState({ status: 'anonymous', notice: error instanceof ApiError ? error.message : undefined })
      })
  }, [])

  // The server ends a session after `expires_in` seconds without requests. The dashboard does not call the server
  // on every click, so the page tracks activity itself: it signs out when idle for that long and keeps the server
  // session alive (at most once a minute) only while the user is really working.
  const authenticated = state.status === 'authenticated'
  useEffect(() => {
    if (!authenticated) return
    const touch = () => { lastActivity.current = Date.now() }
    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const
    events.forEach(name => window.addEventListener(name, touch, { passive: true }))
    const timer = window.setInterval(() => {
      const idleMs = Date.now() - lastActivity.current
      if (idleMs >= tokenStore.expiresIn() * 1000) {
        tokenStore.clear()
        setState({ status: 'anonymous', notice: 'نشست شما به‌دلیل بی‌فعالیتی تمام شد؛ دوباره وارد شوید.' })
      } else if (lastActivity.current > lastPing.current && Date.now() - lastPing.current > 60_000) {
        lastPing.current = Date.now()
        authApi.me().catch(() => {})
      }
    }, 15_000)
    return () => { events.forEach(name => window.removeEventListener(name, touch)); window.clearInterval(timer) }
  }, [authenticated])

  const login = useCallback(async (username: string, password: string) => {
    const response = await authApi.login(username.trim(), password)
    tokenStore.set(response.data.token, response.data.expires_in)
    lastActivity.current = lastPing.current = Date.now()
    setState({ status: 'authenticated', user: response.data.user })
  }, [])

  const signup = useCallback(async (nationalCode: string, phone: string, password: string, fullName: string) => {
    await authApi.signup(nationalCode, phone, password, fullName.trim())
  }, [])

  const logout = useCallback(async () => {
    try { await authApi.logout() } catch { /* the session may already be gone */ }
    tokenStore.clear()
    setState({ status: 'anonymous' })
  }, [])

  const value = useMemo(() => ({ state, login, signup, logout }), [state, login, signup, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
