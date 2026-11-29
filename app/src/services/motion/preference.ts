/*
 * The Animations setting. Stuby moves by default, even where the device asks for reduced motion
 * (Windows with "Show animations" off, Android with "Remove animations"), because its owner asked for
 * motion on every device. "Follow device" and "Off" are one tap away in Settings.
 *
 * The result is written to <html data-motion="on|off">. Stylesheets keep using the standard
 * `prefers-reduced-motion` media queries; the build rewrites them to this attribute (see
 * motionSwitch.ts), so one switch governs them all.
 */
export type MotionPreference = 'on' | 'system' | 'off';

/** A `stuby-` key, so "reset display preferences" restores it too. */
const STORAGE_KEY = 'stuby-motion';
const QUERY = '(prefers-reduced-motion: reduce)';

/** Some embedded browsers lack matchMedia, or throw from it. Then nothing is asking for less. */
function deviceAsksForLess(): boolean {
  try {
    return window.matchMedia?.(QUERY).matches ?? false;
  } catch {
    return false;
  }
}

export function readMotionPreference(): MotionPreference {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw === 'system' || raw === 'off' ? raw : 'on';
  } catch {
    return 'on';
  }
}

export function applyMotionPreference(preference: MotionPreference = readMotionPreference()): void {
  const still = preference === 'off' || (preference === 'system' && deviceAsksForLess());
  document.documentElement.dataset.motion = still ? 'off' : 'on';
}

export function setMotionPreference(preference: MotionPreference): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, preference);
  } catch {
    /* storage unavailable: the choice lasts for this session */
  }
  applyMotionPreference(preference);
}

/** Apply the saved choice now, and keep "follow device" in step with the device. */
export function startMotionPreference(): void {
  applyMotionPreference();
  try {
    window.matchMedia?.(QUERY).addEventListener?.('change', () => applyMotionPreference());
  } catch {
    /* no way to watch the device: the choice is applied at the next start */
  }
}

/** Should scripted movement stay still? Before the setting is applied, the device decides. */
export function reducedMotion(): boolean {
  const applied = typeof document === 'undefined' ? undefined : document.documentElement.dataset.motion;
  return applied ? applied === 'off' : deviceAsksForLess();
}
