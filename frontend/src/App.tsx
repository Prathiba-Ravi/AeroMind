import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './auth/AuthContext.tsx'
import { AppShell } from './components/layout/AppShell.tsx'
import Home from './pages/Home.tsx'

const DashboardPage = lazy(() =>
  import('./pages/app/DashboardPage.tsx').then((module) => ({
    default: module.DashboardPage,
  })),
)
const FlightsPage = lazy(() =>
  import('./pages/app/FlightsPage.tsx').then((module) => ({
    default: module.FlightsPage,
  })),
)
const FlightDetailPage = lazy(() =>
  import('./pages/app/FlightDetailPage.tsx').then((module) => ({
    default: module.FlightDetailPage,
  })),
)
const JourneysPage = lazy(() =>
  import('./pages/app/JourneysPage.tsx').then((module) => ({
    default: module.JourneysPage,
  })),
)
const JourneyDetailPage = lazy(() =>
  import('./pages/app/JourneyDetailPage.tsx').then((module) => ({
    default: module.JourneyDetailPage,
  })),
)
const AlertsPage = lazy(() =>
  import('./pages/app/AlertsPage.tsx').then((module) => ({
    default: module.AlertsPage,
  })),
)
const LiveFlightPage = lazy(() =>
  import('./pages/app/LiveFlightPage.tsx').then((module) => ({
    default: module.LiveFlightPage,
  })),
)
const AuthPage = lazy(() =>
  import('./pages/AuthPage.tsx').then((module) => ({ default: module.AuthPage })),
)
const AuthCallbackPage = lazy(() =>
  import('./pages/AuthCallbackPage.tsx').then((module) => ({ default: module.AuthCallbackPage })),
)

function RequireAuth({ children }: { children: ReactNode }) {
  const { token } = useAuth()
  const location = useLocation()
  if (!token) return <Navigate to="/login" state={{ from: location.pathname }} replace />
  return children
}

export default function App() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-midnight px-6 py-16 font-sans text-sm text-soft/65">Loading AeroMind…</main>}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/signup" element={<AuthPage mode="signup" />} />
        <Route path="/auth/callback" element={<AuthCallbackPage />} />
        <Route path="/app" element={<RequireAuth><AppShell /></RequireAuth>}>
          <Route index element={<DashboardPage />} />
          <Route path="flights" element={<FlightsPage />} />
          <Route path="flights/:flightId" element={<FlightDetailPage />} />
          <Route path="live" element={<LiveFlightPage />} />
          <Route path="journeys" element={<JourneysPage />} />
          <Route path="journeys/:journeyId" element={<JourneyDetailPage />} />
          <Route path="alerts" element={<AlertsPage />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
