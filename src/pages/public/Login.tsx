import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/useAuth'

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const { session, loading: authLoading } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  // Kalau sudah login, tidak perlu melihat halaman login lagi
  const requestedPath = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname
  const redirectTo = requestedPath?.startsWith('/') && !requestedPath.startsWith('//')
    ? requestedPath
    : '/catalog'

  if (!authLoading && session) return <Navigate to={redirectTo} replace />

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !password) return toast.error('Email dan password wajib diisi')

    setLoading(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setLoading(false)

    if (error) return toast.error('Email atau password salah')
    toast.success('Login berhasil!')
    navigate(redirectTo)
  }

  return (
    <div className="grid min-h-screen place-items-center bg-gray-50 p-4">
      <form
        onSubmit={handleLogin}
        className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-8 shadow"
      >
        <h1 className="text-2xl font-bold">Masuk ke VOTERRA</h1>
        <p className="text-sm text-gray-500">Your Voice, Your Choice.</p>

        <div>
          <label className="mb-1 block text-sm font-medium">Email</label>
          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            className="w-full rounded-xl border px-3 py-2"
            placeholder="nama@email.com"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">Password</label>
          <input
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            className="w-full rounded-xl border px-3 py-2"
            placeholder="••••••••"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-black py-2 text-white disabled:opacity-50"
        >
          {loading ? 'Memproses...' : 'Masuk'}
        </button>

        <p className="text-center text-sm">
          Belum punya akun?{' '}
          <Link to="/register" className="font-semibold underline">Daftar</Link>
        </p>
      </form>
    </div>
  )
}