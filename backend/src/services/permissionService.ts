import { DEFAULT_ROLE_PERMISSIONS, Permission, Role } from '../config/constants';
import { RoleModel } from '../models/Role';

let cache: { at: number; map: Partial<Record<Role, Permission[]>> } | null = null;
const TTL = 30_000;

export function invalidatePermissionCache() {
  cache = null;
}

export async function getPermissions(role: Role): Promise<Permission[]> {
  if (!cache || Date.now() - cache.at > TTL) {
    const docs = await RoleModel.find().lean();
    const map: Partial<Record<Role, Permission[]>> = {};
    for (const d of docs) map[d.name as Role] = d.permissions as Permission[];
    cache = { at: Date.now(), map };
  }
  return cache.map[role] ?? DEFAULT_ROLE_PERMISSIONS[role];
}
