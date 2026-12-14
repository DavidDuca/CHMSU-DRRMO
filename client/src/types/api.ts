import type { ReportStatus, Severity } from '../utils/constants';

export type Role = 'student' | 'drrmo' | 'admin';
export type VerificationStatus = 'pending' | 'verified' | 'rejected';
export type AccountStatus = 'active' | 'suspended' | 'deactivated' | 'deleted';

export interface User {
  id: string;
  fullName: string;
  email: string;
  profileImage: string | null;
  studentId: string | null;
  role: Role;
  verificationStatus: VerificationStatus;
  verificationNote: string | null;
  accountStatus: AccountStatus;
  canSubmitReports: boolean;
  permissions: string[];
  lastLogin: string | null;
  createdAt: string | null;
  /** Only set for deleted accounts: who the account used to be (the email and Student ID are released for re-registration). */
  deletedInfo?: { email: string | null; studentId: string | null; deletedAt: string | null } | null;
}

export interface PageMeta { page: number; limit: number; total: number; totalPages: number; unreadCount?: number }
export interface Paged<T> { items: T[]; meta: PageMeta }

export interface Named { id: string; name: string }
export interface Photo { id: string; url: string; width?: number; height?: number; kind: 'report' | 'info_update' | 'response'; uploadedAt: string }

interface ReportBase {
  id: string;
  referenceNumber: string;
  title: string;
  description: string;
  category: Named | null;
  building: Named | null;
  floor: Named | null;
  room: Named | null;
  severity: Severity | null;
  status: ReportStatus;
  createdAt: string;
  updatedAt: string;
  submittedAt: string;
}
export type ReviewOutcome = 'none' | 'rejected' | 'info_requested';
export type PublicationStatus = 'unpublished' | 'published' | 'withdrawn';

export interface OwnerReport extends ReportBase {
  photos: Photo[];
  /** True when image files were deleted under the retention policy (the report itself is kept). */
  photosPurged: boolean;
  reviewOutcome: ReviewOutcome;
  reviewReason: string | null;
  publicationStatus: PublicationStatus;
  verifiedAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  responsibleUnit: Named | null;
}

export interface StaffReport extends OwnerReport {
  clientTimestamp: string | null;
  clientTimezone: string | null;
  reporter: { id: string; fullName: string; email: string; studentId: string | null; profileImage: string | null } | null;
  publishedAt: string | null;
  safetyAdvisory: string | null;
  underReviewAt: string | null;
  inProgressAt: string | null;
  assignedPersonnel: string | null;
  internalNotes: string | null;
}

export interface PublicHazard {
  id: string;
  referenceNumber: string;
  title: string;
  category: Named | null;
  description: string;
  severity: Severity | null;
  building: Named | null;
  floor: Named | null;
  room: Named | null;
  status: ReportStatus;
  verifiedAt: string | null;
  publishedAt: string | null;
  updatedAt: string;
  safetyAdvisory: string | null;
}

export interface TimelineItem {
  type: 'status' | 'severity';
  at: string;
  status?: ReportStatus;
  previousStatus?: ReportStatus | null;
  severity?: Severity;
  previousSeverity?: Severity | null;
  event?: string | null;
  remarks: string | null;
  by: { name: string; id?: string; role?: string } | null;
}

export interface ResponseActionItem {
  id: string;
  description: string;
  actionsTaken: string | null;
  responseDate: string;
  internalNotes: string | null;
  responsibleUnit: Named | null;
  assignedPersonnel: string | null;
  evidence: { url: string; publicId: string }[];
  recordedBy: Named | null;
  createdAt: string;
}

export interface OwnerDetail { report: OwnerReport; timeline: TimelineItem[] }
export interface StaffDetail { report: StaffReport; timeline: TimelineItem[]; responseActions: ResponseActionItem[] }

export interface StudentDashboard {
  counts: Record<'total' | ReportStatus, number>;
  recentReports: OwnerReport[];
  campusHazards: { activeTotal: number; bySeverity: Record<Severity, number> };
}

export interface InboxNotification {
  id: string; type: string; title: string; message: string; link: string | null; reportId: string | null; read: boolean; readAt: string | null; createdAt: string;
}
export interface DeliveryItem {
  id: string; type: string; subject: string; recipientEmail: string; status: 'pending' | 'processing' | 'sent' | 'failed' | 'cancelled';
  attempts: number; maxAttempts: number; lastError: string | null; nextAttemptAt: string; sentAt: string | null; campaignId: string | null; reportId: string | null; createdAt: string;
}
export interface DeliverySummary {
  /** "console" means the server only logs emails: nothing is delivered. */
  emailProvider: 'resend' | 'nodemailer' | 'gmail-api' | 'console';
  counts: Record<'pending' | 'processing' | 'sent' | 'failed' | 'cancelled', number>;
  campaigns: { campaignId: string; type: string; reportId: string | null; createdAt: string; total: number; sent: number; failed: number; pending: number }[];
}

export interface Building { id: string; name: string; code: string | null; description: string | null; isActive: boolean }
export interface FloorItem { id: string; buildingId: string; name: string; level: number; isActive: boolean }
export interface RoomItem { id: string; buildingId: string; floorId: string; name: string; isActive: boolean }
export interface CategoryItem { id: string; name: string; description: string | null; isActive: boolean }
export interface UnitItem { id: string; name: string; description: string | null; contactEmail: string | null; isActive: boolean }
export interface UploadConfig { maxImages: number; maxImageSizeMb: number; allowedTypes: string[]; aiAnalysisEnabled: boolean }

export interface AuditEntry { id: string; action: string; entityType: string; entityId: string | null; summary: string | null; actorEmail: string | null; actorRole: string | null; ip: string | null; createdAt: string }

export interface AnalyticsOverview {
  summary: { total: number; submitted: number; underReview: number; verified: number; inProgress: number; resolved: number; closed: number; critical: number; high: number; activePublishedHazards: number };
  bySeverity: { severity: Severity | 'unrated'; count: number }[];
  byCategory: { categoryId: string; name: string; count: number }[];
  byBuilding: { buildingId: string; code: string | null; name: string; count: number }[];
  byStatus: { status: ReportStatus; count: number }[];
  monthly: { month: string; count: number }[];
  resolution: {
    resolvedCount: number; averageHours: number | null; medianHours: number | null; fastestHours: number | null; slowestHours: number | null;
    buckets: { label: string; count: number }[]; bySeverity: { severity: string; count: number; averageHours: number | null }[];
  };
}
