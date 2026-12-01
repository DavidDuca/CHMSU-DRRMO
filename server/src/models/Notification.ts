import { Schema, model, InferSchemaType, HydratedDocument } from 'mongoose';
import { NOTIFICATION_STATUSES, NOTIFICATION_TYPES } from '../config/constants';

const schema = new Schema(
  {
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    recipientEmail: { type: String, required: true, lowercase: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true, index: true },
    reportId: { type: Schema.Types.ObjectId, ref: 'HazardReport', index: true },
    subject: { type: String, required: true },
    // In-app content (always available); email body is rendered from template + payload at send time
    title: { type: String, required: true },
    message: { type: String, required: true },
    link: { type: String },
    payload: { type: Schema.Types.Mixed, default: {} },

    channel: { type: String, enum: ['email', 'in_app'], default: 'email' },
    // Unique key prevents duplicate notifications for the same event + recipient
    dedupeKey: { type: String, required: true, unique: true },

    status: { type: String, enum: NOTIFICATION_STATUSES, default: 'pending', index: true },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 5 },
    nextAttemptAt: { type: Date, default: Date.now, index: true },
    lockedAt: { type: Date },
    sentAt: { type: Date },
    providerMessageId: { type: String },
    lastError: { type: String },
    campaignId: { type: String, index: true },

    // In-app read tracking
    readAt: { type: Date },
  },
  { timestamps: true },
);
schema.index({ status: 1, nextAttemptAt: 1 });
schema.index({ recipientId: 1, createdAt: -1 });

export type NotificationAttrs = InferSchemaType<typeof schema>;
export type NotificationDoc = HydratedDocument<NotificationAttrs>;
export const Notification = model('Notification', schema);
