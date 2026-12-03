import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeUser, renderAt } from './helpers';
import type { TicketDetail } from '../types';

const api = vi.hoisted(() => ({ comments: vi.fn(), notes: vi.fn(), readComments: vi.fn(), readNotes: vi.fn(), addComment: vi.fn(), addNote: vi.fn(), upload: vi.fn(), download: vi.fn() }));
vi.mock('../services/endpoints', () => ({ ticketApi: api }));
let role: 'USER' | 'STAFF' = 'USER';
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: makeUser(role) }) }));
vi.mock('../context/LiveContext', () => ({ useLive: () => ({ liveTick: 0 }) }));
import { Discussion } from '../features/discussion/Discussion';

const t = { ticketId: 'PRISM-0041', creator: { name: 'Alex Rivera' }, flags: { canComment: true, canNote: role !== 'USER' } } as unknown as TicketDetail;
const comment = { id: 'c1', body: 'Public hello', author: { id: 'a', name: 'Sarah', role: 'STAFF' }, replyTo: null, attachments: [], infoRequest: false, unread: false, createdAt: new Date().toISOString() };

describe('Discussion: public comments vs internal notes', () => {
  beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); api.comments.mockResolvedValue([comment]); api.notes.mockResolvedValue([{ ...comment, id: 'n1', body: 'Secret internal finding' }]); });

  it('never offers or requests internal notes for end users', async () => {
    role = 'USER';
    renderAt(<Discussion ticket={{ ...t, flags: { ...t.flags, canNote: false } } as TicketDetail} />);
    expect(await screen.findByText('Public hello')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /internal notes/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/secret internal finding/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/request more information/i)).not.toBeInTheDocument();
    expect(api.notes).not.toHaveBeenCalled();
  });

  it('gives the team both tabs and the info-request option', async () => {
    role = 'STAFF';
    renderAt(<Discussion ticket={{ ...t, flags: { ...t.flags, canNote: true } } as TicketDetail} />);
    expect(await screen.findByRole('tab', { name: /internal notes/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /public comments/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/request more information/i)).toBeInTheDocument();
    await waitFor(() => expect(api.notes).toHaveBeenCalled());
  });
});
