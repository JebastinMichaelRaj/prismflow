import { Schema, model, Types } from 'mongoose';

const base = {
  ticket: { type: Schema.Types.ObjectId, ref: 'Ticket', required: true, index: true },
  author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  body: { type: String, required: true, trim: true, minlength: 1, maxlength: 5000 },
  replyTo: { type: Schema.Types.ObjectId, default: null },
  attachments: [{ type: Schema.Types.ObjectId, ref: 'Attachment' }],
  readBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  infoRequest: { type: Boolean, default: false },
};

export interface IComment {
  _id: Types.ObjectId;
  ticket: Types.ObjectId;
  author: Types.ObjectId;
  body: string;
  replyTo?: Types.ObjectId | null;
  attachments: Types.ObjectId[];
  readBy: Types.ObjectId[];
  infoRequest?: boolean;
  kind?: string;
  createdAt: Date;
}

/** Public comments: visible to the ticket creator and the authorised team. */
export const Comment = model<IComment>('Comment', new Schema(base, { timestamps: true }));

/** Internal notes: staff, testers and admins only. Stored in a separate collection on purpose so a
 * missing filter can never leak them through the public comment queries. */
export const InternalNote = model<IComment>(
  'InternalNote',
  new Schema({ ...base, kind: { type: String, enum: ['NOTE', 'TECHNICAL', 'TEST'], default: 'NOTE' } }, { timestamps: true }),
);
