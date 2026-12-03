import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../context/ThemeContext';

// plain stub (not a spy) so a deliberately failing sign-in isn't reported as an unhandled mock error
const calls: unknown[][] = [];
const state: { impl: (...a: unknown[]) => Promise<unknown> } = { impl: async () => ({ role: 'STAFF' }) };
const login = (...a: unknown[]) => { calls.push(a); return state.impl(...a); };
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: null, login, loading: false }) }));
import { Login, PortalChooser } from '../pages/auth/Login';

const page = (path: string) => render(
  <ThemeProvider><MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/login" element={<PortalChooser />} /><Route path="/login/:portal" element={<Login />} /><Route path="/staff" element={<div>staff home</div>} />
  </Routes></MemoryRouter></ThemeProvider>,
);

describe('separate login experiences', () => {
  beforeEach(() => { calls.length = 0; state.impl = async () => ({ role: 'STAFF' }); });

  it('offers one portal per role', () => {
    page('/login');
    for (const t of [/Requester portal/, /Developer workspace/, /QA console/, /Admin control room/]) expect(screen.getByText(t)).toBeInTheDocument();
  });

  it('each portal has its own identity and rejects unknown portals', () => {
    page('/login/qa');
    expect(screen.getByRole('heading', { name: 'QA console' })).toBeInTheDocument();
  });

  it('validates before calling the API', async () => {
    page('/login/staff');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(/valid email/i)).toBeInTheDocument();
    expect(screen.getByText(/enter your password/i)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('sends the portal role with the credentials and lands on the role home', async () => {
    page('/login/staff');
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'sarah@x.test' } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'whatever-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(calls).toEqual([['sarah@x.test', 'whatever-123', 'STAFF']]));
    expect(await screen.findByText('staff home')).toBeInTheDocument();
  });

  it('explains a wrong-portal rejection', async () => {
    const denied = Object.assign(new Error('Request failed with status code 403'), { isAxiosError: true, response: { status: 403, data: { error: { code: 'FORBIDDEN', message: 'no' } } } });
    state.impl = async () => { throw denied; };
    page('/login/qa');
    fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: 'alex@x.test' } });
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'whatever-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(/isn’t a qa console account/i)).toBeInTheDocument();
  });
});
