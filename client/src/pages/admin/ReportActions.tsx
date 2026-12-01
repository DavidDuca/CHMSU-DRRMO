import { ReactNode, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUpCircle, CheckCircle2, ClipboardPenLine, FileCheck2, FileSearch, HelpCircle, Lock, NotebookPen, RotateCcw, ShieldAlert, Users, Wrench, XCircle, EyeOff } from 'lucide-react';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { SelectInput, TextArea, TextInput } from '../../components/Form';
import { Alert } from '../../components/Feedback';
import { ImageUploader } from '../../components/ImageUploader';
import { useUnits, useUploadConfig } from '../../hooks/useLookups';
import { useToast } from '../../context/ToastContext';
import { staffApi } from '../../services/endpoints';
import { toApiError } from '../../services/api';
import { SAFETY_ADVISORY_DEFAULTS, SEVERITIES, SEVERITY_LABEL, Severity } from '../../utils/constants';
import type { StaffDetail } from '../../types/api';

type Dialog = null | 'review' | 'verify' | 'reject' | 'info' | 'progress' | 'resolve' | 'close' | 'reopen' | 'withdraw' | 'publish' | 'severity' | 'unit' | 'response' | 'notes';

/** Runs an API call, shows its errors inside the dialog, and refreshes everything that depends on the report. */
function useRunner(reportId: string, onDone: () => void) {
  const qc = useQueryClient();
  const toast = useToast();
  return async (call: () => Promise<StaffDetail>, success: string) => {
    try {
      const data = await call();
      qc.setQueryData(['staff-report', reportId], data);
      void qc.invalidateQueries({ queryKey: ['staff-reports'] });
      void qc.invalidateQueries({ queryKey: ['analytics'] });
      toast.success(success);
      onDone();
    } catch (e) {
      throw new Error(toApiError(e).message);
    }
  };
}

