import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../services/theme/ThemeContext';
import { ToastProvider } from '../ui/Toast';
import { Dock } from './Dock';
import {
  ALL_ENTRIES,
  DESKTOP_BAR_END,
  DESKTOP_BAR_START,
  MOBILE_TAB_MENUS,
  MORE_ENTRIES,
  MORE_PATH,
  MORE_PHONE_ONLY,
  PHONE_BAR,
  TUTOR_PATH,
} from './navigation';

function Where() {
  return <output data-testid="where">{useLocation().pathname}</output>;
}

/** `compact` = a phone-width screen (the dock switches to five tabs). */
function setCompact(compact: boolean) {
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: compact && q.includes('max-width: 768px'),
    media: q,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    onchange: null,
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

function renderDock(path = '/') {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Dock />
          <Where />
        </MemoryRouter>
      </ToastProvider>
    </ThemeProvider>,
  );
}

const holdFor = (el: Element, ms = 400) => {
  fireEvent.pointerDown(el, { pointerType: 'touch', clientX: 50, clientY: 50, button: 0 });
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  (document as any).elementFromPoint = vi.fn(() => null);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Bottom bar on desktop', () => {
  beforeEach(() => setCompact(false));

  it('shows the design’s destinations around the AI tutor input', () => {
    renderDock('/');
    const nav = screen.getByRole('navigation', { name: 'Navigasi Utama' });
    const hrefs = within(nav).getAllByRole('link').map((l) => l.getAttribute('href'));
    expect(hrefs).toEqual([...DESKTOP_BAR_START, ...DESKTOP_BAR_END].map((i) => i.path));
    expect(within(nav).getByRole('textbox', { name: 'Pertanyaan untuk tutor AI' })).toBeTruthy();
  });

  it('marks the current section, including pages that live inside it', () => {
    renderDock('/kuis');
    expect(screen.getByRole('link', { name: /materi/i }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: /beranda/i }).getAttribute('aria-current')).toBeNull();
  });

  it('sends a typed question to the AI tutor', () => {
    renderDock('/');
    const input = screen.getByRole('textbox', { name: 'Pertanyaan untuk tutor AI' });
    fireEvent.change(input, { target: { value: 'Apa itu TCP?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim pertanyaan' }));
    expect(screen.getByTestId('where').textContent).toBe('/asisten');
    expect((input as HTMLInputElement).value).toBe('');
  });

  it('stays put however long the page sits idle', () => {
    const { container } = renderDock('/');
    act(() => {
      vi.advanceTimersByTime(20000);
    });
    expect((container.querySelector('[data-app-bar]') as HTMLElement).className).not.toMatch(/hidden/);
  });

  it('is not drawn over a quiz or a game turn', () => {
    renderDock('/latihan/4');
    expect(screen.queryByRole('navigation', { name: 'Navigasi Utama' })).toBeNull();
  });
});

