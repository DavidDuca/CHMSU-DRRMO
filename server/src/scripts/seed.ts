import { connectDb, disconnectDb } from '../config/db';
import { logger } from '../config/logger';
import { Building, Floor, Room, HazardCategory, ResponsibleUnit, Setting } from '../models';

/**
 * Idempotent seed. All building/floor/room names are CLEARLY MARKED PLACEHOLDERS.
 * Replace them in the Admin portal (Locations) with the real CHMSU building data.
 */
const BUILDINGS = [
  { name: 'Building 1 (Placeholder)', code: 'B1', floors: ['Ground Floor', '2nd Floor'] },
  { name: 'Building 2 (Placeholder)', code: 'B2', floors: ['Ground Floor', '2nd Floor'] },
];

const CATEGORIES = [
  ['Structural Damage', 'Cracks, collapsed or unstable structures, ceilings, walls, or floors'],
  ['Electrical Hazard', 'Exposed wiring, faulty outlets, sparking, or power issues'],
  ['Fire Hazard', 'Fire risks, blocked exits, faulty extinguishers, or smoke'],
  ['Slip, Trip, or Fall Hazard', 'Wet floors, uneven surfaces, broken steps, or obstructions'],
  ['Water Leak or Flooding', 'Leaking roofs, burst pipes, or flooded areas'],
  ['Health and Sanitation', 'Pests, contamination, unsafe drinking water, or sanitation issues'],
  ['Broken Equipment or Furniture', 'Damaged fixtures that may cause injury'],
  ['Environmental Hazard', 'Fallen trees, hazardous waste, or chemical spills'],
  ['Other', 'Any other campus safety concern'],
];

const UNITS = [
  ['DRRMO', 'Disaster Risk Reduction and Management Office'],
  ['Physical Plant / Maintenance (Placeholder)', 'Repairs and facilities maintenance'],
  ['Campus Security (Placeholder)', 'Security and access control'],
  ['Clinic / Health Services (Placeholder)', 'Health and sanitation concerns'],
];

async function run() {
  await connectDb();

  for (const [name, description] of CATEGORIES) {
    await HazardCategory.updateOne({ name }, { $setOnInsert: { name, description } }, { upsert: true });
  }
  for (const [name, description] of UNITS) {
    await ResponsibleUnit.updateOne({ name }, { $setOnInsert: { name, description } }, { upsert: true });
  }

  for (const b of BUILDINGS) {
    const building = await Building.findOneAndUpdate(
      { name: b.name },
      { $setOnInsert: { name: b.name, code: b.code } },
      { upsert: true, new: true },
    );
    for (const [i, floorName] of b.floors.entries()) {
      const floor = await Floor.findOneAndUpdate(
        { buildingId: building._id, name: floorName },
        { $setOnInsert: { buildingId: building._id, name: floorName, level: i } },
        { upsert: true, new: true },
      );
      for (const n of [1, 2, 3]) {
        const roomName = `Room ${i + 1}0${n} (Placeholder)`;
        await Room.updateOne(
          { floorId: floor._id, name: roomName },
          { $setOnInsert: { buildingId: building._id, floorId: floor._id, name: roomName } },
          { upsert: true },
        );
      }
    }
  }

  await Setting.updateOne(
    { key: 'alerts.escalationOnly' },
    { $setOnInsert: { key: 'alerts.escalationOnly', value: true, description: 'Only email campus-wide on severity escalation (not de-escalation)' } },
    { upsert: true },
  );

  logger.info('Seed complete');
   
  console.log('Seed complete: categories, responsible units, 2 placeholder buildings with floors and rooms.');
  await disconnectDb();
}

run().catch((e) => {
   
  console.error(e);
  process.exit(1);
});
