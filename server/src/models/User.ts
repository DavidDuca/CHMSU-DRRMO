import { Schema, model, InferSchemaType, HydratedDocument } from 'mongoose';
import { ROLES, VERIFICATION_STATUSES, ACCOUNT_STATUSES } from '../config/constants';

const userSchema = new Schema(
  {
    googleId: { type: String, required: true, unique: true, index: true },
    fullName: { type: String, required: true, trim: true, maxlength: 200 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    profileImage: { type: String },
    studentId: { type: String, trim: true, uppercase: true, maxlength: 50 },
    role: { type: String, enum: ROLES, default: 'student', required: true, index: true },
    verificationStatus: { type: String, enum: VERIFICATION_STATUSES, default: 'pending', index: true },
    verificationNote: { type: String, maxlength: 1000 },
    verifiedAt: { type: Date },
    verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    accountStatus: { type: String, enum: ACCOUNT_STATUSES, default: 'active', index: true },
    lastLogin: { type: Date },
    // Filled when an administrator deletes the account. The unique identifiers (email, Google id, Student ID) are
    // released so the same person can register again as a brand-new pending account; this keeps a record of who it was.
    deletedSnapshot: {
      type: new Schema(
        { fullName: String, email: String, studentId: String, role: String, deletedAt: Date, deletedBy: { type: Schema.Types.ObjectId, ref: 'User' } },
        { _id: false },
      ),
    },
    // DRRMO/admin users may submit reports only if explicitly authorized (spec section 8)
    canSubmitReports: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// Unique student ID only when present (sparse partial index)
userSchema.index(
  { studentId: 1 },
  { unique: true, partialFilterExpression: { studentId: { $type: 'string' } } },
);

export type UserAttrs = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<UserAttrs>;
export const User = model('User', userSchema);
