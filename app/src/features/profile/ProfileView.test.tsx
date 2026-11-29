import React from 'react';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockRpc, renderWithProviders } from '../../test/e2e/harness';
import { ProfileView } from './ProfileView';

const profile = { id: 1, full_name: 'Sinta Nabila', major: 'Informatika', batch_year: 2024, bio: 'Belajar jaringan.', academic_interests: [], skills: [], contact_info: {} };

describe('ProfileView', () => {
  beforeEach(() => {
    cleanup();
    window.localStorage.clear();
    mockRpc.install();
    mockRpc.reset();
    mockRpc.setResponse('list_subjects', { subjects: [{ id: 7, name: 'Ilmu Komputer' }] });
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes('/profiles/me') ? Promise.resolve(Response.json({ profile })) : real(input, init),
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    mockRpc.uninstall();
  });

  it('shows your name and honest numbers: nobody can follow you yet', async () => {
    renderWithProviders(<ProfileView />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Sinta Nabila' })).toBeTruthy();
    expect(screen.getByText('pengikut').parentElement?.textContent).toBe('0pengikut');
    expect(screen.getByRole('heading', { name: 'Bagikan foto atau video pertamamu' })).toBeTruthy();
  });

  it('previews a new look straight away and drops it on close', async () => {
    renderWithProviders(<ProfileView />);
    await screen.findByRole('heading', { level: 1, name: 'Sinta Nabila' });
    fireEvent.click(screen.getByRole('button', { name: 'Hias profil' }));
    const editor = screen.getByRole('dialog', { name: 'Hias profil' });
    const profileBox = () => document.querySelector('[data-shape]') as HTMLElement;
    fireEvent.click(within(editor).getByRole('tab', { name: 'Foto' }));
    fireEvent.click(within(editor).getByRole('button', { name: 'Segi enam' }));
    expect(profileBox().dataset.shape).toBe('hexagon');
    fireEvent.click(within(editor).getByRole('tab', { name: 'Bagian' }));
    fireEvent.click(within(editor).getByRole('checkbox', { name: 'Angka pengikut' }));
    expect(screen.queryByText('pengikut')).toBeNull();
    fireEvent.click(within(editor).getByRole('button', { name: 'Tutup' }));
    expect(profileBox().dataset.shape).toBe('circle');
    expect(screen.getByText('pengikut')).toBeTruthy();
  });

  it('shows your subjects as highlights and keeps study details one tab away', async () => {
    renderWithProviders(<ProfileView />);
    expect((await screen.findByRole('link', { name: /Ilmu Komputer/ })).getAttribute('href')).toBe('/materi/semua?s=7');
    fireEvent.click(screen.getByRole('tab', { name: 'Belajar' }));
    expect(screen.getByRole('heading', { name: 'Lingkungan belajar' })).toBeTruthy();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });
});
