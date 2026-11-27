import mongoose, { Schema, Document, Types } from 'mongoose'

export const DONATION_STATUSES = [
  'CREATED',
  'PENDING',
  'SUCCESS',
  'FAILED',
  'CANCELLED',
  'REFUNDED',
] as const

export type DonationStatus = (typeof DONATION_STATUSES)[number]

export interface IDonation extends Document {
  donorName: string
  donorEmail: string
  donorPhone: string
  anonymous: boolean
  message?: string
  recurring: boolean
  donationType?: string
  campaignId?: Types.ObjectId
  campaignTitle?: string
  amount: number
  amountPaise: number
  currency: string
  status: DonationStatus
  razorpayOrderId?: string
  razorpayPaymentId?: string
  paymentMethod?: string
  signatureVerified: boolean
  receipt: string
  createdAt: Date
  updatedAt: Date
}

const DonationSchema = new Schema<IDonation>(
  {
    donorName: { type: String, required: true, trim: true },
    donorEmail: { type: String, required: true, trim: true, lowercase: true },
    donorPhone: { type: String, required: true, trim: true },
    anonymous: { type: Boolean, default: false },
    message: { type: String, trim: true },
    recurring: { type: Boolean, default: false },
    donationType: { type: String, trim: true },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign' },
    campaignTitle: { type: String, trim: true },
    amount: { type: Number, required: true, min: 1 },
    amountPaise: { type: Number, required: true, min: 100 },
    currency: { type: String, required: true, default: 'INR' },
    status: { type: String, enum: DONATION_STATUSES, default: 'CREATED', index: true },
    razorpayOrderId: { type: String, unique: true, sparse: true },
    razorpayPaymentId: { type: String, unique: true, sparse: true },
    paymentMethod: { type: String },
    signatureVerified: { type: Boolean, default: false },
    receipt: { type: String, required: true, unique: true },
  },
  { timestamps: true }
)

DonationSchema.index({ donorEmail: 1, createdAt: -1 })
DonationSchema.index({ campaignId: 1, status: 1 })

export default mongoose.models.Donation || mongoose.model<IDonation>('Donation', DonationSchema)
