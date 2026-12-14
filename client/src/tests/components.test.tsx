import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { LocationSelect, LocationValue } from '../components/LocationSelect';
import { ImageUploader } from '../components/ImageUploader';
import { SeverityBadge, StatusBadge } from '../components/Badges';
import { OwnerReportCard } from '../components/ReportList';
import { Pagination } from '../components/Pagination';
import { RemarksDialog } from '../pages/admin/ReportActions';
import { QueryBoundary } from '../components/Feedback';
import { Timeline } from '../components/Timeline';
import { AnalyticsCharts } from '../components/AnalyticsView';
import type { AnalyticsOverview, OwnerReport } from '../types/api';
import { png } from './helpers';

vi.mock('../hooks/useLookups', () => ({
  useBuildings: () => ({ data: [{ id: 'b1', name: 'Building One' }, { id: 'b2', name: 'Building Two' }], isLoading: false, isError: false }),
  useFloors: (b: string) => ({ data: b === 'b1' ? [{ id: 'f1', name: 'Ground' }, { id: 'f2', name: '2nd Floor' }] : b === 'b2' ? [] : undefined, isLoading: false, isError: false }),
  useRooms: (f: string) => ({ data: f === 'f1' ? [{ id: 'r1', name: 'Room 101' }] : f ? [] : undefined, isLoading: false, isError: false }),
}));

function Harness({ onChange }: { onChange?: (v: LocationValue) => void }) {
  const [v, setV] = useState<LocationValue>({ buildingId: '', floorId: '', roomId: '' });
  return <LocationSelect value={v} onChange={(n) => { setV(n); onChange?.(n); }} />;
}

describe('LocationSelect (dependent dropdowns)', () => {
  it('disables floor and room until their parent is chosen', () => {
    render(<Harness />);
    expect(screen.getByLabelText(/^floor/i)).toBeDisabled();
    expect(screen.getByLabelText(/^room/i)).toBeDisabled();
    expect(screen.getByLabelText(/^floor/i)).toHaveDisplayValue('Choose a building first');
  });
  it('loads floors for the building and rooms for the floor', async () => {
    const u = userEvent.setup();
    render(<Harness />);
    await u.selectOptions(screen.getByLabelText(/^building/i), 'b1');
    const floor = screen.getByLabelText(/^floor/i);
    expect(floor).toBeEnabled();
    expect(within(floor).getAllByRole('option').map((o) => o.textContent)).toEqual(['Select floor', 'Ground', '2nd Floor']);
    await u.selectOptions(floor, 'f1');
    expect(within(screen.getByLabelText(/^room/i)).getByRole('option', { name: 'Room 101' })).toBeInTheDocument();
  });
  it('resets floor and room when the building changes, and room when the floor changes', async () => {
    const u = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await u.selectOptions(screen.getByLabelText(/^building/i), 'b1');
    await u.selectOptions(screen.getByLabelText(/^floor/i), 'f1');
    await u.selectOptions(screen.getByLabelText(/^room/i), 'r1');
    expect(onChange).toHaveBeenLastCalledWith({ buildingId: 'b1', floorId: 'f1', roomId: 'r1' });
    await u.selectOptions(screen.getByLabelText(/^floor/i), 'f2');
    expect(onChange).toHaveBeenLastCalledWith({ buildingId: 'b1', floorId: 'f2', roomId: '' });
    await u.selectOptions(screen.getByLabelText(/^building/i), 'b2');
    expect(onChange).toHaveBeenLastCalledWith({ buildingId: 'b2', floorId: '', roomId: '' });
    expect(screen.getByLabelText(/^floor/i)).toHaveDisplayValue('Select floor');
  });
  it('explains when a building has no floors', async () => {
    const u = userEvent.setup();
    render(<Harness />);
    await u.selectOptions(screen.getByLabelText(/^building/i), 'b2');
    expect(screen.getByText(/no floors available/i)).toBeInTheDocument();
  });
});

describe('ImageUploader', () => {
  const rules = { maxFiles: 2, maxSizeMb: 1, allowedTypes: ['image/png', 'image/jpeg'] };
  function Up() { const [f, setF] = useState<File[]>([]); return <ImageUploader files={f} onChange={setF} rules={rules} />; }

  it('adds photos with previews and lets the user remove one before submitting', async () => {
    const u = userEvent.setup();
    render(<Up />);
    await u.upload(screen.getByLabelText(/photo evidence/i), [png('one.png'), png('two.png', 2048)]);
    expect(screen.getAllByRole('img')).toHaveLength(2);
    expect(screen.getByText(/2\/2 added/)).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: /remove one\.png/i }));
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(screen.queryByText('one.png', { exact: false })).not.toBeInTheDocument();
  });
  it('shows a clear error for unsupported files', async () => {
    const u = userEvent.setup({ applyAccept: false });
    render(<Up />);
    await u.upload(screen.getByLabelText(/photo evidence/i), new File(['x'], 'notes.pdf', { type: 'application/pdf' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/notes\.pdf.*not a supported image/i);
    expect(screen.queryAllByRole('img')).toHaveLength(0);
  });
});

