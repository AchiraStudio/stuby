import React from 'react';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mockRpc, renderWithProviders } from '../../test/e2e/harness';
import { AuthorView } from './AuthorView';
import { CommunityView } from './CommunityView';

const view = (route = '/komunitas') =>
  renderWithProviders(
    <Routes>
      <Route path="/komunitas" element={<CommunityView />} />
      <Route path="/komunitas/u/:handle" element={<AuthorView />} />
    </Routes>,
    { route },
  );

const firstPost = () => document.querySelector('[data-post="s-handshake"]') as HTMLElement;

describe('Community reels preview', () => {
  beforeEach(() => {
    cleanup();
    window.localStorage.clear();
    mockRpc.install();
    mockRpc.reset();
  });
  afterEach(() => {
    cleanup();
    mockRpc.uninstall();
  });

  it('labels every sample post as a sample, and ends with a stop instead of looping', () => {
    view();
    expect(within(firstPost()).getByText('Contoh')).toBeTruthy();
    expect(screen.getAllByText('Contoh')).toHaveLength(6);
    expect(screen.getByRole('region', { name: 'Jeda belajar' })).toBeTruthy();
  });

  it('tapping a name opens that person’s profile', async () => {
    view();
    fireEvent.click(within(firstPost()).getByRole('link', { name: /Dina/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Dina' })).toBeTruthy();
    expect(screen.getByText(/orang ini tidak nyata/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ikuti' })).toBeTruthy();
  });

  it('likes once, and remembers it', () => {
    view();
    const like = () => within(firstPost()).getByRole('button', { name: 'Suka' });
    expect(like().textContent).toBe('214');
    fireEvent.click(like());
    expect(like().textContent).toBe('215');
    cleanup();
    view();
    expect(like().getAttribute('aria-pressed')).toBe('true');
  });

  it('opens a comments sheet, adds a comment kept on this device, and closes with Escape', () => {
    view();
    fireEvent.click(within(firstPost()).getByRole('button', { name: 'Komentar' }));
    const sheet = screen.getByRole('dialog', { name: 'Komentar' });
    fireEvent.change(within(sheet).getByRole('textbox'), { target: { value: 'Jelas sekali' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Kirim' }));
    expect(within(sheet).getByText('Jelas sekali')).toBeTruthy();
    expect(window.localStorage.getItem('stuby.community')).toContain('Jelas sekali');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(firstPost()).getByRole('button', { name: 'Komentar' }).textContent).toBe('3');
  });

  it('the questions tab says it is not open and shows no posts', () => {
    view('/komunitas?tab=questions');
    expect(screen.getByRole('heading', { name: 'Tanya jawab belum dibuka' })).toBeTruthy();
    expect(document.querySelector('[data-post]')).toBeNull();
  });
});
