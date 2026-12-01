export const SEVERITIES = ['low', 'moderate', 'high', 'critical'] as const;
export type Severity = (typeof SEVERITIES)[number];

export const REPORT_STATUSES = ['submitted', 'under_review', 'verified', 'in_progress', 'resolved', 'closed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const STATUS_LABEL: Record<ReportStatus, string> = {
  submitted: 'Submitted',
  under_review: 'Under Review',
  verified: 'Verified',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

export const SEVERITY_LABEL: Record<Severity, string> = { low: 'Low', moderate: 'Moderate', high: 'High', critical: 'Critical' };

/** Hex values mirror the CSS tokens; recharts needs concrete colors. */
export const SEVERITY_HEX: Record<Severity | 'unrated', string> = {
  low: '#2563EB',
  moderate: '#CA8A04',
  high: '#EA580C',
  critical: '#DC2626',
  unrated: '#9CA3AF',
};
export const BRAND_HEX = { green: '#1B6B3A', blue: '#1D5FA8', orange: '#E8832A' };

export const SORT_OPTIONS_STUDENT = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'severity_desc', label: 'Highest severity' },
  { value: 'updated', label: 'Recently updated' },
];
export const SORT_OPTIONS_STAFF = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'severity_desc', label: 'Highest severity' },
  { value: 'severity_asc', label: 'Lowest severity' },
  { value: 'updated', label: 'Recently updated' },
];

export const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '';

/** Mirrors the server defaults; shown pre-filled in the publish dialog so DRRMO sees exactly what students will receive. */
export const SAFETY_ADVISORY_DEFAULTS: Record<Severity, string> = {
  low: 'Be aware of the hazard and avoid the affected area where possible. Report any changes to DRRMO.',
  moderate: 'Exercise caution near the affected area and follow posted signs and instructions from campus personnel.',
  high: 'Avoid the affected area. Follow instructions from DRRMO and campus personnel. Report any injuries immediately.',
  critical: 'Do NOT enter the affected area. Follow DRRMO instructions immediately and report emergencies to campus security.',
};
