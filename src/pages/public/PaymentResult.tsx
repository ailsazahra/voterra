import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'

type PaymentStatus = 'pending' | 'paid' | 'failed' | 'simulated'
type Payment = {
  order_id: string
  event_id: string
  status: PaymentStatus
  amount_idr: number
  checkout_url: string | null
  voter_name: string
  voter_comment: string
  vote_count: number
}

export default function PaymentResult() {
  const [searchParams] = useSearchParams()
  const orderId = searchParams.get('order_id')
  const [payment, setPayment] = useState<Payment | null>(null)
  const [error, setError] = useState('')
  const [verificationError, setVerificationError] = useState('')
  const [timedOut, setTimedOut] = useState(false)
  const [qrCopyFailed, setQrCopyFailed] = useState(false)
  const qrDialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (!orderId) return

    let active = true
    let attempts = 0
    let timer: ReturnType<typeof setTimeout> | undefined

    const checkPayment = async () => {
      const { error: verificationError } = await supabase.functions.invoke('verify-midtrans-payment', {
        body: { order_id: orderId },
      })
      if (!active) return
      setVerificationError(verificationError?.message ?? '')

      const { data, error: queryError } = await supabase
        .from('vote_payments')
        .select('order_id, event_id, status, amount_idr, checkout_url, voter_name, voter_comment, vote_count')
        .eq('order_id', orderId)
        .maybeSingle()

      if (!active) return
      if (queryError) {
        setError(queryError.message)
        return
      }
      if (!data) {
        setError('Transaksi tidak ditemukan di akun ini.')
        return
      }

      const currentPayment = data as Payment
      setPayment(currentPayment)
      if (currentPayment.status === 'pending' && attempts < 60) {
        attempts += 1
        timer = setTimeout(() => { void checkPayment() }, 10000)
      } else if (currentPayment.status === 'pending') {
        setTimedOut(true)
      }
    }

    void checkPayment()
    return () => {
      active = false
      if (timer) clearTimeout(timer)
    }
  }, [orderId])

  const isPaid = payment?.status === 'paid'
  const isFailed = payment?.status === 'failed'
  const copyQrUrl = async () => {
    if (!payment?.checkout_url) return

    try {
      await navigator.clipboard.writeText(payment.checkout_url)
      setQrCopyFailed(false)
      toast.success('URL QRIS berhasil disalin.')
    } catch {
      setQrCopyFailed(true)
      toast.error('Tidak bisa menyalin otomatis. Salin URL dari kolom yang muncul.')
    }
  }

  return (
    <div className="payment-result-page">
      <section className="payment-result-card">
        <div className={`payment-result-icon ${isPaid ? 'payment-result-icon-success' : isFailed || error ? 'payment-result-icon-failed' : ''}`}>
          {isPaid ? '✓' : isFailed || error ? '!' : '…'}
        </div>
        <p className="section-eyebrow">Status pembayaran</p>
        <h1>{isPaid ? 'Pembayaran berhasil' : isFailed ? 'Pembayaran belum berhasil' : error ? 'Transaksi tidak tersedia' : 'Memverifikasi pembayaran'}</h1>
        <p className="payment-result-copy">
          {isPaid
            ? 'Pembayaran sudah terverifikasi dan suara kamu telah dicatat untuk kandidat pilihan.'
            : isFailed
              ? 'Pembayaran tidak diselesaikan. Suara belum dicatat.'
              : error
                ? error
                : timedOut
                  ? 'Pembayaran masih menunggu konfirmasi dari Midtrans. Halaman ini aman untuk dimuat ulang.'
                  : 'Kami sedang menunggu konfirmasi resmi Midtrans. Status akan diperbarui otomatis.'}
        </p>
        {verificationError && payment?.status === 'pending' && (
          <p className="inline-error mt-4">Verifikasi otomatis tertunda: {verificationError}</p>
        )}
        {payment && (
          <div className="payment-result-summary">
            <span>Order ID</span><strong>{payment.order_id}</strong>
            <span>Nama</span><strong>{payment.voter_name}</strong>
            <span>Jumlah vote</span><strong>{payment.vote_count.toLocaleString('id-ID')}</strong>
            <span>Total</span><strong>Rp{payment.amount_idr.toLocaleString('id-ID')}</strong>
            {payment.voter_comment && (
              <>
                <span>Komentar</span><strong>{payment.voter_comment}</strong>
              </>
            )}
          </div>
        )}
        {payment?.status === 'pending' && payment.checkout_url && (
          <div className="payment-result-qr">
            <button
              type="button"
              className="payment-result-qr-trigger"
              onClick={() => qrDialogRef.current?.showModal()}
              aria-label="Perbesar QRIS"
            >
              <img src={payment.checkout_url} alt="QRIS pembayaran; tekan untuk memperbesar" />
            </button>
            <p>Tekan QR untuk memperbesar, lalu pindai dengan aplikasi mobile banking atau e-wallet.</p>
            <button type="button" className="payment-result-copy-qr-url" onClick={() => void copyQrUrl()}>
              Salin URL QRIS
            </button>
            {qrCopyFailed && (
              <input
                className="payment-result-qr-url-fallback"
                type="text"
                value={payment.checkout_url}
                readOnly
                aria-label="URL QRIS untuk disalin manual"
                onFocus={event => event.currentTarget.select()}
              />
            )}
            <dialog
              ref={qrDialogRef}
              className="payment-qr-dialog"
              aria-labelledby="payment-qr-dialog-title"
              onClick={event => {
                if (event.target === event.currentTarget) event.currentTarget.close()
              }}
            >
              <div className="payment-qr-dialog-header">
                <h2 id="payment-qr-dialog-title">Pindai QRIS</h2>
                <button
                  type="button"
                  className="payment-qr-dialog-close"
                  onClick={() => qrDialogRef.current?.close()}
                  aria-label="Tutup QRIS"
                >
                  ×
                </button>
              </div>
              <img src={payment.checkout_url} alt="QRIS pembayaran" />
            </dialog>
          </div>
        )}
        {isPaid && payment && (
          <Link to={`/results/${payment.event_id}`} className="payment-result-link">
            Lihat peringkat event
          </Link>
        )}
        {orderId && <p className="payment-result-reference">Referensi: {orderId}</p>}
        <Link to="/catalog" className="payment-result-link">Kembali ke event</Link>
      </section>
    </div>
  )
}
