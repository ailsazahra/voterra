import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

type MidtransStatusResponse = {
  order_id?: string
  gross_amount?: string
  currency?: string
  transaction_status?: string
  fraud_status?: string
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function requiredEnv(name: string) {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)

  const authorization = request.headers.get('Authorization')
  if (!authorization) return jsonResponse({ error: 'Login dibutuhkan.' }, 401)

  let body: { order_id?: string }
  try {
    body = await request.json()
  } catch {
    return jsonResponse({ error: 'Body request tidak valid.' }, 400)
  }
  if (!body.order_id) return jsonResponse({ error: 'Order ID wajib diisi.' }, 400)

  const supabaseUrl = requiredEnv('SUPABASE_URL')
  const anonKey = requiredEnv('SUPABASE_ANON_KEY')
  const serviceRoleKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY')
  const serverKey = requiredEnv('MIDTRANS_SERVER_KEY')

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: authorization } },
  })
  const { data: userData, error: userError } = await userClient.auth.getUser()
  if (userError || !userData.user) return jsonResponse({ error: 'Sesi login tidak valid.' }, 401)

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data: payment, error: paymentError } = await adminClient
    .from('vote_payments')
    .select('user_id, amount_idr, status')
    .eq('order_id', body.order_id)
    .maybeSingle()

  if (paymentError) {
    console.error('Could not read payment order:', paymentError.message)
    return jsonResponse({ error: 'Tidak dapat membaca transaksi.' }, 500)
  }
  if (!payment || payment.user_id !== userData.user.id) {
    return jsonResponse({ error: 'Transaksi tidak ditemukan.' }, 404)
  }
  if (payment.status === 'paid') {
    return jsonResponse({ status: payment.status, order_id: body.order_id })
  }

  const isProduction = Deno.env.get('MIDTRANS_IS_PRODUCTION') === 'true'
  const statusEndpoint = isProduction
    ? `https://api.midtrans.com/v2/${encodeURIComponent(body.order_id)}/status`
    : `https://api.sandbox.midtrans.com/v2/${encodeURIComponent(body.order_id)}/status`

  let statusResponse: Response
  try {
    statusResponse = await fetch(statusEndpoint, {
      headers: {
        Accept: 'application/json',
        Authorization: `Basic ${btoa(`${serverKey}:`)}`,
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Midtrans tidak dapat dijangkau.'
    console.error('Could not check Midtrans transaction status:', message)
    return jsonResponse({ error: 'Tidak dapat memeriksa status pembayaran Midtrans.' }, 502)
  }

  const responseText = await statusResponse.text()
  let midtransStatus: MidtransStatusResponse | null
  try {
    midtransStatus = JSON.parse(responseText)
  } catch {
    midtransStatus = null
  }
  if (!statusResponse.ok || !midtransStatus) {
    console.error('Midtrans status request failed:', {
      status: statusResponse.status,
      message: midtransStatus?.transaction_status ?? 'Invalid status response',
    })
    return jsonResponse({ error: 'Midtrans belum dapat memverifikasi transaksi.' }, 502)
  }

  const amount = Number(midtransStatus.gross_amount)
  if (
    midtransStatus.order_id !== body.order_id ||
    !Number.isSafeInteger(amount) ||
    amount !== payment.amount_idr ||
    (midtransStatus.currency && midtransStatus.currency !== 'IDR')
  ) {
    return jsonResponse({ error: 'Data transaksi Midtrans tidak cocok.' }, 400)
  }

  const transactionStatus = midtransStatus.transaction_status
  let result: 'paid' | 'failed' | null = null
  if (transactionStatus === 'settlement' && midtransStatus.fraud_status !== 'deny') {
    result = 'paid'
  } else if (transactionStatus === 'capture') {
    if (midtransStatus.fraud_status === 'accept') result = 'paid'
    else if (midtransStatus.fraud_status === 'deny') result = 'failed'
  } else if (['deny', 'cancel', 'expire'].includes(transactionStatus ?? '')) {
    result = 'failed'
  }

  if (!result) return jsonResponse({ status: 'pending', order_id: body.order_id })

  const { data, error: finalizeError } = await adminClient.rpc('finalize_midtrans_vote_payment', {
    p_order_id: body.order_id,
    p_amount_idr: amount,
    p_result: result,
  })
  if (finalizeError) {
    console.error('Could not finalize Midtrans payment:', finalizeError.message)
    return jsonResponse({ error: 'Pembayaran terverifikasi, tetapi suara belum dapat dicatat.' }, 500)
  }

  const finalized = data as { status?: string }
  return jsonResponse({
    status: finalized.status === 'already_paid' ? 'paid' : finalized.status ?? result,
    order_id: body.order_id,
  })
})
