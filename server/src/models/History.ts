import { Schema, model } from 'mongoose';
import { REPORT_STATUSES, SEVERITIES } from '../config/constants';

const statusHistorySchema = new Schema(
  {
    reportId: { type: Schema.Types.ObjectId, ref: 'HazardReport', required: true, index: true },
    previousStatus: { type: String, enum: [...REPORT_STATUSES, null], default: null },
    newStatus: { type: String, enum: REPORT_STATUSES, required: true },
    changedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    remarks: { type: String, maxlength: 2000 },
    // e.g. 'rejected', 'info_requested', 'info_provided', 'published', 'withdrawn' for timeline context
    event: { type: String, maxlength: 50 },
    changedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false },
);
export const StatusHistory = model('StatusHistory', statusHistorySchema);

const severityHistorySchema = new Schema(
  {
    reportId: { type: Schema.Types.ObjectId, ref: 'HazardReport', required: true, index: true },
    previousSeverity: { type: String, enum: [...SEVERITIES, null], default: null },
    newSeverity: { type: String, enum: SEVERITIES, required: true },
    changedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, maxlength: 2000 },
    changedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false },
);
export const SeverityHistory = model('SeverityHistory', severityHistorySchema);

const responseActionSchema = new Schema(
  {
    reportId: { type: Schema.Types.ObjectId, ref: 'HazardReport', required: true, index: true },
    responsibleUnitId: { type: Schema.Types.ObjectId, ref: 'ResponsibleUnit' },
    assignedPersonnel: { type: String, maxlength: 200 },
    description: { type: String, required: true, maxlength: 2000 },
    actionsTaken: { type: String, maxlength: 3000 },
    responseDate: { type: Date, default: Date.now },
    internalNotes: { type: String, maxlength: 3000 },
    evidence: [{ url: String, publicId: String, purgedAt: Date }],
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
export const ResponseAction = model('ResponseAction', responseActionSchema);
