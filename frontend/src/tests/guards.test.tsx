import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let current: { user: unknown; loading: boolean } = { user: null, loading: false };
vi.mock('../context/AuthContext', () => ({ useAuth: () => current }));
import { GuestOnly, RequireAuth } from '../routes/guards';

const tree = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/login" element={<div>login page</div>} />
      <Route path="/admin" element={<div>admin home</div>} />
      <Route path="/portal" element={<div>user home</div>} />
      <Route element={<RequireAuth roles={['ADMIN']} />}><Route path="/admin/secret" element={<div>admin secret</div>} /></Route>
      <Route element={<GuestOnly />}><Route path="/register" element={<div>register page</div>} /></Route>
    </Routes>
  </MemoryRouter>,
);

describe('route guards (UX layer; the API enforces the real rules)', () => {
  beforeEach(() => { current = { user: null, loading: false }; });
  it('sends anonymous visitors to login', () => { tree('/admin/secret'); expect(screen.getByText('login page')).toBeInTheDocument(); });
  it('sends the wrong role to its own home', () => { current = { user: { role: 'USER' }, loading: false }; tree('/admin/secret'); expect(screen.getByText('user home')).toBeInTheDocument(); });
  it('admits the right role', () => { current = { user: { role: 'ADMIN' }, loading: false }; tree('/admin/secret'); expect(screen.getByText('admin secret')).toBeInTheDocument(); });
  it('waits while the session is being restored', () => { current = { user: null, loading: true }; tree('/admin/secret'); expect(screen.queryByText('login page')).not.toBeInTheDocument(); });
  it('keeps signed-in users out of the guest pages', () => { current = { user: { role: 'ADMIN' }, loading: false }; tree('/register'); expect(screen.getByText('admin home')).toBeInTheDocument(); });
});