describe('badges', () => {
  it('always pairs severity color with a text label', () => {
    render(<><SeverityBadge severity="critical" /><SeverityBadge severity={null} /></>);
    expect(screen.getByText('Critical')).toBeInTheDocument();
    expect(screen.getByText('Unrated')).toBeInTheDocument();
  });
  it('shows a rejected report as Rejected rather than Closed', () => {
    render(<><StatusBadge status="closed" outcome="rejected" /><StatusBadge status="closed" outcome="none" /></>);
    expect(screen.getByText('Rejected')).toBeInTheDocument();
    expect(screen.getByText('Closed')).toBeInTheDocument();
  });
});

describe('building analytics labels', () => {
  it('uses building short codes instead of full names in the chart summary', () => {
    const data: AnalyticsOverview = {
      summary: { total: 0, submitted: 0, underReview: 0, verified: 0, inProgress: 0, resolved: 0, closed: 0, critical: 0, high: 0, activePublishedHazards: 0 },
      bySeverity: [],
      byCategory: [],
      byBuilding: [
        { buildingId: 'b1', code: 'LSAB', name: 'Library, Science, and Art Building', count: 0 },
        { buildingId: 'b2', code: null, name: 'Long Building Name Without a Short Code', count: 0 },
      ],
      byStatus: [],
      monthly: [],
      resolution: { resolvedCount: 0, averageHours: null, medianHours: null, fastestHours: null, slowestHours: null, buckets: [], bySeverity: [] },
    };

    render(<AnalyticsCharts data={data} />);
    const chart = screen.getByRole('region', { name: 'Reports by building' });
    expect(within(chart).getByText('LSAB: 0, No code: 0')).toBeInTheDocument();
    expect(within(chart).queryByText(/Library, Science|Long Building Name/)).not.toBeInTheDocument();
  });
});

describe('recent report locations', () => {
  it('wraps a full building, floor, and room location instead of truncating it', () => {
    const report: OwnerReport = {
      id: 'report-1',
      referenceNumber: 'HZ-2026-000001',
      title: 'Loose ceiling panel',
      description: 'A ceiling panel is loose.',
      category: { id: 'category-1', name: 'Structural' },
      building: { id: 'building-1', name: 'Science and Engineering Building With a Long Name' },
      floor: { id: 'floor-1', name: 'Third floor north wing' },
      room: { id: 'room-1', name: 'Room 305' },
      severity: 'moderate',
      status: 'submitted',
      createdAt: '2026-12-14T00:00:00.000Z',
      updatedAt: '2026-12-14T00:00:00.000Z',
      submittedAt: '2026-12-14T00:00:00.000Z',
      photos: [],
      photosPurged: false,
      reviewOutcome: 'none',
      reviewReason: null,
      publicationStatus: 'unpublished',
      verifiedAt: null,
      resolvedAt: null,
      closedAt: null,
      responsibleUnit: null,
    };

    render(<MemoryRouter><OwnerReportCard report={report} /></MemoryRouter>);
    const location = screen.getByText('Science and Engineering Building With a Long Name › Third floor north wing › Room 305');
    expect(location).toHaveClass('min-w-0', 'break-words');
    expect(location).not.toHaveClass('truncate');
  });
});

