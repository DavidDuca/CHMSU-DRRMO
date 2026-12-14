import { ReactNode, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3, Bell, ClipboardList, FilePlus2, FileSearch, FolderOpen, Globe2, Hourglass, LayoutDashboard, LogOut, Menu, Settings, ShieldAlert, UserRound, Wrench, X, CheckCircle2,
} from 'lucide-react';
import { CampusBackground, CcsLogo, ChmsuLogo } from '../components/Logo';
import { InstallAppButton } from '../components/InstallAppButton';
import { useAuth } from '../context/AuthContext';
import { notificationApi } from '../services/endpoints';
import { cn } from '../utils/cn';

interface NavItem { to: string; label: string; icon: ReactNode; end?: boolean }
const i = 'h-[18px] w-[18px]';

export const STUDENT_NAV: NavItem[] = [
  { to: '/student', label: 'Dashboard', icon: <LayoutDashboard className={i} />, end: true },
  { to: '/student/submit', label: 'Submit Hazard', icon: <FilePlus2 className={i} /> },
  { to: '/student/reports', label: 'My Reports', icon: <ClipboardList className={i} /> },
  { to: '/student/hazards', label: 'Campus Hazards', icon: <Globe2 className={i} /> },
  { to: '/student/notifications', label: 'Notifications', icon: <Bell className={i} /> },
  { to: '/student/profile', label: 'Profile', icon: <UserRound className={i} /> },
];

export const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Dashboard', icon: <LayoutDashboard className={i} />, end: true },
  { to: '/admin/reports', label: 'All Reports', icon: <FolderOpen className={i} />, end: true },
  { to: '/admin/pending', label: 'Pending Verification', icon: <FileSearch className={i} /> },
  { to: '/admin/active', label: 'Active Hazards', icon: <ShieldAlert className={i} /> },
  { to: '/admin/in-progress', label: 'In Progress', icon: <Wrench className={i} /> },
  { to: '/admin/resolved', label: 'Resolved Reports', icon: <CheckCircle2 className={i} /> },
  { to: '/admin/analytics', label: 'Analytics', icon: <BarChart3 className={i} /> },
  { to: '/admin/notifications', label: 'Notifications', icon: <Bell className={i} /> },
  { to: '/admin/settings', label: 'Settings', icon: <Settings className={i} /> },
];

export function PortalLayout({ portal }: { portal: 'student' | 'admin' }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const nav = portal === 'student' ? STUDENT_NAV : ADMIN_NAV;

  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const unread = useQuery({ queryKey: ['unread-count'], queryFn: () => notificationApi.list({ limit: '1', unread: 'true' }), refetchInterval: 60_000, select: (d) => d.meta.unreadCount ?? 0 });
  const unreadCount = unread.data ?? 0;

  const sidebar = (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="portal-sidebar__brand flex shrink-0 items-center gap-3 px-4 pb-3 pt-4 lg:px-5 lg:pb-4 lg:pt-5">
        <ChmsuLogo size={40} />
        <div className="min-w-0 leading-tight">
          <p className="text-sm font-bold text-ink">CHMSU DRRMO</p>
          <p className="text-xs text-ink-muted">{portal === 'student' ? 'Student Portal' : user?.role === 'admin' ? 'Administrator Portal' : 'DRRMO Portal'}</p>
        </div>
      </div>
      <nav aria-label={`${portal} navigation`} className="portal-sidebar__nav min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain px-3 py-1.5 lg:space-y-1 lg:py-2">
        {nav.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cn('portal-sidebar__nav-link flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition lg:py-2.5', isActive ? 'bg-brand text-white shadow-sm' : 'text-ink-muted hover:bg-brand-soft hover:text-brand-dark')}>
            {n.icon}
            <span className="flex-1">{n.label}</span>
            {n.label === 'Notifications' && unreadCount > 0 && <span className="rounded-full bg-accent-orange px-2 py-0.5 text-[11px] font-bold text-white" aria-label={`${unreadCount} unread`}>{unreadCount > 99 ? '99+' : unreadCount}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="portal-sidebar__install shrink-0 px-3 pb-2 lg:pb-3"><InstallAppButton /></div>
      <div className="portal-sidebar__account shrink-0 border-t border-ink/10 p-3 lg:p-4">
        <div className="flex items-center gap-3">
          {user?.profileImage ? <img src={user.profileImage} alt="" referrerPolicy="no-referrer" className="h-9 w-9 rounded-full object-cover" /> : <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand">{user?.fullName.charAt(0)}</span>}
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{user?.fullName}</p><p className="truncate text-xs text-ink-muted">{user?.email}</p></div>
        </div>
        <button onClick={() => void logout()} className="portal-sidebar__sign-out mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-ink/15 bg-white/80 px-3 py-2 text-sm font-medium text-ink hover:bg-white lg:mt-3"><LogOut className="h-4 w-4" aria-hidden /> Sign out</button>
        <div className="portal-sidebar__institution mt-3 flex items-center gap-2 text-[11px] leading-tight text-ink-muted lg:mt-4"><CcsLogo size={28} /> <span className="portal-sidebar__institution-label">College of Computer Studies</span></div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <CampusBackground />
      <a href="#main" className="sr-only z-[60] rounded-lg bg-white px-3 py-2 text-sm font-semibold focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>

      <aside className="glass-strong fixed inset-y-3 left-3 z-30 hidden w-64 lg:block" aria-label="Sidebar">{sidebar}</aside>

      <header className="glass-strong sticky top-2 z-30 mx-2 mt-2 flex items-center justify-between px-3 py-2 lg:hidden">
        <button onClick={() => setOpen(true)} aria-label="Open navigation menu" aria-expanded={open} className="rounded-lg p-2 text-ink hover:bg-ink/5"><Menu className="h-5 w-5" /></button>
        <div className="flex items-center gap-2"><ChmsuLogo size={30} /><span className="text-sm font-bold text-ink">CHMSU DRRMO</span></div>
        <NavLink to={`/${portal}/notifications`} aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} className="relative rounded-lg p-2 text-ink hover:bg-ink/5">
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-accent-orange ring-2 ring-white" />}
        </NavLink>
      </header>

      {open && (
        <div className="mobile-nav-overlay fixed inset-0 z-50 overflow-hidden lg:hidden">
          <div className="absolute inset-0 bg-black/45 backdrop-blur-sm" onClick={() => setOpen(false)} aria-hidden />
          <aside className="glass-strong absolute inset-y-2 left-2 w-72 max-w-[85vw] overflow-hidden" aria-label="Navigation menu">
            <button onClick={() => setOpen(false)} aria-label="Close navigation menu" className="absolute right-3 top-3 rounded-lg p-1.5 text-ink-muted hover:bg-ink/5"><X className="h-5 w-5" /></button>
            {sidebar}
          </aside>
        </div>
      )}

      <main id="main" className="px-3 pb-10 pt-5 sm:px-5 lg:ml-[17.5rem] lg:mr-3 lg:pt-6">
        <div className="mx-auto max-w-6xl"><Outlet /></div>
        <footer className="mx-auto mt-10 max-w-6xl text-center text-xs text-white/75">
          <p className="flex items-center justify-center gap-1.5"><Hourglass className="h-3 w-3" aria-hidden /> Carlos Hilado Memorial State University · Disaster Risk Reduction and Management Office</p>
        </footer>
      </main>
    </div>
  );
}
