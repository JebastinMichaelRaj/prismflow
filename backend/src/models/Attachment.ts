import { Schema, model, Types } from 'mongoose';

export interface IAttachment {
  _id: Types.ObjectId;
  ticket: Types.ObjectId;
  uploadedBy: Types.ObjectId;
  originalName: string;
  storedName: string;
  mimeType: string;
  size: number;
  sha256: string;
  kind: 'ATTACHMENT' | 'SCREENSHOT' | 'DOCUMENT' | 'TEST_REPORT';
  visibility: 'PUBLIC' | 'INTERNAL';
  createdAt: Date;
}

const attachmentSchema = new Schema<IAttachment>(
  {
    ticket: { type: Schema.Types.ObjectId, ref: 'Ticket', required: true, index: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    originalName: { type: String, required: true, maxlength: 255 },
    storedName: { type: String, required: true, unique: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    sha256: { type: String, required: true },
    kind: { type: String, enum: ['ATTACHMENT', 'SCREENSHOT', 'DOCUMENT', 'TEST_REPORT'], default: 'ATTACHMENT' },
    visibility: { type: String, enum: ['PUBLIC', 'INTERNAL'], default: 'PUBLIC' },
  },
  { timestamps: true },
);
export const Attachment = model<IAttachment>('Attachment', attachmentSchema);
