import { Schema, model, Types } from 'mongoose';
import {
  ASSIGNMENT_KINDS,
  ASSIGNMENT_STATUSES,
  AssignmentKind,
  AssignmentStatus,
} from '../config/constants';

export interface IAssignment {
  _id: Types.ObjectId;
  ticket: Types.ObjectId;
  kind: AssignmentKind;
  assignee: Types.ObjectId;
  assignedBy: Types.ObjectId;
  previousAssignee?: Types.ObjectId | null;
  status: AssignmentStatus;
  instructions?: string;
  deadline?: Date;
  expectedCompletion?: Date;
  skillMatch: number;
  score: number;
  isBestMatch: boolean;
  override: boolean;
  overrideReason?: string;
  rejectReason?: string;
  reassignReason?: string;
  respondedAt?: Date;
  endedAt?: Date;
  createdAt: Date;
}

const assignmentSchema = new Schema<IAssignment>(
  {
    ticket: { type: Schema.Types.ObjectId, ref: 'Ticket', required: true, index: true },
    kind: { type: String, enum: ASSIGNMENT_KINDS, default: 'DEV' },
    assignee: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    assignedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    previousAssignee: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    status: { type: String, enum: ASSIGNMENT_STATUSES, default: 'PENDING', index: true },
    instructions: { type: String, maxlength: 2000 },
    deadline: Date,
    expectedCompletion: Date,
    skillMatch: { type: Number, default: 0 },
    score: { type: Number, default: 0 },
    isBestMatch: { type: Boolean, default: false },
    override: { type: Boolean, default: false },
    overrideReason: String,
    rejectReason: String,
    reassignReason: String,
    respondedAt: Date,
    endedAt: Date,
  },
  { timestamps: { createdAt: true, updatedAt: true } },
);
assignmentSchema.index({ ticket: 1, kind: 1, createdAt: -1 });
assignmentSchema.index({ assignee: 1, status: 1, kind: 1 });

export const Assignment = model<IAssignment>('Assignment', assignmentSchema);
