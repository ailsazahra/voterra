import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../context/useAuth'

export function ProtectedRoute() {
  const { session, loading } = useAuth()
  if (loading) return <p className="p-8">Memuat...</p>
  return session ? <Outlet /> : <Navigate to="/login" replace />
}

export function AdminRoute() {
  const { profile, loading } = useAuth()
  if (loading) return <p className="p-8">Memuat...</p>
  return profile?.role === 'admin' ? <Outlet /> : <Navigate to="/dashboard" replace />
}