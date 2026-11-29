import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { DashboardView } from './DashboardView';
import { dropCache } from '../../services/api/rpc';
import {
  renderWithProviders,
  mockRpc,
  defaultDashboardFixture,
  emptyDashboardFixture,
} from '../../test/e2e/harness';

/** The h1 is the time-of-day greeting ("Selamat sore."), so tests match the pattern, not a fixed word. */
const GREETING = /^Selamat (pagi|siang|sore|malam)\.$/;

describe('DashboardView Component', () => {
  beforeEach(() => {
    cleanup();
    dropCache();
    mockRpc.install();
    mockRpc.reset();
  });

  afterEach(() => {
    cleanup();
    dropCache();
    mockRpc.uninstall();
    vi.restoreAllMocks();
  });

  it('renders loading skeleton while fetching dashboard data', () => {
    mockRpc.setDelay('dashboard', 500);
    renderWithProviders(<DashboardView />);

    expect(screen.getByLabelText('Memuat beranda')).toBeTruthy();
  });

  it('renders error state and retries on failure', async () => {
    mockRpc.setError('dashboard', {
      status: 500,
      code: 'server_error',
      message: 'Koneksi gagal ke server.',
    });

    renderWithProviders(<DashboardView />);

    await waitFor(() => {
      expect(screen.getByText('Gagal Memuat Beranda')).toBeTruthy();
      expect(screen.getByText('Koneksi gagal ke server.')).toBeTruthy();
    });

    // Clear error and click retry
    dropCache();
    mockRpc.clearError('dashboard');
    mockRpc.setResponse('dashboard', defaultDashboardFixture);

    const retryBtn = screen.getByRole('button', { name: /coba lagi/i });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: GREETING })).toBeTruthy();
    });
  });

  it('renders honest empty state when no documents exist', async () => {
    mockRpc.setResponse('dashboard', emptyDashboardFixture);

    renderWithProviders(<DashboardView />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: GREETING })).toBeTruthy();
      expect(screen.getByText('Belum ada materi belajar')).toBeTruthy();
    });

    const uploadBtn = screen.getByRole('link', { name: 'Unggah Materi Pertama' });
    expect(uploadBtn).toBeTruthy();
  });

  it('shows the streak, recent materials, today’s tasks and the weakest topic from real data', async () => {
    mockRpc.setResponse('dashboard', defaultDashboardFixture);
    renderWithProviders(<DashboardView />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: GREETING })).toBeTruthy();
      expect(screen.getByRole('heading', { level: 2, name: /7s*hari beruntun/ })).toBeTruthy();
      expect(screen.getByRole('link', { name: /Pengantar Jaringan Komputer & OSI Layer/ })).toBeTruthy();
      expect(screen.getByText(/Transport Layer Protocols/)).toBeTruthy();
    });
  });

  it('lists cards that are due, read from the server’s counts', async () => {
    mockRpc.setResponse('dashboard', defaultDashboardFixture);
    mockRpc.setResponse('cards_stats', { counts: { total: 9, due: 4, new: 1, learning: 2, mature: 2 }, documents: [] });
    renderWithProviders(<DashboardView />);

    expect(await screen.findByRole('button', { name: 'Ulangi 4 kartu' })).toBeTruthy();
  });

  it('says plainly that the community is a preview with sample posts', async () => {
    mockRpc.setResponse('dashboard', defaultDashboardFixture);
    renderWithProviders(<DashboardView />);

    expect(await screen.findByText(/Pratinjau reels komunitas berisi kiriman contoh/)).toBeTruthy();
  });

  it('never shows lifetime study time as "today" when the server sent no today block', async () => {
    // The fixture has 290 minutes of lifetime study and no streak.today. The old view showed that
    // as today's progress; the honest answer is a dash.
    mockRpc.setResponse('dashboard', defaultDashboardFixture);
    renderWithProviders(<DashboardView />);

    const tile = await screen.findByRole('group', { name: 'Belajar hari ini' });
    expect(tile.textContent).toContain('–');
    expect(tile.textContent).not.toMatch(/jam/);
    expect(tile.textContent).toContain('Target harian belum tersedia');
  });

  it('shows real today progress and the goal from streak.today', async () => {
    mockRpc.setResponse('dashboard', {
      ...defaultDashboardFixture,
      streak: {
        current: 7,
        today: { day: '2026-11-10', seconds: 1500, goal_seconds: 1800, quizzes: 1, done: false },
      },
    });
    renderWithProviders(<DashboardView />);

    const tile = await screen.findByRole('group', { name: 'Belajar hari ini' });
    expect(tile.textContent).toContain('25 mnt');
    expect(tile.textContent).toContain('Target harian 30 mnt');
    // The donut states the same fact in words, not just as an arc.
    expect(screen.getByRole('img', { name: 'Belajar 25 mnt dari target 30 mnt hari ini' })).toBeTruthy();
  });

  it('renders continue button for last recent document', async () => {
    mockRpc.setResponse('dashboard', defaultDashboardFixture);

    renderWithProviders(<DashboardView />);

    await waitFor(() => {
      expect(screen.getByText('Pengantar Jaringan Komputer & OSI Layer')).toBeTruthy();
    });

    const continueBtn = screen.getByRole('button', {
      name: /Lanjutkan: Pengantar Jaringan Komputer/i,
    });
    expect(continueBtn).toBeTruthy();
  });

  it('renders weak questions action button when weak count is greater than zero', async () => {
    mockRpc.setResponse('dashboard', defaultDashboardFixture);

    renderWithProviders(<DashboardView />);

    await waitFor(() => {
      expect(screen.getByText(/Ulangi 5 soal lemah/i)).toBeTruthy();
    });

    const weakBtn = screen.getByRole('button', { name: /Ulangi 5 soal lemah/i });
    expect(weakBtn).toBeTruthy();
  });
});
