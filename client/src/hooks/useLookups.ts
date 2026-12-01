import { useQuery } from '@tanstack/react-query';
import { lookupApi } from '../services/endpoints';

const STALE = 5 * 60 * 1000;
export const useCategories = (all = false) => useQuery({ queryKey: ['lookup', 'categories', all], queryFn: () => lookupApi.categories(all), staleTime: STALE });
export const useBuildings = (all = false) => useQuery({ queryKey: ['lookup', 'buildings', all], queryFn: () => lookupApi.buildings(all), staleTime: STALE });
export const useFloors = (buildingId: string, all = false) => useQuery({ queryKey: ['lookup', 'floors', buildingId, all], queryFn: () => lookupApi.floors(buildingId, all), enabled: !!buildingId, staleTime: STALE });
export const useRooms = (floorId: string, all = false) => useQuery({ queryKey: ['lookup', 'rooms', floorId, all], queryFn: () => lookupApi.rooms(floorId, all), enabled: !!floorId, staleTime: STALE });
export const useUnits = (all = false) => useQuery({ queryKey: ['lookup', 'units', all], queryFn: () => lookupApi.units(all), staleTime: STALE });
export const useUploadConfig = () => useQuery({ queryKey: ['lookup', 'config'], queryFn: lookupApi.config, staleTime: STALE });
