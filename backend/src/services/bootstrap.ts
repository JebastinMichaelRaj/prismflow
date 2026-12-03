import { DEFAULT_CATEGORIES, DEFAULT_PRIORITY_LEVELS, DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, ROLES, ROLE_LABELS } from '../config/constants';
import { Category, PriorityLevel, SLAConfig } from '../models/Config';
import { PermissionModel, RoleModel } from '../models/Role';

const groupOf = (p: string) => p.split(':')[0];

/** Idempotent: creates roles, permissions, categories, priorities and default SLA rules when missing. */
export async function bootstrapReferenceData() {
  for (const p of PERMISSIONS) {
    await PermissionModel.updateOne({ key: p }, { $setOnInsert: { key: p, description: p.replace(/[:]/g, ' · '), group: groupOf(p) } }, { upsert: true });
  }
  for (const r of ROLES) {
    await RoleModel.updateOne({ name: r }, { $setOnInsert: { name: r, label: ROLE_LABELS[r], permissions: DEFAULT_ROLE_PERMISSIONS[r] } }, { upsert: true });
  }
  // The admin role always holds every permission, even after new permissions ship.
  await RoleModel.updateOne({ name: 'ADMIN' }, { $set: { permissions: [...PERMISSIONS] } });
  for (const c of DEFAULT_CATEGORIES) {
    await Category.updateOne({ name: c.name }, { $setOnInsert: c }, { upsert: true });
  }
  for (const p of DEFAULT_PRIORITY_LEVELS) {
    await PriorityLevel.updateOne({ key: p.key }, { $setOnInsert: p }, { upsert: true });
    await SLAConfig.updateOne(
      { priority: p.key, category: '*' },
      { $setOnInsert: { priority: p.key, category: '*', responseHours: Math.max(0.5, p.slaHours / 4), resolutionHours: p.slaHours } },
      { upsert: true },
    );
  }
}
