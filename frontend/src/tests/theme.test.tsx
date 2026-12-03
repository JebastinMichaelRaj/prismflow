import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, THEME_KEY, useTheme } from '../context/ThemeContext';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: null, logout: vi.fn() }) }));
vi.mock('../context/LiveContext', () => ({ useLive: () => ({ notifications: [], unread: 3, markRead: vi.fn(), markAllRead: vi.fn() }) }));

import { Topbar } from '../components/layout/Topbar';

const Probe = () => { const { theme } = useTheme(); return <span data-testid="t">{theme}</span>; };
const app = () => (
  <ThemeProvider><MemoryRouter><Topbar onOpenMobile={() => undefined} collapsed={false} onToggleCollapse={() => undefined} /><Probe /></MemoryRouter></ThemeProvider>
);

describe('light / dark theme', () => {
  beforeEach(() => { document.documentElement.classList.remove('dark'); localStorage.clear(); });

  it('starts light, toggles with the Sun/Moon button, and persists in localStorage', () => {
    render(app());
    expect(screen.getByTestId('t')).toHaveTextContent('light');
    fireEvent.click(screen.getByRole('button', { name: /switch to dark mode/i }));
    expect(screen.getByTestId('t')).toHaveTextContent('dark');
    expect(document.documentElement).toHaveClass('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: /switch to light mode/i }));
    expect(document.documentElement).not.toHaveClass('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
  });

  it('restores the saved choice on a fresh load', () => {
    localStorage.setItem(THEME_KEY, 'dark');
    render(app());
    expect(screen.getByTestId('t')).toHaveTextContent('dark');
    expect(document.documentElement).toHaveClass('dark');
    expect(screen.getByRole('button', { name: /switch to light mode/i })).toBeInTheDocument();
  });

  it('shows the unread notification counter in the topbar', () => {
    render(app());
    expect(screen.getByRole('button', { name: /notifications, 3 unread/i })).toBeInTheDocument();
  });
});
