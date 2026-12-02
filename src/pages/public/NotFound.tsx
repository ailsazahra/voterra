import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="grid min-h-[60vh] place-items-center px-4 text-center">
      <div>
        <p className="text-6xl font-black text-indigo-600">404</p>
        <h1 className="mt-3 text-2xl font-bold">Halaman tidak ditemukan</h1>
        <Link to="/catalog" className="mt-6 inline-block rounded-xl bg-slate-950 px-5 py-3 text-white">
          Kembali ke katalog
        </Link>
      </div>
    </div>
  )
}
