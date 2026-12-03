import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { getEventPosterUrl } from '../../lib/eventPoster'

type VotingEvent = {
  id: string
  title: string
  description: string | null
  status: string
  vote_price: number | null
  start_at: string | null
  end_at: string | null
  poster_url: string | null
  is_demo: boolean
}
type EventFilter = 'all' | 'active' | 'upcoming' | 'closed'

const EVENTS_PER_PAGE = 6

const getEventFilter = (event: VotingEvent, now: number): Exclude<EventFilter, 'all'> => {
  if (event.status === 'closed' || (event.end_at && Date.parse(event.end_at) <= now)) return 'closed'
  if (event.status === 'active' && (!event.start_at || Date.parse(event.start_at) <= now)) return 'active'
  return 'upcoming'
}

const getVotePriceLabel = (event: VotingEvent) =>
  event.vote_price && event.vote_price > 0
    ? `Rp${event.vote_price.toLocaleString('id-ID')}`
    : 'Belum diatur'

const getVotingDeadlineLabel = (endAt: string | null) => {
  if (!endAt || !Number.isFinite(Date.parse(endAt))) return 'Belum ditentukan'
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(endAt))
}

export default function Catalog() {
  const [events, setEvents] = useState<VotingEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [eventError, setEventError] = useState('')
  const [filter, setFilter] = useState<EventFilter>('all')
  const [search, setSearch] = useState('')
  const [now, setNow] = useState(0)
  const [page, setPage] = useState(1)

  useEffect(() => {
    let active = true
    supabase.from('events').select('*').then(({ data, error }) => {
      if (!active) return
      if (error) setEventError(error.message)
      else setEvents((data as VotingEvent[]) ?? [])
      setLoading(false)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const updateNow = () => setNow(Date.now())
    updateNow()
    const timer = setInterval(updateNow, 1000)
    return () => clearInterval(timer)
  }, [])

  const filteredEvents = events.filter(event => {
    const matchesFilter = filter === 'all' || getEventFilter(event, now) === filter
    const query = search.trim().toLocaleLowerCase('id-ID')
    const matchesSearch = !query ||
      event.title.toLocaleLowerCase('id-ID').includes(query) ||
      event.description?.toLocaleLowerCase('id-ID').includes(query)
    return matchesFilter && matchesSearch
  })

  const totalPages = Math.ceil(filteredEvents.length / EVENTS_PER_PAGE)
  const safePage = Math.min(page, Math.max(totalPages, 1))
  const visibleEvents = filteredEvents.slice((safePage - 1) * EVENTS_PER_PAGE, safePage * EVENTS_PER_PAGE)

  const changePage = (nextPage: number) => {
    setPage(nextPage)
    document.getElementById('events')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div>
      <section className="hero">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-14 md:grid-cols-[1.2fr_0.8fr] md:py-20">
          <div>
            <p className="mb-4 text-xs font-extrabold uppercase tracking-[0.28em] text-indigo-200">Your Voice, Your Choice.</p>
            <h1 className="max-w-3xl text-5xl font-black leading-[0.98] tracking-tight text-white md:text-7xl">
              Suara punya<br />masa depan.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-indigo-100 md:text-lg">
              Temukan event, kenali kandidat, lalu berikan dukunganmu dengan proses voting yang transparan.
            </p>
            <a href="#events" className="mt-8 inline-flex items-center gap-3 rounded-xl bg-white px-5 py-3 font-bold text-slate-950 transition hover:bg-indigo-50">
              Jelajahi event <span aria-hidden="true">→</span>
            </a>
          </div>
          <div className="hero-panel hidden md:block" aria-hidden="true">
            <div className="hero-orbit hero-orbit-one" />
            <div className="hero-orbit hero-orbit-two" />
            <div className="hero-vote-card">
              <span className="hero-vote-kicker">SUARA KAMU</span>
              <strong>01</strong>
              <span className="hero-vote-line" />
              <span className="hero-vote-caption">PILIH DENGAN YAKIN</span>
            </div>
            <span className="hero-spark hero-spark-one">✦</span>
            <span className="hero-spark hero-spark-two">✦</span>
          </div>
        </div>
      </section>

      <section id="events" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-12 md:py-16">
        <div className="mb-7 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="section-eyebrow">Pilih langkahmu</p>
            <h2 className="section-title">Event voting</h2>
            <p className="mt-2 text-sm text-slate-500">Pilih event untuk melihat peringkat dan informasi voting.</p>
          </div>
          <label className="search-box">
            <span className="sr-only">Cari event</span>
            <span aria-hidden="true">⌕</span>
            <input value={search} onChange={event => {
              setSearch(event.target.value)
              setPage(1)
            }} placeholder="Cari nama event..." />
          </label>
        </div>

        <div className="mb-6 flex flex-wrap gap-2" aria-label="Filter status event">
          {([
            ['all', 'Semua'],
            ['active', 'Berlangsung'],
            ['upcoming', 'Akan datang'],
            ['closed', 'Selesai'],
          ] as const).map(([value, label]) => (
            <button key={value} onClick={() => {
              setFilter(value)
              setPage(1)
            }} className={`filter-chip ${filter === value ? 'filter-chip-active' : ''}`}>
              {label}
            </button>
          ))}
        </div>

        {loading && <div className="event-grid">{[1, 2, 3].map(item => <div key={item} className="event-skeleton" />)}</div>}
        {eventError && <p className="inline-error">{eventError}</p>}
        {!loading && !eventError && filteredEvents.length === 0 && (
          <div className="empty-state">
            <span className="empty-state-mark">V</span>
            <h3>{events.length === 0 ? 'Belum ada event' : 'Event tidak ditemukan'}</h3>
            <p>{events.length === 0 ? 'Event voting yang tersedia akan muncul di sini.' : 'Coba ubah kata kunci atau filter status.'}</p>
          </div>
        )}
        <div className="event-grid">
          {visibleEvents.map(event => {
            const posterUrl = getEventPosterUrl(event)
            const hasPhotoPoster = posterUrl?.toLowerCase().endsWith('.jpg') ?? false
            const hasArtworkPoster = posterUrl?.toLowerCase().endsWith('.png') ?? false
            return (
              <article key={event.id} className="event-card">
                <div className="event-art">
                  {posterUrl && (
                    <img className="event-art-poster" src={posterUrl} alt="" aria-hidden="true" />
                  )}
                  <span className={`event-art-shade ${hasPhotoPoster ? 'event-art-shade-photo' : hasArtworkPoster ? 'event-art-shade-artwork' : ''}`} aria-hidden="true" />
                  {hasPhotoPoster && (
                    <div className="event-art-photo-copy" aria-hidden="true">
                      <span>VOTERRA AWARDS</span>
                      <strong>{event.title}</strong>
                      <span>YOUR VOICE • YOUR CHOICE</span>
                    </div>
                  )}
                  <span className={`event-status event-status-${getEventFilter(event, now)}`}>
                    <span className="event-status-dot" />
                    {getEventFilter(event, now) === 'active' ? 'Berlangsung' : getEventFilter(event, now) === 'upcoming' ? 'Akan datang' : 'Selesai'}
                  </span>
                </div>
                <div className="event-card-body">
                  <h3>{event.title}</h3>
                  <p className="event-description">{event.description || 'Pilih kandidat favoritmu dan berikan dukungan melalui VOTERRA.'}</p>
                  <div className="event-card-footer">
                    <div>
                      <span className="event-price-label">Harga per suara</span>
                      <strong>{getVotePriceLabel(event)}</strong>
                      <small className="event-voting-deadline">
                        Voting sampai {getVotingDeadlineLabel(event.end_at)}
                      </small>
                    </div>
                    <Link to={`/results/${event.id}`} className="event-open-button">
                      Lihat event <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
        {totalPages > 1 && (
          <nav className="event-pagination" aria-label="Navigasi halaman event">
            <button
              type="button"
              className="event-pagination-arrow"
              onClick={() => changePage(Math.max(safePage - 1, 1))}
              disabled={safePage === 1}
              aria-label="Halaman sebelumnya"
            >
              ‹
            </button>
            <div className="event-pagination-pages" aria-label={`Halaman ${safePage} dari ${totalPages}`}>
              {Array.from({ length: totalPages }, (_, index) => index + 1).map(pageNumber => (
                <button
                  type="button"
                  key={pageNumber}
                  className={`event-pagination-page ${pageNumber === safePage ? 'event-pagination-page-active' : ''}`}
                  onClick={() => changePage(pageNumber)}
                  aria-label={`Buka halaman ${pageNumber}`}
                  aria-current={pageNumber === safePage ? 'page' : undefined}
                >
                  {pageNumber}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="event-pagination-arrow"
              onClick={() => changePage(Math.min(safePage + 1, totalPages))}
              disabled={safePage === totalPages}
              aria-label="Halaman berikutnya"
            >
              ›
            </button>
          </nav>
        )}
      </section>
    </div>
  )
}