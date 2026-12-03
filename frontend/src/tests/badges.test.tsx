import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PriorityBadge, SlaBadge, StatusBadge } from '../components/ui/Badges';
import { LifecycleRail } from '../features/tickets/LifecycleRail';
import { STATUSES } from '../types';

describe('status presentation', () => {
  it('has a consistent badge for every lifecycle status', () => {
    for (const s of STATUSES) {
      const { container, unmount } = render(<StatusBadge status={s} />);
      expect(container.querySelector(`[data-st="${s}"]`)).toBeTruthy();
      unmount();
    }
  });
  it('labels priority and SLA', () => {
    render(<><PriorityBadge priority="CRITICAL" /><SlaBadge sla="OVERDUE" /></>);
    expect(screen.getByText('Critical')).toBeInTheDocument();
    expect(screen.getByText('Overdue')).toBeInTheDocument();
  });
  it('marks the current lifecycle step and completed steps', () => {
    render(<LifecycleRail status="CODE_REVIEW" />);
    expect(screen.getByRole('list', { name: /lifecycle progress/i })).toBeInTheDocument();
    expect(screen.getByText('Code review').closest('li')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByText('Assigned').closest('li')).not.toHaveAttribute('aria-current');
  });
  it('explains side states like on-hold', () => {
    render(<LifecycleRail status="ON_HOLD" holdPrev="IN_PROGRESS" />);
    expect(screen.getByText(/was in progress/i)).toBeInTheDocument();
  });
});
