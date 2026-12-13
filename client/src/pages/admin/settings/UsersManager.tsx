import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Settings2, Trash2, Upload, UserCheck, X } from 'lucide-react';
import { Card, SectionTitle } from '../../../components/Cards';
import { Button } from '../../../components/Button';
import { ConfirmDialog, Modal } from '../../../components/Modal';
import { SelectInput, TextArea, TextInput } from '../../../components/Form';
import { Alert, EmptyState, QueryBoundary } from '../../../components/Feedback';
import { Pagination } from '../../../components/Pagination';
import { UserStatusBadge } from '../../../components/Badges';
import { RemarksDialog } from '../ReportActions';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { useDebounce } from '../../../hooks/useDebounce';
import { adminApi, AdminUser } from '../../../services/endpoints';
import { toApiError } from '../../../services/api';
import { parseRoster } from '../../../utils/roster';
import { canDecide, canManage, statusFilterParams, USER_STATUS_LABEL, userStatus, UserStatusKey } from '../../../types/userStatus';
import { formatDate } from '../../../utils/format';
import type { AccountStatus, Role } from '../../../types/api';

const ROLE_LABEL: Record<Role, string> = { student: 'Student', drrmo: 'DRRMO Personnel', admin: 'System Administrator' };
const STATUS_FILTER_OPTIONS = (Object.keys(USER_STATUS_LABEL) as UserStatusKey[]).map((k) => ({ value: k, label: USER_STATUS_LABEL[k] }));

function ManageDialog({ user, onClose, onSaved }: { user: AdminUser | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [role, setRole] = useState<Role | null>(null);
  const [status, setStatus] = useState<Exclude<AccountStatus, 'deleted'> | null>(null);
  const [canSubmit, setCanSubmit] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const reset = () => { setRole(null); setStatus(null); setCanSubmit(null); setError(''); setConfirmDelete(false); };
  const save = useMutation({
    mutationFn: async () => {
      if (!user) return;
      const newRole = role ?? user.role;
      const newCan = canSubmit ?? user.canSubmitReports;
      if (newRole !== user.role || (newRole !== 'student' && newCan !== user.canSubmitReports)) await adminApi.changeRole(user.id, newRole, newRole === 'student' ? undefined : newCan);
      if (status && status !== user.accountStatus) await adminApi.changeStatus(user.id, status);
    },
    onSuccess: () => { toast.success('User updated.'); reset(); onSaved(); onClose(); },
    onError: (e) => setError(toApiError(e).message),
  });
  const remove = useMutation({
    mutationFn: () => adminApi.deleteUser(user!.id),
    onSuccess: () => { toast.success('Account deleted. The same person can register again and will appear as Pending.'); reset(); onSaved(); onClose(); },
    onError: (e) => { setConfirmDelete(false); setError(toApiError(e).message); },
  });
  if (!user) return null;
  const r = role ?? user.role;
  const busy = save.isPending || remove.isPending;
  const liveStatus = (user.accountStatus === 'deleted' ? 'active' : user.accountStatus) as Exclude<AccountStatus, 'deleted'>;

  return (
    <>
      <Modal open onClose={() => !busy && onClose()} title="Manage user" description={`${user.fullName} · ${user.email}`}
        footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={() => { setError(''); save.mutate(); }} loading={save.isPending} disabled={remove.isPending}>Save changes</Button></>}>
        <div className="space-y-4">
          <SelectInput label="Role" value={r} options={(Object.keys(ROLE_LABEL) as Role[]).map((k) => ({ value: k, label: ROLE_LABEL[k] }))} onChange={(e) => setRole(e.target.value as Role)} disabled={busy} hint="Administrative roles are granted only here, by administrators." />
          {r !== 'student' && (
            <label className="flex items-start gap-3 rounded-xl bg-white/70 p-3 text-sm ring-1 ring-black/5">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(var(--brand))]" checked={canSubmit ?? user.canSubmitReports} onChange={(e) => setCanSubmit(e.target.checked)} disabled={busy} />
              <span><strong className="block text-ink">Allowed to submit reports</strong><span className="text-ink-muted">Staff accounts can file hazard reports only when this is enabled.</span></span>
            </label>
          )}
          <SelectInput label="Account status" value={status ?? liveStatus} options={(['active', 'suspended', 'deactivated'] as const).map((s) => ({ value: s, label: USER_STATUS_LABEL[s] }))} onChange={(e) => setStatus(e.target.value as Exclude<AccountStatus, 'deleted'>)} disabled={busy} hint="Suspended and deactivated users cannot sign in or receive emails." />
          {error && <Alert kind="error">{error}</Alert>}

          <div className="rounded-2xl border border-red-200 bg-red-50/70 p-4">
            <h3 className="text-sm font-semibold text-red-900">Delete account</h3>
            <p className="mt-1 text-xs leading-relaxed text-red-900/80">The account can no longer sign in and shows as <strong>Deleted</strong> in this list. If the same person signs in again with their Google account and registers the same Student ID, they start over as a new <strong>Pending</strong> account. Reports they filed are kept.</p>
            <Button variant="danger" size="sm" className="mt-3" onClick={() => setConfirmDelete(true)} disabled={busy}><Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete this account</Button>
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} onConfirm={() => remove.mutate()} loading={remove.isPending} variant="danger" confirmLabel="Delete account" title="Delete this account?"
        message={<>Delete <strong>{user.fullName}</strong> ({user.email})? They will be signed out and unable to sign in until they register again.</>} />
    </>
  );
}

