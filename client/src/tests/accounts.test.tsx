import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import UsersManager from '../pages/admin/settings/UsersManager';
import { EmailModeWarning } from '../components/EmailModeWarning';
import { canDecide, canManage, statusFilterParams, userStatus } from '../types/userStatus';
import { useAuth } from '../context/AuthContext';
import { adminApi, staffApi } from '../services/endpoints';
import { makeUser, renderWithProviders } from './helpers';
import type { User } from '../types/api';

vi.mock('../context/AuthContext', async (orig) => ({ ...(await orig<typeof import('../context/AuthContext')>()), useAuth: vi.fn() }));
vi.mock('../services/endpoints', async (orig) => ({
  ...(await orig<typeof import('../services/endpoints')>()),
  adminApi: { users: vi.fn(), deleteUser: vi.fn(), changeRole: vi.fn(), changeStatus: vi.fn(), decideVerification: vi.fn(), importRoster: vi.fn() },
  staffApi: { deliverySummary: vi.fn() },
}));

const u = (o: Partial<User>): User => makeUser({ role: 'student', ...o });

describe('one status per account', () => {
  it('maps the stored fields to Pending / Declined / Active / Suspended / Deactivated / Deleted', () => {
    expect(userStatus(u({ verificationStatus: 'pending' }))).toBe('pending');
    expect(userStatus(u({ verificationStatus: 'rejected' }))).toBe('declined');
    expect(userStatus(u({ verificationStatus: 'verified' }))).toBe('active');
    expect(userStatus(u({ verificationStatus: 'verified', accountStatus: 'suspended' }))).toBe('suspended');
    expect(userStatus(u({ verificationStatus: 'verified', accountStatus: 'deactivated' }))).toBe('deactivated');
    expect(userStatus(u({ verificationStatus: 'pending', accountStatus: 'deleted' }))).toBe('deleted'); // an account state always wins
  });
  it('builds the matching list filters for each status', () => {
    expect(statusFilterParams('pending')).toEqual({ verificationStatus: 'pending', accountStatus: 'active' });
    expect(statusFilterParams('declined')).toEqual({ verificationStatus: 'rejected', accountStatus: 'active' });
    expect(statusFilterParams('active')).toEqual({ verificationStatus: 'verified', accountStatus: 'active' });
    expect(statusFilterParams('deleted')).toEqual({ accountStatus: 'deleted' });
    expect(statusFilterParams('')).toEqual({});
  });
  it('offers Approve/Decline only to pending students who submitted an ID', () => {
    expect(canDecide(u({ verificationStatus: 'pending' }))).toBe(true);
    expect(canDecide(u({ verificationStatus: 'pending', studentId: null }))).toBe(false); // nothing to verify yet
    expect(canDecide(u({ verificationStatus: 'rejected' }))).toBe(false);                  // declined: no Approve button
    expect(canDecide(u({ verificationStatus: 'verified' }))).toBe(false);
    expect(canDecide(u({ verificationStatus: 'pending', accountStatus: 'deleted' }))).toBe(false);
    expect(canDecide(u({ verificationStatus: 'pending', role: 'drrmo' }))).toBe(false);
  });
  it('offers Manage only for approved accounts, never pending, declined, deleted or yourself', () => {
    expect(canManage(u({ verificationStatus: 'verified' }), 'someone-else')).toBe(true);
    expect(canManage(u({ verificationStatus: 'verified', accountStatus: 'suspended' }), 'x')).toBe(true); // so it can be reactivated
    expect(canManage(u({ verificationStatus: 'pending' }), 'x')).toBe(false);
    expect(canManage(u({ verificationStatus: 'rejected' }), 'x')).toBe(false);
    expect(canManage(u({ verificationStatus: 'verified', accountStatus: 'deleted' }), 'x')).toBe(false);
    expect(canManage(u({ id: 'me', verificationStatus: 'verified' }), 'me')).toBe(false);
  });
});

