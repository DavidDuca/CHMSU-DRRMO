import { useBuildings, useFloors, useRooms } from '../hooks/useLookups';
import { SelectInput } from './Form';
import { cn } from '../utils/cn';

export interface LocationValue { buildingId: string; floorId: string; roomId: string }
interface Props {
  value: LocationValue;
  onChange: (next: LocationValue) => void;
  errors?: Partial<Record<keyof LocationValue, string>>;
  required?: boolean;
  /** Filter mode: shows "All ..." options instead of "Select ..." prompts. */
  filterMode?: boolean;
  disabled?: boolean;
  className?: string;
}

/**
 * Building -> Floor -> Room dependent dropdowns.
 * Choosing a building loads its floors and resets floor+room; choosing a floor loads its rooms and resets the room.
 * All data comes from the server (managed centrally by administrators), never hardcoded.
 */
export function LocationSelect({ value, onChange, errors, required, filterMode, disabled, className }: Props) {
  const buildings = useBuildings();
  const floors = useFloors(value.buildingId);
  const rooms = useRooms(value.floorId);
  const word = filterMode ? 'All' : 'Select';
  const selectedBuilding = (buildings.data ?? []).find((b) => b.id === value.buildingId);

  const placeholder = (loading: boolean, parentChosen: boolean, noun: string, parent: string) =>
    loading ? `Loading ${noun}s…` : !parentChosen ? `Choose a ${parent} first` : `${word} ${noun}`;

  return (
    <div className={cn('grid gap-4 sm:grid-cols-3', className)}>
      <SelectInput label="Building" required={required} disabled={disabled || buildings.isLoading} value={value.buildingId} error={errors?.buildingId ?? (buildings.isError ? 'Could not load buildings' : undefined)}
        // The short code (e.g. "LSAB") is what the dropdown shows; the full name appears underneath once a building is chosen
        hint={selectedBuilding?.code ? selectedBuilding.name : undefined}
        placeholder={buildings.isLoading ? 'Loading buildings…' : `${word} building`} options={(buildings.data ?? []).map((b) => ({ value: b.id, label: b.code || b.name }))}
        onChange={(e) => onChange({ buildingId: e.target.value, floorId: '', roomId: '' })} />
      <SelectInput label="Floor" required={required} disabled={disabled || !value.buildingId || floors.isLoading} value={value.floorId} error={errors?.floorId ?? (floors.isError ? 'Could not load floors' : undefined)}
        hint={value.buildingId && floors.data?.length === 0 ? 'No floors available for this building' : undefined}
        placeholder={placeholder(floors.isLoading && !!value.buildingId, !!value.buildingId, 'floor', 'building')} options={(floors.data ?? []).map((f) => ({ value: f.id, label: f.name }))}
        onChange={(e) => onChange({ ...value, floorId: e.target.value, roomId: '' })} />
      <SelectInput label="Room" required={required} disabled={disabled || !value.floorId || rooms.isLoading} value={value.roomId} error={errors?.roomId ?? (rooms.isError ? 'Could not load rooms' : undefined)}
        hint={value.floorId && rooms.data?.length === 0 ? 'No rooms available on this floor' : undefined}
        placeholder={placeholder(rooms.isLoading && !!value.floorId, !!value.floorId, 'room', 'floor')} options={(rooms.data ?? []).map((r) => ({ value: r.id, label: r.name }))}
        onChange={(e) => onChange({ ...value, roomId: e.target.value })} />
    </div>
  );
}
