import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/useAuth'

export default function AppLayout() {
  const { profile, session } = useAuth()
  const navigate = useNavigate()

  const logout = async () => {
    await supabase.auth.signOut()
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-950">
      <header className="site-header">
        <div className="site-header-inner">
          <NavLink to="/catalog" className="brand-lockup" aria-label="VOTERRA beranda">
            <span className="brand-mark">V</span>
            <span className="brand-wordmark">VOTERRA<span>.</span></span>
          </NavLink>
          <nav className="site-nav">
            <NavLink to="/catalog" className={({ isActive }: { isActive: boolean }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}>Jelajahi event</NavLink>
            {session && (
              <>
                <NavLink to="/dashboard" className={({ isActive }: { isActive: boolean }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}>Akun saya</NavLink>
                {profile?.role === 'admin' && (
                  <NavLink to="/admin" className={({ isActive }: { isActive: boolean }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}>Admin</NavLink>
                )}
                <button onClick={logout} className="nav-link">Keluar</button>
              </>
            )}
            {!session && (
              <>
                <NavLink to="/login" className="nav-link">Masuk</NavLink>
                <NavLink to="/register" className="header-cta">Buat akun</NavLink>
              </>
            )}
          </nav>
        </div>
      </header>
      <main><Outlet /></main>
    </div>
  )
}
