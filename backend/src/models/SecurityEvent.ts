import { Schema, model } from 'mongoose';

/** Audit log of security-relevant events (logins, token reuse, password resets, role changes). */
const securityEventSchema = new Schema(
  {
    type: { type: String, required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    email: String,
    ip: String,
    userAgent: String,
    success: { type: Boolean, default: true },
    detail: Schema.Types.Mixed,
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { versionKey: false },
);
export const SecurityEvent = model('SecurityEvent', securityEventSchema);
