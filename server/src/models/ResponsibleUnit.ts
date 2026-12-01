import { Schema, model } from 'mongoose';

const schema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 500 },
    contactEmail: { type: String, lowercase: true, trim: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);
export const ResponsibleUnit = model('ResponsibleUnit', schema);
