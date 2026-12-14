import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HomeRedirect, PublicOnly, RequireApprovedStudent, RequireAuth, RequireRole } from '../routes/guards';
import SubmitHazardPage from '../pages/student/SubmitHazardPage';
import StudentDashboardPage from '../pages/student/DashboardPage';
import SetupPage from '../pages/auth/SetupPage';
import LoginPage from '../pages/auth/LoginPage';
import { ApiClientError } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { reportApi, authApi } from '../services/endpoints';
import { ToastProvider } from '../context/ToastContext';
import { makeUser, png, renderWithProviders } from './helpers';

const mockLookupConfig = vi.hoisted(() => ({ aiAnalysisEnabled: true }));

vi.mock('../context/AuthContext', async (orig) => ({ ...(await orig<typeof import('../context/AuthContext')>()), useAuth: vi.fn() }));
vi.mock('../services/endpoints', async (orig) => ({
  ...(await orig<typeof import('../services/endpoints')>()),
  reportApi: { dashboard: vi.fn(), submit: vi.fn(), analyzePhoto: vi.fn() },
  authApi: { submitStudentId: vi.fn() },
}));
vi.mock('../hooks/useLookups', () => ({
  useCategories: () => ({ data: [{ id: 'c1', name: 'Electrical Hazard' }, { id: 'c2', name: 'Fire Hazard' }], isLoading: false, isError: false }),
  useUploadConfig: () => ({ data: { maxImages: 3, maxImageSizeMb: 5, allowedTypes: ['image/jpeg', 'image/png', 'image/webp'], aiAnalysisEnabled: mockLookupConfig.aiAnalysisEnabled }, isLoading: false, isError: false }),
  useBuildings: () => ({ data: [{ id: 'b1', name: 'Building One' }], isLoading: false, isError: false }),
  useFloors: (b: string) => ({ data: b === 'b1' ? [{ id: 'f1', name: 'Ground' }] : undefined, isLoading: false, isError: false }),
  useRooms: (f: string) => ({ data: f === 'f1' ? [{ id: 'r1', name: 'Room 101' }] : undefined, isLoading: false, isError: false }),
}));

const mockAuth = (over: Partial<ReturnType<typeof useAuth>> = {}) =>
  vi.mocked(useAuth).mockReturnValue({ status: 'authenticated', user: makeUser(), login: vi.fn(), logout: vi.fn(), refresh: vi.fn(), setUser: vi.fn(), ...over } as ReturnType<typeof useAuth>);

function GuardedApp({ at }: { at: string }) {
  return (
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/login" element={<PublicOnly><div>LOGIN PAGE</div></PublicOnly>} />
        <Route element={<RequireAuth />}>
          <Route path="/setup" element={<div>SETUP PAGE</div>} />
          <Route element={<RequireRole roles={['student']} />}><Route element={<RequireApprovedStudent />}><Route path="/student" element={<div>STUDENT PORTAL</div>} /></Route></Route>
          <Route element={<RequireRole roles={['drrmo', 'admin']} />}><Route path="/admin" element={<div>ADMIN PORTAL</div>} /></Route>
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

describe('route guards', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends anonymous visitors to the login page', () => {
    mockAuth({ status: 'anonymous', user: null });
    render(<GuardedApp at="/student" />);
    expect(screen.getByText('LOGIN PAGE')).toBeInTheDocument();
  });
  it('shows a loader while the session is being checked, not the login page', () => {
    mockAuth({ status: 'loading', user: null });
    render(<GuardedApp at="/student" />);
    expect(screen.getByRole('status')).toHaveTextContent(/checking your session/i);
    expect(screen.queryByText('LOGIN PAGE')).not.toBeInTheDocument();
  });
  it('keeps students with an unverified Student ID on the setup page', () => {
    mockAuth({ user: makeUser({ verificationStatus: 'pending' }) });
    render(<GuardedApp at="/student" />);
    expect(screen.getByText('SETUP PAGE')).toBeInTheDocument();
  });
  it('lets verified students in, but not into the DRRMO/admin portal', () => {
    mockAuth();
    const { unmount } = render(<GuardedApp at="/student" />);
    expect(screen.getByText('STUDENT PORTAL')).toBeInTheDocument();
    unmount();
    render(<GuardedApp at="/admin" />);
    expect(screen.queryByText('ADMIN PORTAL')).not.toBeInTheDocument();
    expect(screen.getByText('STUDENT PORTAL')).toBeInTheDocument();
  });
  it('keeps DRRMO staff and admins out of the student portal', () => {
    mockAuth({ user: makeUser({ role: 'drrmo', verificationStatus: 'verified' }) });
    render(<GuardedApp at="/student" />);
    expect(screen.queryByText('STUDENT PORTAL')).not.toBeInTheDocument();
    expect(screen.getByText('ADMIN PORTAL')).toBeInTheDocument();
  });
  it('routes the home page and the login page by role for signed-in users', () => {
    mockAuth({ user: makeUser({ role: 'admin' }) });
    const { unmount } = render(<GuardedApp at="/" />);
    expect(screen.getByText('ADMIN PORTAL')).toBeInTheDocument();
    unmount();
    mockAuth();
    render(<GuardedApp at="/login" />);
    expect(screen.getByText('STUDENT PORTAL')).toBeInTheDocument();
  });
});

