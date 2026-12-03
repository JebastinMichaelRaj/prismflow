import { Schema, model } from 'mongoose';
import { PRIORITIES } from '../config/constants';
import { skillSchema } from './StaffProfile';

const categorySchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true, maxlength: 60 },
    description: String,
    defaultSkills: { type: [skillSchema], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
export const Category = model('Category', categorySchema);

const priorityLevelSchema = new Schema(
  {
    key: { type: String, enum: PRIORITIES, required: true, unique: true },
    label: { type: String, required: true },
    weight: { type: Number, required: true },
    slaHours: { type: Number, required: true, min: 1 },
    color: { type: String, default: '#64748b' },
  },
  { timestamps: true },
);
export const PriorityLevel = model('PriorityLevel', priorityLevelSchema);

/** SLA configuration: response / resolution targets per priority, optionally per category. */
const slaSchema = new Schema(
  {
    priority: { type: String, enum: PRIORITIES, required: true },
    category: { type: String, default: '*' },
    responseHours: { type: Number, required: true, min: 0.25 },
    resolutionHours: { type: Number, required: true, min: 0.5 },
  },
  { timestamps: true },
);
slaSchema.index({ priority: 1, category: 1 }, { unique: true });
export const SLAConfig = model('SLAConfiguration', slaSchema);

export const Counter = model(
  'Counter',
  new Schema({ _id: String, seq: { type: Number, default: 0 } }, { versionKey: false }),
);
