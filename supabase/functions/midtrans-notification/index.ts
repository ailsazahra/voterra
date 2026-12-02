import { createClient } from 'npm:@supabase/supabase-js@2'

type MidtransNotification = {
  order_id?: string
  status_code?: string
  gross_amount?: string
  signature_key?: string
  transaction_status?: string
  fraud_status?: string
  currency?: string
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function requiredEnv(name: string) {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

function timingSafeEqual(left: string, right: string) {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index)
  }
  return difference === 0
}

Deno.serve(async request => {
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)

  let notification: MidtransNotification
  try {
    notification = await request.json()
  } catch {
    return jsonResponse({ error: 'Invalid notification body' }, 400)
  }

  const orderId = notification.order_id
  const statusCode = notification.status_code
  const grossAmount = notification.gross_amount
  const signature = notification.signature_key
  if (!orderId || !statusCode || !grossAmount || !signature) {
    return jsonResponse({ error: 'Incomplete notification' }, 400)
  }

  const serverKey = requiredEnv('MIDTRANS_SERVER_KEY')
  const signaturePayload = new TextEncoder().encode(`${orderId}${statusCode}${grossAmount}${serverKey}`)
  const digest = await crypto.subtle.digest('SHA-512', signaturePayload)
  const expectedSignature = toHex(new Uint8Array(digest))
  if (!timingSafeEqual(signature.toLowerCase(), expectedSignature)) {
    return jsonResponse({ error: 'Invalid notification signature' }, 401)
  }

  if (notification.currency && notification.currency !== 'IDR') {
    return jsonResponse({ error: 'Unsupported currency' }, 400)
  }

  const amount = Number(grossAmount)
  if (!Number.isSafeInteger(amount) || amount < 1) {
    return jsonResponse({ error: 'Invalid payment amount' }, 400)
  }

  const supabaseUrl = requiredEnv('SUPABASE_URL')
  const serviceRoleKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY')
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data: payment, error: lookupError } = await adminClient
    .from('vote_payments')
    .select('amount_idr')
    .eq('order_id', orderId)
    .maybeSingle()

  if (lookupError) {
    console.error('Could not read payment order:', lookupError.message)
    return jsonResponse({ error: 'Payment lookup failed' }, 500)
  }
  if (!payment || payment.amount_idr !== amount) {
    return jsonResponse({ error: 'Order or amount does not match' }, 400)
  }

  const transactionStatus = notification.transaction_status
  let result: 'paid' | 'failed' | null = null
  if (transactionStatus === 'settlement' && notification.fraud_status !== 'deny') {
    result = 'paid'
  } else if (transactionStatus === 'capture') {
    if (notification.fraud_status === 'accept') result = 'paid'
    else if (notification.fraud_status === 'deny') result = 'failed'
  } else if (['deny', 'cancel', 'expire'].includes(transactionStatus ?? '')) {
    result = 'failed'
  }

  if (!result) return jsonResponse({ received: true, status: transactionStatus ?? 'unknown' })

  const { data, error: finalizeError } = await adminClient.rpc('finalize_midtrans_vote_payment', {
    p_order_id: orderId,
    p_amount_idr: amount,
    p_result: result,
  })
  if (finalizeError) {
    console.error('Could not finalize Midtrans payment:', finalizeError.message)
    return jsonResponse({ error: 'Could not finalize payment' }, 500)
  }

  return jsonResponse({ received: true, result: data })
})
