import { Schema, model } from 'mongoose';

const schema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    actorEmail: { type: String },
    actorRole: { type: String },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true, index: true },
    entityId: { type: String, index: true },
    summary: { type: String, maxlength: 500 },
    metadata: { type: Schema.Types.Mixed },
    ip: { type: String },
    userAgent: { type: String, maxlength: 300 },
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false },
);
export const AuditLog = model('AuditLog', schema);
