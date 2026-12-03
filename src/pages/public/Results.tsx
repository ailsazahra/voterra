import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/useAuth'
import { getEventPosterUrl } from '../../lib/eventPoster'

type Event = {
  id: string
  title: string
  description: string | null
  status: string
  start_at: string | null
  end_at: string | null
  poster_url: string | null
  vote_price: number | null
  is_demo: boolean
}
type Row = {
  candidate_id: string
  candidate_name: string
  candidate_number: number
  category_id: string
  category_name: string
  total_votes: number | string
}
type VoteComment = {
  candidate_name: string
  voter_name: string
  voter_comment: string
  vote_count: number
  created_at: string
}

function getCountdownParts(target: string | null, now: number) {
  if (!target) return null
  const remaining = Math.max(0, Date.parse(target) - now)
  const seconds = Math.floor(remaining / 1000)
  return {
    days: Math.floor(seconds / 86400),
    hours: Math.floor((seconds % 86400) / 3600),
    minutes: Math.floor((seconds % 3600) / 60),
    seconds: seconds % 60,
    finished: remaining === 0,
  }
}

export default function Results() {
  const { eventId } = useParams()
  const { session } = useAuth()
  const [event, setEvent] = useState<Event | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [comments, setComments] = useState<VoteComment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [now, setNow] = useState(0)

  useEffect(() => {
    if (!eventId) return
    let active = true

    const load = async () => {
      const [eventResult, resultsResult, commentsResult] = await Promise.all([
        supabase.from('events').select('id, title, description, status, start_at, end_at, poster_url, vote_price, is_demo').eq('id', eventId).maybeSingle(),
        supabase.rpc('get_results', { p_event_id: eventId }),
        supabase.rpc('get_public_vote_comments', { p_event_id: eventId }),
      ])
      if (!active) return

      const errors = [eventResult.error?.message, resultsResult.error?.message, commentsResult.error?.message].filter(Boolean)
      setError(errors.join(' '))
      setEvent(eventResult.data as Event | null)
      setRows((resultsResult.data as Row[] | null) ?? [])
      setComments((commentsResult.data as VoteComment[] | null) ?? [])
      setLoading(false)
    }

    void load()
    const timer = setInterval(() => { void load() }, 5000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [eventId])

  useEffect(() => {
    const updateNow = () => setNow(Date.now())
    updateNow()
    const timer = setInterval(updateNow, 1000)
    return () => clearInterval(timer)
  }, [])

  const categories = [...new Map(rows.map(row => [row.category_id, row.category_name] as const))]
  const totalVotes = rows.reduce((total, row) => total + Number(row.total_votes), 0)
  const deadlinePassed = Boolean(event?.end_at && Date.parse(event.end_at) <= now)
  const startPending = Boolean(event?.start_at && Date.parse(event.start_at) > now)
  const eventIsActive = event?.status === 'active' && !deadlinePassed && !startPending
  const eventIsClosed = event?.status === 'closed' || deadlinePassed
  const canVote = eventIsActive && !event?.is_demo
  const countdownTarget = eventIsActive ? event?.end_at ?? null : startPending ? event?.start_at ?? null : null
  const countdown = getCountdownParts(countdownTarget, now)
  const votePath = event ? `/events/${event.id}` : '/catalog'
  const posterUrl = event ? getEventPosterUrl(event) : null

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 md:py-14">
      <Link to="/catalog" className="text-sm font-bold text-indigo-700 hover:text-indigo-900">
        ← Semua event
      </Link>

      <section className="mt-5 grid gap-6 rounded-3xl bg-slate-950 p-5 text-white sm:p-7 lg:grid-cols-[1fr_190px] lg:p-9">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.24em] text-indigo-300">Peringkat VOTERRA</p>
          <h1 className="mt-4 text-3xl font-black tracking-tight md:text-5xl">
            {event?.title ?? 'Hasil event'}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">
            {event?.description || 'Peringkat kandidat diperbarui otomatis berdasarkan suara yang sudah terverifikasi.'}
          </p>
          <div className="mt-6 grid gap-3 sm:grid-cols-[auto_1fr]">
            <div className="rounded-2xl bg-white/10 px-5 py-4">
              <strong className="block text-3xl font-black">{totalVotes.toLocaleString('id-ID')}</strong>
              <span className="text-xs text-slate-300">suara tercatat</span>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-[0.16em] text-indigo-200">
                  {eventIsActive ? 'Voting berakhir dalam' : startPending ? 'Voting dimulai dalam' : 'Hitung mundur event'}
                </span>
                <span className="text-xs font-semibold text-slate-300">
                  {eventIsClosed ? 'Voting selesai' : countdown ? countdown.finished ? 'Waktu event tercapai' : 'Waktu Indonesia Barat' : 'Jadwal belum ditentukan'}
                </span>
              </div>
              {countdown && !countdown.finished ? (
                <div className="mt-3 grid grid-cols-4 gap-2" aria-label="Hitung mundur event">
                  {([
                    ['Hari', countdown.days],
                    ['Jam', countdown.hours],
                    ['Menit', countdown.minutes],
                    ['Detik', countdown.seconds],
                  ] as const).map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-slate-950/70 px-2 py-2 text-center">
                      <strong className="block text-xl font-black tabular-nums sm:text-2xl">{String(value).padStart(2, '0')}</strong>
                      <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">{label}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-sm font-bold text-white">
                  {eventIsClosed ? 'Event telah berakhir.' : startPending ? 'Jadwal mulai belum ditentukan.' : eventIsActive ? 'Jadwal berakhir belum ditentukan.' : 'Event ini belum memiliki jadwal.'}
                </p>
              )}
            </div>
          </div>
        </div>
        {event && posterUrl && (
          <img
            src={posterUrl}
            alt={`Poster ${event.title}`}
            className="hidden aspect-[3/4] max-h-72 w-full rounded-2xl object-cover shadow-xl lg:block"
          />
        )}
      </section>

      {event && (
        <section className="mt-5 flex flex-col gap-4 rounded-2xl border border-indigo-100 bg-indigo-50 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-7">
          <div>
            <p className="font-black text-slate-950">
              {canVote ? 'Dukung kandidat pilihanmu' : event?.is_demo ? 'Peringkat simulasi event' : startPending ? 'Voting segera dibuka' : 'Lihat hasil pemilihan'}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {event?.is_demo
                ? 'Jumlah suara di halaman ini adalah data simulasi. Voting dan pembayaran belum tersedia.'
                : canVote
                  ? `Setiap suara seharga ${event.vote_price ? `Rp${event.vote_price.toLocaleString('id-ID')}` : 'sesuai harga event'}.`
                : eventIsClosed
                  ? 'Event ini sudah selesai dan tidak menerima suara baru.'
                  : 'Peringkat dan kandidat dapat dilihat sebelum voting dimulai.'}
            </p>
          </div>
          {canVote ? (
            <Link
              to={session ? votePath : '/login'}
              state={session ? undefined : { from: { pathname: votePath } }}
              className="vote-primary-button"
            >
              Vote sekarang <span aria-hidden="true">→</span>
            </Link>
          ) : event?.is_demo && eventIsActive ? (
            <span className="event-preview-action">Simulasi aktif · voting nonaktif</span>
          ) : (
            <span className={`event-status ${eventIsClosed ? 'event-status-closed' : 'event-status-upcoming'}`}>
              <span className="event-status-dot" />
              {eventIsClosed ? 'Voting selesai' : 'Belum dibuka'}
            </span>
          )}
        </section>
      )}

      {loading && <div className="event-skeleton mt-8 min-h-40" />}
      {error && <p className="inline-error mt-6">{error}</p>}
      {!loading && !error && categories.length === 0 && (
        <div className="empty-state mt-8">Belum ada kandidat atau suara untuk event ini.</div>
      )}

      <section className="mt-8 overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-indigo-600">Dukungan pemilih</p>
        <h2 className="mt-1 text-xl font-black text-slate-950">Komentar</h2>
        {comments.length > 0 ? (
          <div
            className="comments-marquee mt-5"
            role="region"
            aria-label="Komentar dukungan berjalan"
            tabIndex={0}
          >
            <div className="comments-marquee-track" aria-live="off">
              <div className="comments-marquee-group">
                {comments.map((comment, index) => (
                  <article key={`${comment.created_at}-${index}`} className="comments-marquee-card">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-sm font-black text-slate-900">{comment.voter_name}</strong>
                      <span className="text-xs text-slate-500">
                        {comment.vote_count.toLocaleString('id-ID')} vote · {comment.candidate_name}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{comment.voter_comment}</p>
                  </article>
                ))}
              </div>
              <div className="comments-marquee-group" aria-hidden="true">
                {comments.map((comment, index) => (
                  <article key={`copy-${comment.created_at}-${index}`} className="comments-marquee-card">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-sm font-black text-slate-900">{comment.voter_name}</strong>
                      <span className="text-xs text-slate-500">
                        {comment.vote_count.toLocaleString('id-ID')} vote · {comment.candidate_name}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{comment.voter_comment}</p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
            Belum ada komentar dukungan.
          </p>
        )}
      </section>

      <div className="mt-8 space-y-8">
        {categories.map(([categoryId, categoryName]) => {
            const sorted = rows
              .filter(row => row.category_id === categoryId)
              .sort((left, right) =>
                Number(right.total_votes) - Number(left.total_votes) ||
                left.candidate_number - right.candidate_number,
              )
            let previousVotes: number | null = null
            let previousRank = 0
            const ranked = sorted.map((row, index) => {
              const votes = Number(row.total_votes)
              const rank = votes === 0 ? null : votes === previousVotes ? previousRank : index + 1
              if (votes > 0) {
                previousVotes = votes
                previousRank = rank ?? 0
              }
              return { row, votes, rank }
            })
            const maxVotes = Math.max(...ranked.map(item => item.votes), 0)
            const podium = ranked.filter(item => item.votes > 0).slice(0, 3)
            const podiumSlots = [podium[1] ?? null, podium[0] ?? null, podium[2] ?? null]
            const podiumIds = new Set(podium.map(item => item.row.candidate_id))
            const remaining = ranked.filter(item => !podiumIds.has(item.row.candidate_id))

            return (
              <section key={categoryId} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
                <div className="mb-5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-indigo-600">Kategori</p>
                    <h2 className="mt-1 text-xl font-black text-slate-950">{categoryName}</h2>
                  </div>
                  <span className="text-xs font-semibold text-slate-500">{ranked.length} kandidat</span>
                </div>

                {podium.length > 0 ? (
                  <div className="grid grid-cols-3 items-end gap-2 sm:gap-4">
                    {podiumSlots.map((item, slot) => item ? (
                      <article
                        key={item.row.candidate_id}
                        className={`flex min-w-0 flex-col items-center rounded-2xl text-center ${
                          item.rank === 1
                            ? 'min-h-60 border-2 border-amber-300 bg-gradient-to-b from-amber-50 to-white px-2 py-6 shadow-lg shadow-amber-100 sm:px-5 sm:py-8'
                            : item.rank === 2
                              ? 'min-h-48 border border-slate-300 bg-gradient-to-b from-slate-100 to-white px-2 py-4 sm:px-4 sm:py-6'
                              : 'min-h-48 border border-orange-200 bg-gradient-to-b from-orange-50 to-white px-2 py-4 sm:px-4 sm:py-6'
                        }`}
                      >
                        <span className={`text-xs font-black uppercase tracking-[0.18em] ${
                          item.rank === 1 ? 'text-amber-700' : item.rank === 2 ? 'text-slate-600' : 'text-orange-800'
                        }`}>
                          {item.rank === 1 ? 'GOLD' : item.rank === 2 ? 'SILVER' : 'BRONZE'}
                        </span>
                        <span className={`mt-3 grid shrink-0 place-items-center rounded-full font-black shadow-sm ${
                          item.rank === 1
                            ? 'h-16 w-16 bg-amber-400 text-xl text-amber-950 ring-4 ring-amber-100 sm:h-20 sm:w-20 sm:text-2xl'
                            : item.rank === 2
                              ? 'h-12 w-12 bg-slate-300 text-base text-slate-800 ring-4 ring-slate-100 sm:h-14 sm:w-14'
                              : 'h-12 w-12 bg-orange-300 text-base text-orange-950 ring-4 ring-orange-100 sm:h-14 sm:w-14'
                        }`}>
                          {String(item.row.candidate_number).padStart(2, '0')}
                        </span>
                        <h3 className={`mt-3 w-full truncate font-black text-slate-950 ${item.rank === 1 ? 'text-sm sm:text-lg' : 'text-xs sm:text-sm'}`}>
                          {item.row.candidate_name}
                        </h3>
                        <strong className={`mt-2 ${item.rank === 1 ? 'text-base text-amber-900 sm:text-lg' : 'text-xs text-slate-700 sm:text-sm'}`}>
                          {item.votes.toLocaleString('id-ID')} suara
                        </strong>
                        <div className="mt-auto w-full pt-4">
                          <div className={`mx-auto rounded-t-lg ${item.rank === 1 ? 'h-3 bg-amber-300' : item.rank === 2 ? 'h-2 bg-slate-300' : 'h-2 bg-orange-200'}`} />
                        </div>
                      </article>
                    ) : <div key={`empty-podium-${slot}`} />)}
                  </div>
                ) : (
                  <p className="rounded-xl bg-slate-50 px-4 py-3 text-center text-sm text-slate-500">
                    Belum ada suara. Peringkat akan muncul setelah suara pertama tercatat.
                  </p>
                )}

                {remaining.length > 0 && (
                  <ol className="mt-5 space-y-3">
                    {remaining.map(({ row, votes, rank }) => (
                      <li key={row.candidate_id} className="rounded-2xl bg-slate-50 p-4">
                        <div className="flex items-center gap-3">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-sm font-black text-slate-600 ring-1 ring-slate-200">
                            {rank === null ? '—' : String(rank).padStart(2, '0')}
                          </span>
                          <span className="text-xs font-extrabold text-slate-400">
                            {String(row.candidate_number).padStart(2, '0')}
                          </span>
                          <h3 className="min-w-0 flex-1 truncate font-bold text-slate-900">{row.candidate_name}</h3>
                          <strong className="shrink-0 text-sm font-black text-indigo-800">
                            {votes.toLocaleString('id-ID')} suara
                          </strong>
                        </div>
                        <div className="ml-[52px] mt-3 h-2 overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full rounded-full bg-indigo-600 transition-all"
                            style={{ width: `${maxVotes > 0 ? (votes / maxVotes) * 100 : 0}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            )
        })}
      </div>
      <p className="mt-6 text-center text-xs text-slate-500">Peringkat diperbarui otomatis setiap 5 detik.</p>
    </div>
  )
}