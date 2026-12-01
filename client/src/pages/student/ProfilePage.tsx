import { LogOut, Mail, ShieldCheck } from 'lucide-react';
import { Card, DefList, PageHeader } from '../../components/Cards';
import { VerificationBadge } from '../../components/Badges';
import { Button } from '../../components/Button';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime } from '../../utils/format';

export default function ProfilePage() {
  const { user, logout } = useAuth();
  if (!user) return null;
  return (
    <>
      <PageHeader title="Profile" subtitle="Your account details come from your Google account and cannot be edited here." />
      <div className="mx-auto max-w-2xl space-y-5">
        <Card strong>
          <div className="flex items-center gap-4">
            {user.profileImage ? <img src={user.profileImage} alt="" referrerPolicy="no-referrer" className="h-20 w-20 rounded-full object-cover ring-4 ring-white" /> : <span className="flex h-20 w-20 items-center justify-center rounded-full bg-brand-soft text-3xl font-bold text-brand">{user.fullName.charAt(0)}</span>}
            <div className="min-w-0"><h2 className="truncate text-xl font-bold text-ink">{user.fullName}</h2><p className="flex items-center gap-1.5 text-sm text-ink-muted"><Mail className="h-4 w-4" aria-hidden />{user.email}</p></div>
          </div>
          <div className="mt-6"><DefList items={[
            { label: 'Student ID', value: <span className="font-mono">{user.studentId ?? '—'}</span> },
            { label: 'Verification', value: <VerificationBadge status={user.verificationStatus} /> },
            { label: 'Account type', value: 'Student' },
            { label: 'Last sign-in', value: formatDateTime(user.lastLogin) },
          ]} /></div>
        </Card>
        <Card>
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink"><ShieldCheck className="h-5 w-5 text-brand" aria-hidden /> Your data</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">We keep your name, email, profile picture, and Student ID, plus the reports you submit, to run the hazard reporting service and to send you updates. This is handled in line with the Data Privacy Act of 2012. To correct your Student ID or ask about your data, contact the DRRMO administrator.</p>
        </Card>
        <div className="flex justify-end"><Button variant="secondary" onClick={() => void logout()}><LogOut className="h-4 w-4" aria-hidden /> Sign out</Button></div>
      </div>
    </>
  );
}
