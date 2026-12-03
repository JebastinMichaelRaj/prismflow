import { Bell, ChevronDown, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Sun, UserCog } from 'lucide-react';
import { FormEvent, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLive } from '../../context/LiveContext';
import { useTheme } from '../../context/ThemeContext';
import { useClickOutside } from '../../hooks/useClickOutside';
import { cx, ROLE_LABEL, timeAgo } from '../../utils/format';
import { Avatar } from '../ui/Misc';

export function Topbar({ onOpenMobile, collapsed, onToggleCollapse }: { onOpenMobile: () => void; collapsed: boolean; onToggleCollapse: () => void }) {
  const { theme, toggle } = useTheme();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    nav(`/tickets${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
  };
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-surface/90 px-3 backdrop-blur sm:px-5">
      <button className="btn btn-ghost btn-icon lg:hidden" onClick={onOpenMobile} aria-label="Open navigation"><Menu className="h-5 w-5" /></button>
      <button className="btn btn-ghost btn-icon hidden lg:inline-flex" onClick={onToggleCollapse} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
        {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
      </button>
      <form onSubmit={submit} role="search" className="relative ml-1 hidden max-w-md flex-1 sm:block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} className="input pl-9" placeholder="Search tickets, people, categories…" aria-label="Search tickets" />
      </form>
      <div className="ml-auto flex items-center gap-1">
        <button className="btn btn-ghost btn-icon" onClick={toggle} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title={theme === 'dark' ? 'Light mode' : 'Dark mode'}>
          {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
        </button>
        <NotificationMenu />
        <UserMenu />
      </div>
    </header>
  );
}

function NotificationMenu() {
  const { notifications, unread, markRead, markAllRead } = useLive();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  useClickOutside(ref, () => setOpen(false), open);
  return (
    <div className="relative" ref={ref}>
      <button className="btn btn-ghost btn-icon relative" onClick={() => setOpen((o) => !o)} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open} aria-haspopup="menu">
        <Bell className="h-[18px] w-[18px]" />
        {unread > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-bad px-1 text-[10px] font-bold leading-none text-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-[min(92vw,380px)] animate-fade-in overflow-hidden rounded-xl border border-line bg-surface shadow-pop">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-sm font-semibold">Notifications {unread > 0 && <span className="ml-1 text-xs font-normal text-muted">{unread} unread</span>}</p>
            <button className="text-xs font-medium text-brand hover:underline disabled:opacity-40 disabled:no-underline" disabled={!unread} onClick={markAllRead}>Mark all read</button>
          </div>
          <ul className="max-h-[60vh] overflow-y-auto">
            {notifications.length === 0 && <li className="px-4 py-10 text-center text-xs text-muted">You’re all caught up.</li>}
            {notifications.map((n) => (
              <li key={n.id}>
                <button
                  role="menuitem"
                  className={cx('flex w-full gap-3 border-b border-line/60 px-4 py-3 text-left transition-colors hover:bg-surface-2', !n.read && 'bg-brand-soft/60')}
                  onClick={() => { if (!n.read) markRead(n.id); setOpen(false); if (n.ticketId) nav(`/tickets/${n.ticketId}`); }}
                >
                  <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-brand')} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium">{n.title}</span>
                    <span className="block text-xs text-muted">{n.message}</span>
                    <span className="mt-0.5 block text-[11px] text-faint">{timeAgo(n.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Link to="/notifications" onClick={() => setOpen(false)} className="block border-t border-line px-4 py-2.5 text-center text-xs font-medium text-brand hover:bg-surface-2">View all notifications</Link>
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  useClickOutside(ref, () => setOpen(false), open);
  if (!user) return null;
  return (
    <div className="relative" ref={ref}>
      <button className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-surface-2" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Account menu">
        <Avatar name={user.name} color={user.avatarColor} size={30} />
        <span className="hidden text-left leading-tight md:block">
          <span className="block text-[13px] font-medium">{user.name}</span>
          <span className="block text-[11px] text-muted">{ROLE_LABEL[user.role]}</span>
        </span>
        <ChevronDown className="hidden h-3.5 w-3.5 text-faint md:block" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-60 animate-fade-in overflow-hidden rounded-xl border border-line bg-surface shadow-pop">
          <div className="border-b border-line px-4 py-3">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <button role="menuitem" className="flex w-full items-center gap-2.5 px-4 py-2.5 text-[13px] hover:bg-surface-2" onClick={() => { setOpen(false); nav('/account'); }}><UserCog className="h-4 w-4 text-muted" />Account & security</button>
          <button role="menuitem" className="flex w-full items-center gap-2.5 px-4 py-2.5 text-[13px] text-bad hover:bg-surface-2" onClick={async () => { setOpen(false); await logout(); nav('/login'); }}><LogOut className="h-4 w-4" />Sign out</button>
        </div>
      )}
    </div>
  );
}
