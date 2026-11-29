/*
 * How a person has decorated their profile. It is kept in the profile's free-form `contact_info`
 * (`style`, `cover`), so it follows the account. The server only caps its size, so everything read
 * back is checked here: unknown values fall back to the default and a colour must be a plain hex.
 *
 * Any colour may be picked. Text colour is derived from it, so no choice can make the page unreadable.
 */

export const SECTIONS = ['about', 'actions', 'highlights', 'posts'] as const;
export type SectionId = (typeof SECTIONS)[number];

export const SHAPES = ['circle', 'squircle', 'square', 'hexagon'] as const;
export const RINGS = ['none', 'accent', 'rainbow'] as const;
export const FONTS = ['sans', 'serif', 'mono'] as const;
export const ALIGNS = ['side', 'center'] as const;
export const GRIDS = ['tall', 'square', 'two', 'original'] as const;
export const BACKGROUNDS = ['app', 'solid', 'gradient'] as const;
export const COVERS = ['none', 'gradient', 'photo'] as const;

/** Things that can be switched off. */
export const HIDEABLE = [
  'about',
  'highlights',
  'stat:posts',
  'stat:followers',
  'stat:following',
  'stat:streak',
  'stat:quizzes',
  'hl:new',
  'hl:streak',
  'hl:subjects',
] as const;
export type Hideable = (typeof HIDEABLE)[number];

export interface ProfileStyle {
  accent: string;
  background: (typeof BACKGROUNDS)[number];
  from: string;
  to: string;
  cover: (typeof COVERS)[number];
  shape: (typeof SHAPES)[number];
  ring: (typeof RINGS)[number];
  font: (typeof FONTS)[number];
  align: (typeof ALIGNS)[number];
  grid: (typeof GRIDS)[number];
  order: SectionId[];
  hidden: Hideable[];
}

export const DEFAULT_STYLE: ProfileStyle = {
  accent: '#8DC63F',
  background: 'app',
  from: '#1F2A44',
  to: '#4B2E5A',
  cover: 'none',
  shape: 'circle',
  ring: 'none',
  font: 'sans',
  align: 'side',
  grid: 'tall',
  order: [...SECTIONS],
  hidden: ['stat:streak', 'stat:quizzes'],
};

const HEX = /^#[0-9a-fA-F]{6}$/;

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

export function readStyle(raw: unknown): ProfileStyle {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const colour = (v: unknown, fallback: string) => (typeof v === 'string' && HEX.test(v) ? v.toUpperCase() : fallback);
  // Keep the saved order, drop strangers and add anything missing at the end.
  const saved = (Array.isArray(s.order) ? s.order : []).filter((x): x is SectionId => SECTIONS.includes(x as SectionId));
  const order = [...new Set(saved), ...SECTIONS.filter((x) => !saved.includes(x))];
  const hidden = Array.isArray(s.hidden) ? HIDEABLE.filter((x) => (s.hidden as unknown[]).includes(x)) : [...DEFAULT_STYLE.hidden];
  return {
    accent: colour(s.accent, DEFAULT_STYLE.accent),
    background: pick(s.background, BACKGROUNDS, DEFAULT_STYLE.background),
    from: colour(s.from, DEFAULT_STYLE.from),
    to: colour(s.to, DEFAULT_STYLE.to),
    cover: pick(s.cover, COVERS, DEFAULT_STYLE.cover),
    shape: pick(s.shape, SHAPES, DEFAULT_STYLE.shape),
    ring: pick(s.ring, RINGS, DEFAULT_STYLE.ring),
    font: pick(s.font, FONTS, DEFAULT_STYLE.font),
    align: pick(s.align, ALIGNS, DEFAULT_STYLE.align),
    grid: pick(s.grid, GRIDS, DEFAULT_STYLE.grid),
    order,
    hidden,
  };
}

export const isDefaultStyle = (style: ProfileStyle): boolean => JSON.stringify(style) === JSON.stringify(DEFAULT_STYLE);

/* ---- colour ------------------------------------------------------------------------------------ */
const channels = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Black or white, whichever reads better on `hex`. One of the two always reaches 4.5:1. */
export const inkOn = (hex: string): '#000000' | '#FFFFFF' => (luminance(hex) > 0.179 ? '#000000' : '#FFFFFF');

function mix(a: string, b: string, amount: number): string {
  const x = channels(a);
  const y = channels(b);
  return `#${x.map((c, i) => Math.round(c + (y[i]! - c) * amount).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

/** The two ends of a background, pulled together until the same text colour reads on both. */
export function readableEnds(from: string, to: string): [string, string] {
  let end = to;
  for (let i = 0; i < 12 && inkOn(end) !== inkOn(from); i++) end = mix(end, from, 0.25);
  return [from, inkOn(end) === inkOn(from) ? end : from];
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** The CSS variables a styled profile overrides; everything inside it follows. */
export function styleVariables(style: ProfileStyle): Record<string, string> {
  const vars: Record<string, string> = { '--fill': style.accent, '--on-fill': inkOn(style.accent) };
  if (style.background === 'app') return vars;
  const [from] = readableEnds(style.from, style.background === 'gradient' ? style.to : style.from);
  const ink = inkOn(from);
  const away = ink === '#FFFFFF' ? '#000000' : '#FFFFFF';
  // A panel steps toward the text colour when there is contrast to spare, and away from it when not,
  // so it stays visible on near-black or near-white without ever making text harder to read.
  const roomy = contrast(from, ink) >= 8;
  const panel = roomy ? mix(from, ink, 0.07) : mix(from, away, 0.14);
  const well = roomy ? mix(from, ink, 0.12) : mix(from, away, 0.26);
  const line = mix(from, ink, 0.22);
  const all = (value: string, names: string[]) => Object.fromEntries(names.map((n) => [`--${n}`, value]));
  return {
    ...vars,
    ...all(ink, ['text-primary', 'text-secondary', 'text-muted', 'accent', 'accent-hover', 'success', 'warning', 'danger']),
    ...all(panel, ['card', 'surface', 'surface-solid', 'surface-raised', 'surface-opaque', 'glass-fill', 'glass-fill-strong']),
    ...all(well, ['canvas-tint', 'surface-2', 'tint-leaf', 'tint-sun', 'tint-cream', 'accent-soft', 'success-soft', 'warning-soft', 'danger-soft']),
    ...all(line, ['card-border', 'border-subtle', 'rim', 'rim-soft']),
    '--border': mix(from, ink, 0.45),
    '--on-accent': away,
    '--canvas': from,
  };
}

export function styleBackground(style: ProfileStyle): string {
  if (style.background === 'app') return '';
  if (style.background === 'solid') return style.from;
  const [from, to] = readableEnds(style.from, style.to);
  return `linear-gradient(165deg, ${from}, ${to}) fixed`;
}
