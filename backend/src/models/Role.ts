import { Schema, model } from 'mongoose';
import { PERMISSIONS, ROLES } from '../config/constants';

const roleSchema = new Schema(
  {
    name: { type: String, enum: ROLES, required: true, unique: true },
    label: { type: String, required: true },
    description: String,
    permissions: [{ type: String, enum: PERMISSIONS }],
    system: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const RoleModel = model('Role', roleSchema);

const permissionSchema = new Schema(
  {
    key: { type: String, enum: PERMISSIONS, required: true, unique: true },
    description: { type: String, required: true },
    group: { type: String, required: true },
  },
  { timestamps: true },
);
export const PermissionModel = model('Permission', permissionSchema);
