import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gateSelector } from './motionSwitch';
import { applyMotionPreference, readMotionPreference, reducedMotion, setMotionPreference } from './preference';

const device = (asksForLess: boolean) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: asksForLess }) as unknown as typeof window.matchMedia;
};

describe('Animations setting', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    delete document.documentElement.dataset.motion;
  });

  it('is on by default, even when the device asks for less motion', () => {
    device(true);
    applyMotionPreference();
    expect(readMotionPreference()).toBe('on');
    expect(document.documentElement.dataset.motion).toBe('on');
    expect(reducedMotion()).toBe(false);
  });

  it('can follow the device, or be switched off', () => {
    device(true);
    setMotionPreference('system');
    expect(reducedMotion()).toBe(true);
    device(false);
    applyMotionPreference();
    expect(reducedMotion()).toBe(false);
    setMotionPreference('off');
    expect(reducedMotion()).toBe(true);
  });

  it('gates stylesheet rules on the setting without changing their specificity', () => {
    expect(gateSelector('.glider', 'on')).toBe(":where(:root[data-motion='on']) .glider");
    expect(gateSelector(':root :is(button)', 'on')).toBe(":root:where([data-motion='on']) :is(button)");
    expect(gateSelector('html', 'off')).toBe("html:where([data-motion='off'])");
  });
});
