import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'

export default function Register() {
  const navigate = useNavigate()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!fullName || !email || !password) return toast.error('Semua kolom wajib diisi')
    if (password.length < 6) return toast.error('Password minimal 6 karakter')

    setLoading(true)
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    })
    setLoading(false)

    if (error) return toast.error(error.message)
    toast.success('Registrasi berhasil! Silakan cek email jika verifikasi diperlukan.')
    navigate('/login')
  }

  return (
    <div className="grid min-h-screen place-items-center bg-gray-50 p-4">
      <form
        onSubmit={handleRegister}
        className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-8 shadow"
      >
        <h1 className="text-2xl font-bold">Daftar VOTERRA</h1>

        <div>
          <label className="mb-1 block text-sm font-medium">Nama lengkap</label>
          <input
            value={fullName}
            onChange={e => setFullName(e.target.value)}
            className="w-full rounded-xl border px-3 py-2"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">Email</label>
          <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            className="w-full rounded-xl border px-3 py-2"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium">Password</label>
          <input
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            className="w-full rounded-xl border px-3 py-2"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-black py-2 text-white disabled:opacity-50"
        >
          {loading ? 'Memproses...' : 'Daftar'}
        </button>

        <p className="text-center text-sm">
          Sudah punya akun?{' '}
          <Link to="/login" className="font-semibold underline">Masuk</Link>
        </p>
      </form>
    </div>
  )
}