import { Schema, model, InferSchemaType, HydratedDocument } from 'mongoose';
import {
  REPORT_STATUSES,
  SEVERITIES,
  PUBLICATION_STATUSES,
  REVIEW_OUTCOMES,
} from '../config/constants';

const photoSchema = new Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, required: true },
    width: Number,
    height: Number,
    format: String,
    bytes: Number,
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    uploadedAt: { type: Date, default: Date.now },
    // Set when the image file was deleted from storage under the retention policy (metadata is kept for the record)
    purgedAt: { type: Date },
    // 'report' = original evidence, 'info_update' = added after info request, 'response' = DRRMO response evidence
    kind: { type: String, enum: ['report', 'info_update', 'response'], default: 'report' },
  },
  { _id: true },
);

const schema = new Schema(
  {
    referenceNumber: { type: String, required: true, unique: true, index: true },
    reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    categoryId: { type: Schema.Types.ObjectId, ref: 'HazardCategory', required: true, index: true },
    description: { type: String, required: true, trim: true, maxlength: 3000 },
    buildingId: { type: Schema.Types.ObjectId, ref: 'Building', required: true },
    floorId: { type: Schema.Types.ObjectId, ref: 'Floor', required: true },
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    photos: { type: [photoSchema], default: [] },

    clientTimestamp: { type: Date },
    clientTimezone: { type: String, maxlength: 100 },
    serverTimestamp: { type: Date, required: true, default: Date.now, index: true },

    severity: { type: String, enum: SEVERITIES },
    // Numeric helpers so "highest/lowest severity" sorts work (strings sort alphabetically).
    // severityRank: 0 = unrated, 1..4 low..critical. severityRankAsc: 5 = unrated so unrated sort last when ascending.
    severityRank: { type: Number, default: 0, index: true },
    severityRankAsc: { type: Number, default: 5, index: true },
    status: { type: String, enum: REPORT_STATUSES, default: 'submitted', required: true, index: true },

    reviewOutcome: { type: String, enum: REVIEW_OUTCOMES, default: 'none' },
    reviewReason: { type: String, maxlength: 2000 },

    publicationStatus: { type: String, enum: PUBLICATION_STATUSES, default: 'unpublished', index: true },
    publishedAt: { type: Date },
    publishedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    safetyAdvisory: { type: String, maxlength: 2000 },
    verifiedAt: { type: Date },
    verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    underReviewAt: { type: Date },
    inProgressAt: { type: Date },
    resolvedAt: { type: Date },
    closedAt: { type: Date },

    responsibleUnitId: { type: Schema.Types.ObjectId, ref: 'ResponsibleUnit', index: true },
    assignedPersonnel: { type: String, maxlength: 200 },
    internalNotes: { type: String, maxlength: 4000 },
  },
  { timestamps: true },
);

schema.index({ reporterId: 1, createdAt: -1 });
schema.index({ publicationStatus: 1, severity: 1, publishedAt: -1 });
schema.index({ buildingId: 1, floorId: 1, roomId: 1 });
schema.index({ status: 1, serverTimestamp: -1 });
schema.index({ title: 'text', description: 'text', referenceNumber: 'text' });

export type HazardReportAttrs = InferSchemaType<typeof schema>;
export type HazardReportDoc = HydratedDocument<HazardReportAttrs>;
export const HazardReport = model('HazardReport', schema);
