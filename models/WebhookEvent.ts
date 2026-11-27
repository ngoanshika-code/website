import mongoose, { Schema, Document } from 'mongoose'

export interface IWebhookEvent extends Document {
  eventId: string
  eventType: string
  createdAt: Date
}

const WebhookEventSchema = new Schema<IWebhookEvent>({
  eventId: { type: String, required: true, unique: true },
  eventType: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
})

export default mongoose.models.WebhookEvent ||
  mongoose.model<IWebhookEvent>('WebhookEvent', WebhookEventSchema)
