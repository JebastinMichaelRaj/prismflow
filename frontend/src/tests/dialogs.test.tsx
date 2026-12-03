import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderAt } from './helpers';

vi.mock('../context/LiveContext', () => ({ useLive: () => ({ meta: { categories: [], priorities: [] } }) }));
import { ReasonDialog, TestResultDialog } from '../features/tickets/Dialogs';
import type { TicketDetail } from '../types';

const ticket = { ticketId: 'PRISM-0044', resolution: { summary: 'Replaced canvas call' } } as unknown as TicketDetail;

describe('ReasonDialog', () => {
  it('will not submit a missing or too-short reason', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderAt(<ReasonDialog open onClose={() => undefined} title="Reject ticket" confirmLabel="Reject" onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(await screen.findByText(/at least 3 characters/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/reason/i), { target: { value: 'Out of scope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('Out of scope'));
  });
  it('keeps the dialog open and shows the server error when the request fails', async () => {
    const onClose = vi.fn();
    const onSubmit = vi.fn().mockRejectedValue({ isAxiosError: true, response: { status: 422, data: { error: { code: 'UNPROCESSABLE', message: 'Invalid status transition: NEW → RESOLVED' } } } });
    renderAt(<ReasonDialog open onClose={onClose} title="Hold" confirmLabel="Confirm" onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText(/reason/i), { target: { value: 'Waiting for vendor' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText(/invalid status transition/i)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('TestResultDialog', () => {
  const setup = () => { const onSubmit = vi.fn().mockResolvedValue(undefined); renderAt(<TestResultDialog open onClose={() => undefined} ticket={ticket} onSubmit={onSubmit} />); return onSubmit; };

  it('shows the developer’s resolution for context', () => { setup(); expect(screen.getByText('Replaced canvas call')).toBeInTheDocument(); });

  it('requires comments and explains why a failure needs them', async () => {
    const onSubmit = setup();
    fireEvent.click(screen.getByLabelText('Failed'));
    fireEvent.click(screen.getByRole('button', { name: /return to developer/i }));
    expect(await screen.findByText(/explain what failed/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('refuses PASSED while a test case is marked failed', async () => {
    const onSubmit = setup();
    fireEvent.change(screen.getByLabelText('Test case 1 name'), { target: { value: 'Safari render' } });
    fireEvent.click(screen.getByText('Pass'));
    fireEvent.change(screen.getByLabelText(/testing comments/i), { target: { value: 'Looks fine overall' } });
    fireEvent.click(screen.getByRole('button', { name: /approve ticket/i }));
    expect(await screen.findByText(/cannot pass while a test case is marked as failed/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits a pass with its test cases', async () => {
    const onSubmit = setup();
    fireEvent.change(screen.getByLabelText('Test case 1 name'), { target: { value: 'Chrome render' } });
    fireEvent.change(screen.getByLabelText(/testing comments/i), { target: { value: 'All browsers verified' } });
    fireEvent.click(screen.getByRole('button', { name: /approve ticket/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ result: 'PASSED', comments: 'All browsers verified', testCases: [{ name: 'Chrome render', passed: true, notes: undefined }] }));
  });

  it('submits a failure with the failing case', async () => {
    const onSubmit = setup();
    fireEvent.click(screen.getByLabelText('Failed'));
    fireEvent.change(screen.getByLabelText('Test case 1 name'), { target: { value: 'Totals row' } });
    fireEvent.click(screen.getByText('Pass')); // flips the case to Fail
    fireEvent.change(screen.getByLabelText(/testing comments/i), { target: { value: 'Totals are 4% off' } });
    fireEvent.click(screen.getByRole('button', { name: /return to developer/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ result: 'FAILED', testCases: [expect.objectContaining({ name: 'Totals row', passed: false })] })));
  });
});
