import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { supabase } from '../../lib/supabase'

export default function Dashboard() {
  const { profile, session } = useAuth()
  const [votesGiven, setVotesGiven] = useState(0)
  const [votesLoading, setVotesLoading] = useState(true)
  const [votesError, setVotesError] = useState('')
  const name = profile?.full_name || 'Pemilih'
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0].toLocaleUpperCase('id-ID'))
    .join('') || 'V'

  useEffect(() => {
    const userId = session?.user.id
    if (!userId) return

    let active = true
    const loadVotesGiven = async () => {
      setVotesLoading(true)
      setVotesError('')
      const { data, error } = await supabase.rpc('get_my_vote_count')

      if (!active) return
      if (error) {
        setVotesError(error.message)
      } else {
        setVotesGiven(Number(data ?? 0))
      }
      setVotesLoading(false)
    }

    void loadVotesGiven()
    return () => { active = false }
  }, [session?.user.id])

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:py-12">
      <section className="relative overflow-hidden rounded-[30px] bg-gradient-to-br from-slate-950 via-indigo-950 to-indigo-800 p-6 text-white shadow-xl shadow-indigo-950/10 md:p-10">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-32 h-80 w-80 rounded-full border border-white/10 shadow-[0_0_0_34px_rgba(255,255,255,.035),0_0_0_76px_rgba(255,255,255,.025)]" />
        <div className="relative flex flex-col gap-7 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-black uppercase tracking-[0.24em] text-indigo-300">Ruang akun VOTERRA</p>
            <h1 className="mt-4 text-3xl font-black tracking-tight sm:text-4xl md:text-5xl">
              Halo, {name}
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-indigo-100">
              Pantau hak suara dan lanjutkan mendukung kandidat pilihanmu dari satu tempat.
            </p>
          </div>
          <div className="flex items-center gap-3 self-start rounded-2xl border border-white/15 bg-white/10 p-3 pr-5 backdrop-blur sm:self-auto">
            <span className="grid h-12 w-12 place-items-center rounded-xl bg-white text-lg font-black text-indigo-800">
              {initials}
            </span>
            <span>
              <strong className="block text-sm font-extrabold">{name}</strong>
              <span className="mt-1 block text-xs capitalize text-indigo-200">{profile?.role ?? 'user'}</span>
            </span>
          </div>
        </div>
      </section>

      <section className="mt-6 grid gap-5 lg:grid-cols-[1.35fr_.65fr]">
        <div className="rounded-3xl border border-indigo-100 bg-white p-6 shadow-sm md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-indigo-600">Aktivitas voting</p>
                <h2 className="mt-2 text-xl font-black text-slate-950">Vote yang sudah diberikan</h2>
            </div>
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-indigo-50 text-lg font-black text-indigo-700" aria-hidden="true">V</span>
          </div>
          <p className="mt-5 text-5xl font-black tracking-tight text-slate-950">
            {votesLoading ? '…' : votesGiven.toLocaleString('id-ID')}
          </p>
          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-500">
            Total suara yang sudah tercatat dari pembayaran terverifikasi di akunmu.
          </p>
          {votesError && <p className="mt-3 text-sm text-red-600">Gagal memuat jumlah vote: {votesError}</p>}
          <Link to="/catalog" className="mt-6 inline-flex min-h-12 items-center justify-center gap-3 rounded-xl bg-indigo-700 px-5 py-3 text-sm font-extrabold text-white no-underline transition hover:bg-indigo-800">
            Jelajahi event <span aria-hidden="true">→</span>
          </Link>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm md:p-7">
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-slate-400">Informasi akun</p>
          <h2 className="mt-2 text-xl font-black text-slate-950">Profil kamu</h2>
          <dl className="mt-6 space-y-5">
            <div>
              <dt className="text-xs font-bold text-slate-400">Nama</dt>
              <dd className="mt-1 break-words text-sm font-bold text-slate-800">{name}</dd>
            </div>
            <div>
              <dt className="text-xs font-bold text-slate-400">Email</dt>
              <dd className="mt-1 break-all text-sm font-bold text-slate-800">{profile?.email || 'Belum tersedia'}</dd>
            </div>
            <div>
              <dt className="text-xs font-bold text-slate-400">Jenis akun</dt>
              <dd className="mt-1 text-sm font-bold capitalize text-slate-800">{profile?.role ?? 'user'}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-indigo-600">Mulai voting</p>
            <h2 className="mt-2 text-2xl font-black text-slate-950">Suaramu punya arti</h2>
          </div>
          <p className="max-w-md text-sm leading-6 text-slate-500">
            Ikuti langkah sederhana untuk memilih dan melihat hasil event secara transparan.
          </p>
        </div>
        <div className="mt-6 grid gap-3 md:grid-cols-3">
          {[
            ['01', 'Pilih event', 'Jelajahi event yang sedang berlangsung.'],
            ['02', 'Tentukan kandidat', 'Kenali pilihanmu sebelum memberikan suara.'],
            ['03', 'Pantau peringkat', 'Lihat hasil yang diperbarui dari suara terverifikasi.'],
          ].map(([number, title, description]) => (
            <div key={number} className="rounded-2xl bg-slate-50 p-4">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-100 text-xs font-black text-indigo-700">{number}</span>
              <h3 className="mt-4 font-extrabold text-slate-900">{title}</h3>
              <p className="mt-1 text-sm leading-5 text-slate-500">{description}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
