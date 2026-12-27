import { Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell.tsx'
import Home from './pages/Home.tsx'
import { DashboardPage } from './pages/app/DashboardPage.tsx'
import { FlightDetailPage } from './pages/app/FlightDetailPage.tsx'
import { FlightsPage } from './pages/app/FlightsPage.tsx'
import { JourneysPage } from './pages/app/JourneysPage.tsx'
import { PlaceholderSectionPage } from './pages/app/PlaceholderSectionPage.tsx'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/app" element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="flights" element={<FlightsPage />} />
        <Route path="flights/:flightId" element={<FlightDetailPage />} />
        <Route path="journeys" element={<JourneysPage />} />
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
