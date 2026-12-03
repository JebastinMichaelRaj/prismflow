import { Schema, model, Types, HydratedDocument } from 'mongoose';
import { PRIORITIES, STATUSES, Priority, Status } from '../config/constants';
import { ISkill, skillSchema } from './StaffProfile';

export interface ITicket {
  _id: Types.ObjectId;
  ticketId: string;
  title: string;
  description: string;
  category: string;
  priority: Priority;
  priorityRank: number;
  status: Status;
  holdPreviousStatus?: Status;
  requiredSkills: ISkill[];
  creator: Types.ObjectId;
  assignee?: Types.ObjectId | null;
  tester?: Types.ObjectId | null;
  /** every dev/tester that was ever attached to the ticket (drives staff/tester visibility of past work) */
  participants: Types.ObjectId[];
  slaDueAt?: Date;
  /** first-response target (SLA `responseHours`); met when `firstResponseAt` <= this */
  responseDueAt?: Date;
  dueDate?: Date;
  expectedCompletion?: Date;
  progress: number;
  resolution?: {
    summary: string;
    details?: string;
    submittedBy: Types.ObjectId;
    submittedAt: Date;
  };
  qaFeedback?: { result: 'PASSED' | 'FAILED'; comments: string; by: Types.ObjectId; at: Date };
  qaRounds: number;
  reopenCount: number;
  feedback?: { rating: number; comment?: string; at: Date };
  firstResponseAt?: Date;
  resolvedAt?: Date;
  closedAt?: Date;
  lastUpdateAt: Date;
  lastUpdateNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ticketSchema = new Schema<ITicket>(
  {
    ticketId: { type: String, required: true, unique: true, match: /^PRISM-\d{4,}$/ },
    title: { type: String, required: true, trim: true, minlength: 5, maxlength: 160 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 10000 },
    category: { type: String, required: true, index: true },
    priority: { type: String, enum: PRIORITIES, default: 'MEDIUM', index: true },
    priorityRank: { type: Number, default: 2 },
    status: { type: String, enum: STATUSES, default: 'NEW', index: true },
    holdPreviousStatus: { type: String, enum: STATUSES },
    requiredSkills: { type: [skillSchema], default: [] },
    creator: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    assignee: { type: Schema.Types.ObjectId, ref: 'User', index: true, default: null },
    tester: { type: Schema.Types.ObjectId, ref: 'User', index: true, default: null },
    participants: [{ type: Schema.Types.ObjectId, ref: 'User', index: true }],
    slaDueAt: { type: Date, index: true },
    responseDueAt: Date,
    dueDate: Date,
    expectedCompletion: Date,
    progress: { type: Number, default: 0, min: 0, max: 100 },
    resolution: {
      summary: String,
      details: String,
      submittedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      submittedAt: Date,
    },
    qaFeedback: {
      result: { type: String, enum: ['PASSED', 'FAILED'] },
      comments: String,
      by: { type: Schema.Types.ObjectId, ref: 'User' },
      at: Date,
    },
    qaRounds: { type: Number, default: 0 },
    reopenCount: { type: Number, default: 0 },
    feedback: { rating: { type: Number, min: 1, max: 5 }, comment: String, at: Date },
    firstResponseAt: Date,
    resolvedAt: Date,
    closedAt: Date,
    lastUpdateAt: { type: Date, default: Date.now },
    lastUpdateNote: String,
  },
  { timestamps: true },
);

ticketSchema.index({ title: 'text', description: 'text', ticketId: 'text' });
ticketSchema.index({ status: 1, priority: 1, createdAt: -1 });
ticketSchema.index({ assignee: 1, status: 1 });
ticketSchema.index({ tester: 1, status: 1 });

export type TicketDoc = HydratedDocument<ITicket>;
export const Ticket = model<ITicket>('Ticket', ticketSchema);
