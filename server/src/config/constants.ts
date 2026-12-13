export const ROLES = ['student', 'drrmo', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const VERIFICATION_STATUSES = ['pending', 'verified', 'rejected'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const ACCOUNT_STATUSES = ['active', 'suspended', 'deactivated', 'deleted'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const SEVERITIES = ['low', 'moderate', 'high', 'critical'] as const;
export type Severity = (typeof SEVERITIES)[number];
export const SEVERITY_RANK: Record<Severity, number> = { low: 1, moderate: 2, high: 3, critical: 4 };

export const REPORT_STATUSES = [
  'submitted',
  'under_review',
  'verified',
  'in_progress',
  'resolved',
  'closed',
] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/** Allowed backend status transitions. */
export const STATUS_TRANSITIONS: Record<ReportStatus, ReportStatus[]> = {
  submitted: ['under_review'],
  under_review: ['verified', 'submitted'],
  verified: ['in_progress', 'resolved'],
  in_progress: ['resolved', 'verified'],
  resolved: ['closed', 'in_progress'],
  closed: [],
};

export const PUBLICATION_STATUSES = ['unpublished', 'published', 'withdrawn'] as const;
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

/**
 * Review outcome is tracked separately from the six-status workflow so that rejections
 * and info requests are documented without adding statuses beyond the approved six.
 */
export const REVIEW_OUTCOMES = ['none', 'rejected', 'info_requested'] as const;
export type ReviewOutcome = (typeof REVIEW_OUTCOMES)[number];

export const NOTIFICATION_STATUSES = ['pending', 'processing', 'sent', 'failed', 'cancelled'] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const NOTIFICATION_TYPES = [
  'report_submitted',
  'report_under_review',
  'report_verified',
  'report_rejected',
  'info_requested',
  'severity_assigned',
  'severity_reclassified',
  'status_in_progress',
  'status_resolved',
  'report_closed',
  'drrmo_new_report',
  'drrmo_info_provided',
  'campus_hazard_alert',
  'campus_severity_escalation',
  'campus_hazard_resolved',
  'account_approved',
  'account_rejected',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const PERMISSIONS = [
  'report:submit',
  'report:view_all',
  'report:review',
  'report:publish',
  'user:manage',
  'user:approve_students',
  'location:manage',
  'config:manage',
  'audit:view',
  'analytics:view',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/**
 * Role -> permissions. "Limited" DRRMO rights from the spec are encoded as:
 *  - user:approve_students (approve pending students, cannot change roles)
 *  - location:manage (authorized)
 * Role changes and system config remain admin-only.
 */
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  student: ['report:submit'],
  drrmo: [
    'report:submit',
    'report:view_all',
    'report:review',
    'report:publish',
    'user:approve_students',
    'location:manage',
    'analytics:view',
  ],
  admin: [...PERMISSIONS],
};

export const SAFETY_ADVISORY_DEFAULTS: Record<Severity, string> = {
  low: 'Be aware of the hazard and avoid the affected area where possible. Report any changes to DRRMO.',
  moderate: 'Exercise caution near the affected area and follow posted signs and instructions from campus personnel.',
  high: 'Avoid the affected area. Follow instructions from DRRMO and campus personnel. Report any injuries immediately.',
  critical: 'Do NOT enter the affected area. Follow DRRMO instructions immediately and report emergencies to campus security.',
};
