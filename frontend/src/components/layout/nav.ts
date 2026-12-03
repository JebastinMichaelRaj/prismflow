import { BarChart3, Bell, ClipboardList, FlaskConical, Gauge, GitBranchPlus, History, LayoutDashboard, Plus, Settings, ShieldCheck, Ticket, Users, UserCog } from 'lucide-react';
import type { ComponentType } from 'react';
import type { Role } from '../../types';

export interface NavItem { to: string; label: string; icon: ComponentType<{ className?: string }>; end?: boolean }

export const NAV: Record<Role, NavItem[]> = {
  ADMIN: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/tickets', label: 'All tickets', icon: Ticket },
    { to: '/admin/dispatch', label: 'Dispatch matrix', icon: GitBranchPlus },
    { to: '/admin/users', label: 'Users & staff', icon: Users },
    { to: '/admin/reports', label: 'Reports', icon: BarChart3 },
    { to: '/admin/audit', label: 'Audit log', icon: History },
    { to: '/admin/settings', label: 'Settings', icon: Settings },
  ],
  STAFF: [
    { to: '/staff', label: 'My workspace', icon: Gauge, end: true },
    { to: '/tickets', label: 'My tickets', icon: Ticket },
  ],
  TESTER: [
    { to: '/qa', label: 'QA dashboard', icon: FlaskConical, end: true },
    { to: '/tickets', label: 'Testing queue', icon: ClipboardList },
  ],
  USER: [
    { to: '/portal', label: 'My portal', icon: LayoutDashboard, end: true },
    { to: '/tickets', label: 'My tickets', icon: Ticket },
    { to: '/tickets/new', label: 'New ticket', icon: Plus },
  ],
};

export const COMMON_NAV: NavItem[] = [
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/account', label: 'Account & security', icon: UserCog },
];

export const ROLE_ICON: Record<Role, ComponentType<{ className?: string }>> = { ADMIN: ShieldCheck, STAFF: Gauge, TESTER: FlaskConical, USER: Ticket };
