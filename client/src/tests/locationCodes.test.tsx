import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LocationSelect, LocationValue } from '../components/LocationSelect';

vi.mock('../hooks/useLookups', () => ({
  useBuildings: () => ({
    data: [
      { id: 'b1', name: 'Library, Science, and Art Building', code: 'LSAB' },
      { id: 'b2', name: 'Administration Building', code: null },
    ],
    isLoading: false, isError: false,
  }),
  useFloors: () => ({ data: undefined, isLoading: false, isError: false }),
  useRooms: () => ({ data: undefined, isLoading: false, isError: false }),
}));

function Harness() {
  const [v, setV] = useState<LocationValue>({ buildingId: '', floorId: '', roomId: '' });
  return <LocationSelect value={v} onChange={setV} />;
}

describe('building short codes in the report form', () => {
  it('shows the short code in the dropdown, not the complete building name', () => {
    render(<Harness />);
    const options = within(screen.getByLabelText(/^building/i)).getAllByRole('option').map((o) => o.textContent);
    expect(options).toContain('LSAB');
    expect(options).not.toContain('Library, Science, and Art Building');
  });
  it('falls back to the full name when a building has no short code', () => {
    render(<Harness />);
    expect(within(screen.getByLabelText(/^building/i)).getByRole('option', { name: 'Administration Building' })).toBeInTheDocument();
  });
  it('still tells the student which building the code means once it is chosen', async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText(/^building/i), 'b1');
    expect(screen.getByText('Library, Science, and Art Building')).toBeInTheDocument();
  });
});
