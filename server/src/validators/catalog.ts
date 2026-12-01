import { z } from 'zod';
import { objectId } from '../utils/http';
import { cleanText } from '../utils/sanitize';

const name = (max = 150) => z.string().transform(cleanText).pipe(z.string().min(2, 'Name is too short').max(max));
const desc = z.string().transform(cleanText).pipe(z.string().max(500));

export const buildingCreate = z.object({ name: name(), code: z.string().trim().max(20).optional(), description: desc.optional(), isActive: z.boolean().optional() });
export const buildingUpdate = buildingCreate.partial();
export const floorCreate = z.object({ buildingId: objectId, name: name(100), level: z.number().int().min(-5).max(100).optional() });
export const floorUpdate = z.object({ name: name(100).optional(), level: z.number().int().min(-5).max(100).optional(), isActive: z.boolean().optional() });
export const roomCreate = z.object({ floorId: objectId, name: name(100) });
export const roomUpdate = z.object({ name: name(100).optional(), isActive: z.boolean().optional() });
export const categoryCreate = z.object({ name: name(100), description: desc.optional(), isActive: z.boolean().optional() });
export const categoryUpdate = categoryCreate.partial();
export const unitCreate = z.object({ name: name(), description: desc.optional(), contactEmail: z.string().trim().email().optional(), isActive: z.boolean().optional() });
export const unitUpdate = unitCreate.partial();
