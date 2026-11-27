import { NextRequest, NextResponse } from 'next/server'
import connectDB from '@/lib/mongodb'
import Campaign from '@/models/Campaign'
import Donation from '@/models/Donation'
import { getPublicKeyId, getRazorpay, parseDonationAmount } from '@/lib/razorpay'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const amount = parseDonationAmount(body.amount)
    const currency = 'INR'
    const donorName = String(body.donorName || '').trim()
    const donorEmail = String(body.donorEmail || '').trim().toLowerCase()
    const donorPhone = String(body.donorPhone || '').replace(/\D/g, '')
    const campaignId = body.campaignId ? String(body.campaignId) : undefined

    if (!amount) {
      return NextResponse.json(
        { error: 'Invalid amount. Donations must be between ₹100 and ₹10,00,000.' },
        { status: 400 }
      )
    }
    if (!donorName || !donorEmail || !/^\S+@\S+\.\S+$/.test(donorEmail) || donorPhone.length < 10) {
      return NextResponse.json({ error: 'Valid donor name, email, and phone are required.' }, { status: 400 })
    }

    await connectDB()

    let campaignTitle: string | undefined
    if (campaignId) {
      const campaign = await Campaign.findById(campaignId)
      if (!campaign || campaign.status === 'cancelled') {
        return NextResponse.json({ error: 'Campaign is not available for donations.' }, { status: 400 })
      }
      campaignTitle = campaign.title
    }

    const recent = await Donation.findOne({
      donorEmail,
      amount,
      currency,
      campaignId: campaignId || { $exists: false },
      status: 'PENDING',
      razorpayOrderId: { $exists: true },
      createdAt: { $gte: new Date(Date.now() - 15 * 60 * 1000) },
    }).sort({ createdAt: -1 })

    if (recent?.razorpayOrderId) {
      return NextResponse.json({
        success: true,
        keyId: getPublicKeyId(),
        transactionId: recent._id,
        order: {
          id: recent.razorpayOrderId,
          amount: recent.amountPaise,
          currency: recent.currency,
        },
      })
    }

    const receipt = `don_${Date.now()}_${Math.floor(Math.random() * 10000)}`
    const donation = await Donation.create({
      donorName,
      donorEmail,
      donorPhone,
      anonymous: Boolean(body.anonymous),
      message: body.message ? String(body.message).slice(0, 500) : undefined,
      recurring: Boolean(body.recurring),
      donationType: body.donationType ? String(body.donationType) : undefined,
      campaignId: campaignId || undefined,
      campaignTitle,
      amount,
      amountPaise: amount * 100,
      currency,
      status: 'CREATED',
      receipt,
    })

    const razorpay = getRazorpay()
    let order
    try {
      order = await razorpay.orders.create({
        amount: amount * 100,
        currency,
        receipt,
        notes: {
          transactionId: String(donation._id),
          campaignId: campaignId || '',
          donationType: donation.donationType || '',
        },
      })
    } catch (orderError) {
      donation.status = 'FAILED'
      await donation.save()
      console.error('Razorpay order creation failed')
      return NextResponse.json({ error: 'Failed to create order' }, { status: 502 })
    }

    donation.razorpayOrderId = order.id
    donation.status = 'PENDING'
    await donation.save()

    return NextResponse.json({
      success: true,
      keyId: getPublicKeyId(),
      transactionId: donation._id,
      order: {
        id: order.id,
        amount: order.amount,
        currency: order.currency,
      },
    })
  } catch (error) {
    console.error('Error creating Razorpay order')
    return NextResponse.json({ error: 'Failed to create order' }, { status: 500 })
  }
}
