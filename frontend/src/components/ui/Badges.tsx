import type { Availability, Priority, SlaState, Status } from '../../types';
import { AVAILABILITY_LABEL, PRIORITY_LABEL, SLA_LABEL, STATUS_LABEL } from '../../utils/format';

export function StatusBadge({ status }: { status: Status }) {
  return <span className="badge" data-st={status}><span className="badge-dot" />{STATUS_LABEL[status] ?? status}</span>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <span className="badge" data-pr={priority}>{PRIORITY_LABEL[priority] ?? priority}</span>;
}

const SLA_TONE: Record<SlaState, string> = { ON_TRACK: 'ok', AT_RISK: 'warn', OVERDUE: 'bad', MET: 'ok', BREACHED: 'bad', NA: 'muted' };
export function SlaBadge({ sla }: { sla: SlaState }) {
  if (sla === 'NA') return <span className="text-faint">—</span>;
  return <span className="badge" data-tone={SLA_TONE[sla]}>{SLA_LABEL[sla]}</span>;
}

const AV_TONE: Record<Availability, string> = { AVAILABLE: 'ok', BUSY: 'warn', AWAY: 'muted', ON_LEAVE: 'bad' };
export function AvailabilityBadge({ value }: { value: Availability }) {
  return <span className="badge" data-tone={AV_TONE[value]}><span className="badge-dot" />{AVAILABILITY_LABEL[value]}</span>;
}

export function Tag({ children, tone = 'muted' }: { children: React.ReactNode; tone?: 'ok' | 'warn' | 'bad' | 'info' | 'muted' }) {
  return <span className="badge" data-tone={tone}>{children}</span>;
}
