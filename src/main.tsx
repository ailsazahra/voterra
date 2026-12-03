import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Root element tidak ditemukan.')
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  rootElement.innerHTML = `
    <main style="min-height:100vh;display:grid;place-items:center;padding:24px;font-family:system-ui,sans-serif;background:#f8fafc;color:#0f172a">
      <section style="max-width:560px;border:1px solid #fecaca;border-radius:16px;background:white;padding:24px;box-shadow:0 12px 30px rgba(15,23,42,.08)">
        <h1 style="margin:0 0 8px;font-size:20px">Konfigurasi Vercel belum lengkap</h1>
        <p style="margin:0;line-height:1.6;color:#475569">Tambahkan VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di Vercel, lalu pilih redeploy.</p>
      </section>
    </main>
  `
} else {
  void import('./App.tsx').then(({ default: App }) => {
    createRoot(rootElement).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
}
