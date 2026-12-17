import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { ToastProvider } from './components/ui/ToastProvider'
import { FloodlightBackground } from './components/layout/FloodlightBackground'
import { BroadcastTicker } from './components/layout/BroadcastTicker'
import { SetupNoticeBanner } from './components/layout/SetupNoticeBanner'
import { Navbar } from './components/layout/Navbar'
import { Footer } from './components/layout/Footer'
import { ProtectedRoute } from './components/layout/ProtectedRoute'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import { LandingPage } from './pages/LandingPage'
import { AuthPage } from './pages/AuthPage'
import { PlayerDashboard } from './pages/PlayerDashboard'
import { AdminDashboard } from './pages/AdminDashboard'
import { CaptainDashboard } from './pages/CaptainDashboard'
import { AuctionRoomPage } from './pages/AuctionRoomPage'
import { SquadsPage } from './pages/SquadsPage'
import { TeamProfilePage } from './pages/TeamProfilePage'
import { TeamComparisonPage } from './pages/TeamComparisonPage'
import { AuctionResultsPage } from './pages/AuctionResultsPage'
import { NotificationsPage } from './pages/NotificationsPage'

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <div className="relative flex min-h-screen flex-col bg-[#101112] text-[#F2F0E9]">
            <FloodlightBackground />
            <SetupNoticeBanner />
            <BroadcastTicker />
            <Navbar />
            <main className="relative z-10 flex-1">
              <ErrorBoundary>
                <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/auth" element={<AuthPage />} />
                <Route path="/auction" element={<AuctionRoomPage />} />
                <Route path="/squads" element={<SquadsPage />} />
                <Route path="/teams/:teamId" element={<TeamProfilePage />} />
                <Route path="/compare" element={<TeamComparisonPage />} />
                <Route path="/results" element={<AuctionResultsPage />} />
                <Route
                  path="/player"
                  element={
                    <ProtectedRoute allowedRoles={['player', 'captain', 'owner']}>
                      <PlayerDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/captain"
                  element={
                    <ProtectedRoute allowedRoles={['captain']}>
                      <CaptainDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute allowedRoles={['owner']}>
                      <AdminDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/notifications"
                  element={
                    <ProtectedRoute allowedRoles={['player', 'captain', 'owner']}>
                      <NotificationsPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </ErrorBoundary>
            </main>
            <Footer />
          </div>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
