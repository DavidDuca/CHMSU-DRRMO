import { Schema, model } from 'mongoose';

/** Optional roster used to auto-verify students. Imported by admins/seed scripts. */
const schema = new Schema(
  {
    studentId: { type: String, required: true, unique: true, uppercase: true, trim: true },
    email: { type: String, lowercase: true, trim: true },
    fullName: { type: String, trim: true },
    program: { type: String, trim: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
export const AuthorizedStudent = model('AuthorizedStudent', schema);
