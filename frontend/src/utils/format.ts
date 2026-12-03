import type { Role, Status } from '../types';

export const STATUS_LABEL: Record<Status, string> = {
  NEW: 'New', OPEN: 'Open', ASSIGNED: 'Assigned', IN_PROGRESS: 'In progress', CODE_REVIEW: 'Code review', QA_PENDING: 'QA pending',
  TESTING: 'Testing', RESOLVED: 'Resolved', CLOSED: 'Closed', ON_HOLD: 'On hold', REJECTED: 'Rejected', REOPENED: 'Reopened', CANCELLED: 'Cancelled',
};
export const ROLE_LABEL: Record<Role | 'SYSTEM', string> = { ADMIN: 'Admin', STAFF: 'Developer', TESTER: 'QA Tester', USER: 'Requester', SYSTEM: 'System' };
export const PRIORITY_LABEL: Record<string, string> = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', CRITICAL: 'Critical' };
export const SLA_LABEL: Record<string, string> = { ON_TRACK: 'On track', AT_RISK: 'At risk', OVERDUE: 'Overdue', MET: 'SLA met', BREACHED: 'SLA breached', NA: '—' };
export const AVAILABILITY_LABEL: Record<string, string> = { AVAILABLE: 'Available', BUSY: 'Busy', AWAY: 'Away', ON_LEAVE: 'On leave' };

export const initials = (name = '?') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';

const dtf = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const df = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
export const fmtDateTime = (d?: string | Date | null) => (d ? dtf.format(new Date(d)) : '—');
export const fmtDate = (d?: string | Date | null) => (d ? df.format(new Date(d)) : '—');

export function timeAgo(d?: string | Date | null, now = Date.now()) {
  if (!d) return '—';
  const s = Math.round((now - new Date(d).getTime()) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days}d ago`;
  return fmtDate(d);
}

/** "in 3h", "2d overdue" style relative deadline. */
export function dueIn(d?: string | Date | null, now = Date.now()) {
  if (!d) return '—';
  const diff = new Date(d).getTime() - now;
  const abs = Math.abs(diff);
  const h = abs / 3_600_000;
  const txt = h < 1 ? `${Math.max(1, Math.round(abs / 60_000))}m` : h < 48 ? `${Math.round(h)}h` : `${Math.round(h / 24)}d`;
  return diff >= 0 ? `in ${txt}` : `${txt} overdue`;
}

export function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const toIsoLocal = (v: string) => (v ? new Date(v).toISOString() : undefined);
export const homeFor = (role: Role) => ({ ADMIN: '/admin', STAFF: '/staff', TESTER: '/qa', USER: '/portal' })[role];

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

/** Client-side mirror of the server's password rule, for instant feedback (the server remains the authority). */
export function passwordProblem(p: string): string | null {
  if (p.length < 10) return 'Use at least 10 characters';
  if (!/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p)) return 'Include upper-case, lower-case and a number';
  return null;
}
export const emailProblem = (e: string) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim()) ? null : 'Enter a valid email address');
