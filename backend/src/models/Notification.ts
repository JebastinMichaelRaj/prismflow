import { Schema, model, Types } from 'mongoose';
import { NOTIFICATION_TYPES, NotificationType } from '../config/constants';

export interface INotification {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  ticket?: Types.ObjectId;
  ticketId?: string;
  read: boolean;
  readAt?: Date;
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    ticket: { type: Schema.Types.ObjectId, ref: 'Ticket' },
    ticketId: String,
    read: { type: Boolean, default: false },
    readAt: Date,
  },
  { timestamps: true },
);
notificationSchema.index({ user: 1, read: 1, createdAt: -1 });
export const Notification = model<INotification>('Notification', notificationSchema);
