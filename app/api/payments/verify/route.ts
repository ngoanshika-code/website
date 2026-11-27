import { NextRequest, NextResponse } from 'next/server'
import connectDB from '@/lib/mongodb'
import Donation from '@/models/Donation'
import { getRazorpay, markDonationSuccess, verifyPaymentSignature } from '@/lib/razorpay'

export async function POST(request: NextRequest) {
  try {
    const { paymentId, orderId, signature, transactionId } = await request.json()

    if (!paymentId || !orderId || !signature) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    if (!verifyPaymentSignature(orderId, paymentId, signature)) {
      return NextResponse.json({ error: 'Invalid payment signature' }, { status: 400 })
    }

    await connectDB()
    const donation = await Donation.findOne({
      razorpayOrderId: orderId,
      ...(transactionId ? { _id: transactionId } : {}),
    })

    if (!donation) {
      return NextResponse.json({ error: 'Transaction not found' }, { status: 404 })
    }

    const payment = await getRazorpay().payments.fetch(paymentId)
    if (payment.order_id !== orderId) {
      return NextResponse.json({ error: 'Payment does not match this order' }, { status: 400 })
    }

    const amountPaise = Number(payment.amount)
    const currency = String(payment.currency)
    if (amountPaise !== donation.amountPaise || currency !== donation.currency) {
      return NextResponse.json({ error: 'Payment amount does not match the donation' }, { status: 400 })
    }

    if (payment.status !== 'captured' && payment.status !== 'authorized') {
      return NextResponse.json({ error: 'Payment is not successful' }, { status: 400 })
    }

    const result = await markDonationSuccess({
      orderId,
      paymentId,
      amountPaise,
      currency,
      method: payment.method,
      signatureVerified: true,
    })

    if (!result.ok) {
      return NextResponse.json({ error: 'Could not record payment' }, { status: 409 })
    }

    return NextResponse.json({
      success: true,
      payment: {
        paymentId,
        orderId,
        status: 'SUCCESS',
        amount: result.donation.amount,
        currency: result.donation.currency,
        transactionId: result.donation._id,
      },
    })
  } catch (error) {
    console.error('Error verifying payment')
    return NextResponse.json({ error: 'Failed to verify payment' }, { status: 500 })
  }
}
