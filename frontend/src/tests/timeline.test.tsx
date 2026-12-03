import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeUser, renderAt } from './helpers';

const api = vi.hoisted(() => ({ history: vi.fn(), verifyHistory: vi.fn() }));
vi.mock('../services/endpoints', () => ({ ticketApi: api }));
let role: 'ADMIN' | 'USER' = 'ADMIN';
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: makeUser(role) }) }));
vi.mock('../context/LiveContext', () => ({ useLive: () => ({ liveTick: 0 }) }));
import { Timeline } from '../features/history/Timeline';

const e = (seq: number, eventType: string, description: string, extra = {}) => ({ id: `h${seq}`, ticketId: 'PRISM-0041', seq, eventType, description, previousValue: null, newValue: null, performer: { id: 'u', name: 'Morgan Hale', role: 'ADMIN' }, attachment: null, visibility: 'PUBLIC', createdAt: '2026-06-01T10:00:00Z', ...extra });
const rows = [e(1, 'TICKET_CREATED', 'Ticket created in Backend'), e(2, 'REASSIGNED', 'Reassigned from A to B', { previousValue: 'A', newValue: 'B', hash: 'abc', prevHash: 'GENESIS' })];

describe('history timeline', () => {
  beforeEach(() => { api.history.mockReset(); api.verifyHistory.mockReset(); api.history.mockResolvedValue({ items: rows, meta: { page: 1, limit: 200, total: 2, pages: 1 } }); role = 'ADMIN'; });

  it('renders a chronological, labelled timeline with performer, role and exact time', async () => {
    renderAt(<Timeline ticketId="PRISM-0041" />);
    expect(await screen.findByText('Ticket created')).toBeInTheDocument();
    expect(screen.getByText('Reassigned')).toBeInTheDocument();
    expect(screen.getAllByText('Morgan Hale').length).toBe(2);
    expect(screen.getAllByText('Admin').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/#[12]/).length).toBe(2);
  });

  it('applies the group filter through the API and can clear it', async () => {
    renderAt(<Timeline ticketId="PRISM-0041" />);
    await screen.findByText('Ticket created');
    fireEvent.click(screen.getByRole('button', { name: 'Assignments' }));
    await waitFor(() => expect(api.history).toHaveBeenLastCalledWith('PRISM-0041', expect.objectContaining({ group: 'assignments' })));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(api.history).toHaveBeenLastCalledWith('PRISM-0041', expect.objectContaining({ group: undefined })));
  });

  it('expands event details including previous / new values and the hash for admins', async () => {
    renderAt(<Timeline ticketId="PRISM-0041" />);
    await screen.findByText('Reassigned');
    fireEvent.click(screen.getAllByRole('button', { name: /details/i })[0]);
    expect(await screen.findByText('Previous')).toBeInTheDocument();
    expect(screen.getByText(/sha256 abc/)).toBeInTheDocument();
  });

  it('lets admins verify chain integrity and reports a broken chain', async () => {
    api.verifyHistory.mockResolvedValue({ valid: false, checked: 2, brokenAtSeq: 2 });
    renderAt(<Timeline ticketId="PRISM-0041" />);
    await screen.findByText('Ticket created');
    fireEvent.click(screen.getByRole('button', { name: /verify integrity/i }));
    expect(await screen.findByText(/integrity check failed/i)).toBeInTheDocument();
  });

  it('hides integrity tooling from end users', async () => {
    role = 'USER';
    renderAt(<Timeline ticketId="PRISM-0041" />);
    await screen.findByText('Ticket created');
    expect(screen.queryByRole('button', { name: /verify integrity/i })).not.toBeInTheDocument();
  });

  it('shows an empty state when filters match nothing', async () => {
    api.history.mockResolvedValue({ items: [], meta: { page: 1, limit: 200, total: 0, pages: 1 } });
    renderAt(<Timeline ticketId="PRISM-0041" />);
    expect(await screen.findByText('No history yet')).toBeInTheDocument();
  });
});
