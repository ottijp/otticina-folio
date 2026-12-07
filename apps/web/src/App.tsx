import '@otticina/ui/tokens.css'
import '@otticina/ui/base.css'
import '@otticina/ui/components.css'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { useSession } from './useSession.js'
import { LoginPage } from './LoginPage.js'
import { ReaderPage } from './ReaderPage.js'
import { FeedOrganizerPage } from './FeedOrganizerPage.js'
import { AppLayout } from './components/AppLayout.js'
import { SessionGate } from './components/SessionGate.js'

export function App() {
  const { api, session, login, logout } = useSession()

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<SessionGate session={session} />}>
          <Route path="/login" element={<LoginPage login={login} />} />
          <Route element={<AppLayout logout={logout} />}>
            <Route path="/" element={<ReaderPage api={api} />} />
            <Route path="/feeds" element={<FeedOrganizerPage api={api} />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
