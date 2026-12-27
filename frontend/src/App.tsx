import { lazy } from 'react'
import { Route, Routes } from 'react-router-dom'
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
const PlaceholderSectionPage = lazy(() =>
  import('./pages/app/PlaceholderSectionPage.tsx').then((module) => ({
    default: module.PlaceholderSectionPage,
  })),
)

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/app" element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="flights" element={<FlightsPage />} />
        <Route path="flights/:flightId" element={<FlightDetailPage />} />
        <Route path="journeys" element={<JourneysPage />} />
        <Route path="journeys/:journeyId" element={<JourneyDetailPage />} />
        <Route
          path="alerts"
          element={
            <PlaceholderSectionPage
              stage="Coming in T21"
              title="Disruption Alerts"
              summary="Real-time alert inbox streamed over authenticated WebSockets with reconnect handling."
            />
          }
        />
      </Route>
    </Routes>
  )
}
