import { Navigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import LoadingCard from '../components/ui/LoadingCard'
import { isNativeApp } from '../platform/native'
import LandingPage from './LandingPage'

export default function Home() {
  const { user, loading } = useAuth()

  if (loading) return <LoadingCard message="Restaurando sesión…" />

  if (user?.role === 'ADMIN') return <Navigate to="/admin" replace />
  if (user?.role === 'PROFESSOR') return <Navigate to="/professor" replace />
  if (user?.role === 'STUDENT') return <Navigate to="/student" replace />
  if (user?.role === 'GUARDIAN') return <Navigate to="/familia" replace />
  if (user) return <Navigate to="/unauthorized" replace />

  if (isNativeApp()) return <Navigate to="/login" replace />

  return <LandingPage />
}
