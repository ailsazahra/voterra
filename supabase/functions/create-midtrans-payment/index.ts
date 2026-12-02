import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

type Payment = {
  id: string
  order_id: string
  status: 'pending' | 'paid' | 'failed' | 'simulated'
  amount_idr: number
  event_title: string
  candidate_name: string
  voter_name: string
  voter_comment: string
  vote_count: number
  checkout_url: string | null
}

type MidtransChargeResponse = {
  actions?: { name?: string; url?: string }[]
  error_messages?: string[]
  status_message?: string
  message?: string
  error?: string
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

  let body: {
    candidate_id?: string
    request_id?: string
    voter_name?: string
    voter_comment?: string
    vote_count?: number
  }
  try {
    body = await request.json()
  } catch {
    return jsonResponse({ error: 'Body request tidak valid.' }, 400)
  }

  if (
    !body.candidate_id ||
    !body.request_id ||
    typeof body.voter_name !== 'string' ||
    !body.voter_name.trim() ||
    body.voter_name.trim().length > 100 ||
    (body.voter_comment !== undefined && typeof body.voter_comment !== 'string') ||
    (body.voter_comment?.length ?? 0) > 500 ||
    typeof body.vote_count !== 'number' ||
    !Number.isSafeInteger(body.vote_count) ||
    body.vote_count < 1
  ) {
    return jsonResponse({ error: 'Nama, jumlah vote, kandidat, atau komentar tidak valid.' }, 400)
  }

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
  const { data, error: paymentError } = await adminClient.rpc('prepare_midtrans_vote_payment', {
    p_user_id: userData.user.id,
    p_candidate_id: body.candidate_id,
    p_request_id: body.request_id,
    p_voter_name: body.voter_name.trim(),
    p_voter_comment: body.voter_comment ?? '',
    p_vote_count: body.vote_count,
  })
  if (paymentError) return jsonResponse({ error: paymentError.message }, 400)
  if (!data) return jsonResponse({ error: 'Tidak dapat menyiapkan pembayaran.' }, 500)

  const payment = data as Payment
  if (payment.status === 'paid') {
    return jsonResponse({ status: 'paid', order_id: payment.order_id })
  }
  if (payment.status === 'failed') {
    return jsonResponse({ error: 'Order sebelumnya gagal. Silakan buat pembayaran baru.' }, 409)
  }
  if (payment.checkout_url) {
    return jsonResponse({ status: 'pending', order_id: payment.order_id, qr_code_url: payment.checkout_url })
  }

  const isProduction = Deno.env.get('MIDTRANS_IS_PRODUCTION') === 'true'
  const chargeEndpoint = isProduction
    ? 'https://api.midtrans.com/v2/charge'
    : 'https://api.sandbox.midtrans.com/v2/charge'
  const authorizationValue = btoa(`${serverKey}:`)

  let midtransResponse: Response
  try {
    midtransResponse = await fetch(chargeEndpoint, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Basic ${authorizationValue}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        payment_type: 'qris',
        transaction_details: {
          order_id: payment.order_id,
          gross_amount: payment.amount_idr,
        },
        qris: { acquirer: 'gopay' },
        item_details: [{
          id: payment.id,
          price: payment.amount_idr,
          quantity: 1,
          name: `${payment.vote_count} Vote ${payment.event_title}`.slice(0, 50),
        }],
        customer_details: {
          first_name: payment.voter_name.slice(0, 50),
          email: userData.user.email,
        },
      }),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Midtrans tidak dapat dijangkau.'
    await adminClient.from('vote_payments')
      .update({ status: 'failed', failure_reason: message.slice(0, 500) })
      .eq('id', payment.id)
    return jsonResponse({ error: 'Gagal menghubungi Midtrans. Silakan coba lagi.' }, 502)
  }

  const responseText = await midtransResponse.text()
  let chargeResult: MidtransChargeResponse | null
  try {
    chargeResult = JSON.parse(responseText)
  } catch {
    chargeResult = null
  }

  const qrCodeUrl = chargeResult?.actions?.find(action =>
    action.name === 'generate-qr-code' && typeof action.url === 'string',
  )?.url ?? chargeResult?.actions?.find(action =>
    action.name === 'generate-qr-code-v2' && typeof action.url === 'string',
  )?.url

  if (!midtransResponse.ok || !qrCodeUrl) {
    const providerErrors = [
      ...(Array.isArray(chargeResult?.error_messages) ? chargeResult.error_messages : []),
      chargeResult?.status_message,
      chargeResult?.message,
      chargeResult?.error,
    ].filter((message): message is string => typeof message === 'string' && message.length > 0)
    const failureReason = (
      providerErrors.join('; ') || `Midtrans menolak pembuatan QRIS (HTTP ${midtransResponse.status}).`
    ).slice(0, 500)
    console.error('Midtrans Core API rejected QRIS charge:', {
      status: midtransResponse.status,
      reason: failureReason,
    })
    await adminClient.from('vote_payments')
      .update({ status: 'failed', failure_reason: failureReason })
      .eq('id', payment.id)
    return jsonResponse({
      error: 'Midtrans gagal membuat checkout.',
      details: failureReason,
    }, 502)
  }

  const { error: saveError } = await adminClient.from('vote_payments')
    .update({
      checkout_url: qrCodeUrl,
    })
    .eq('id', payment.id)
  if (saveError) {
    console.error('Could not save Midtrans checkout details:', saveError.message)
    return jsonResponse({ error: 'Checkout dibuat, tetapi data transaksi gagal disimpan.' }, 500)
  }

  return jsonResponse({
    status: 'pending',
    order_id: payment.order_id,
    qr_code_url: qrCodeUrl,
  })
})
