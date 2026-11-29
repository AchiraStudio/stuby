import { afterEach, describe, expect, it, vi } from 'vitest';
import { installTapRipple } from './tapRipple';

const down = (el: Element) => el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 20, button: 0 }));
const motion = (reduced: boolean) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: reduced }) as unknown as typeof window.matchMedia;
};

describe('tap ripple', () => {
  let uninstall = () => {};
  afterEach(() => {
    uninstall();
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('marks a tap on a control and cleans itself up', () => {
    vi.useFakeTimers();
    motion(false);
    document.body.innerHTML = '<button><span>Ya</span></button>';
    uninstall = installTapRipple();
    down(document.querySelector('span')!);
    expect(document.querySelectorAll('.tap-ripple')).toHaveLength(1);
    vi.advanceTimersByTime(600);
    expect(document.querySelector('.tap-ripple')).toBeNull();
  });

  it('stays away from plain text, disabled buttons and reduced motion', () => {
    motion(false);
    document.body.innerHTML = '<p>teks</p><button disabled>mati</button><button id="on">hidup</button>';
    uninstall = installTapRipple();
    down(document.querySelector('p')!);
    down(document.querySelector('button[disabled]')!);
    motion(true);
    down(document.querySelector('#on')!);
    expect(document.querySelector('.tap-ripple')).toBeNull();
  });
});
