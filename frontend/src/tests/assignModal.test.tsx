import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderAt } from './helpers';
import type { Recommendation } from '../types';

const rec = (o: Partial<Recommendation> & { userId: string; name: string }): Recommendation => ({
  user: { id: o.userId, name: o.name, title: 'Engineer', avatarColor: '#6366f1' }, skills: [{ name: 'React', level: 90 }], skillMatch: 80, matchedSkills: ['React'], missingSkills: [],
  score: 70, breakdown: {}, totalAssigned: 5, activeCount: 1, completedCount: 4, maxCapacity: 4, availableCapacity: 3, workloadPercent: 25, availability: 'AVAILABLE',
  eligible: true, blockers: [], bestMatch: false, rank: 1, ...o,
});
const recs: Recommendation[] = [
  rec({ userId: 'best', name: 'Elena Best', bestMatch: true, skillMatch: 96.5 }),
  rec({ userId: 'ok', name: 'Marcus Okay', skillMatch: 40, score: 40 }),
  rec({ userId: 'leave', name: 'Devon Away', availability: 'ON_LEAVE', eligible: false, blockers: ['UNAVAILABLE'], skillMatch: 99 }),
];

const api = vi.hoisted(() => ({ recommendations: vi.fn(), assign: vi.fn(), assignTester: vi.fn(), assignBulk: vi.fn() }));
vi.mock('../services/endpoints', () => ({ ticketApi: api }));
vi.mock('../context/LiveContext', () => ({ useLive: () => ({ liveTick: 0 }) }));
import { AssignModal } from '../features/assignment/AssignModal';

const open = (over: { assignee?: string | null; tickets?: string[] } = {}) => {
  api.recommendations.mockResolvedValue({ ticket: { id: 't', ticketId: 'PRISM-0001', category: 'Frontend', priority: 'HIGH', requiredSkills: [{ name: 'React', level: 80 }], assignee: over.assignee ?? null, tester: null }, recommendations: recs });
  const onDone = vi.fn(); const onClose = vi.fn();
  renderAt(<AssignModal open onClose={onClose} tickets={over.tickets ?? ['PRISM-0001']} kind="DEV" onDone={onDone} />);
  return { onDone, onClose };
};

describe('AssignModal', () => {
  beforeEach(() => Object.values(api).forEach((f) => f.mockReset()));

  it('shows real skill-match percentages, the BEST MATCH label and workload metrics', async () => {
    open();
    expect(await screen.findByText('BEST MATCH')).toBeInTheDocument();
    expect(screen.getByText('97% skill match')).toBeInTheDocument(); // 96.5 rounded
    expect(screen.getByText('40% skill match')).toBeInTheDocument();
    expect(screen.getAllByText(/1 \/ 4 active/).length).toBe(3);
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
  });

  it('keeps Assign disabled until someone is selected, then assigns with the chosen person and details', async () => {
    api.assign.mockResolvedValue({});
    const { onDone } = open();
    await screen.findByText('BEST MATCH');
    expect(screen.getByRole('button', { name: /^Assign developer$/ })).toBeDisabled();
    fireEvent.click(within(screen.getByTestId('rec-best')).getByRole('button', { name: /select/i }));
    fireEvent.change(screen.getByLabelText(/assignment instructions/i), { target: { value: 'Mind Safari' } });
    fireEvent.click(screen.getByRole('button', { name: /^Assign developer$/ }));
    await waitFor(() => expect(api.assign).toHaveBeenCalledWith('PRISM-0001', expect.objectContaining({ assigneeId: 'best', instructions: 'Mind Safari' })));
    expect(api.assign.mock.calls[0][1].override).toBeUndefined();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it('rejects a deadline in the past before calling the API', async () => {
    open();
    await screen.findByText('BEST MATCH');
    fireEvent.click(within(screen.getByTestId('rec-best')).getByRole('button', { name: /select/i }));
    fireEvent.change(screen.getByLabelText(/assignment deadline/i), { target: { value: '2001-01-01T10:00' } });
    fireEvent.click(screen.getByRole('button', { name: /^Assign developer$/ }));
    expect(await screen.findByText(/deadline must be in the future/i)).toBeInTheDocument();
    expect(api.assign).not.toHaveBeenCalled();
  });

  it('blocks unavailable staff until an override with a reason is given', async () => {
    api.assign.mockResolvedValue({});
    open();
    await screen.findByText('BEST MATCH');
    fireEvent.click(within(screen.getByTestId('rec-leave')).getByRole('button', { name: /select/i }));
    expect(await screen.findByText(/is unavailable/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Assign developer$/ }));
    expect(await screen.findByText(/tick “override”/i)).toBeInTheDocument();
    expect(api.assign).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText(/override and assign anyway/i));
    fireEvent.click(screen.getByRole('button', { name: /^Assign developer$/ }));
    expect(await screen.findByText(/explain the override/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/override reason/i), { target: { value: 'Covering an incident' } });
    fireEvent.click(screen.getByRole('button', { name: /^Assign developer$/ }));
    await waitFor(() => expect(api.assign).toHaveBeenCalledWith('PRISM-0001', expect.objectContaining({ assigneeId: 'leave', override: true, overrideReason: 'Covering an incident' })));
  });

  it('asks for confirmation before reassigning, and sends confirmReassign only after it', async () => {
    api.assign.mockResolvedValue({});
    open({ assignee: 'ok' });
    await screen.findByText('BEST MATCH');
    expect(within(screen.getByTestId('rec-ok')).getByRole('button', { name: /currently assigned/i })).toBeDisabled();
    fireEvent.click(within(screen.getByTestId('rec-best')).getByRole('button', { name: /select/i }));
    fireEvent.click(screen.getByRole('button', { name: /review reassignment/i }));
    expect(await screen.findByText(/reassign to elena best\?/i)).toBeInTheDocument();
    expect(api.assign).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/reason \(optional\)/i), { target: { value: 'Better fit' } });
    fireEvent.click(screen.getByRole('button', { name: /confirm reassignment/i }));
    await waitFor(() => expect(api.assign).toHaveBeenCalledWith('PRISM-0001', expect.objectContaining({ assigneeId: 'best', confirmReassign: true, reassignReason: 'Better fit' })));
  });

  it('uses the bulk endpoint for several tickets', async () => {
    api.assignBulk.mockResolvedValue({ results: [], succeeded: 2, failed: 0 });
    open({ tickets: ['PRISM-0001', 'PRISM-0002'] });
    await screen.findByText('BEST MATCH');
    fireEvent.click(within(screen.getByTestId('rec-best')).getByRole('button', { name: /select/i }));
    fireEvent.click(screen.getByRole('button', { name: /assign 2 tickets/i }));
    await waitFor(() => expect(api.assignBulk).toHaveBeenCalledWith(expect.objectContaining({ tickets: ['PRISM-0001', 'PRISM-0002'], assigneeId: 'best' })));
    expect(api.assign).not.toHaveBeenCalled();
  });

  it('shows the server’s reason when the assignment is refused', async () => {
    api.assign.mockRejectedValue({ isAxiosError: true, response: { status: 409, data: { error: { code: 'ASSIGNMENT_BLOCKED', message: 'Marcus Okay cannot take this ticket: at capacity' } } } });
    open();
    await screen.findByText('BEST MATCH');
    fireEvent.click(within(screen.getByTestId('rec-ok')).getByRole('button', { name: /select/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Assign developer$/ }));
    expect(await screen.findByText(/cannot take this ticket: at capacity/i)).toBeInTheDocument();
  });
});
import { within } from '@testing-library/react';
