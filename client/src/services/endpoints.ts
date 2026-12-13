import { clean, data, http, paged, progressConfig, ProgressFn } from './api';
import type {
  AccountStatus, AnalyticsOverview, AuditEntry, Building, CategoryItem, DeliveryItem, DeliverySummary, FloorItem, InboxNotification, OwnerDetail, OwnerReport,
  PublicHazard, Role, RoomItem, StaffDetail, StaffReport, StudentDashboard, UnitItem, UploadConfig, User, VerificationStatus,
} from '../types/api';
import type { ReportStatus, Severity } from '../utils/constants';

export type Filters = Record<string, string | undefined>;

export const authApi = {
  me: () => data<{ user: User; needsStudentId: boolean }>(http.get('/auth/me')),
  google: (credential: string) => data<{ user: User; needsStudentId: boolean; isNewAccount: boolean }>(http.post('/auth/google', { credential })),
  logout: () => data<{ loggedOut: boolean }>(http.post('/auth/logout')),
  submitStudentId: (studentId: string) => data<{ user: User; autoVerified: boolean }>(http.post('/auth/student-id', { studentId })),
};

export const lookupApi = {
  config: () => data<UploadConfig>(http.get('/lookups/config')),
  categories: (all = false) => data<CategoryItem[]>(http.get('/lookups/categories', { params: all ? { all: true } : {} })),
  buildings: (all = false) => data<Building[]>(http.get('/lookups/buildings', { params: all ? { all: true } : {} })),
  floors: (buildingId: string, all = false) => data<FloorItem[]>(http.get(`/lookups/buildings/${buildingId}/floors`, { params: all ? { all: true } : {} })),
  rooms: (floorId: string, all = false) => data<RoomItem[]>(http.get(`/lookups/floors/${floorId}/rooms`, { params: all ? { all: true } : {} })),
  units: (all = false) => data<UnitItem[]>(http.get('/lookups/units', { params: all ? { all: true } : {} })),
};

export interface NewReport {
  title: string; categoryId: string; description: string; buildingId: string; floorId: string; roomId: string; photos: File[];
}

export interface HazardAnalysisSuggestions { title: string; categoryId: string; description: string }

export const reportApi = {
  analyzePhoto: (photo: File) => {
    const fd = new FormData();
    fd.append('photo', photo);
    return data<HazardAnalysisSuggestions>(http.post('/reports/analyze', fd));
  },
  submit: (r: NewReport, onProgress?: ProgressFn) => {
    const fd = new FormData();
    (['title', 'categoryId', 'description', 'buildingId', 'floorId', 'roomId'] as const).forEach((k) => fd.append(k, r[k]));
    // Captured in the browser; the server records its own authoritative timestamp as well
    fd.append('clientTimestamp', new Date().toISOString());
    fd.append('clientTimezone', Intl.DateTimeFormat().resolvedOptions().timeZone);
    r.photos.forEach((f) => fd.append('photos', f));
    return data<{ id: string; referenceNumber: string; submittedAt: string; status: ReportStatus }>(http.post('/reports', fd, progressConfig(onProgress)));
  },
  mine: (f: Filters) => paged<OwnerReport>(http.get('/reports/mine', { params: clean(f) })),
  detail: (id: string) => data<OwnerDetail>(http.get(`/reports/mine/${id}`)),
  dashboard: () => data<StudentDashboard>(http.get('/reports/dashboard')),
  answerInfo: (id: string, message: string, photos: File[], onProgress?: ProgressFn) => {
    const fd = new FormData();
    fd.append('message', message);
    photos.forEach((f) => fd.append('photos', f));
    return data<OwnerDetail>(http.post(`/reports/mine/${id}/info`, fd, progressConfig(onProgress)));
  },
};

export const hazardApi = {
  list: (f: Filters) => paged<PublicHazard>(http.get('/hazards', { params: clean(f) })),
  detail: (id: string) => data<{ report: PublicHazard }>(http.get(`/hazards/${id}`)),
};

export const notificationApi = {
  list: (f: Filters) => paged<InboxNotification>(http.get('/notifications', { params: clean(f) })),
  read: (id: string) => data<InboxNotification>(http.patch(`/notifications/${id}/read`)),
  readAll: () => data<{ updated: number }>(http.post('/notifications/read-all')),
};

