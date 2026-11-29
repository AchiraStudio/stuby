import { tr } from '../../services/i18n';
import type { IconName } from '../ui/Icon';

export interface NavEntry {
  path: string;
  label: string;
  icon: IconName;
  /** The destination exists, but has no working service behind it yet (it says so on arrival). */
  soon?: boolean;
  /** Extra words the command menu matches on. */
  keywords?: string;
  /** Longer page title for the top bar (defaults to `label`). */
  title?: string;
}

export interface NavGroup {
  /** `null` renders the group without a heading (the home entry). */
  label: string | null;
  items: NavEntry[];
}

/** Primary navigation: the five product pillars, grouped (design.md §6 and §18). */
export const NAV_GROUPS: NavGroup[] = [
  { label: null, items: [{ path: '/', label: 'Beranda', icon: 'home', keywords: 'overview ringkasan' }] },
  {
    label: 'Belajar',
    items: [
      { path: '/materi', label: 'Materi', icon: 'folder', keywords: 'unggah catatan perpustakaan' },
      { path: '/kuis', label: 'Kuis', icon: 'quiz', keywords: 'ujian latihan soal' },
      { path: '/soal-lemah', label: 'Soal Lemah', icon: 'target', keywords: 'ulangi salah review' },
      { path: '/kartu', label: 'Kartu Belajar', icon: 'cards', keywords: 'flashcard anki sm-2' },
      { path: '/progres', label: 'Progres', icon: 'chart', keywords: 'statistik penguasaan streak' },
    ],
  },
  {
    label: 'Jelajahi',
    items: [
      { path: '/peluang', label: 'Beasiswa & Peluang', title: 'Peluang', icon: 'graduation', keywords: 'beasiswa kompetisi lomba' },
      { path: '/komunitas', label: 'Komunitas', icon: 'users', keywords: 'grup diskusi reels video' },
      { path: '/game', label: 'Game', icon: 'game', keywords: 'permainan peta konsep' },
    ],
  },
];

/** Bottom of the rail. */
export const FOOTER_ENTRIES: NavEntry[] = [
  { path: '/profil', label: 'Profil', icon: 'user', keywords: 'lingkungan belajar jenjang' },
  { path: '/pengaturan', label: 'Pengaturan', icon: 'settings', keywords: 'tema target koneksi keluar' },
];

/** Contextual destinations reached from the top bar and the "Lainnya" sheet. */
export const SECONDARY_ENTRIES: NavEntry[] = [
  { path: '/asisten', label: 'Stuby Tutor', icon: 'message', soon: true },
  { path: '/pesan', label: 'Pesan', icon: 'message', soon: true },
  { path: '/notifikasi', label: 'Notifikasi', icon: 'bell', soon: true },
  { path: '/bantuan', label: 'Bantuan & Keamanan', icon: 'help-circle', keywords: 'faq privasi aman' },
];

export const ALL_ENTRIES: NavEntry[] = [
  ...NAV_GROUPS.flatMap((g) => g.items),
  ...FOOTER_ENTRIES,
  ...SECONDARY_ENTRIES,
];

/**
 * The bottom bar (design: stuby-ui-home-v2, "Final · 6 areas"). Desktop shows three destinations, the
 * AI tutor input, then two more and "Lainnya". A phone shows five tabs with the AI tutor raised in the
 * middle. Everything that has no slot of its own is listed on the "Lainnya" page.
 */
export const MORE_PATH = '/lainnya';
export const TUTOR_PATH = '/asisten';

export interface BarItem {
  path: string;
  label: string;
  icon: IconName;
}

const HOME: BarItem = { path: '/', label: 'Beranda', icon: 'home' };
const MATERIALS: BarItem = { path: '/materi', label: 'Materi', icon: 'folder' };
const COMMUNITY: BarItem = { path: '/komunitas', label: 'Komunitas', icon: 'users' };
const TUTOR: BarItem = { path: TUTOR_PATH, label: 'Stuby Tutor', icon: 'message' };
const MORE: BarItem = { path: MORE_PATH, label: 'Lainnya', icon: 'menu' };

export const DESKTOP_BAR_START: BarItem[] = [HOME, MATERIALS, COMMUNITY];
export const DESKTOP_BAR_END: BarItem[] = [
  { path: '/peluang', label: 'Peluang', icon: 'graduation' },
  { path: '/game', label: 'Game', icon: 'game' },
  MORE,
];
export const PHONE_BAR: BarItem[] = [HOME, MATERIALS, TUTOR, COMMUNITY, MORE];