function RosterImport() {
  const toast = useToast();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [confirm, setConfirm] = useState(false);
  const parsed = parseRoster(text);
  const imp = useMutation({
    mutationFn: () => adminApi.importRoster(parsed.rows),
    onSuccess: (r) => { toast.success(`Roster imported: ${r.upserted} added, ${r.modified} updated, ${r.autoVerified} waiting student${r.autoVerified === 1 ? '' : 's'} verified automatically.`); setText(''); setConfirm(false); void qc.invalidateQueries({ queryKey: ['admin-users'] }); },
    onError: (e) => { toast.error(toApiError(e).message); setConfirm(false); },
  });
  return (
    <Card>
      <SectionTitle>Authorized student roster</SectionTitle>
      <p className="mb-3 text-sm text-ink-muted">Optional. Once a roster exists, a student whose Student ID (and email, if listed) matches is verified automatically. Others stay pending for approval. Paste one student per line: <span className="font-mono text-xs">StudentID, email, full name</span> (email and name optional).</p>
      <TextArea label="Roster data" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={'2023-0001, juan@example.com, Juan Dela Cruz\n2023-0002'} disabled={imp.isPending} />
      {text.trim() && (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-ink"><strong>{parsed.rows.length}</strong> valid row{parsed.rows.length === 1 ? '' : 's'}{parsed.errors.length ? <>, <strong className="text-red-600">{parsed.errors.length}</strong> with problems</> : ''}</p>
          {parsed.errors.length > 0 && <ul className="max-h-32 list-disc overflow-y-auto pl-5 text-xs text-red-700">{parsed.errors.slice(0, 20).map((e) => <li key={e}>{e}</li>)}{parsed.errors.length > 20 && <li>…and {parsed.errors.length - 20} more</li>}</ul>}
        </div>
      )}
      <div className="mt-3 flex justify-end"><Button onClick={() => setConfirm(true)} disabled={parsed.rows.length === 0 || parsed.errors.length > 0} ><Upload className="h-4 w-4" aria-hidden /> Import roster</Button></div>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => imp.mutate()} loading={imp.isPending} title="Import this roster?" message={`${parsed.rows.length} student${parsed.rows.length === 1 ? '' : 's'} will be added or updated, and any pending students who match will be approved and emailed.`} confirmLabel="Import" />
    </Card>
  );
}