describe('Pagination', () => {
  it('moves between pages and disables the ends', async () => {
    const u = userEvent.setup();
    const onPage = vi.fn();
    render(<Pagination meta={{ page: 1, limit: 10, total: 25, totalPages: 3 }} onPage={onPage} />);
    expect(screen.getByText('Showing 1–10 of 25')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled();
    await u.click(screen.getByRole('button', { name: /next/i }));
    expect(onPage).toHaveBeenCalledWith(2);
  });
  it('renders nothing for a single page of results except the count', () => {
    render(<Pagination meta={{ page: 1, limit: 10, total: 3, totalPages: 1 }} onPage={() => undefined} />);
    expect(screen.getByText('3 results')).toBeInTheDocument();
  });
});

describe('RemarksDialog (documented reasons for sensitive actions)', () => {
  it('blocks submission without the required reason and shows an error', async () => {
    const u = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<RemarksDialog open onClose={() => undefined} title="Reject this report?" label="Reason for rejection" required minLength={5} confirmLabel="Reject report" onSubmit={onSubmit} />);
    await u.click(screen.getByRole('button', { name: 'Reject report' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(await screen.findByText(/reason for rejection is required/i)).toBeInTheDocument();
  });
  it('submits the trimmed reason and shows server errors inside the dialog', async () => {
    const u = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue(new Error('Only submitted or under-review reports can be rejected'));
    render(<RemarksDialog open onClose={() => undefined} title="Reject" label="Reason for rejection" required minLength={5} confirmLabel="Reject report" onSubmit={onSubmit} />);
    await u.type(screen.getByLabelText(/reason for rejection/i), '  Duplicate report  ');
    await u.click(screen.getByRole('button', { name: 'Reject report' }));
    expect(onSubmit).toHaveBeenCalledWith('Duplicate report');
    expect(await screen.findByRole('alert')).toHaveTextContent(/only submitted or under-review/i);
  });
  it('allows an optional remark to be empty', async () => {
    const u = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<RemarksDialog open onClose={() => undefined} title="Verify" label="Remarks (optional)" confirmLabel="Verify" onSubmit={onSubmit} />);
    await u.click(screen.getByRole('button', { name: 'Verify' }));
    expect(onSubmit).toHaveBeenCalledWith('');
  });
  it('closes on Escape', async () => {
    const u = userEvent.setup();
    const onClose = vi.fn();
    render(<RemarksDialog open onClose={onClose} title="Verify" label="Remarks" confirmLabel="Verify" onSubmit={vi.fn()} />);
    await u.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });
});

describe('QueryBoundary (loading, error, empty, content)', () => {
  const base = { isLoading: false, isError: false, error: null };
  it('renders each of the four states', async () => {
    const { rerender } = render(<QueryBoundary {...base} isLoading>content</QueryBoundary>);
    expect(screen.getByRole('status')).toHaveTextContent(/loading/i);
    const retry = vi.fn();
    rerender(<QueryBoundary {...base} isError error={new Error('Boom')} refetch={retry}>content</QueryBoundary>);
    expect(screen.getByRole('alert')).toHaveTextContent('Boom');
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(retry).toHaveBeenCalled();
    rerender(<QueryBoundary {...base} isEmpty empty={<p>Nothing here</p>}>content</QueryBoundary>);
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
    rerender(<QueryBoundary {...base}>content</QueryBoundary>);
    expect(screen.getByText('content')).toBeInTheDocument();
  });
});

describe('Modal focus handling', () => {
  it('keeps focus in the field while typing even though the parent re-renders with a new onClose each time', async () => {
    const u = userEvent.setup();
    function Parent() {
      const [t, setT] = useState('');
      return <RemarksDialog open onClose={() => setT('')} title="Request more information" label="What do you need to know?" confirmLabel="Send" onSubmit={vi.fn()} notice={<span>{t}</span>} />;
    }
    render(<Parent />);
    const box = screen.getByLabelText(/what do you need to know/i);
    expect(box).toHaveFocus(); // first field gets focus on open
    await u.type(box, 'Please add a closer photo');
    expect(box).toHaveValue('Please add a closer photo');
    expect(box).toHaveFocus();
  });
});

describe('Timeline remarks', () => {
  it('shows staff remarks but hides ones that merely repeat the event title', () => {
    render(<Timeline items={[
      { type: 'status', at: '2026-11-29T00:00:00Z', event: 'submitted', status: 'submitted', remarks: 'Report submitted', by: { name: 'You' } },
      { type: 'status', at: '2026-11-29T01:00:00Z', event: 'info_requested', status: 'under_review', remarks: 'Please add a closer photo', by: { name: 'DRRMO' } },
    ]} />);
    expect(screen.getAllByText('Report submitted')).toHaveLength(1);
    expect(screen.getByText('Please add a closer photo')).toBeInTheDocument();
  });
});

describe('PhotoGallery', () => {
  it('explains when photos were removed by the retention policy instead of saying none were attached', async () => {
    const { PhotoGallery } = await import('../components/PhotoGallery');
    const { rerender } = render(<PhotoGallery photos={[]} purged />);
    expect(screen.getByText(/deleted after the retention period/i)).toBeInTheDocument();
    rerender(<PhotoGallery photos={[]} />);
    expect(screen.getByText('No photos attached.')).toBeInTheDocument();
  });
});
