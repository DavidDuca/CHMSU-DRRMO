import { Schema, model } from 'mongoose';

/** Key/value system configuration managed by admins (e.g. alert rules, advisory text). */
const schema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    value: { type: Schema.Types.Mixed, required: true },
    description: { type: String },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
export const Setting = model('Setting', schema);