describe('Student dashboard layout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth();
    vi.mocked(reportApi.dashboard).mockResolvedValue({
      counts: { total: 0, submitted: 0, under_review: 0, verified: 0, in_progress: 0, resolved: 0, closed: 0 },
      recentReports: [],
      campusHazards: { activeTotal: 0, bySeverity: { low: 0, moderate: 0, high: 0, critical: 0 } },
    });
  });

  it('keeps recent reports and campus summary in shrinkable, mobile-first columns', async () => {
    renderWithProviders(<StudentDashboardPage />);
    const recentReports = await screen.findByRole('heading', { name: 'Recent reports' });
    const panelGrid = recentReports.closest('section')?.parentElement;

    expect(panelGrid).toHaveClass('grid-cols-1');
    expect(panelGrid).toHaveClass('lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]');
    expect(recentReports.closest('section')).toHaveClass('min-w-0');
    expect(screen.getByRole('heading', { name: 'Campus hazard summary' })).toHaveClass('min-w-0');
  });
});

describe('Submit hazard form', () => {
  beforeEach(() => { vi.clearAllMocks(); mockAuth(); mockLookupConfig.aiAnalysisEnabled = true; });
  const fillValid = async (u: ReturnType<typeof userEvent.setup>) => {
    await u.type(screen.getByLabelText(/hazard title/i), '  Exposed wiring near door  ');
    await u.selectOptions(screen.getByLabelText(/hazard category/i), 'c1');
    await u.type(screen.getByLabelText(/^description/i), 'Wires are exposed beside the door frame.');
    await u.selectOptions(screen.getByLabelText(/^building/i), 'b1');
    await u.selectOptions(screen.getByLabelText(/^floor/i), 'f1');
    await u.selectOptions(screen.getByLabelText(/^room/i), 'r1');
  };

  it('shows every missing-field error and requires a photo, without calling the API', async () => {
    const u = userEvent.setup();
    renderWithProviders(<SubmitHazardPage />);
    await u.click(screen.getByRole('button', { name: /submit report/i }));
    expect(await screen.findByText(/title must be at least 5 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/choose a hazard category/i)).toBeInTheDocument();
    expect(screen.getByText(/describe the hazard in at least 10 characters/i)).toBeInTheDocument();
    expect(screen.getByText('Choose a building')).toBeInTheDocument(); // the field error (exact), not the dropdown placeholder
    expect(screen.getByText(/add at least one photo/i)).toBeInTheDocument();
    expect(reportApi.submit).not.toHaveBeenCalled();
  });

  it('offers direct camera capture beside photo upload', () => {
    renderWithProviders(<SubmitHazardPage />);
    expect(screen.getByRole('button', { name: 'Upload a photo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Take a photo' })).toBeInTheDocument();
    expect(screen.getByLabelText('Take a photo')).toHaveAttribute('capture', 'environment');
  });

  it('keeps reporting available while disabling AI when the server has no Gemini key', () => {
    mockLookupConfig.aiAnalysisEnabled = false;
    renderWithProviders(<SubmitHazardPage />);
    expect(screen.getByRole('button', { name: 'Analyze the Hazard with AI' })).toBeDisabled();
    expect(screen.queryByText(/AI analysis is not configured on this server/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /submit report/i })).toBeEnabled();
  });

  it('puts photo selection and optional AI before the fields, then fills editable suggestions without submitting', async () => {
    const u = userEvent.setup();
    const photo = png('wiring.png');
    vi.mocked(reportApi.analyzePhoto).mockResolvedValue({
      title: 'Exposed wiring by doorway',
      categoryId: 'c1',
      description: 'Exposed electrical wires are visible beside the doorway.',
    });
    renderWithProviders(<SubmitHazardPage />);
    const photoLabel = screen.getByText('Photo evidence');
    const aiButton = screen.getByRole('button', { name: 'Analyze the Hazard with AI' });
    const title = screen.getByLabelText(/hazard title/i);
    expect(aiButton).toBeDisabled();
    expect(photoLabel.compareDocumentPosition(aiButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(aiButton.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await u.upload(screen.getByLabelText(/photo evidence/i), photo);
    expect(aiButton).toBeEnabled();
    await u.click(aiButton);
    await waitFor(() => expect(title).toHaveValue('Exposed wiring by doorway'));
    expect(screen.getByLabelText(/hazard category/i)).toHaveValue('c1');
    expect(screen.getByLabelText(/^description/i)).toHaveValue('Exposed electrical wires are visible beside the doorway.');
    expect(screen.getByLabelText(/^building/i)).toHaveValue('');
    expect(reportApi.analyzePhoto).toHaveBeenCalledWith(photo);
    expect(reportApi.submit).not.toHaveBeenCalled();
    expect(aiButton).toHaveAttribute('title', 'AI scans the first uploaded photo to suggest hazard details.');
    expect(screen.queryByText(/Google may use free-tier submissions/i)).not.toBeInTheDocument();
  });

  it('requires a photo even when every other field is valid', async () => {
    const u = userEvent.setup();
    renderWithProviders(<SubmitHazardPage />);
    await fillValid(u);
    await u.click(screen.getByRole('button', { name: /submit report/i }));
    expect(await screen.findByText(/add at least one photo/i)).toBeInTheDocument();
    expect(reportApi.submit).not.toHaveBeenCalled();
  });

  it('submits the report and shows the reference number', async () => {
    const u = userEvent.setup();
    vi.mocked(reportApi.submit).mockResolvedValue({ id: 'r-new', referenceNumber: 'HZ-2026-000042', submittedAt: new Date().toISOString(), status: 'submitted' });
    renderWithProviders(<SubmitHazardPage />);
    await fillValid(u);
    const photo = png('wiring.png');
    await u.upload(screen.getByLabelText(/photo evidence/i), photo);
    await u.click(screen.getByRole('button', { name: /submit report/i }));
    expect(await screen.findByTestId('reference-number')).toHaveTextContent('HZ-2026-000042');
    expect(reportApi.submit).toHaveBeenCalledTimes(1);
    const [payload] = vi.mocked(reportApi.submit).mock.calls[0];
    expect(payload).toMatchObject({ title: 'Exposed wiring near door', categoryId: 'c1', buildingId: 'b1', floorId: 'f1', roomId: 'r1', photos: [photo] });
    expect(screen.getByRole('link', { name: /track this report/i })).toHaveAttribute('href', '/student/reports/r-new');
  });

  it('keeps the form and shows the server message when submission fails', async () => {
    const u = userEvent.setup();
    vi.mocked(reportApi.submit).mockRejectedValue(new ApiClientError(422, 'UNPROCESSABLE', 'Invalid location combination'));
    renderWithProviders(<SubmitHazardPage />);
    await fillValid(u);
    await u.upload(screen.getByLabelText(/photo evidence/i), png());
    await u.click(screen.getByRole('button', { name: /submit report/i }));
    expect(await screen.findByText(/your report was not submitted/i)).toBeInTheDocument();
    expect(screen.getAllByText(/invalid location combination/i).length).toBeGreaterThan(0);
    expect(screen.getByLabelText(/hazard title/i)).toHaveValue('  Exposed wiring near door  ');
  });

  it('never asks the student for a submission date or time (captured automatically)', () => {
    renderWithProviders(<SubmitHazardPage />);
    expect(screen.queryByLabelText(/date|time/i)).not.toBeInTheDocument();
    expect(screen.getByText(/recorded automatically when you submit/i)).toBeInTheDocument();
  });
});

describe('Student ID setup', () => {
  beforeEach(() => vi.clearAllMocks());

  it('validates the Student ID format before calling the server', async () => {
    const u = userEvent.setup();
    mockAuth({ user: makeUser({ studentId: null, verificationStatus: 'pending' }) });
    renderWithProviders(<SetupPage />);
    await u.type(screen.getByLabelText(/student id number/i), 'ab');
    await u.click(screen.getByRole('button', { name: /submit student id/i }));
    expect(await screen.findByText(/too short/i)).toBeInTheDocument();
    await u.clear(screen.getByLabelText(/student id number/i));
    await u.type(screen.getByLabelText(/student id number/i), '12 34!');
    await u.click(screen.getByRole('button', { name: /submit student id/i }));
    expect(await screen.findByText(/only letters, numbers, and hyphens/i)).toBeInTheDocument();
    expect(authApi.submitStudentId).not.toHaveBeenCalled();
  });

  it('submits a valid Student ID and updates the signed-in user', async () => {
    const u = userEvent.setup();
    const setUser = vi.fn();
    mockAuth({ user: makeUser({ studentId: null, verificationStatus: 'pending' }), setUser });
    const updated = makeUser({ studentId: '2023-0001', verificationStatus: 'pending' });
    vi.mocked(authApi.submitStudentId).mockResolvedValue({ user: updated, autoVerified: false });
    renderWithProviders(<SetupPage />);
    await u.type(screen.getByLabelText(/student id number/i), '2023-0001');
    await u.click(screen.getByRole('button', { name: /submit student id/i }));
    await waitFor(() => expect(authApi.submitStudentId).toHaveBeenCalledWith('2023-0001'));
    expect(setUser).toHaveBeenCalledWith(updated);
  });

  it('shows the duplicate-ID error from the server', async () => {
    const u = userEvent.setup();
    mockAuth({ user: makeUser({ studentId: null, verificationStatus: 'pending' }) });
    vi.mocked(authApi.submitStudentId).mockRejectedValue(new ApiClientError(409, 'CONFLICT', 'This Student ID is already registered to another account.'));
    renderWithProviders(<SetupPage />);
    await u.type(screen.getByLabelText(/student id number/i), '2023-0001');
    await u.click(screen.getByRole('button', { name: /submit student id/i }));
    expect(await screen.findByText(/already registered to another account/i)).toBeInTheDocument();
  });

  it('shows a waiting state once the ID is submitted, and lets the student fix it', async () => {
    const u = userEvent.setup();
    mockAuth({ user: makeUser({ studentId: '2023-0001', verificationStatus: 'pending' }) });
    renderWithProviders(<SetupPage />);
    expect(screen.getByText(/waiting for verification/i)).toBeInTheDocument();
    expect(screen.getByText('2023-0001')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: /fix my student id/i }));
    expect(screen.getByLabelText(/student id number/i)).toHaveValue('2023-0001');
  });

  it('explains a rejection and offers the form again', () => {
    mockAuth({ user: makeUser({ studentId: '2023-0001', verificationStatus: 'rejected', verificationNote: 'ID does not match our records' }) });
    renderWithProviders(<SetupPage />);
    expect(screen.getByText(/could not verify your student id/i)).toBeInTheDocument();
    expect(screen.getByText(/does not match our records/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /submit student id/i })).toBeInTheDocument();
  });

  it('redirects verified students to their portal', () => {
    mockAuth();
    render(<ToastProvider><MemoryRouter initialEntries={['/setup']}><Routes><Route path="/setup" element={<SetupPage />} /><Route path="/student" element={<div>STUDENT PORTAL</div>} /></Routes></MemoryRouter></ToastProvider>);
    expect(screen.getByText('STUDENT PORTAL')).toBeInTheDocument();
  });
});

describe('Login page', () => {
  it('explains clearly when Google sign-in is not configured', () => {
    mockAuth({ status: 'anonymous', user: null });
    renderWithProviders(<LoginPage />);
    expect(screen.getByRole('heading', { name: /campus hazard reporting, monitoring, and management system/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /install app/i })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/VITE_GOOGLE_CLIENT_ID/);
    expect(screen.getAllByAltText(/carlos hilado memorial state university seal/i).length).toBeGreaterThan(0); // desktop and mobile copies
  });
});
