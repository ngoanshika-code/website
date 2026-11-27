import { NextRequest, NextResponse } from 'next/server'
import connectDB from '@/lib/mongodb'
import WebhookEvent from '@/models/WebhookEvent'
import { markDonationFailed, markDonationSuccess, verifyWebhookSignature } from '@/lib/razorpay'

export async function POST(request: NextRequest) {
  const rawBody = await request.text()
  const signature = request.headers.get('x-razorpay-signature')

  if (!verifyWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 400 })
  }

  let event: {
    id?: string
    event?: string
    payload?: {
      payment?: { entity?: Record<string, unknown> }
      order?: { entity?: Record<string, unknown> }
    }
  }

  try {
    event = JSON.parse(rawBody)
  } catch {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 })
  }

  const eventId = event.id
  const eventType = event.event
  if (!eventId || !eventType) {
    return NextResponse.json({ error: 'Missing event id' }, { status: 400 })
  }

  try {
    await connectDB()
    try {
      await WebhookEvent.create({ eventId, eventType })
    } catch (error) {
      const code = (error as { code?: number }).code
      if (code === 11000) {
        return NextResponse.json({ received: true, duplicate: true })
      }
      throw error
    }

    const payment = event.payload?.payment?.entity
    const order = event.payload?.order?.entity

    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const orderId = String(payment?.order_id || order?.id || '')
      const paymentId = String(payment?.id || '')
      const amountPaise = Number(payment?.amount ?? order?.amount_paid ?? order?.amount)
      const currency = String(payment?.currency || order?.currency || '')
      if (orderId && paymentId && Number.isFinite(amountPaise)) {
        await markDonationSuccess({
          orderId,
          paymentId,
          amountPaise,
          currency,
          method: payment?.method ? String(payment.method) : undefined,
          signatureVerified: true,
        })
      }
    } else if (eventType === 'payment.failed') {
      const orderId = String(payment?.order_id || '')
      const paymentId = payment?.id ? String(payment.id) : undefined
      if (orderId) await markDonationFailed(orderId, paymentId)
    }

    return NextResponse.json({ received: true })
  } catch (error) {
    console.error('Webhook processing failed', eventType)
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 500 })
  }
}
