import { Request, Response } from 'express';
import { Building, Floor, Room } from '../models/Location';
import { HazardCategory } from '../models/HazardCategory';
import { ResponsibleUnit } from '../models/ResponsibleUnit';
import { HazardReport } from '../models/HazardReport';
import { ResponseAction } from '../models/History';
import { ApiError } from '../utils/ApiError';
import { ok, parse, requireObjectId } from '../utils/http';
import { hasPermission } from '../services/auth/permissions';
import { logAudit } from '../services/audit';
import * as v from '../validators/catalog';

const wantsAll = (req: Request) => req.query.all === 'true' && hasPermission(req.user!, 'location:manage');
const activeOnly = (req: Request) => (wantsAll(req) ? {} : { isActive: true });

/* ---------- Lookups (dependent dropdowns) ---------- */
export async function listCategories(req: Request, res: Response) {
  const all = req.query.all === 'true' && hasPermission(req.user!, 'config:manage');
  const items = await HazardCategory.find(all ? {} : { isActive: true }).sort({ name: 1 });
  return ok(res, items.map((c) => ({ id: String(c._id), name: c.name, description: c.description ?? null, isActive: c.isActive })));
}

export async function listBuildings(req: Request, res: Response) {
  const items = await Building.find(activeOnly(req)).sort({ name: 1 });
  return ok(res, items.map((b) => ({ id: String(b._id), name: b.name, code: b.code ?? null, description: b.description ?? null, isActive: b.isActive })));
}

export async function listFloors(req: Request, res: Response) {
  const buildingId = requireObjectId(req.params.buildingId, 'building id');
  const building = await Building.findById(buildingId);
  if (!building) throw ApiError.notFound('Building not found');
  if (!building.isActive && !wantsAll(req)) return ok(res, []);
  const items = await Floor.find({ buildingId, ...activeOnly(req) }).sort({ level: 1, name: 1 });
  return ok(res, items.map((f) => ({ id: String(f._id), buildingId: String(f.buildingId), name: f.name, level: f.level, isActive: f.isActive })));
}

export async function listRooms(req: Request, res: Response) {
  const floorId = requireObjectId(req.params.floorId, 'floor id');
  const floor = await Floor.findById(floorId);
  if (!floor) throw ApiError.notFound('Floor not found');
  if (!floor.isActive && !wantsAll(req)) return ok(res, []);
  const items = await Room.find({ floorId, ...activeOnly(req) }).sort({ name: 1 });
  return ok(res, items.map((r) => ({ id: String(r._id), buildingId: String(r.buildingId), floorId: String(r.floorId), name: r.name, isActive: r.isActive })));
}

export async function listUnits(req: Request, res: Response) {
  const all = req.query.all === 'true' && hasPermission(req.user!, 'config:manage');
  const items = await ResponsibleUnit.find(all ? {} : { isActive: true }).sort({ name: 1 });
  return ok(res, items.map((u) => ({ id: String(u._id), name: u.name, description: u.description ?? null, contactEmail: u.contactEmail ?? null, isActive: u.isActive })));
}

/* ---------- Admin CRUD ---------- */
const audit = (req: Request, action: string, type: string, id: unknown, summary: string) =>
  logAudit(req, { action, entityType: type, entityId: String(id), summary });

export async function createBuilding(req: Request, res: Response) {
  const doc = await Building.create(parse(v.buildingCreate, req.body));
  await audit(req, 'building.created', 'Building', doc._id, `Building "${doc.name}" created`);
  return ok(res, doc, undefined, 201);
}
export async function updateBuilding(req: Request, res: Response) {
  const doc = await Building.findByIdAndUpdate(requireObjectId(req.params.id), { $set: parse(v.buildingUpdate, req.body) }, { new: true, runValidators: true });
  if (!doc) throw ApiError.notFound('Building not found');
  await audit(req, 'building.updated', 'Building', doc._id, `Building "${doc.name}" updated`);
  return ok(res, doc);
}
export async function deleteBuilding(req: Request, res: Response) {
  const id = requireObjectId(req.params.id);
  if ((await Floor.exists({ buildingId: id })) || (await HazardReport.exists({ buildingId: id }))) {
    throw ApiError.conflict('This building has floors or reports and cannot be deleted. Deactivate it instead.');
  }
  const doc = await Building.findByIdAndDelete(id);
  if (!doc) throw ApiError.notFound('Building not found');
  await audit(req, 'building.deleted', 'Building', id, `Building "${doc.name}" deleted`);
  return ok(res, { deleted: true });
}

