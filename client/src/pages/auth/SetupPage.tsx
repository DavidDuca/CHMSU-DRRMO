import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Hourglass, LogOut, ShieldAlert } from 'lucide-react';
import { CampusBackground, ChmsuLogo } from '../../components/Logo';
import { Button } from '../../components/Button';
import { TextInput } from '../../components/Form';
import { Alert } from '../../components/Feedback';
import { homePathFor, useAuth } from '../../context/AuthContext';
import { authApi } from '../../services/endpoints';
import { toApiError } from '../../services/api';
import { useToast } from '../../context/ToastContext';

export const studentIdForm = z.object({
  studentId: z.string().trim().min(4, 'Student ID is too short').max(20, 'Student ID is too long').regex(/^[A-Za-z0-9-]+$/, 'Use only letters, numbers, and hyphens'),
});
type Form = z.infer<typeof studentIdForm>;

/** First-time setup: collect the Student ID, then wait for automatic or administrator verification. */
export default function SetupPage() {
  const { user, setUser, logout, refresh } = useAuth();
  const toast = useToast();
  const [serverError, setServerError] = useState('');
  const [editing, setEditing] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(studentIdForm), defaultValues: { studentId: user?.studentId ?? '' } });
  const [checking, setChecking] = useState(false);

  if (!user) return null;
  if (user.role !== 'student' || user.verificationStatus === 'verified') return <Navigate to={homePathFor(user)} replace />;

  const needsId = !user.studentId || user.verificationStatus === 'rejected' || editing;
  const submit = handleSubmit(async ({ studentId }) => {
    setServerError('');
    try {
      const res = await authApi.submitStudentId(studentId);
      setUser(res.user);
      setEditing(false);
      if (res.autoVerified) toast.success('Your Student ID was verified. Welcome!');
    } catch (e) {
      setServerError(toApiError(e).message);
    }
  });
  const recheck = async () => { setChecking(true); const u = await refresh(); setChecking(false); if (u?.verificationStatus !== 'verified') toast.info('Still waiting for verification. We will email you when it is done.'); };

  return (
    <div className="min-h-screen">
      <CampusBackground />
      <main className="flex min-h-screen items-center justify-center p-4">
        <div className="glass-strong w-full max-w-md p-7">
          <div className="flex items-center gap-3"><ChmsuLogo size={48} /><div><p className="text-xs font-semibold uppercase tracking-wider text-brand">Account setup</p><h1 className="text-lg font-bold text-ink">Hello, {user.fullName.split(' ')[0]}</h1></div></div>

          {needsId ? (
            <form onSubmit={(e) => void submit(e)} className="mt-6 space-y-4" noValidate>
              {user.verificationStatus === 'rejected' && (
                <Alert kind="error" title="We could not verify your Student ID">{user.verificationNote ? `${user.verificationNote}. ` : ''}Please check the number and submit it again.</Alert>
              )}
              <p className="text-sm text-ink-muted">Enter your Student ID so DRRMO can confirm you are a CHMSU student. Signing in with Google alone does not prove your Student ID.</p>
              <TextInput label="Student ID number" required autoComplete="off" autoCapitalize="characters" placeholder="Your Student ID" error={errors.studentId?.message} {...register('studentId')} />
              {serverError && <Alert kind="error">{serverError}</Alert>}
              <div className="flex gap-2">
                <Button type="submit" loading={isSubmitting} className="flex-1">Submit Student ID</Button>
                {editing && <Button variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>}
              </div>
            </form>
          ) : (
            <div className="mt-6 space-y-4">
              <Alert kind="warning" title="Waiting for verification">
                <span className="flex items-start gap-2"><Hourglass className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span>Your Student ID <strong className="font-mono">{user.studentId}</strong> was received. An administrator will verify it shortly, and you will get an email once you are approved.{user.verificationNote ? ` Note: ${user.verificationNote}.` : ''}</span></span>
              </Alert>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void recheck()} loading={checking}>Check status</Button>
                <Button variant="secondary" onClick={() => setEditing(true)}>Fix my Student ID</Button>
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between border-t border-ink/10 pt-4 text-xs text-ink-muted">
            <span className="flex items-center gap-1.5"><ShieldAlert className="h-3.5 w-3.5" aria-hidden />{user.email}</span>
            <button onClick={() => void logout()} className="flex items-center gap-1 font-medium text-ink hover:underline"><LogOut className="h-3.5 w-3.5" aria-hidden />Sign out</button>
          </div>
        </div>
      </main>
    </div>
  );
}
