import mark from '../../public/icon-512.png?url'
import App from '../App'
import AccountMenu from './AccountMenu'
import { useAuth } from './AuthContext'
import LoginPage from './LoginPage'
import { Spinner } from './ui'
import DemoPreview from '../demo/DemoPreview'

// Decides what to show: the login page, a short loading screen, or the dashboard.
export default function Gate() {
  const { state } = useAuth()
  if (state.status === 'loading') {
    return <div dir="rtl" className="grid min-h-screen place-items-center bg-canvas text-muted">
      <div className="flex flex-col items-center gap-3"><img src={mark} alt="" className="size-14 rounded-2xl"/><span className="flex items-center gap-2 text-sm font-semibold"><Spinner/>در حال بارگیری…</span></div>
    </div>
  }
  if (state.status === 'anonymous') return <DemoPreview />
  return <App account={<AccountMenu/>}/>
}
