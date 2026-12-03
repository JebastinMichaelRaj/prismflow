import { Schema, model, HydratedDocument, Types } from 'mongoose';
import { ROLES, Role } from '../config/constants';

export interface IUser {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  title?: string;
  department?: string;
  avatarColor: string;
  isActive: boolean;
  lastLoginAt?: Date;
  failedLogins: number;
  lockedUntil?: Date;
  /** access tokens issued before this instant are rejected (set on password change/reset, sign-out-everywhere) */
  tokensValidAfter?: Date;
  passwordResetHash?: string;
  passwordResetExpires?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const AVATAR_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#f43f5e'];

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      unique: true,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true, index: true },
    title: { type: String, trim: true, maxlength: 80 },
    department: { type: String, trim: true, maxlength: 80 },
    avatarColor: {
      type: String,
      default: () => AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
    },
    isActive: { type: Boolean, default: true, index: true },
    lastLoginAt: Date,
    failedLogins: { type: Number, default: 0 },
    lockedUntil: Date,
    tokensValidAfter: Date,
    passwordResetHash: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
  },
  { timestamps: true },
);

userSchema.index({ name: 'text', email: 'text' });

export type UserDoc = HydratedDocument<IUser>;
export const User = model<IUser>('User', userSchema);
