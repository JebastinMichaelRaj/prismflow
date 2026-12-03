import { render } from '@testing-library/react';
import { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { ToastProvider } from '../context/ToastContext';
import type { AuthUser, Role } from '../types';

export const makeUser = (role: Role, over: Partial<AuthUser> = {}): AuthUser => ({
  id: `u-${role}`, name: `Test ${role}`, email: `${role.toLowerCase()}@x.test`, role, title: null, department: null, avatarColor: '#6366f1', permissions: [], ...over,
});

/** Mocks the auth + live contexts so components can be rendered in isolation. */
export function mockContexts(role: Role | null, meta: unknown = null) {
  const user = role ? makeUser(role) : null;
  vi.doMock('../context/AuthContext', () => ({ useAuth: () => ({ user, loading: false, can: () => true, login: vi.fn(), logout: vi.fn(), register: vi.fn(), reloadUser: vi.fn() }) }));
  vi.doMock('../context/LiveContext', () => ({ useLive: () => ({ notifications: [], unread: 0, markRead: vi.fn(), markAllRead: vi.fn(), reload: vi.fn(), liveTick: 0, meta, reloadMeta: vi.fn() }) }));
  return user;
}

export const renderAt = (ui: ReactElement, path = '/') => render(<ToastProvider><MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter></ToastProvider>);
