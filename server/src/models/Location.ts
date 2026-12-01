import { Schema, model } from 'mongoose';

const buildingSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 150 },
    code: { type: String, trim: true, uppercase: true, maxlength: 20 },
    description: { type: String, trim: true, maxlength: 500 },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);
export const Building = model('Building', buildingSchema);

const floorSchema = new Schema(
  {
    buildingId: { type: Schema.Types.ObjectId, ref: 'Building', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    level: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);
floorSchema.index({ buildingId: 1, name: 1 }, { unique: true });
export const Floor = model('Floor', floorSchema);

const roomSchema = new Schema(
  {
    buildingId: { type: Schema.Types.ObjectId, ref: 'Building', required: true, index: true },
    floorId: { type: Schema.Types.ObjectId, ref: 'Floor', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);
roomSchema.index({ floorId: 1, name: 1 }, { unique: true });
export const Room = model('Room', roomSchema);