interface RemarksProps {
  open: boolean; onClose: () => void; title: string; description?: string; label: string; required?: boolean; minLength?: number; confirmLabel: string; variant?: 'primary' | 'danger' | 'accent';
  onSubmit: (text: string) => Promise<void>; notice?: ReactNode;
}
/** One dialog for every "confirm, optionally/mandatorily with remarks" action. */
export function RemarksDialog({ open, onClose, title, description, label, required, minLength = 3, confirmLabel, variant = 'primary', onSubmit, notice }: RemarksProps) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => { if (!busy) { setText(''); setError(''); onClose(); } };
  const submit = async () => {
    const t = text.trim();
    if (required && t.length < minLength) { setError(`${label} is required (at least ${minLength} characters).`); return; }
    setBusy(true); setError('');
    try { await onSubmit(t); setText(''); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={close} title={title} description={description}
      footer={<><Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button><Button variant={variant} onClick={() => void submit()} loading={busy}>{confirmLabel}</Button></>}>
      <div className="space-y-4">
        {notice}
        <TextArea label={label} required={required} rows={4} value={text} onChange={(e) => setText(e.target.value)} disabled={busy} maxLength={2000} error={error && required && text.trim().length < minLength ? error : undefined} />
        {error && !(required && text.trim().length < minLength) && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

export function ReportActions({ detail }: { detail: StaffDetail }) {
  const r = detail.report;
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);
  const run = useRunner(r.id, close);
  const awaitingReply = r.reviewOutcome === 'info_requested';
  const published = r.publicationStatus === 'published';

  const sections: { title: string; items: ReactNode[] }[] = [];
  const btn = (key: string, node: ReactNode) => <div key={key}>{node}</div>;
  const B = (key: string, label: string, icon: ReactNode, d: Dialog, variant: 'primary' | 'secondary' | 'danger' | 'accent' = 'secondary', disabled = false) =>
    btn(key, <Button variant={variant} className="w-full justify-start" onClick={() => setDialog(d)} disabled={disabled}>{icon}{label}</Button>);

  // Workflow actions depend on the current status (the server enforces the same transitions)
  const flow: ReactNode[] = [];
  if (r.status === 'submitted') flow.push(B('review', 'Start review', <FileSearch className="h-4 w-4" />, 'review', 'primary'), B('reject', 'Reject report', <XCircle className="h-4 w-4" />, 'reject', 'danger'));
  if (r.status === 'under_review') {
    flow.push(B('verify', 'Verify as valid hazard', <FileCheck2 className="h-4 w-4" />, 'verify', 'primary', awaitingReply));
    flow.push(B('info', 'Request more information', <HelpCircle className="h-4 w-4" />, 'info', 'secondary', awaitingReply));
    flow.push(B('reject', 'Reject report', <XCircle className="h-4 w-4" />, 'reject', 'danger'));
  }
  if (r.status === 'verified') flow.push(B('progress', 'Mark in progress', <Wrench className="h-4 w-4" />, 'progress', 'primary'), B('resolve', 'Mark resolved', <CheckCircle2 className="h-4 w-4" />, 'resolve'));
  if (r.status === 'in_progress') flow.push(B('resolve', 'Mark resolved', <CheckCircle2 className="h-4 w-4" />, 'resolve', 'primary'));
  if (r.status === 'resolved') flow.push(B('close', 'Close report', <Lock className="h-4 w-4" />, 'close', 'primary'), B('reopen', 'Reopen (back to in progress)', <RotateCcw className="h-4 w-4" />, 'reopen'));
  if (flow.length) sections.push({ title: 'Workflow', items: flow });

  const manage: ReactNode[] = [];
  const canSeverity = r.status !== 'submitted' && r.status !== 'closed';
  if (canSeverity) manage.push(B('sev', r.severity ? 'Change severity' : 'Assign severity', <ShieldAlert className="h-4 w-4" />, 'severity'));
  if (r.status !== 'closed') manage.push(B('unit', 'Assign responsible unit', <Users className="h-4 w-4" />, 'unit'));
  if (['verified', 'in_progress', 'resolved'].includes(r.status)) manage.push(B('resp', 'Record response action', <ClipboardPenLine className="h-4 w-4" />, 'response'));
  manage.push(B('notes', 'Edit internal notes', <NotebookPen className="h-4 w-4" />, 'notes'));
  sections.push({ title: 'Manage', items: manage });

  const pub: ReactNode[] = [];
  if (['verified', 'in_progress'].includes(r.status)) {
    if (!published) pub.push(B('publish', 'Publish to campus feed', <ArrowUpCircle className="h-4 w-4" />, 'publish', 'accent', !r.severity));
    else pub.push(B('withdraw', 'Withdraw from campus feed', <EyeOff className="h-4 w-4" />, 'withdraw'));
  }
  if (pub.length) sections.push({ title: 'Campus feed', items: pub });

  const id = r.id;
  return (
    <div className="space-y-4">
      {awaitingReply && <Alert kind="warning" title="Waiting for the reporter">You asked for more information. Verification is paused until the student replies.</Alert>}
      {r.status === 'closed' && <Alert kind="info">{r.reviewOutcome === 'rejected' ? 'This report was rejected and closed.' : 'This report is closed. Only internal notes can still be edited.'}</Alert>}
      {!r.severity && ['verified', 'in_progress'].includes(r.status) && !published && <Alert kind="info">Assign a severity before publishing this hazard to students.</Alert>}
      {sections.map((s) => (
        <div key={s.title}>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">{s.title}</h3>
          <div className="space-y-2">{s.items}</div>
        </div>
      ))}

      <RemarksDialog open={dialog === 'review'} onClose={close} title="Start review?" description="The reporter will be notified that DRRMO is reviewing their report." label="Remarks (optional)" confirmLabel="Start review" onSubmit={(t) => run(() => staffApi.review(id, t || undefined), 'Report placed under review.')} />
      <RemarksDialog open={dialog === 'verify'} onClose={close} title="Verify this hazard?" description="Confirms the hazard is real. It stays private until you publish it." label="Remarks (optional)" confirmLabel="Verify" onSubmit={(t) => run(() => staffApi.verify(id, t || undefined), 'Report verified.')} />
      <RemarksDialog open={dialog === 'reject'} onClose={close} title="Reject this report?" description="The reporter will see your reason. The report is kept for the record." label="Reason for rejection" required minLength={5} confirmLabel="Reject report" variant="danger" onSubmit={(t) => run(() => staffApi.reject(id, t), 'Report rejected.')} />
      <RemarksDialog open={dialog === 'info'} onClose={close} title="Request more information" description="The reporter is emailed and can answer with text and extra photos." label="What do you need to know?" required minLength={5} confirmLabel="Send request" onSubmit={(t) => run(() => staffApi.requestInfo(id, t), 'Information request sent.')} />
      <RemarksDialog open={dialog === 'progress'} onClose={close} title="Mark as in progress?" label="Remarks (optional)" confirmLabel="Mark in progress" onSubmit={(t) => run(() => staffApi.status(id, 'in_progress', t || undefined), 'Marked in progress.')} />
      <RemarksDialog open={dialog === 'resolve'} onClose={close} title="Mark as resolved?" description={published ? 'Students who received the alert will be emailed that this hazard is resolved.' : undefined} label="Resolution notes" required minLength={3} confirmLabel="Mark resolved" onSubmit={(t) => run(() => staffApi.resolve(id, t), 'Report resolved.')} />
      <RemarksDialog open={dialog === 'close'} onClose={close} title="Close this report?" description="Closing is final. The reporter is notified and no further status changes are possible." label="Remarks (optional)" confirmLabel="Close report" onSubmit={(t) => run(() => staffApi.close(id, t || undefined), 'Report closed.')} />
      <RemarksDialog open={dialog === 'reopen'} onClose={close} title="Reopen this report?" description="Moves it back to In Progress." label="Why is it being reopened?" required minLength={3} confirmLabel="Reopen" onSubmit={(t) => run(() => staffApi.status(id, 'in_progress', t), 'Report reopened.')} />
      <RemarksDialog open={dialog === 'withdraw'} onClose={close} title="Withdraw from the campus feed?" description="Students will no longer see this hazard. No email is sent." label="Reason" required minLength={5} confirmLabel="Withdraw" variant="danger" onSubmit={(t) => run(() => staffApi.withdraw(id, t), 'Hazard withdrawn from the campus feed.')} />

      <PublishDialog open={dialog === 'publish'} onClose={close} severity={r.severity} existing={r.safetyAdvisory} onSubmit={(a) => run(() => staffApi.publish(id, a), 'Hazard published. Campus alerts are being sent.')} />
      <SeverityDialog open={dialog === 'severity'} onClose={close} current={r.severity} published={published} onSubmit={(s, reason) => run(() => staffApi.severity(id, s, reason), 'Severity updated.')} />
      <UnitDialog open={dialog === 'unit'} onClose={close} currentUnitId={r.responsibleUnit?.id} personnel={r.assignedPersonnel ?? ''} onSubmit={(u, p) => run(() => staffApi.assignUnit(id, u, p), 'Responsible unit assigned.')} />
      <ResponseDialog open={dialog === 'response'} onClose={close} reportId={id} currentUnitId={r.responsibleUnit?.id} run={run} />
      <NotesDialog open={dialog === 'notes'} onClose={close} initial={r.internalNotes ?? ''} onSubmit={(t) => run(() => staffApi.notes(id, t), 'Internal notes saved.')} />
    </div>
  );
}

function PublishDialog({ open, onClose, severity, existing, onSubmit }: { open: boolean; onClose: () => void; severity: Severity | null; existing: string | null; onSubmit: (advisory?: string) => Promise<void> }) {
  const base = existing || (severity ? SAFETY_ADVISORY_DEFAULTS[severity] : '');
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const value = text ?? base;
  const submit = async () => { setBusy(true); setError(''); try { await onSubmit(value.trim() || undefined); setText(null); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title="Publish to the campus feed?" size="lg"
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="accent" onClick={() => void submit()} loading={busy}>Publish and alert students</Button></>}>
      <div className="space-y-4">
        <Alert kind="warning" title="This sends an email to every active, approved student">Check the severity and the safety advisory below. The alert is sent once, even if you later withdraw and republish.</Alert>
        <TextArea label="Safety advisory" rows={5} value={value} onChange={(e) => setText(e.target.value)} disabled={busy} maxLength={2000} hint="Shown in the campus feed and in the alert email." />
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function SeverityDialog({ open, onClose, current, published, onSubmit }: { open: boolean; onClose: () => void; current: Severity | null; published: boolean; onSubmit: (s: Severity, reason?: string) => Promise<void> }) {
  const [sev, setSev] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (!sev) { setError('Choose a severity.'); return; }
    if (current && reason.trim().length < 3) { setError('A reason is required when changing severity.'); return; }
    setBusy(true); setError('');
    try { await onSubmit(sev as Severity, reason.trim() || undefined); setSev(''); setReason(''); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={current ? 'Change severity' : 'Assign severity'} description={current ? `Currently ${SEVERITY_LABEL[current]}` : undefined}
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={() => void submit()} loading={busy}>Save severity</Button></>}>
      <div className="space-y-4">
        <SelectInput label="Severity" required value={sev} placeholder="Select severity" options={SEVERITIES.filter((s) => s !== current).map((s) => ({ value: s, label: SEVERITY_LABEL[s] }))} onChange={(e) => setSev(e.target.value)} disabled={busy} />
        <TextArea label={current ? 'Reason for change' : 'Notes (optional)'} required={!!current} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} disabled={busy} />
        {published && <Alert kind="info">This hazard is published. If you raise the severity, students are emailed about the escalation.</Alert>}
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function UnitDialog({ open, onClose, currentUnitId, personnel, onSubmit }: { open: boolean; onClose: () => void; currentUnitId?: string; personnel: string; onSubmit: (unitId: string, personnel?: string) => Promise<void> }) {
  const units = useUnits();
  const [unit, setUnit] = useState<string | null>(null);
  const [person, setPerson] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const u = unit ?? currentUnitId ?? '';
  const submit = async () => {
    if (!u) { setError('Choose a responsible unit.'); return; }
    setBusy(true); setError('');
    try { await onSubmit(u, (person ?? personnel).trim() || undefined); setUnit(null); setPerson(null); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title="Assign responsible unit"
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={() => void submit()} loading={busy}>Assign</Button></>}>
      <div className="space-y-4">
        <SelectInput label="Responsible unit" required value={u} placeholder={units.isLoading ? 'Loading units…' : 'Select a unit'} options={(units.data ?? []).map((x) => ({ value: x.id, label: x.name }))} onChange={(e) => setUnit(e.target.value)} disabled={busy} />
        <TextInput label="Assigned personnel (optional)" value={person ?? personnel} onChange={(e) => setPerson(e.target.value)} maxLength={200} disabled={busy} />
        {error && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}

function NotesDialog({ open, onClose, initial, onSubmit }: { open: boolean; onClose: () => void; initial: string; onSubmit: (t: string) => Promise<void> }) {
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => { setBusy(true); setError(''); try { await onSubmit((text ?? initial).trim()); setText(null); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title="Internal notes" description="Visible to DRRMO staff only, never to students."
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={() => void submit()} loading={busy}>Save notes</Button></>}>
      <div className="space-y-3"><TextArea label="Notes" rows={6} value={text ?? initial} onChange={(e) => setText(e.target.value)} maxLength={4000} disabled={busy} />{error && <Alert kind="error">{error}</Alert>}</div>
    </Modal>
  );
}

function ResponseDialog({ open, onClose, reportId, currentUnitId, run }: { open: boolean; onClose: () => void; reportId: string; currentUnitId?: string; run: (call: () => Promise<StaffDetail>, success: string) => Promise<void> }) {
  const units = useUnits();
  const config = useUploadConfig();
  const [f, setF] = useState({ description: '', actionsTaken: '', internalNotes: '', responsibleUnitId: '', assignedPersonnel: '' });
  const [photos, setPhotos] = useState<File[]>([]);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const upd = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const submit = async () => {
    if (f.description.trim().length < 3) { setError('Describe the response (at least 3 characters).'); return; }
    setBusy(true); setError(''); setProgress(0);
    try {
      await run(() => staffApi.recordResponse(reportId, { description: f.description.trim(), actionsTaken: f.actionsTaken.trim(), internalNotes: f.internalNotes.trim(), responsibleUnitId: f.responsibleUnitId || undefined, assignedPersonnel: f.assignedPersonnel.trim(), photos }, setProgress), 'Response action recorded.');
      setF({ description: '', actionsTaken: '', internalNotes: '', responsibleUnitId: '', assignedPersonnel: '' }); setPhotos([]);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title="Record response action" size="lg"
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={() => void submit()} loading={busy}>Save response</Button></>}>
      <div className="space-y-4">
        <TextArea label="Response description" required rows={3} value={f.description} onChange={upd('description')} disabled={busy} maxLength={2000} error={error && f.description.trim().length < 3 ? error : undefined} />
        <TextArea label="Actions taken" rows={3} value={f.actionsTaken} onChange={upd('actionsTaken')} disabled={busy} maxLength={3000} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectInput label="Responsible unit" value={f.responsibleUnitId || currentUnitId || ''} placeholder="Keep current / none" options={(units.data ?? []).map((x) => ({ value: x.id, label: x.name }))} onChange={upd('responsibleUnitId')} disabled={busy} />
          <TextInput label="Assigned personnel" value={f.assignedPersonnel} onChange={upd('assignedPersonnel')} disabled={busy} maxLength={200} />
        </div>
        <TextArea label="Internal notes" rows={2} value={f.internalNotes} onChange={upd('internalNotes')} disabled={busy} maxLength={3000} hint="Staff only." />
        {config.data && <ImageUploader label="Additional evidence (optional)" files={photos} onChange={setPhotos} disabled={busy} rules={{ maxFiles: config.data.maxImages, maxSizeMb: config.data.maxImageSizeMb, allowedTypes: config.data.allowedTypes }} />}
        {busy && photos.length > 0 && <div role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-ink/10"><div className="h-full bg-brand transition-all" style={{ width: `${progress}%` }} /></div>}
        {error && f.description.trim().length >= 3 && <Alert kind="error">{error}</Alert>}
      </div>
    </Modal>
  );
}
