import { lazy, Suspense, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../components/Cards';
import { Spinner } from '../../components/Feedback';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../utils/cn';

const LocationsManager = lazy(() => import('./settings/LocationsManager'));
const UsersManager = lazy(() => import('./settings/UsersManager'));
const AlertsSettings = lazy(() => import('./settings/AlertsSettings'));
const AuditLogs = lazy(() => import('./settings/AuditLogs'));
const Categories = lazy(() => import('./settings/CatalogsManager').then((m) => ({ default: m.CategoriesManager })));
const Units = lazy(() => import('./settings/CatalogsManager').then((m) => ({ default: m.UnitsManager })));

export default function SettingsPage() {
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const perms = useMemo(() => user?.permissions ?? [], [user]);

  // Each tab appears only if the signed-in role may use it (the API enforces the same rules)
  const tabs = useMemo(() => [
    { key: 'locations', label: 'Locations', show: perms.includes('location:manage'), node: <LocationsManager /> },
    { key: 'users', label: perms.includes('user:manage') ? 'Users and roles' : 'Student approvals', show: perms.includes('user:approve_students'), node: <UsersManager /> },
    { key: 'categories', label: 'Hazard categories', show: perms.includes('config:manage'), node: <Categories /> },
    { key: 'units', label: 'Responsible units', show: perms.includes('config:manage'), node: <Units /> },
    { key: 'alerts', label: 'Alert rules', show: perms.includes('config:manage'), node: <AlertsSettings /> },
    { key: 'audit', label: 'Audit logs', show: perms.includes('audit:view'), node: <AuditLogs /> },
  ].filter((t) => t.show), [perms]);

  const active = tabs.find((t) => t.key === sp.get('tab')) ?? tabs[0];

  return (
    <>
      <PageHeader title="Settings" subtitle={user?.role === 'admin' ? 'Manage locations, users, categories, responsible units, alert rules, and audit logs.' : 'Manage campus locations and approve student accounts.'} />
      <div className="mb-5 flex gap-1 overflow-x-auto rounded-2xl bg-white/70 p-1 backdrop-blur" role="tablist" aria-label="Settings sections">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={active?.key === t.key} onClick={() => setSp({ tab: t.key }, { replace: true })}
            className={cn('shrink-0 rounded-xl px-4 py-2 text-sm font-semibold transition', active?.key === t.key ? 'bg-brand text-white shadow-sm' : 'text-ink-muted hover:text-ink')}>{t.label}</button>
        ))}
      </div>
      <Suspense fallback={<Spinner />}>{active?.node}</Suspense>
    </>
  );
}
