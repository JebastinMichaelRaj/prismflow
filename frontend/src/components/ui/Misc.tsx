import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ReactNode } from 'react';
import type { PageMeta, Skill } from '../../types';
import { cx, initials } from '../../utils/format';

export function Avatar({ name, color = '#6366f1', size = 32, title }: { name: string; color?: string; size?: number; title?: string }) {
  return (
    <span
      title={title ?? name} aria-hidden
      className="inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, background: color, fontSize: Math.max(10, size * 0.38) }}
    >
      {initials(name)}
    </span>
  );
}

export function Person({ user, sub, size = 28 }: { user?: { name: string; avatarColor?: string; title?: string | null } | null; sub?: string; size?: number }) {
  if (!user) return <span className="text-faint">Unassigned</span>;
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <Avatar name={user.name} color={user.avatarColor} size={size} />
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[13px] font-medium">{user.name}</span>
        {(sub ?? user.title) && <span className="block truncate text-[11px] text-muted">{sub ?? user.title}</span>}
      </span>
    </span>
  );
}

export function Pagination({ meta, onPage }: { meta: PageMeta; onPage: (p: number) => void }) {
  if (meta.total === 0) return null;
  const from = (meta.page - 1) * meta.limit + 1;
  const to = Math.min(meta.total, meta.page * meta.limit);
  return (
    <nav className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-xs text-muted" aria-label="Pagination">
      <span>Showing <b className="text-ink">{from}–{to}</b> of <b className="text-ink">{meta.total}</b></span>
      <span className="flex items-center gap-1">
        <button className="btn btn-secondary btn-sm btn-icon" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
        <span className="px-2 tabular-nums">Page {meta.page} / {meta.pages}</span>
        <button className="btn btn-secondary btn-sm btn-icon" disabled={meta.page >= meta.pages} onClick={() => onPage(meta.page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
      </span>
    </nav>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: Array<{ id: T; label: string; count?: number; dot?: boolean }>; value: T; onChange: (t: T) => void; className?: string }) {
  return (
    <div role="tablist" className={cx('scroll-x flex gap-1 border-b border-line', className)}>
      {tabs.map((t) => (
        <button
          key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cx('relative -mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-[13px] font-medium transition-colors',
            value === t.id ? 'border-brand text-brand-ink' : 'border-transparent text-muted hover:text-ink')}
        >
          {t.label}
          {t.count !== undefined && <span className="rounded-full bg-surface-2 px-1.5 text-[11px] tabular-nums text-muted">{t.count}</span>}
          {t.dot && <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-label="unread" />}
        </button>
      ))}
    </div>
  );
}

export function ProgressBar({ value, tone, label, className }: { value: number; tone?: 'ok' | 'warn' | 'bad' | 'brand'; label?: string; className?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const auto = tone ?? (pct >= 100 ? 'bad' : pct >= 75 ? 'warn' : 'ok');
  const color = { ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad', brand: 'bg-brand' }[auto];
  return (
    <div className={cx('h-1.5 w-full overflow-hidden rounded-full bg-line', className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cx('h-full rounded-full transition-[width] duration-300', color)} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function StatCard({ label, value, icon, hint, tone, onClick }: { label: string; value: ReactNode; icon?: ReactNode; hint?: string; tone?: 'bad' | 'warn' | 'ok' | 'brand'; onClick?: () => void }) {
  const toneCls = { bad: 'text-bad bg-bad/10', warn: 'text-warn bg-warn/10', ok: 'text-ok bg-ok/10', brand: 'text-brand bg-brand/10' }[tone ?? 'brand'];
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={cx('card card-pad text-left', onClick && 'transition-colors hover:border-brand/40')}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-muted">{label}</p>
        {icon && <span className={cx('flex h-7 w-7 items-center justify-center rounded-lg', toneCls)}>{icon}</span>}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-faint">{hint}</p>}
    </Tag>
  );
}

export function SkillChips({ skills, highlight, max = 6 }: { skills: Skill[]; highlight?: string[]; max?: number }) {
  const hl = new Set((highlight ?? []).map((s) => s.toLowerCase()));
  return (
    <div className="flex flex-wrap gap-1">
      {skills.slice(0, max).map((s) => (
        <span key={s.name} className={cx('rounded-md border px-1.5 py-0.5 text-[11px]', hl.has(s.name.toLowerCase()) ? 'border-ok/40 bg-ok/10 text-ink' : 'border-line bg-surface-2 text-muted')}>
          {s.name} <span className="text-faint">{s.level}</span>
        </span>
      ))}
      {skills.length > max && <span className="px-1 text-[11px] text-faint">+{skills.length - max}</span>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[13px] text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Section({ title, actions, children, className, flush }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cx('card', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
          <h2 className="text-sm">{title}</h2>
          {actions}
        </header>
      )}
      <div className={flush ? '' : 'card-pad'}>{children}</div>
    </section>
  );
}

export function Logo({ size = 28, withText = true, tone = 'auto' }: { size?: number; withText?: boolean; tone?: 'auto' | 'light' }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="8" fill="#0b1020" />
        <path d="M16 5 6 24h20L16 5Z" fill="none" stroke="#e6eaf2" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M3 17.5 13 16" stroke="#e6eaf2" strokeWidth="1.6" strokeLinecap="round" />
        <path d="m18.5 14.5 9-3" stroke="#8b5cf6" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M19.2 17l8.6-.2" stroke="#06b6d4" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M19.8 19.5l7.4 2.6" stroke="#10b981" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
      {withText && (
        <span className={cx('text-[17px] font-semibold tracking-tight', tone === 'light' && 'text-white')}>
          Prism<span className="text-flow">Flow</span>
        </span>
      )}
    </span>
  );
}