export const staffApi = {
  list: (f: Filters) => paged<StaffReport>(http.get('/drrmo/reports', { params: clean(f) })),
  detail: (id: string) => data<StaffDetail>(http.get(`/drrmo/reports/${id}`)),
  review: (id: string, remarks?: string) => data<StaffDetail>(http.post(`/drrmo/reports/${id}/review`, { remarks })),
  verify: (id: string, remarks?: string) => data<StaffDetail>(http.post(`/drrmo/reports/${id}/verify`, { remarks })),
  reject: (id: string, reason: string) => data<StaffDetail>(http.post(`/drrmo/reports/${id}/reject`, { reason })),
  requestInfo: (id: string, reason: string) => data<StaffDetail>(http.post(`/drrmo/reports/${id}/request-info`, { reason })),
  severity: (id: string, severity: Severity, reason?: string) => data<StaffDetail>(http.patch(`/drrmo/reports/${id}/severity`, { severity, reason })),
  assignUnit: (id: string, responsibleUnitId: string, assignedPersonnel?: string) => data<StaffDetail>(http.patch(`/drrmo/reports/${id}/unit`, { responsibleUnitId, assignedPersonnel })),
  status: (id: string, status: ReportStatus, remarks?: string) => data<StaffDetail>(http.patch(`/drrmo/reports/${id}/status`, { status, remarks })),
  resolve: (id: string, remarks: string) => data<StaffDetail>(http.post(`/drrmo/reports/${id}/resolve`, { remarks })),
  close: (id: string, remarks?: string) => data<StaffDetail>(http.post(`/drrmo/reports/${id}/close`, { remarks })),
  publish: (id: string, safetyAdvisory?: string) => data<StaffDetail>(http.post(`/drrmo/reports/${id}/publish`, { safetyAdvisory })),
  withdraw: (id: string, reason: string) => data<StaffDetail>(http.post(`/drrmo/reports/${id}/withdraw`, { reason })),
  notes: (id: string, internalNotes: string) => data<StaffDetail>(http.patch(`/drrmo/reports/${id}/notes`, { internalNotes })),
  recordResponse: (id: string, f: { description: string; actionsTaken?: string; internalNotes?: string; responsibleUnitId?: string; assignedPersonnel?: string; photos: File[] }, onProgress?: ProgressFn) => {
    const fd = new FormData();
    fd.append('description', f.description);
    (['actionsTaken', 'internalNotes', 'responsibleUnitId', 'assignedPersonnel'] as const).forEach((k) => { if (f[k]) fd.append(k, f[k]!); });
    f.photos.forEach((p) => fd.append('photos', p));
    return data<StaffDetail>(http.post(`/drrmo/reports/${id}/response-actions`, fd, progressConfig(onProgress)));
  },
  deliveries: (f: Filters) => paged<DeliveryItem>(http.get('/drrmo/notifications', { params: clean(f) })),
  deliverySummary: () => data<DeliverySummary>(http.get('/drrmo/notifications/summary')),
  retryDelivery: (id: string) => data<{ requeued: number }>(http.post(`/drrmo/notifications/${id}/retry`)),
  retryFailed: (campaignId?: string) => data<{ requeued: number }>(http.post('/drrmo/notifications/retry-failed', clean({ campaignId }))),
};

export const analyticsApi = {
  overview: (f: Filters) => data<AnalyticsOverview>(http.get('/analytics/overview', { params: clean(f) })),
};

export interface AdminUser extends User { id: string }
export const adminApi = {
  users: (f: Filters) => paged<AdminUser>(http.get('/admin/users', { params: clean(f) })),
  decideVerification: (id: string, action: 'approve' | 'reject', note?: string) => data<User>(http.patch(`/admin/users/${id}/verification`, { action, note })),
  changeRole: (id: string, role: Role, canSubmitReports?: boolean) => data<User>(http.patch(`/admin/users/${id}/role`, { role, canSubmitReports })),
  deleteUser: (id: string) => data<User>(http.delete(`/admin/users/${id}`)),
  changeStatus: (id: string, accountStatus: Exclude<AccountStatus, 'deleted'>) => data<User>(http.patch(`/admin/users/${id}/status`, { accountStatus })),
  importRoster: (students: { studentId: string; email?: string; fullName?: string; program?: string }[]) =>
    data<{ received: number; upserted: number; modified: number; autoVerified: number }>(http.post('/admin/roster', { students })),
  auditLogs: (f: Filters) => paged<AuditEntry>(http.get('/admin/audit-logs', { params: clean(f) })),
  settings: () => data<{ escalationOnly: boolean }>(http.get('/admin/settings')),
  updateSettings: (escalationOnly: boolean) => data<{ escalationOnly: boolean }>(http.patch('/admin/settings', { escalationOnly })),
  // Catalog CRUD
  create: <T>(kind: 'buildings' | 'floors' | 'rooms' | 'categories' | 'units', body: object) => data<T>(http.post(`/admin/${kind}`, body)),
  update: <T>(kind: 'buildings' | 'floors' | 'rooms' | 'categories' | 'units', id: string, body: object) => data<T>(http.patch(`/admin/${kind}/${id}`, body)),
  remove: (kind: 'buildings' | 'floors' | 'rooms' | 'categories' | 'units', id: string) => data<{ deleted: boolean }>(http.delete(`/admin/${kind}/${id}`)),
};

// Re-exported for hooks that need verification typing
export type { VerificationStatus };
