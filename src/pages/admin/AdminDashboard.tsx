import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/useAuth'

type VotingEvent = {
  id: string
  title: string
  status: string
  vote_price: number | null
}

export default function AdminDashboard() {
  const { profile } = useAuth()
  const [events, setEvents] = useState<VotingEvent[]>([])
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let active = true
    supabase.from('events').select('*').order('title')
      .then(({ data, error }) => {
        if (!active) return
        if (error) setLoadError(error.message)
        const rows = (data as VotingEvent[]) ?? []
        setEvents(rows)
        setPrices(Object.fromEntries(rows.map(event => [event.id, event.vote_price?.toString() ?? ''])))
        setLoading(false)
      })
    return () => { active = false }
  }, [])

  const savePrice = async (event: VotingEvent) => {
    const price = Number(prices[event.id])
    if (!Number.isSafeInteger(price) || price < 1000 || price > 5000) {
      toast.error('Harga per suara harus antara Rp1.000 dan Rp5.000.')
      return
    }

    setSavingId(event.id)
    const { error } = await supabase.rpc('set_event_vote_price', {
      p_event_id: event.id,
      p_vote_price: price,
    })
    setSavingId(null)
    if (error) return toast.error(`Harga tidak tersimpan: ${error.message}`)
    setEvents(current => current.map(item => item.id === event.id ? { ...item, vote_price: price } : item))
    toast.success(`Harga suara untuk ${event.title} berhasil diperbarui.`)
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <p className="text-sm font-semibold text-indigo-600">Administrasi</p>
      <h1 className="mt-2 text-4xl font-black">Admin VOTERRA</h1>
      <p className="mt-3 text-slate-600">Kelola event, kandidat, kategori, produk, dan pemantauan hasil.</p>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {['Event', 'Kandidat', 'Produk', 'Pengguna'].map(item => (
          <div key={item} className="stat-card">
            <p className="stat-label">{item}</p>
            <p className="text-lg font-bold text-slate-900">Kelola {item}</p>
          </div>
        ))}
      </div>
      <section className="mt-12">
        <div className="mb-5">
          <p className="section-eyebrow">Pengaturan checkout</p>
          <h2 className="section-title">Harga per suara</h2>
          <p className="mt-2 text-sm text-slate-500">Atur harga checkout Midtrans antara Rp1.000 dan Rp5.000 per suara.</p>
        </div>
        {loading && <p className="rounded-2xl border bg-white p-6 text-slate-500">Memuat daftar event...</p>}
        {loadError && <p className="inline-error">{loadError}</p>}
        {!loading && !loadError && events.length === 0 && <p className="empty-state compact">Belum ada event.</p>}
        <div className="grid gap-3">
          {events.map(event => (
            <div key={event.id} className="admin-price-row">
              <div>
                <strong>{event.title}</strong>
                <span>Status: {event.status}</span>
              </div>
              <label>
                <span className="sr-only">Harga per suara untuk {event.title}</span>
                <span>Rp</span>
                <input
                  type="number"
                  min="1000"
                  max="5000"
                  step="1"
                  value={prices[event.id] ?? ''}
                  onChange={inputEvent => setPrices(current => ({ ...current, [event.id]: inputEvent.target.value }))}
                  placeholder="Harga"
                />
              </label>
              <button onClick={() => savePrice(event)} disabled={savingId !== null}>
                {savingId === event.id ? 'Menyimpan...' : 'Simpan harga'}
              </button>
            </div>
          ))}
        </div>
      </section>
      <p className="mt-8 text-sm text-slate-500">Masuk sebagai {profile?.email}</p>
    </div>
  )
}
