import { NextRequest, NextResponse } from 'next/server'
import connectDB from '@/lib/mongodb'
import Donation from '@/models/Donation'

export async function POST(request: NextRequest) {
  try {
    const { orderId } = await request.json()
    if (!orderId) {
      return NextResponse.json({ error: 'Missing order id' }, { status: 400 })
    }

    await connectDB()
    await Donation.updateOne(
      { razorpayOrderId: orderId, status: { $in: ['CREATED', 'PENDING'] } },
      { $set: { status: 'CANCELLED' } }
    )

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error cancelling payment')
    return NextResponse.json({ error: 'Failed to cancel payment' }, { status: 500 })
  }
}