describe('Users screen', () => {
  const rows: User[] = [
    u({ id: 'p', fullName: 'Pat Pending', email: 'pat@x.com', studentId: 'ID-P', verificationStatus: 'pending' }),
    u({ id: 'd', fullName: 'Dana Declined', email: 'dana@x.com', studentId: 'ID-D', verificationStatus: 'rejected' }),
    u({ id: 'a', fullName: 'Alex Active', email: 'alex@x.com', studentId: 'ID-A', verificationStatus: 'verified' }),
    u({ id: 's', fullName: 'Sam Suspended', email: 'sam@x.com', studentId: 'ID-S', verificationStatus: 'verified', accountStatus: 'suspended' }),
    u({ id: 'x', fullName: 'Xena Deleted', email: 'deleted-x@deleted.invalid', studentId: null, verificationStatus: 'verified', accountStatus: 'deleted', deletedInfo: { email: 'xena@x.com', studentId: 'ID-X', deletedAt: '2026-11-01T00:00:00Z' } }),
  ];
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue({ status: 'authenticated', user: makeUser({ id: 'admin1', role: 'admin', permissions: ['user:manage', 'user:approve_students'] }), login: vi.fn(), logout: vi.fn(), refresh: vi.fn(), setUser: vi.fn() } as unknown as ReturnType<typeof useAuth>);
    vi.mocked(adminApi.users).mockResolvedValue({ items: rows as never, meta: { page: 1, limit: 12, total: rows.length, totalPages: 1 } });
  });
  const row = (name: string) => screen.getByText(name).closest('tr')!;

  it('shows exactly one status label per account', async () => {
    renderWithProviders(<UsersManager />);
    await screen.findByText('Pat Pending');
    expect(within(row('Pat Pending')).getByText('Pending')).toBeInTheDocument();
    expect(within(row('Dana Declined')).getByText('Declined')).toBeInTheDocument();
    expect(within(row('Alex Active')).getByText('Active')).toBeInTheDocument();
    expect(within(row('Sam Suspended')).getByText('Suspended')).toBeInTheDocument();
    expect(within(row('Xena Deleted')).getByText('Deleted')).toBeInTheDocument();
  });

  it('pending: Approve and Decline but no Manage', async () => {
    renderWithProviders(<UsersManager />);
    await screen.findByText('Pat Pending');
    const r = within(row('Pat Pending'));
    expect(r.getByRole('button', { name: /approve/i })).toBeInTheDocument();
    expect(r.getByRole('button', { name: /decline/i })).toBeInTheDocument();
    expect(r.queryByRole('button', { name: /manage/i })).not.toBeInTheDocument();
  });

  it('declined: no Approve, no Decline, no Manage', async () => {
    renderWithProviders(<UsersManager />);
    await screen.findByText('Dana Declined');
    expect(within(row('Dana Declined')).queryAllByRole('button')).toHaveLength(0);
  });

  it('approved (and suspended): Manage only, no Approve/Decline', async () => {
    renderWithProviders(<UsersManager />);
    await screen.findByText('Alex Active');
    for (const name of ['Alex Active', 'Sam Suspended']) {
      const r = within(row(name));
      expect(r.getByRole('button', { name: /manage/i })).toBeInTheDocument();
      expect(r.queryByRole('button', { name: /approve|decline/i })).not.toBeInTheDocument();
    }
  });

  it('deleted: no actions, and shows who it was', async () => {
    renderWithProviders(<UsersManager />);
    await screen.findByText('Xena Deleted');
    const r = within(row('Xena Deleted'));
    expect(r.queryAllByRole('button')).toHaveLength(0);
    expect(r.getByText(/was xena@x\.com/)).toBeInTheDocument();
    expect(r.getByText('ID-X')).toBeInTheDocument();
  });

  it('filters by the single Status control using the right query', async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsersManager />);
    await screen.findByText('Pat Pending');
    await user.selectOptions(screen.getByLabelText('Status'), 'declined');
    await waitFor(() => expect(adminApi.users).toHaveBeenLastCalledWith(expect.objectContaining({ verificationStatus: 'rejected', accountStatus: 'active' })));
    await user.selectOptions(screen.getByLabelText('Status'), 'deleted');
    await waitFor(() => expect(adminApi.users).toHaveBeenLastCalledWith(expect.objectContaining({ accountStatus: 'deleted' })));
  });

  it('Manage has a Delete option that asks for confirmation before deleting', async () => {
    const user = userEvent.setup();
    vi.mocked(adminApi.deleteUser).mockResolvedValue({} as never);
    renderWithProviders(<UsersManager />);
    await screen.findByText('Alex Active');
    await user.click(within(row('Alex Active')).getByRole('button', { name: /manage/i }));
    await user.click(await screen.findByRole('button', { name: /delete this account/i }));
    expect(adminApi.deleteUser).not.toHaveBeenCalled(); // nothing happens until it is confirmed
    expect(await screen.findByText(/unable to sign in until they register again/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete account' }));
    await waitFor(() => expect(adminApi.deleteUser).toHaveBeenCalledWith('a'));
  });

  it('the account status choices in Manage never include Deleted (that is only the Delete button)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsersManager />);
    await screen.findByText('Alex Active');
    await user.click(within(row('Alex Active')).getByRole('button', { name: /manage/i }));
    const select = await screen.findByLabelText('Account status');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Active', 'Suspended', 'Deactivated']);
  });
});

describe('email mode warning', () => {
  const summary = (emailProvider: 'console' | 'resend' | 'nodemailer' | 'gmail-api') => ({ emailProvider, counts: { pending: 0, processing: 0, sent: 0, failed: 0, cancelled: 0 }, campaigns: [] });
  it('warns that nothing is delivered when the server only logs emails', async () => {
    vi.mocked(staffApi.deliverySummary).mockResolvedValue(summary('console'));
    renderWithProviders(<EmailModeWarning />);
    expect(await screen.findByText(/emails are not being delivered/i)).toBeInTheDocument();
    expect(screen.getByText(/EMAIL_PROVIDER=gmail-api/)).toBeInTheDocument();
    expect(screen.getByText(/expire after 7 days/i)).toBeInTheDocument();
  });
  it('shows nothing when real email is on', async () => {
    vi.mocked(staffApi.deliverySummary).mockResolvedValue(summary('resend'));
    renderWithProviders(<EmailModeWarning />);
    await waitFor(() => expect(staffApi.deliverySummary).toHaveBeenCalled());
    expect(screen.queryByText(/not being delivered/i)).not.toBeInTheDocument();
  });
  it('does not warn when Gmail API delivery is enabled', async () => {
    vi.mocked(staffApi.deliverySummary).mockResolvedValue(summary('gmail-api'));
    renderWithProviders(<EmailModeWarning />);
    await waitFor(() => expect(staffApi.deliverySummary).toHaveBeenCalled());
    expect(screen.queryByText(/not being delivered/i)).not.toBeInTheDocument();
  });
});
