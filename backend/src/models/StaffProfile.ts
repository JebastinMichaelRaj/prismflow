import { Schema, model, Types } from 'mongoose';
import { AVAILABILITY, Availability } from '../config/constants';

export interface ISkill {
  name: string;
  /** proficiency 1-100 */
  level: number;
}
export interface IStaffProfile {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  kind: 'DEV' | 'TEST';
  skills: ISkill[];
  maxCapacity: number;
  availability: Availability;
  specialties: string[];
  headline?: string;
}

export const skillSchema = new Schema<ISkill>(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    level: { type: Number, required: true, min: 1, max: 100 },
  },
  { _id: false },
);

/** One profile per staff member (developers) or tester. `kind` mirrors the user's role. */
const staffProfileSchema = new Schema<IStaffProfile>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    kind: { type: String, enum: ['DEV', 'TEST'], required: true, index: true },
    skills: { type: [skillSchema], default: [] },
    maxCapacity: { type: Number, default: 4, min: 1, max: 50 },
    availability: { type: String, enum: AVAILABILITY, default: 'AVAILABLE', index: true },
    specialties: { type: [String], default: [] },
    headline: { type: String, maxlength: 120 },
  },
  { timestamps: true },
);

export const StaffProfile = model<IStaffProfile>('StaffProfile', staffProfileSchema);