export async function createFloor(req: Request, res: Response) {
  const input = parse(v.floorCreate, req.body);
  if (!(await Building.exists({ _id: input.buildingId }))) throw ApiError.unprocessable('Building does not exist');
  const doc = await Floor.create(input);
  await audit(req, 'floor.created', 'Floor', doc._id, `Floor "${doc.name}" created`);
  return ok(res, doc, undefined, 201);
}
export async function updateFloor(req: Request, res: Response) {
  const doc = await Floor.findByIdAndUpdate(requireObjectId(req.params.id), { $set: parse(v.floorUpdate, req.body) }, { new: true, runValidators: true });
  if (!doc) throw ApiError.notFound('Floor not found');
  await audit(req, 'floor.updated', 'Floor', doc._id, `Floor "${doc.name}" updated`);
  return ok(res, doc);
}
export async function deleteFloor(req: Request, res: Response) {
  const id = requireObjectId(req.params.id);
  if ((await Room.exists({ floorId: id })) || (await HazardReport.exists({ floorId: id }))) {
    throw ApiError.conflict('This floor has rooms or reports and cannot be deleted. Deactivate it instead.');
  }
  const doc = await Floor.findByIdAndDelete(id);
  if (!doc) throw ApiError.notFound('Floor not found');
  await audit(req, 'floor.deleted', 'Floor', id, `Floor "${doc.name}" deleted`);
  return ok(res, { deleted: true });
}

export async function createRoom(req: Request, res: Response) {
  const input = parse(v.roomCreate, req.body);
  const floor = await Floor.findById(input.floorId);
  if (!floor) throw ApiError.unprocessable('Floor does not exist');
  // buildingId is derived from the floor so a room can never be attached to a mismatched building
  const doc = await Room.create({ name: input.name, floorId: floor._id, buildingId: floor.buildingId });
  await audit(req, 'room.created', 'Room', doc._id, `Room "${doc.name}" created`);
  return ok(res, doc, undefined, 201);
}
export async function updateRoom(req: Request, res: Response) {
  const doc = await Room.findByIdAndUpdate(requireObjectId(req.params.id), { $set: parse(v.roomUpdate, req.body) }, { new: true, runValidators: true });
  if (!doc) throw ApiError.notFound('Room not found');
  await audit(req, 'room.updated', 'Room', doc._id, `Room "${doc.name}" updated`);
  return ok(res, doc);
}
export async function deleteRoom(req: Request, res: Response) {
  const id = requireObjectId(req.params.id);
  if (await HazardReport.exists({ roomId: id })) throw ApiError.conflict('This room has reports and cannot be deleted. Deactivate it instead.');
  const doc = await Room.findByIdAndDelete(id);
  if (!doc) throw ApiError.notFound('Room not found');
  await audit(req, 'room.deleted', 'Room', id, `Room "${doc.name}" deleted`);
  return ok(res, { deleted: true });
}

export async function createCategory(req: Request, res: Response) {
  const doc = await HazardCategory.create(parse(v.categoryCreate, req.body));
  await audit(req, 'category.created', 'HazardCategory', doc._id, `Category "${doc.name}" created`);
  return ok(res, doc, undefined, 201);
}
export async function updateCategory(req: Request, res: Response) {
  const doc = await HazardCategory.findByIdAndUpdate(requireObjectId(req.params.id), { $set: parse(v.categoryUpdate, req.body) }, { new: true, runValidators: true });
  if (!doc) throw ApiError.notFound('Category not found');
  await audit(req, 'category.updated', 'HazardCategory', doc._id, `Category "${doc.name}" updated`);
  return ok(res, doc);
}
export async function deleteCategory(req: Request, res: Response) {
  const id = requireObjectId(req.params.id);
  if (await HazardReport.exists({ categoryId: id })) throw ApiError.conflict('This category is used by reports and cannot be deleted. Deactivate it instead.');
  const doc = await HazardCategory.findByIdAndDelete(id);
  if (!doc) throw ApiError.notFound('Category not found');
  await audit(req, 'category.deleted', 'HazardCategory', id, `Category "${doc.name}" deleted`);
  return ok(res, { deleted: true });
}

export async function createUnit(req: Request, res: Response) {
  const doc = await ResponsibleUnit.create(parse(v.unitCreate, req.body));
  await audit(req, 'unit.created', 'ResponsibleUnit', doc._id, `Unit "${doc.name}" created`);
  return ok(res, doc, undefined, 201);
}
export async function updateUnit(req: Request, res: Response) {
  const doc = await ResponsibleUnit.findByIdAndUpdate(requireObjectId(req.params.id), { $set: parse(v.unitUpdate, req.body) }, { new: true, runValidators: true });
  if (!doc) throw ApiError.notFound('Responsible unit not found');
  await audit(req, 'unit.updated', 'ResponsibleUnit', doc._id, `Unit "${doc.name}" updated`);
  return ok(res, doc);
}
export async function deleteUnit(req: Request, res: Response) {
  const id = requireObjectId(req.params.id);
  if ((await HazardReport.exists({ responsibleUnitId: id })) || (await ResponseAction.exists({ responsibleUnitId: id }))) {
    throw ApiError.conflict('This unit is referenced by reports and cannot be deleted. Deactivate it instead.');
  }
  const doc = await ResponsibleUnit.findByIdAndDelete(id);
  if (!doc) throw ApiError.notFound('Responsible unit not found');
  await audit(req, 'unit.deleted', 'ResponsibleUnit', id, `Unit "${doc.name}" deleted`);
  return ok(res, { deleted: true });
}
