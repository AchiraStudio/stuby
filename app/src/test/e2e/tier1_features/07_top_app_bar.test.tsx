import { cleanup, fireEvent, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TopBar } from '../../../components/layout/TopBar';
import { mockRpc, renderWithProviders, unstubTauri } from '../harness';

describe('Feature 7: Top Application Bar', () => {
  beforeEach(() => {
    mockRpc.install();
    mockRpc.reset();
  });

  afterEach(() => {
    cleanup();
    mockRpc.uninstall();
    unstubTauri();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('07.1 - Dynamic Route Title Propagation', () => {
    // On /materi
    const { unmount } = renderWithProviders(<TopBar />, { route: '/materi' });
    expect(screen.getByRole('banner').textContent).toContain('Materi');
    unmount();

    // On / the bar greets instead of naming the page
    renderWithProviders(<TopBar />, { route: '/' });
    expect(screen.getByRole('banner').textContent).toMatch(/Selamat (pagi|siang|sore|malam)\./);
  });

  it('07.2 - Search Trigger Accessibility & Keyboard Hint', () => {
    renderWithProviders(<TopBar />);

    const searchBtn = screen.getByRole('button', { name: 'Cari materi atau topik' });
    expect(searchBtn.getAttribute('title')).toContain('Ctrl+K');
  });

  it('07.3 - Search Click Callback Execution', () => {
    const onSearchClick = vi.fn();
    renderWithProviders(<TopBar onSearchClick={onSearchClick} />);

    const searchBtn = screen.getByRole('button', { name: 'Cari materi atau topik' });
    fireEvent.click(searchBtn);

    expect(onSearchClick).toHaveBeenCalledTimes(1);
  });

  it('07.4 - Inline Theme Mode Switcher', () => {
    renderWithProviders(<TopBar />, { theme: 'light' });

    const themeBtn = screen.getByRole('button', { name: /tema:/i });
    expect(themeBtn).toBeTruthy();
    expect(themeBtn.getAttribute('aria-label')).toMatch(/tema:\s*terang/i);

    fireEvent.click(themeBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('07.5 - No server-connection pill (the app works offline)', () => {
    renderWithProviders(<TopBar />);

    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByText(/server terhubung/i)).toBeNull();
  });
});
