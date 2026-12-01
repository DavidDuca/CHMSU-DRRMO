/* eslint-disable @typescript-eslint/no-explicit-any */
type R = Record<string, any>;

const id = (v: any) => (v?._id ? String(v._id) : v ? String(v) : null);
const named = (v: any) => (v && typeof v === 'object' && v.name ? { id: id(v), name: v.name as string } : null);

export const REPORT_POPULATE = [
  { path: 'categoryId', select: 'name' },
  { path: 'buildingId', select: 'name' },
  { path: 'floorId', select: 'name' },
  { path: 'roomId', select: 'name' },
  { path: 'responsibleUnitId', select: 'name' },
  { path: 'reporterId', select: 'fullName email studentId profileImage' },
];

const photos = (r: R) =>
  (r.photos ?? []).filter((p: R) => !p.purgedAt).map((p: R) => ({ id: id(p), url: p.url, width: p.width, height: p.height, kind: p.kind, uploadedAt: p.uploadedAt }));

function base(r: R) {
  return {
    id: id(r),
    referenceNumber: r.referenceNumber,
    title: r.title,
    description: r.description,
    category: named(r.categoryId),
    building: named(r.buildingId),
    floor: named(r.floorId),
    room: named(r.roomId),
    severity: r.severity ?? null,
    status: r.status,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

/** Full view for DRRMO/admin. */
export function serializeStaff(r: R) {
  const reporter = r.reporterId && typeof r.reporterId === 'object' ? r.reporterId : null;
  return {
    ...base(r),
    submittedAt: r.serverTimestamp,
    clientTimestamp: r.clientTimestamp ?? null,
    clientTimezone: r.clientTimezone ?? null,
    reporter: reporter
      ? { id: id(reporter), fullName: reporter.fullName, email: reporter.email, studentId: reporter.studentId ?? null, profileImage: reporter.profileImage ?? null }
      : null,
    photos: photos(r),
    photosPurged: (r.photos ?? []).some((p: R) => p.purgedAt),
    reviewOutcome: r.reviewOutcome,
    reviewReason: r.reviewReason ?? null,
    publicationStatus: r.publicationStatus,
    publishedAt: r.publishedAt ?? null,
    safetyAdvisory: r.safetyAdvisory ?? null,
    verifiedAt: r.verifiedAt ?? null,
    underReviewAt: r.underReviewAt ?? null,
    inProgressAt: r.inProgressAt ?? null,
    resolvedAt: r.resolvedAt ?? null,
    closedAt: r.closedAt ?? null,
    responsibleUnit: named(r.responsibleUnitId),
    assignedPersonnel: r.assignedPersonnel ?? null,
    internalNotes: r.internalNotes ?? null,
  };
}

/** What the reporter sees of their own report (no internal notes, no staff assignment details). */
export function serializeOwner(r: R) {
  return {
    ...base(r),
    submittedAt: r.serverTimestamp,
    photos: photos(r),
    photosPurged: (r.photos ?? []).some((p: R) => p.purgedAt),
    reviewOutcome: r.reviewOutcome,
    reviewReason: r.reviewReason ?? null,
    publicationStatus: r.publicationStatus,
    verifiedAt: r.verifiedAt ?? null,
    resolvedAt: r.resolvedAt ?? null,
    closedAt: r.closedAt ?? null,
    responsibleUnit: named(r.responsibleUnitId),
  };
}

/** Campus Hazards feed: read-only, no reporter identity, no photos, no internal data. */
export function serializePublic(r: R) {
  return {
    id: id(r),
    referenceNumber: r.referenceNumber,
    title: r.title,
    category: named(r.categoryId),
    description: r.description,
    severity: r.severity ?? null,
    building: named(r.buildingId),
    floor: named(r.floorId),
    room: named(r.roomId),
    status: r.status,
    verifiedAt: r.verifiedAt ?? null,
    publishedAt: r.publishedAt ?? null,
    updatedAt: r.updatedAt,
    safetyAdvisory: r.safetyAdvisory ?? null,
  };
}
