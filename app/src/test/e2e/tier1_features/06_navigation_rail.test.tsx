import { cleanup, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dock } from '../../../components/layout/Dock';
import { TopBar } from '../../../components/layout/TopBar';
import { MoreView } from '../../../features/platform';
import { mockRpc, renderWithProviders, unstubTauri } from '../harness';

describe('Feature 6: Navigation Bar', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockRpc.install();
    mockRpc.reset();
  });

  afterEach(() => {
    cleanup();
    mockRpc.uninstall();
    unstubTauri();
    vi.restoreAllMocks();
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it('06.1 - The bar and the "Lainnya" page carry every product destination', () => {
    renderWithProviders(<Dock />);
    const nav = screen.getByRole('navigation', { name: 'Navigasi Utama' });
    for (const name of [/beranda/i, /materi/i, /komunitas/i, /peluang/i, /game/i, /lainnya/i]) {
      expect(within(nav).getByRole('link', { name })).toBeTruthy();
    }
    cleanup();

    renderWithProviders(<MoreView />);
    for (const name of [/^kuis/i, /soal lemah/i, /kartu belajar/i, /progres/i, /pengaturan/i, /profil/i, /bantuan/i]) {
      expect(screen.getByRole('link', { name })).toBeTruthy();
    }
  });

  it('06.2 - Active Link State Highlighting', () => {
    renderWithProviders(<Dock />, { route: '/materi' });
    expect(screen.getByRole('link', { name: /materi/i }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: /beranda/i }).getAttribute('aria-current')).toBeNull();
  });

  it('06.3 - Destinations without a service are marked, never hidden or faked', () => {
    renderWithProviders(<MoreView />);
    expect(screen.getByRole('link', { name: /pesan/i }).textContent).toMatch(/belum tersedia/i);
  });

  it('06.4 - Brand link lives in the top bar and goes home', () => {
    renderWithProviders(<TopBar />);
    const brandLink = screen.getByTitle('Beranda Stuby');
    expect(brandLink.getAttribute('href')).toBe('/');
    expect(brandLink.textContent).toContain('stuby');
  });
});
