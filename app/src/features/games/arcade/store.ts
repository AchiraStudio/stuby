/** Per-device memory for the prototype: the loaded pack and what was missed last run. */
import { DEMO_PACK, parsePack, type ContentPack } from './core/pack';

const PACK_KEY = 'stuby-arcade-pack';
const MISSED_KEY = 'stuby-arcade-missed';

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* the choice still applies until the page is closed */
  }
}

export function loadPack(): ContentPack {
  const saved = read(PACK_KEY);
  return (saved && parsePack(saved).pack) || DEMO_PACK;
}

export function savePack(pack: ContentPack | null): void {
  write(PACK_KEY, pack ? JSON.stringify(pack) : null);
  write(MISSED_KEY, null);
}

export function readMissed(): string[] {
  try {
    const list: unknown = JSON.parse(read(MISSED_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function saveMissed(ids: string[]): void {
  write(MISSED_KEY, JSON.stringify(ids));
}
