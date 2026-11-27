import Razorpay from 'razorpay'
import crypto from 'crypto'
import connectDB from '@/lib/mongodb'
import Donation, { DonationStatus } from '@/models/Donation'
import Campaign from '@/models/Campaign'

let client: Razorpay | null = null

export function getRazorpay() {
  const key_id = process.env.RAZORPAY_KEY_ID
  const key_secret = process.env.RAZORPAY_KEY_SECRET
  if (!key_id || !key_secret) {
    throw new Error('Razorpay credentials are not configured')
  }
  if (!client) {
    client = new Razorpay({ key_id, key_secret })
  }
  return client
}

export function getPublicKeyId() {
  const key = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID
  if (!key) throw new Error('Razorpay key id is not configured')
  return key
}

export function verifyPaymentSignature(orderId: string, paymentId: string, signature: string) {
  const secret = process.env.RAZORPAY_KEY_SECRET
  if (!secret) return false
  const expected = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex')
  const a = Buffer.from(expected)
  const b = Buffer.from(signature)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

export function verifyWebhookSignature(rawBody: string, signature: string | null) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET
  if (!secret || !signature) return false
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
  const a = Buffer.from(expected)
  const b = Buffer.from(signature)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

const MIN_RUPEES = 100
const MAX_RUPEES = 1_000_000

export function parseDonationAmount(value: unknown): number | null {
  const amount = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(amount) || !Number.isInteger(amount)) return null
  if (amount < MIN_RUPEES || amount > MAX_RUPEES) return null
  return amount
}

type SuccessInput = {
  orderId: string
  paymentId: string
  amountPaise: number
  currency: string
  method?: string
  signatureVerified: boolean
}

export async function markDonationSuccess(input: SuccessInput) {
  await connectDB()
  const existing = await Donation.findOne({ razorpayOrderId: input.orderId })
  if (!existing) return { ok: false as const, reason: 'not_found' as const }
  if (existing.amountPaise !== input.amountPaise || existing.currency !== input.currency) {
    return { ok: false as const, reason: 'amount_mismatch' as const }
  }
  if (existing.status === 'REFUNDED') {
    return { ok: false as const, reason: 'refunded' as const }
  }
  if (existing.status === 'SUCCESS') {
    return { ok: true as const, already: true, donation: existing }
  }

  const updated = await Donation.findOneAndUpdate(
    {
      _id: existing._id,
      status: { $in: ['CREATED', 'PENDING', 'FAILED', 'CANCELLED'] },
      amountPaise: input.amountPaise,
      currency: input.currency,
    },
    {
      $set: {
        status: 'SUCCESS' satisfies DonationStatus,
        razorpayPaymentId: input.paymentId,
        paymentMethod: input.method,
        signatureVerified: input.signatureVerified || existing.signatureVerified,
      },
    },
    { new: true }
  )

  if (!updated) {
    const again = await Donation.findById(existing._id)
    if (again?.status === 'SUCCESS') return { ok: true as const, already: true, donation: again }
    return { ok: false as const, reason: 'conflict' as const }
  }

  if (updated.campaignId) {
    const campaign = await Campaign.findById(updated.campaignId)
    if (campaign) {
      campaign.raisedAmount = (campaign.raisedAmount || 0) + updated.amount
      campaign.backersCount = (campaign.backersCount || 0) + 1
      await campaign.save()
    }
  }

  return { ok: true as const, already: false, donation: updated }
}

export async function markDonationFailed(orderId: string, paymentId?: string) {
  await connectDB()
  await Donation.updateOne(
    { razorpayOrderId: orderId, status: { $in: ['CREATED', 'PENDING'] } },
    {
      $set: {
        status: 'FAILED',
        ...(paymentId ? { razorpayPaymentId: paymentId } : {}),
      },
    }
  )
}