describe('Dock on a phone', () => {
  beforeEach(() => setCompact(true));

  it('shows five tabs, the AI tutor in the middle, and no desktop input', () => {
    renderDock('/');
    const nav = screen.getByRole('navigation', { name: 'Navigasi Utama' });
    const hrefs = within(nav).getAllByRole('link').map((l) => l.getAttribute('href'));
    expect(hrefs).toEqual(PHONE_BAR.map((i) => i.path));
    expect(hrefs[2]).toBe(TUTOR_PATH);
    expect(within(nav).queryByRole('textbox')).toBeNull();
  });

  it('a quick tap navigates and never opens the menu', () => {
    renderDock('/');
    const materi = screen.getByRole('link', { name: /materi/i });
    fireEvent.pointerDown(materi, { pointerType: 'touch', clientX: 50, clientY: 50 });
    act(() => {
      vi.advanceTimersByTime(120);
    });
    fireEvent.pointerUp(materi);
    fireEvent.click(materi);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.getByTestId('where').textContent).toBe('/materi');
  });

  it('holding a tab lifts that tab’s pages, and the release click does not navigate', () => {
    renderDock('/');
    const materi = screen.getByRole('link', { name: /materi/i });
    holdFor(materi);

    const menu = screen.getByRole('menu', { name: 'Halaman Materi' });
    const items = Array.from(menu.querySelectorAll('[role="menuitem"]')).map((n) => n.textContent).join('|');
    expect(items).toMatch(/Kartu Belajar/);
    expect(items).toMatch(/Progres/);
    expect(materi.getAttribute('aria-expanded')).toBe('true');

    fireEvent.pointerUp(materi);
    fireEvent.click(materi);
    expect(screen.getByTestId('where').textContent).toBe('/');
    expect(screen.getByRole('menu')).toBeTruthy();
  });

  it('drifting before the hold completes cancels it (the person is scrolling or aiming)', () => {
    renderDock('/');
    const materi = screen.getByRole('link', { name: /materi/i });
    fireEvent.pointerDown(materi, { pointerType: 'touch', clientX: 50, clientY: 50 });
    fireEvent.pointerMove(materi, { pointerType: 'touch', clientX: 50, clientY: 90 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('slide-and-release opens the entry under the finger', () => {
    renderDock('/');
    const materi = screen.getByRole('link', { name: /materi/i });
    holdFor(materi);
    const target = screen.getByRole('menuitem', { name: /soal lemah/i });
    (document as any).elementFromPoint = vi.fn(() => target);
    fireEvent.pointerMove(materi, { pointerType: 'touch', clientX: 60, clientY: -40 });
    expect(target.className).toMatch(/holdItemHot/);
    fireEvent.pointerUp(materi);
    expect(screen.getByTestId('where').textContent).toBe('/soal-lemah');
  });

  it('releasing over nothing leaves the menu open to tap, and tapping an entry navigates', () => {
    renderDock('/');
    const more = screen.getByRole('link', { name: /lainnya/i });
    holdFor(more);
    fireEvent.pointerUp(more);
    fireEvent.click(screen.getByRole('menuitem', { name: /beasiswa/i }));
    expect(screen.getByTestId('where').textContent).toBe('/peluang');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('the keyboard can open it (ArrowUp), move through it, and close it with Escape', () => {
    renderDock('/');
    const beranda = screen.getByRole('link', { name: /beranda/i });
    beranda.focus();
    fireEvent.keyDown(beranda, { key: 'ArrowUp' });
    const menu = screen.getByRole('menu', { name: 'Halaman Beranda' });
    expect(document.activeElement).toBe(menu.querySelector('[role="menuitem"]'));

    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowDown' });
    expect((document.activeElement as HTMLElement).textContent).toMatch(/Notifikasi/);

    fireEvent.keyDown(document, { key: 'Escape' });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(beranda);
  });

  it('picking a page from a hold menu gives it the slot, and it is remembered', () => {
    renderDock('/');
    const slot = () => document.querySelector('[data-slot="/materi"]') as HTMLAnchorElement;
    holdFor(slot());
    fireEvent.pointerUp(slot());
    fireEvent.click(screen.getByRole('menuitem', { name: /kartu belajar/i }));
    expect(slot().getAttribute('href')).toBe('/kartu');
    expect(slot().textContent).toBe('Kartu');
    cleanup();

    renderDock('/');
    expect(slot().getAttribute('href')).toBe('/kartu');
    // The original page is still in the menu, so the slot can be given back.
    holdFor(slot());
    fireEvent.pointerUp(slot());
    fireEvent.click(screen.getByRole('menuitem', { name: /^materi$/i }));
    expect(slot().textContent).toBe('Materi');
  });

  it('a slot shows the page of its group you are on, however you got there', () => {
    renderDock('/progres');
    const slot = document.querySelector('[data-slot="/materi"]') as HTMLAnchorElement;
    expect(slot.getAttribute('href')).toBe('/progres');
    expect(slot.getAttribute('aria-current')).toBe('page');
  });

  it('keeps Stuby Tutor in the middle, with no hold menu', () => {
    renderDock('/');
    const tutor = screen.getByRole('link', { name: 'Stuby Tutor' });
    holdFor(tutor);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(tutor.getAttribute('href')).toBe(TUTOR_PATH);
  });

  it('"Lainnya": a tap opens its page', () => {
    renderDock('/');
    fireEvent.click(screen.getByRole('link', { name: /lainnya/i }));
    expect(screen.getByTestId('where').textContent).toBe(MORE_PATH);
  });
});

describe('navigation map', () => {
  const all = ALL_ENTRIES.map((e) => e.path).sort();

  it('desktop: every destination is on the bar or on the "Lainnya" page', () => {
    const reachable = new Set([
      ...[...DESKTOP_BAR_START, ...DESKTOP_BAR_END].map((i) => i.path),
      TUTOR_PATH,
      ...MORE_ENTRIES.map((e) => e.path),
    ]);
    reachable.delete(MORE_PATH);
    expect([...reachable].sort()).toEqual(all);
  });

  it('phone: every destination is a tab or on the "Lainnya" page', () => {
    const reachable = new Set([...PHONE_BAR.map((i) => i.path), ...[...MORE_PHONE_ONLY, ...MORE_ENTRIES].map((e) => e.path)]);
    reachable.delete(MORE_PATH);
    expect([...reachable].sort()).toEqual(all);
  });

  it('no page sits in two hold menus', () => {
    const listed = Object.values(MOBILE_TAB_MENUS).flat();
    expect(new Set(listed).size).toBe(listed.length);
  });
});
