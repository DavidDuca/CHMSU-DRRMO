import { Router } from 'express';
import { requireApproved, requireAuth, requirePermission } from '../middleware/auth';
import { asyncHandler as h } from '../utils/http';
import * as c from '../controllers/catalogController';
import * as sys from '../controllers/systemController';

/** Read-only lookups used by dropdowns. Available to any approved, signed-in user. */
const router = Router();
router.use(requireAuth, requireApproved);
router.get('/config', h(sys.uploadConfig));
router.get('/categories', h(c.listCategories));
router.get('/buildings', h(c.listBuildings));
router.get('/buildings/:buildingId/floors', h(c.listFloors));
router.get('/floors/:floorId/rooms', h(c.listRooms));
router.get('/units', requirePermission('report:review'), h(c.listUnits));
export default router;