/** The pages that belong to each bar item, so the item stays lit while you are inside its section. */
const SECTIONS: Record<string, string[]> = {
  '/': ['/', '/notifikasi'],
  '/materi': ['/materi', '/kuis', '/soal-lemah', '/kartu', '/progres', '/latihan', '/hasil'],
  '/komunitas': ['/komunitas', '/pesan'],
  [TUTOR_PATH]: [TUTOR_PATH],
  '/peluang': ['/peluang'],
  '/game': ['/game'],
  [MORE_PATH]: [MORE_PATH, '/profil', '/pengaturan', '/bantuan'],
};

export function isBarItemActive(current: string, path: string, phone: boolean): boolean {
  const owned = [...(SECTIONS[path] ?? [path])];
  // A phone has no slot for Opportunities or Games: they live under "Lainnya".
  if (phone && path === MORE_PATH) owned.push('/peluang', '/game');
  return owned.some((p) => isRouteActive(current, p));
}

export interface MoreEntry {
  path: string;
  hint: string;
}

/** The "Lainnya" page. A phone also lists the two destinations its bar has no room for. */
export const MORE_PHONE_ONLY: MoreEntry[] = [
  { path: '/peluang', hint: 'Beasiswa dan kompetisi' },
  { path: '/game', hint: 'Tantangan dari materimu' },
];
export const MORE_ENTRIES: MoreEntry[] = [
  { path: '/kuis', hint: 'Mode latihan dan ujian' },
  { path: '/soal-lemah', hint: 'Ulangi yang pernah salah' },
  { path: '/kartu', hint: 'Ulangan berjadwal' },
  { path: '/progres', hint: 'Waktu belajar dan nilai' },
  { path: '/pesan', hint: 'Percakapan dan grup belajar' },
  { path: '/notifikasi', hint: 'Pengingat dan tenggat' },
  { path: '/profil', hint: 'Jenjang belajarmu' },
  { path: '/pengaturan', hint: 'Bahasa, tema, target' },
  { path: '/bantuan', hint: 'Data dan pelaporan' },
];

/**
 * What holding a bar tab on a phone offers: that tab’s neighbours. Keys are the tab’s path; values are
 * routes from `ALL_ENTRIES`. The AI tutor tab has no menu.
 */
export const MOBILE_TAB_MENUS: Record<string, string[]> = {
  '/': ['/', '/notifikasi'],
  '/materi': ['/materi', '/kuis', '/soal-lemah', '/kartu', '/progres'],
  '/komunitas': ['/komunitas', '/pesan'],
  [MORE_PATH]: [MORE_PATH, '/peluang', '/game', '/profil', '/pengaturan', '/bantuan'],
};

/** Words short enough for a phone bar slot; the hold menu keeps the full names. */
export const SHORT_LABELS: Record<string, string> = {
  '/soal-lemah': 'Lemah',
  '/kartu': 'Kartu',
  '/peluang': 'Peluang',
  '/bantuan': 'Bantuan',
};

/** An entry for any page a hold menu can list, "Lainnya" included. */
export function menuEntry(path: string): NavEntry | undefined {
  return path === MORE_PATH ? { path: MORE_PATH, label: 'Lainnya', icon: 'menu' } : entryForPath(path);
}

export function entryForPath(path: string): NavEntry | undefined {
  return ALL_ENTRIES.find((e) => e.path === path);
}

export function isRouteActive(current: string, path: string): boolean {
  if (path === '/') return current === '/';
  return current === path || current.startsWith(`${path}/`);
}

const EXTRA_TITLES: Record<string, string> = {
  '/lainnya': 'Lainnya',
  '/latihan': 'Kerjakan Kuis',
  '/hasil': 'Hasil Kuis',
  '/game/peta': 'Peta Penguasaan',
};

/** Page title shown in the top bar. Longest matching prefix wins. */
export function titleForPath(pathname: string): string {
  const candidates = [
    ...ALL_ENTRIES.map((e) => [e.path, e.title ?? e.label] as const),
    ...Object.entries(EXTRA_TITLES),
  ].filter(([p]) => p === '/' ? pathname === '/' : pathname === p || pathname.startsWith(`${p}/`));
  candidates.sort((a, b) => b[0].length - a[0].length);
  return tr(candidates[0]?.[1] ?? 'Stuby');
}