export default function UsersManager() {
  const { user: me } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const isAdmin = !!me?.permissions.includes('user:manage');
  const [q, setQ] = useState('');
  const dq = useDebounce(q);
  const [f, setF] = useState({ role: '', status: '' });
  const [page, setPage] = useState(1);
  const [manage, setManage] = useState<AdminUser | null>(null);
  const [approve, setApprove] = useState<AdminUser | null>(null);
  const [reject, setReject] = useState<AdminUser | null>(null);
  const params = { role: f.role, ...statusFilterParams(f.status), q: dq.trim(), page: String(page), limit: '12' };
  const list = useQuery({ queryKey: ['admin-users', params], queryFn: () => adminApi.users(params), placeholderData: (p) => p });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-users'] });
  const decide = useMutation({
    mutationFn: ({ u, action, note }: { u: AdminUser; action: 'approve' | 'reject'; note?: string }) => adminApi.decideVerification(u.id, action, note),
    onSuccess: async (_d, v) => { toast.success(v.action === 'approve' ? 'Student approved and notified by email.' : 'Student declined and notified by email.'); setApprove(null); await refresh(); },
    onError: async (e) => { toast.error(toApiError(e).message); setApprove(null); await refresh(); },
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setF((x) => ({ ...x, [k]: e.target.value })); setPage(1); };

  return (
    <div className="space-y-5">
      <Card>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <TextInput label="Search" type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Name, email, or Student ID" />
          {isAdmin && <SelectInput label="Role" value={f.role} placeholder="All roles" options={(Object.keys(ROLE_LABEL) as Role[]).map((k) => ({ value: k, label: ROLE_LABEL[k] }))} onChange={set('role')} />}
          <SelectInput label="Status" value={f.status} placeholder="All statuses" options={STATUS_FILTER_OPTIONS} onChange={set('status')} />
        </div>
        {!isAdmin && <p className="mt-3 text-xs text-ink-muted">As DRRMO personnel you can review and approve student accounts. Roles, account status and deletion are managed by administrators.</p>}
      </Card>

      <QueryBoundary isLoading={list.isLoading} isError={list.isError} error={list.error} refetch={() => void list.refetch()} isEmpty={list.data?.items.length === 0} empty={<div className="glass"><EmptyState icon={<UserCheck className="h-6 w-6" />} title="No users match" description="Try a different search or filter." /></div>}>
        <div className="glass overflow-x-auto">
          <table className="w-full min-w-[42rem] text-left text-sm">
            <thead className="bg-ink/5 text-xs uppercase tracking-wide text-ink-muted"><tr>{['User', 'Student ID', 'Role', 'Status', 'Joined', ''].map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-ink/10">
              {list.data?.items.map((u) => {
                const status = userStatus(u);
                const deleted = status === 'deleted';
                return (
                  <tr key={u.id} className={deleted ? 'align-top opacity-70' : 'align-top'}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink">{u.fullName}</p>
                      <p className="text-xs text-ink-muted">{deleted ? `was ${u.deletedInfo?.email ?? 'unknown'}` : u.email}</p>
                      {u.verificationNote && (status === 'pending' || status === 'declined') && <p className="mt-0.5 max-w-xs text-xs text-amber-800">{u.verificationNote}</p>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{(deleted ? u.deletedInfo?.studentId : u.studentId) ?? '—'}</td>
                    <td className="px-4 py-3 text-xs">{ROLE_LABEL[u.role]}</td>
                    <td className="px-4 py-3"><UserStatusBadge status={status} /></td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-muted">{formatDate(u.createdAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {canDecide(u) && <><Button size="sm" onClick={() => setApprove(u)}><Check className="h-3.5 w-3.5" aria-hidden /> Approve</Button><Button size="sm" variant="secondary" onClick={() => setReject(u)}><X className="h-3.5 w-3.5" aria-hidden /> Decline</Button></>}
                        {isAdmin && canManage(u, me?.id) && <Button size="sm" variant="secondary" onClick={() => setManage(u)} aria-label={`Manage ${u.fullName}`}><Settings2 className="h-3.5 w-3.5" aria-hidden /> Manage</Button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {list.data && <Pagination meta={list.data.meta} onPage={setPage} />}
      </QueryBoundary>

      {isAdmin && <RosterImport />}

      <ManageDialog user={manage} onClose={() => setManage(null)} onSaved={() => void refresh()} />
      <ConfirmDialog open={!!approve} onClose={() => setApprove(null)} onConfirm={() => approve && decide.mutate({ u: approve, action: 'approve' })} loading={decide.isPending} title="Approve this student?" message={<>Confirm that Student ID <strong className="font-mono">{approve?.studentId}</strong> belongs to <strong>{approve?.fullName}</strong>. They will be emailed and can start using the portal.</>} confirmLabel="Approve" />
      <RemarksDialog open={!!reject} onClose={() => setReject(null)} title="Decline this student?" description={`${reject?.fullName} can correct their Student ID and submit again.`} label="Reason shown to the student" required minLength={3} confirmLabel="Decline" variant="danger"
        onSubmit={async (note) => { if (reject) { try { await adminApi.decideVerification(reject.id, 'reject', note); toast.success('Student declined and notified by email.'); setReject(null); await refresh(); } catch (e) { throw new Error(toApiError(e).message); } } }} />
    </div>
  );
}
