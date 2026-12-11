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
