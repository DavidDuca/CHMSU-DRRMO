import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CatalogItem, CatalogList } from './CatalogList';
import { Alert } from '../../../components/Feedback';
import { lookupApi } from '../../../services/endpoints';

/** Buildings -> floors -> rooms. Everything the student dropdowns show comes from here. */
export default function LocationsManager() {
  const [buildingId, setBuildingId] = useState('');
  const [floorId, setFloorId] = useState('');
  const buildings = useQuery({ queryKey: ['lookup', 'buildings', true], queryFn: () => lookupApi.buildings(true) });
  const floors = useQuery({ queryKey: ['lookup', 'floors', buildingId, true], queryFn: () => lookupApi.floors(buildingId, true), enabled: !!buildingId });
  const rooms = useQuery({ queryKey: ['lookup', 'rooms', floorId, true], queryFn: () => lookupApi.rooms(floorId, true), enabled: !!floorId });

  return (
    <div className="space-y-4">
      <Alert kind="info">Students pick a Building, then a Floor, then a Room. Deactivate a location to hide it from new reports without losing old ones. The two seeded buildings use placeholder names: rename them to the real CHMSU buildings.</Alert>
      <div className="grid gap-4 lg:grid-cols-3">
        <CatalogList kind="buildings" noun="Building" title="Buildings" items={buildings.data as CatalogItem[] | undefined} isLoading={buildings.isLoading} isError={buildings.isError} error={buildings.error} refetch={() => void buildings.refetch()}
          fields={[{ key: 'name', label: 'Building name', required: true, max: 150 }, { key: 'code', label: 'Short code, e.g. LSAB (shown in the report form dropdown)', max: 20 }, { key: 'description', label: 'Description (optional)', max: 500 }]}
          selectedId={buildingId} onSelect={(id) => { setBuildingId(id); setFloorId(''); }} onRemoved={(id) => { if (id === buildingId) { setBuildingId(''); setFloorId(''); } }} subtitle={(i) => (i.code as string | null) ?? undefined} />
        <CatalogList kind="floors" noun="Floor" title="Floors" items={floors.data as CatalogItem[] | undefined} isLoading={floors.isLoading} isError={floors.isError} error={floors.error} refetch={() => void floors.refetch()}
          fields={[{ key: 'name', label: 'Floor name', required: true, max: 100 }, { key: 'level', label: 'Level number (0 = ground, optional)', type: 'number' }]}
          createExtra={{ buildingId }} canAdd={!!buildingId} addHint={buildingId ? undefined : 'Select a building first.'} selectedId={floorId} onSelect={setFloorId} onRemoved={(id) => { if (id === floorId) setFloorId(''); }} />
        <CatalogList kind="rooms" noun="Room" title="Rooms" items={rooms.data as CatalogItem[] | undefined} isLoading={rooms.isLoading} isError={rooms.isError} error={rooms.error} refetch={() => void rooms.refetch()}
          fields={[{ key: 'name', label: 'Room name', required: true, max: 100 }]} createExtra={{ floorId }} canAdd={!!floorId} addHint={floorId ? undefined : 'Select a floor first.'} />
      </div>
    </div>
  );
}
