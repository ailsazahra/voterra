import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'

type Candidate = { id: string; number: number; name: string; description: string | null }
type Category = { id: string; name: string; candidates: Candidate[] }
type Event = {
  id: string
  title: string
  status: string
  description: string | null
  vote_price: number | null
  start_at: string | null
  end_at: string | null
  is_demo: boolean
}

export default function EventVote() {
  const { eventId } = useParams()
  const navigate = useNavigate()
  const [event, setEvent] = useState<Event | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [selected, setSelected] = useState<{ candidate: Candidate; categoryName: string } | null>(null)
  const [voting, setVoting] = useState(false)
  const [voterName, setVoterName] = useState('')
  const [voterComment, setVoterComment] = useState('')
  const [voteCount, setVoteCount] = useState('1')
  const [now, setNow] = useState(0)

  useEffect(() => {
    let active = true

    Promise.all([
      supabase.from('events').select('*').eq('id', eventId).maybeSingle(),
      supabase.from('categories').select('id, name, candidates(*)').eq('event_id', eventId),
    ]).then(([eventResult, categoryResult]) => {
      if (!active) return
      if (eventResult.error) setLoadError(eventResult.error.message)
      if (categoryResult.error) setLoadError(categoryResult.error.message)
      setEvent(eventResult.data as Event | null)
      setCategories((categoryResult.data as Category[]) ?? [])
      setLoading(false)
    })

    return () => { active = false }
  }, [eventId])

  useEffect(() => {
    const updateNow = () => setNow(Date.now())
    updateNow()
    const timer = setInterval(updateNow, 1000)
    return () => clearInterval(timer)
  }, [])

  const confirmVote = async () => {
    if (!selected || !event?.vote_price) return
    const count = Number(voteCount)
    if (!voterName.trim() || !Number.isSafeInteger(count) || count < 1) {
      return toast.error('Isi nama dan jumlah vote yang valid.')
    }
    if (count * event.vote_price > 2147483647) {
      return toast.error('Total pembayaran melebihi batas nominal yang didukung.')
    }

    setVoting(true)
    const { data, error } = await supabase.functions.invoke<{
      status: string
      order_id?: string
      qr_code_url?: string
      error?: string
    }>('create-midtrans-payment', {
      body: {
        candidate_id: selected.candidate.id,
        request_id: crypto.randomUUID(),
        voter_name: voterName.trim(),
        voter_comment: voterComment.trim(),
        vote_count: count,
      },
    })
    setVoting(false)
    if (error) {
      let message = data?.error ?? error.message
      if ('context' in error && error.context instanceof Response) {
        const responseBody: unknown = await error.context.clone().json().catch(() => null)
        if (responseBody && typeof responseBody === 'object') {
          if ('details' in responseBody && typeof responseBody.details === 'string') {
            message = responseBody.details
          } else if ('error' in responseBody && typeof responseBody.error === 'string') {
            message = responseBody.error
          }
        }
      }
      return toast.error(message)
    }
    if (data?.status === 'paid' && data.order_id) {
      navigate(`/payment/result?order_id=${encodeURIComponent(data.order_id)}`)
      return
    }
    if (!data?.order_id || !data.qr_code_url) {
      return toast.error(data?.error ?? 'QRIS pembayaran tidak tersedia.')
    }
    navigate(`/payment/result?order_id=${encodeURIComponent(data.order_id)}`)
  }

  const eventEnded = Boolean(event?.end_at && Date.parse(event.end_at) <= now)
  const eventNotStarted = Boolean(event?.start_at && Date.parse(event.start_at) > now)
  const eventWindowOpen = event?.status === 'active' && !eventEnded && !eventNotStarted
  const activeEvent = eventWindowOpen && !event?.is_demo
  const eventState = event?.status === 'closed' || eventEnded ? 'closed' : eventWindowOpen ? 'active' : 'upcoming'
  const eventStateLabel = event?.is_demo
    ? 'Simulasi event'
    : eventWindowOpen
      ? 'Voting berlangsung'
      : eventState === 'closed' ? 'Voting selesai' : 'Akan datang'
  const votePrice = event?.vote_price && event.vote_price > 0 ? event.vote_price : null
  const parsedVoteCount = Number(voteCount)
  const totalAmount = votePrice !== null && Number.isSafeInteger(parsedVoteCount) && parsedVoteCount > 0
    ? votePrice * parsedVoteCount
    : null
  const totalAmountValid = totalAmount !== null && Number.isSafeInteger(totalAmount) && totalAmount <= 2147483647

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:py-12">
      {loading && <div className="event-skeleton min-h-72" />}
      {loadError && <p className="inline-error">{loadError}</p>}
      {!loading && !event && !loadError && <div className="empty-state">Event tidak ditemukan.</div>}
      {event && (
        <>
          <Link to={`/results/${event.id}`} className="mb-5 inline-flex text-sm font-bold text-indigo-700 hover:text-indigo-900">
            ← Kembali ke peringkat event
          </Link>
          <div className="event-detail-hero">
            <div className="event-detail-copy">
              <span className="event-detail-kicker">EVENT VOTERRA</span>
              <h1>{event.title}</h1>
              <p>{event.description || 'Pilih kandidat yang paling mewakili pilihanmu.'}</p>
              <div className="event-detail-meta">
                <span className={`event-status event-status-${eventState}`}><span className="event-status-dot" />{eventStateLabel}</span>
                <span>
                  {votePrice === null
                    ? 'Harga belum diatur'
                    : `1 suara · Rp${votePrice.toLocaleString('id-ID')}`}
                </span>
                {event.is_demo && <span>Data simulasi — pembayaran tidak tersedia</span>}
                {eventEnded && <span>Waktu voting telah berakhir</span>}
                {eventNotStarted && <span>Voting belum dimulai</span>}
              </div>
            </div>
            <div className="event-detail-price">
              <span>BIAYA PER SUARA</span>
              <strong>{votePrice === null ? 'Belum diatur' : `Rp${votePrice.toLocaleString('id-ID')}`}</strong>
              <small>QRIS Midtrans</small>
            </div>
          </div>

          <div className="voting-instructions">
            <div className="voting-step"><span>01</span><strong>Pilih kandidat</strong></div>
            <span className="voting-step-line" />
            <div className="voting-step"><span>02</span><strong>Konfirmasi suara</strong></div>
            <span className="voting-step-line" />
            <div className="voting-step"><span>03</span><strong>Selesaikan pembayaran</strong></div>
          </div>

          <div className="candidate-heading">
            <div>
              <p className="section-eyebrow">Daftar kandidat</p>
              <h2 className="section-title">Siapa pilihanmu?</h2>
            </div>
            <span className="candidate-credit">Pembayaran QRIS · Midtrans</span>
          </div>

          {categories.length === 0 && !loading && <div className="empty-state compact">Belum ada kategori atau kandidat untuk event ini.</div>}
          {categories.map(category => (
            <section key={category.id} className="candidate-category">
              <div className="category-heading">
                <span className="category-index">{String(categories.indexOf(category) + 1).padStart(2, '0')}</span>
                <h3>{category.name}</h3>
                <span>{category.candidates.length} kandidat</span>
              </div>
              <div className="candidate-grid">
                {category.candidates.map(candidate => (
                  <article key={candidate.id} className="candidate-card">
                    <div className={`candidate-number candidate-number-${candidate.number % 3}`}>
                      <span>NOMOR</span>
                      <strong>{String(candidate.number).padStart(2, '0')}</strong>
                    </div>
                    <div className="candidate-card-content">
                      <p className="candidate-category-label">{category.name}</p>
                      <h4>{candidate.name}</h4>
                      <p className="candidate-description">{candidate.description || 'Kandidat event VOTERRA.'}</p>
                      <button
                        disabled={!activeEvent || votePrice === null}
                        onClick={() => setSelected({ candidate, categoryName: category.name })}
                        className="candidate-vote-button"
                      >
                        Pilih kandidat <span aria-hidden="true">→</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </>
      )}

      {selected && event && (
        <div className="checkout-overlay" role="presentation" onMouseDown={event => {
          if (event.target === event.currentTarget && !voting) setSelected(null)
        }}>
          <form className="checkout-modal" role="dialog" aria-modal="true" aria-labelledby="checkout-title" onSubmit={submitEvent => {
            submitEvent.preventDefault()
            void confirmVote()
          }}>
            <button type="button" className="checkout-close" onClick={() => setSelected(null)} disabled={voting} aria-label="Tutup">×</button>
            <p className="section-eyebrow">Konfirmasi pilihan</p>
            <h2 id="checkout-title">Isi detail vote dan pembayaran</h2>
            <p className="checkout-intro">Periksa pilihanmu, lalu tentukan jumlah suara yang ingin diberikan.</p>
            <div className="checkout-candidate">
              <span className="checkout-candidate-number">{String(selected.candidate.number).padStart(2, '0')}</span>
              <div>
                <span>{selected.categoryName}</span>
                <strong>{selected.candidate.name}</strong>
              </div>
            </div>
            <label className="checkout-field">
              <span>Nama</span>
              <input
                type="text"
                value={voterName}
                onChange={event => setVoterName(event.target.value)}
                maxLength={100}
                autoComplete="name"
                placeholder="Nama yang akan ditampilkan"
                required
              />
            </label>
            <label className="checkout-field">
              <span>Komentar <small>(opsional, ditampilkan publik)</small></span>
              <textarea
                value={voterComment}
                onChange={event => setVoterComment(event.target.value)}
                maxLength={500}
                rows={3}
                placeholder="Tulis dukungan untuk kandidat"
              />
            </label>
            <label className="checkout-field">
              <span>Jumlah vote</span>
              <input
                type="number"
                value={voteCount}
                onChange={event => setVoteCount(event.target.value)}
                min={1}
                max={votePrice ? Math.floor(2147483647 / votePrice) : undefined}
                step={1}
                required
              />
            </label>
            <div className="checkout-total">
              <span>{votePrice ? `Rp${votePrice.toLocaleString('id-ID')} × ${Number.isSafeInteger(parsedVoteCount) && parsedVoteCount > 0 ? parsedVoteCount.toLocaleString('id-ID') : 0} vote` : 'Harga belum diatur'}</span>
              <strong>{totalAmountValid ? `Rp${totalAmount.toLocaleString('id-ID')}` : '—'}</strong>
            </div>
            <p className="simulation-notice">Komentar akan terlihat di halaman peringkat setelah pembayaran terverifikasi. Suara hanya dicatat setelah konfirmasi resmi Midtrans.</p>
            <button type="submit" disabled={voting || !totalAmountValid} className="checkout-pay-button">
              {voting ? 'Menyiapkan pembayaran...' : 'Lanjut ke pembayaran'}
            </button>
            <button type="button" onClick={() => setSelected(null)} disabled={voting} className="checkout-cancel">Ubah pilihan</button>
          </form>
        </div>
      )}
    </div>
  )
}