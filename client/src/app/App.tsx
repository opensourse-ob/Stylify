import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import LoginPage from '../pages/LoginPage'
import SignupPage from '../pages/SignupPage'
import ProtectedRoute from './ProtectedRoute'
import PublicRoute from './PublicRoute'
import StylifyApp from './StylifyApp'
import OnboardingPage from '../pages/OnboardingPage'
import ForgotPasswordPage from '../pages/ForgotPasswordPage'
import UpdatePasswordPage from '../pages/UpdatePasswordPage'
import { useAuth } from '../context/AuthContext'
import GarmentGeometryWorkspace from '../features/garmentGeometry/GarmentGeometryWorkspace'

function RecoveryRouteBoundary() {
  const { pathname } = useLocation()
  const { clearPasswordRecovery } = useAuth()

  useEffect(() => {
    if (pathname !== '/update-password') clearPasswordRecovery()
  }, [pathname, clearPasswordRecovery])

  return null
}

export default function App() {
  return (
    <BrowserRouter>
      <RecoveryRouteBoundary />
      <Routes>
        {import.meta.env.DEV ? <Route path="/dev/garment-geometry" element={<GarmentGeometryWorkspace />} /> : null}
        <Route
          path="/login"
          element={
            <PublicRoute>
              <LoginPage />
            </PublicRoute>
          }
        />

        <Route
          path="/signup"
          element={
            <PublicRoute>
              <SignupPage />
            </PublicRoute>
          }
        />

        <Route
          path="/forgot-password"
          element={
            <PublicRoute>
              <ForgotPasswordPage />
            </PublicRoute>
          }
        />

        <Route path="/update-password" element={<UpdatePasswordPage />} />

        <Route
        path='/onboarding'
        element={
          <ProtectedRoute>
            <OnboardingPage />
          </ProtectedRoute>
        }
        />

        <Route
          path="/app"
          element={
            <ProtectedRoute>
              <StylifyApp />
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
