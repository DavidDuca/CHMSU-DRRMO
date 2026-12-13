import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, FileWarning, ShieldCheck } from 'lucide-react';
import { CampusBackground, CcsLogo, ChmsuLogo } from '../../components/Logo';
import { GoogleSignInButton } from '../../components/GoogleSignInButton';
import { InstallAppButton } from '../../components/InstallAppButton';
import { Alert } from '../../components/Feedback';
import { homePathFor, useAuth } from '../../context/AuthContext';
import { toApiError } from '../../services/api';

export default function LoginPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onCredential = async (credential: string) => {
    setError('');
    setBusy(true);
    try {
      const user = await login(credential);
      const from = (loc.state as { from?: string } | null)?.from;
      // Return to the page the user was trying to open, but only if it belongs to their own portal
      const prefix = user.role === 'student' ? '/student' : '/admin';
      const canReturn = !!from && from.startsWith(prefix) && (user.role !== 'student' || user.verificationStatus === 'verified');
      nav(canReturn ? from : homePathFor(user), { replace: true });
    } catch (e) {
      setError(toApiError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen">
      <CampusBackground />
      <main className="flex min-h-screen items-center justify-center p-3 sm:p-4">
        <div className="mx-auto grid w-full min-w-0 max-w-4xl gap-5 md:grid-cols-[1.1fr_1fr]">
          <section className="glass hidden flex-col justify-between p-8 md:flex" aria-label="About the system">
            <div>
              <div className="flex items-center gap-3"><ChmsuLogo size={64} /><CcsLogo size={64} /></div>
              <h2 className="mt-6 text-2xl font-bold leading-tight text-ink">Help keep our campus safe.</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">Report hazards, follow their progress, and get verified safety alerts from the Disaster Risk Reduction and Management Office.</p>
            </div>
            <ul className="mt-8 space-y-4 text-sm text-ink">
              {[{ Icon: FileWarning, t: 'Report in a minute', d: 'Describe the hazard, pick the room, attach photos.' }, { Icon: ShieldCheck, t: 'Verified by DRRMO', d: 'Every report is reviewed before it becomes a campus alert.' }, { Icon: Bell, t: 'Stay informed', d: 'Get email updates on your reports and active campus hazards.' }].map(({ Icon, t, d }) => (
                <li key={t} className="flex gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand"><Icon className="h-4 w-4" aria-hidden /></span><span><strong className="block font-semibold">{t}</strong><span className="text-ink-muted">{d}</span></span></li>
              ))}
            </ul>
          </section>

          <section className="glass-strong flex min-w-0 flex-col items-center justify-center p-5 text-center sm:p-8" aria-labelledby="login-title">
            <div className="md:hidden"><ChmsuLogo size={72} /></div>
            <p className="mt-4 text-xs font-semibold uppercase tracking-[0.18em] text-brand md:mt-0">Carlos Hilado Memorial State University</p>
            <h1 id="login-title" className="mt-2 text-2xl font-bold leading-tight text-ink">Campus Hazard Reporting, Monitoring, and Management System</h1>
            <p className="mt-3 text-sm text-ink-muted">Sign in with your Google account. You will be asked for your Student ID the first time.</p>
            <div className="mt-6 w-full">
              <GoogleSignInButton onCredential={(c) => void onCredential(c)} disabled={busy} />
              {busy && <p role="status" className="mt-3 text-sm text-ink-muted">Signing you in…</p>}
              {error && <Alert kind="error" title="Could not sign you in" className="mt-4 text-left">{error}</Alert>}
            </div>
            <InstallAppButton className="mt-4 w-full" />
            <p className="mt-6 text-xs leading-relaxed text-ink-muted">By signing in you agree that your name, email, and profile picture from Google are processed under the Data Privacy Act of 2012 to run this service.</p>
          </section>
        </div>
      </main>
    </div>
  );
}
