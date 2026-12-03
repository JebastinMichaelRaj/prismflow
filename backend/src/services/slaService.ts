import { DEFAULT_PRIORITY_LEVELS, OPEN_STATUSES, Priority, Status } from '../config/constants';
import { PriorityLevel, SLAConfig } from '../models/Config';

export const AT_RISK_DEFAULT = 0.75;

export async function resolutionHoursFor(priority: Priority, category: string): Promise<number> {
  const cfg =
    (await SLAConfig.findOne({ priority, category }).lean()) ?? (await SLAConfig.findOne({ priority, category: '*' }).lean());
  if (cfg) return cfg.resolutionHours;
  const level = await PriorityLevel.findOne({ key: priority }).lean();
  return level?.slaHours ?? DEFAULT_PRIORITY_LEVELS.find((p) => p.key === priority)!.slaHours;
}

export async function responseHoursFor(priority: Priority, category: string): Promise<number> {
  const cfg =
    (await SLAConfig.findOne({ priority, category }).lean()) ?? (await SLAConfig.findOne({ priority, category: '*' }).lean());
  if (cfg) return cfg.responseHours;
  return Math.max(0.5, DEFAULT_PRIORITY_LEVELS.find((p) => p.key === priority)!.slaHours / 4);
}

export async function computeResponseDue(priority: Priority, category: string, from: Date): Promise<Date> {
  return new Date(from.getTime() + (await responseHoursFor(priority, category)) * 3_600_000);
}

export async function computeSlaDue(priority: Priority, category: string, from: Date): Promise<Date> {
  const hours = await resolutionHoursFor(priority, category);
  return new Date(from.getTime() + hours * 3_600_000);
}

export async function priorityRank(priority: Priority): Promise<number> {
  const level = await PriorityLevel.findOne({ key: priority }).lean();
  return level?.weight ?? DEFAULT_PRIORITY_LEVELS.find((p) => p.key === priority)!.weight;
}

export type SlaState = 'ON_TRACK' | 'AT_RISK' | 'OVERDUE' | 'MET' | 'BREACHED' | 'NA';

export function slaState(t: {
  status: Status;
  slaDueAt?: Date | null;
  createdAt: Date;
  resolvedAt?: Date | null;
}, now = new Date()): SlaState {
  if (!t.slaDueAt) return 'NA';
  if (t.status === 'REJECTED' || t.status === 'CANCELLED') return 'NA';
  if (t.status === 'RESOLVED' || t.status === 'CLOSED') {
    const done = t.resolvedAt ?? now;
    return done <= t.slaDueAt ? 'MET' : 'BREACHED';
  }
  if (now > t.slaDueAt) return 'OVERDUE';
  const total = t.slaDueAt.getTime() - t.createdAt.getTime();
  const used = now.getTime() - t.createdAt.getTime();
  return total > 0 && used / total >= AT_RISK_DEFAULT ? 'AT_RISK' : 'ON_TRACK';
}

/** Mongo filter equivalent of slaState() for list filtering. */
export function slaFilter(state: string, now = new Date()): Record<string, unknown> | null {
  const open = { status: { $in: OPEN_STATUSES } };
  const done = { status: { $in: ['RESOLVED', 'CLOSED'] } };
  const frac = {
    $expr: {
      $gte: [
        { $subtract: [now, '$createdAt'] },
        { $multiply: [AT_RISK_DEFAULT, { $subtract: ['$slaDueAt', '$createdAt'] }] },
      ],
    },
  };
  switch (state) {
    case 'OVERDUE':
      return { ...open, slaDueAt: { $lt: now } };
    case 'AT_RISK':
      return { ...open, slaDueAt: { $gte: now }, ...frac };
    case 'ON_TRACK':
      return { ...open, slaDueAt: { $gte: now }, $nor: [frac] };
    case 'MET':
      return { ...done, $expr: { $lte: ['$resolvedAt', '$slaDueAt'] } };
    case 'BREACHED':
      return { ...done, $expr: { $gt: ['$resolvedAt', '$slaDueAt'] } };
    default:
      return null;
  }
}
