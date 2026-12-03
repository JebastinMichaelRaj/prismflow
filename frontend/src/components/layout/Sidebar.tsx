import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLive } from '../../context/LiveContext';
import { cx, ROLE_LABEL } from '../../utils/format';
import { Logo } from '../ui/Misc';
import { COMMON_NAV, NAV, NavItem } from './nav';

function Item({ item, collapsed, badge, onNavigate }: { item: NavItem; collapsed: boolean; badge?: number; onNavigate?: () => void }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to} end={item.end} onClick={onNavigate} title={collapsed ? item.label : undefined}
      className={({ isActive }) => cx(
        'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors',
        collapsed && 'justify-center px-0',
        isActive ? 'bg-brand-soft text-brand-ink' : 'text-muted hover:bg-surface-2 hover:text-ink',
      )}
    >
      {({ isActive }) => (<>
        {isActive && <span className="absolute -left-3 top-1.5 h-6 w-[3px] rounded-r bg-brand" aria-hidden />}
        <Icon className="h-[18px] w-[18px] shrink-0" />
        {!collapsed && <span className="truncate">{item.label}</span>}
        {badge ? <span className={cx('ml-auto rounded-full bg-bad px-1.5 text-[10px] font-bold leading-4 text-white', collapsed && 'absolute right-1 top-0.5 ml-0')}>{badge > 99 ? '99+' : badge}</span> : null}
      </>)}
    </NavLink>
  );
}

export function SidebarContent({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const { user } = useAuth();
  const { unread } = useLive();
  if (!user) return null;
  return (
    <div className="flex h-full flex-col">
      <div className={cx('flex h-14 shrink-0 items-center border-b border-line', collapsed ? 'justify-center' : 'px-5')}>
        <Logo withText={!collapsed} />
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4" aria-label="Primary">
        {!collapsed && <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-faint">{ROLE_LABEL[user.role]} workspace</p>}
        {NAV[user.role].map((i) => <Item key={i.to} item={i} collapsed={collapsed} onNavigate={onNavigate} />)}
        <div className="my-3 border-t border-line" />
        {COMMON_NAV.map((i) => <Item key={i.to} item={i} collapsed={collapsed} onNavigate={onNavigate} badge={i.to === '/notifications' ? unread : undefined} />)}
      </nav>
      {!collapsed && (
        <div className="m-3 rounded-xl border border-line bg-surface-2 p-3">
          <div className="prism-rule mb-2.5" />
          <p className="text-[11px] leading-snug text-muted">One lifecycle, four views. Every action here is checked on the server.</p>
        </div>
      )}
    </div>
  );
}

export function Sidebar({ collapsed }: { collapsed: boolean }) {
  return (
    <aside className={cx('fixed inset-y-0 left-0 z-40 hidden border-r border-line bg-surface transition-[width] duration-200 lg:block', collapsed ? 'w-[68px]' : 'w-64')}>
      <SidebarContent collapsed={collapsed} />
    </aside>
  );
}
