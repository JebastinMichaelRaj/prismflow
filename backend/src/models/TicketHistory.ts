import { Schema, model, Types, CallbackWithoutResultAndOptionalError } from 'mongoose';
import { HISTORY_EVENTS, HistoryEvent, Role, ROLES } from '../config/constants';

export interface IHistory {
  _id: Types.ObjectId;
  ticket: Types.ObjectId;
  ticketId: string;
  seq: number;
  eventType: HistoryEvent;
  previousValue?: unknown;
  newValue?: unknown;
  description: string;
  performer: Types.ObjectId | null;
  performerName: string;
  performerRole: Role | 'SYSTEM';
  attachment?: Types.ObjectId | null;
  visibility: 'PUBLIC' | 'INTERNAL';
  prevHash: string;
  hash: string;
  createdAt: Date;
}

/**
 * Append-only audit record. Each entry carries seq + hash chained to the previous entry of the same
 * ticket (hash = sha256(prevHash + canonical payload)), which makes silent edits detectable via
 * GET /tickets/:id/history/verify. Update/delete operations are blocked at the model layer, and no
 * route exposes them.
 */
const historySchema = new Schema<IHistory>(
  {
    ticket: { type: Schema.Types.ObjectId, ref: 'Ticket', required: true, index: true },
    ticketId: { type: String, required: true, index: true },
    seq: { type: Number, required: true },
    eventType: { type: String, enum: HISTORY_EVENTS, required: true, index: true },
    previousValue: Schema.Types.Mixed,
    newValue: Schema.Types.Mixed,
    description: { type: String, required: true },
    performer: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    performerName: { type: String, required: true },
    performerRole: { type: String, enum: [...ROLES, 'SYSTEM'], required: true },
    attachment: { type: Schema.Types.ObjectId, ref: 'Attachment', default: null },
    visibility: { type: String, enum: ['PUBLIC', 'INTERNAL'], default: 'PUBLIC' },
    prevHash: { type: String, required: true },
    hash: { type: String, required: true },
    createdAt: { type: Date, required: true, default: Date.now, index: true },
  },
  { versionKey: false, minimize: false },
);
historySchema.index({ ticket: 1, seq: 1 }, { unique: true });

const block = function (this: unknown, next?: CallbackWithoutResultAndOptionalError) {
  const err = new Error('Audit history is append-only and cannot be modified or deleted');
  if (next) return next(err);
  throw err;
};
for (const op of [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'findOneAndReplace',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
] as const) {
  historySchema.pre(op as any, block as any);
}
historySchema.pre('save', function (next) {
  if (!this.isNew) return next(new Error('Audit history is append-only and cannot be modified'));
  next();
});

export const TicketHistory = model<IHistory>('TicketHistory', historySchema);
