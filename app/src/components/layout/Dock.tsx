import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useGlider } from '../../hooks/useGlider';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useI18n } from '../../services/i18n';
import { Icon } from '../ui/Icon';
import {
  DESKTOP_BAR_END,
  DESKTOP_BAR_START,
  MOBILE_TAB_MENUS,
  PHONE_BAR,
  SHORT_LABELS,
  TUTOR_PATH,
  menuEntry,
  isBarItemActive,
  isRouteActive,
  type BarItem,
  type NavEntry,
} from './navigation';
import { useNavSlots } from './navSlots';
import styles from './Dock.module.css';

/** How long a press must last to count as a hold, and how far a finger may drift while it does. */
const HOLD_MS = 340;
const DRIFT_PX = 10;
const MENU_WIDTH = 272;
const MENU_EXIT_MS = 170;
const HINT_KEY = 'stuby-mobilenav-hint-seen';

/** Screens that take the whole window: a quiz in progress or a game turn. */
const FOCUS_ROUTES = ['/latihan/', '/game/main/', '/game/run'];

interface OpenMenu {
  key: string;
  label: string;
  /** Horizontal centre of the tab that opened it, so the menu grows out of that tab. */
  anchorX: number;
  closing: boolean;
  /** Opened from the keyboard: focus moves into the menu (a pointer hold leaves focus alone). */
  byKey: boolean;
}

function tutorPlaceholder(pathname: string): string {
  if (isRouteActive(pathname, TUTOR_PATH)) return 'Ketik pertanyaanmu';
  if (isRouteActive(pathname, '/materi')) return 'Tanya soal materimu';
  return 'Tanya tutor AI-mu apa saja';
}

/**
 * The bar along the bottom: the app's only navigation, and the only glass in it.
 *
 * Desktop: Home, Materials, Community, the AI tutor input, Opportunities, Games, More. A phone: five
 * tabs with the AI tutor raised in the middle; HOLDING a tab lifts that tab's related pages out of it,
 * and with the finger still down you can slide onto an entry and let go to open it.
 */
export function Dock() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useI18n();
  const compact = useMediaQuery('(max-width: 768px)');

  const [question, setQuestion] = useState('');
  const slots = useNavSlots(location.pathname);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [hint, setHint] = useState(false);

  const glider = useGlider<HTMLElement>(`${location.pathname}|${compact}|${t('Beranda')}|${compact ? PHONE_BAR.map((i) => slots.shown(i.path)).join() : ''}`);
  const hotRef = useRef<string | null>(null);
  const holdTimer = useRef(0);
  const exitTimer = useRef(0);
  const origin = useRef<{ x: number; y: number } | null>(null);
  /** True from the moment a hold opens the menu until the finger lifts. */
  const sliding = useRef(false);
  /** A hold ends in a click on the same tab; it must not also navigate. */
  const swallowClick = useRef(false);
  const triggers = useRef<Record<string, HTMLElement | null>>({});
  const menuRef = useRef<HTMLDivElement>(null);

  const setHotPath = (path: string | null) => {
    hotRef.current = path;
    setHot(path);
  };

  // Close everything whenever the route changes.
  useEffect(() => {
    window.clearTimeout(exitTimer.current);
    setMenu(null);
  }, [location.pathname]);

  useEffect(
    () => () => {
      window.clearTimeout(holdTimer.current);
      window.clearTimeout(exitTimer.current);
    },
    [],
  );

  const openMenu = useCallback((key: string, label: string, byKey = false) => {
    const el = triggers.current[key];
    if (!el) return;
    const rect = el.getBoundingClientRect();
    window.clearTimeout(exitTimer.current);
    hotRef.current = null;
    setHot(null);
    setMenu({ key, label, anchorX: rect.left + rect.width / 2, closing: false, byKey });
  }, []);

  const closeMenu = useCallback((returnFocus = false) => {
    sliding.current = false;
    hotRef.current = null;
    setHot(null);
    setMenu((m) => {
      if (m && returnFocus) triggers.current[m.key]?.focus();
      return m && !m.closing ? { ...m, closing: true } : m;
    });
    window.clearTimeout(exitTimer.current);
    exitTimer.current = window.setTimeout(() => setMenu(null), MENU_EXIT_MS);
  }, []);

  // Escape closes the menu wherever focus is; keyboard-opened menus start on the current page.
  useEffect(() => {
    if (!menu || menu.closing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menu, closeMenu]);

  const keyOpened = menu?.byKey && !menu.closing ? menu.key : null;
  useEffect(() => {
    if (!keyOpened) return;
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    (items.find((n) => n.getAttribute('aria-current') === 'page') ?? items[0])?.focus();
  }, [keyOpened]);

  // One-time hint that tabs can be held. Phones only, shown once per install.
  useEffect(() => {
    let seen = false;
    try {
      seen = window.localStorage.getItem(HINT_KEY) === '1';
    } catch {
      seen = true; // no storage, so never nag
    }
    if (seen || !compact) return;
    const show = window.setTimeout(() => {
      setHint(true);
      try {
        window.localStorage.setItem(HINT_KEY, '1');
      } catch {
        /* nothing to do */
      }
    }, 1400);
    const hide = window.setTimeout(() => setHint(false), 6400);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [compact]);

  if (FOCUS_ROUTES.some((p) => location.pathname.startsWith(p))) return null;

  /** Pointer, keyboard and context-menu handlers that turn a hold on a tab into the menu. */
  const holdHandlers = (key: string, label: string) => {
    const finish = (commit: boolean) => {
      window.clearTimeout(holdTimer.current);
      origin.current = null;
      if (!sliding.current) return;
      sliding.current = false;
      const target = hotRef.current;
      if (commit && target) {
        slots.pick(key, target);
        closeMenu();
        navigate(target);
      }
    };
    return {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        setHint(false);
        swallowClick.current = false;
        origin.current = { x: e.clientX, y: e.clientY };
        window.clearTimeout(holdTimer.current);
        holdTimer.current = window.setTimeout(() => {
          swallowClick.current = true;
          sliding.current = true;
          navigator.vibrate?.(12);
          openMenu(key, label);
        }, HOLD_MS);
      },
      onPointerMove: (e: React.PointerEvent) => {
        const start = origin.current;
        if (!start) return;
        if (!sliding.current) {
          if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > DRIFT_PX) window.clearTimeout(holdTimer.current);
          return;
        }
        // The finger is still down after the hold: highlight whatever entry it is over.
        const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-menu-path]');
        const path = hit?.dataset.menuPath ?? null;
        if (path !== hotRef.current) setHotPath(path);
      },
      onPointerUp: () => finish(true),
      onPointerCancel: () => finish(false),
      // Long-press raises the system menu on Android; ours replaces it.
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === 'ArrowUp' || e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault();
          openMenu(key, label, true);
        }
      },
      onClick: (e: React.MouseEvent) => {
        if (swallowClick.current) {
          e.preventDefault();
          e.stopPropagation();
          swallowClick.current = false;
        }
      },
      'aria-haspopup': 'menu' as const,
      'aria-expanded': menu?.key === key && !menu.closing,
      'aria-describedby': 'dock-hold-hint',
    };
  };

  const menuEntries: NavEntry[] = menu
    ? (MOBILE_TAB_MENUS[menu.key] ?? []).map((p) => menuEntry(p)).filter((e): e is NavEntry => Boolean(e))
    : [];

  const viewport = typeof window === 'undefined' ? 390 : window.innerWidth;
  const menuWidth = Math.min(MENU_WIDTH, viewport - 24);
  const menuLeft = menu ? Math.min(Math.max(menu.anchorX - menuWidth / 2, 12), viewport - menuWidth - 12) : 0;
  const caret = menu ? Math.min(Math.max(menu.anchorX - menuLeft, 24), menuWidth - 24) : 0;

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    e.preventDefault();
    const next = e.key === 'ArrowDown' ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  const item = (entry: BarItem) => {
    const active = isBarItemActive(location.pathname, entry.path, compact);
    const raised = compact && entry.path === TUTOR_PATH;
    const holds = compact && MOBILE_TAB_MENUS[entry.path] !== undefined;
    // On a phone a slot may stand for another page of its group (picked from the hold menu).
    const target = holds ? slots.shown(entry.path) : entry.path;
    const swapped = target !== entry.path ? menuEntry(target) : undefined;
    const label = swapped ? (SHORT_LABELS[target] ?? swapped.label) : entry.label;
    const text = t(label);
    return (
      <Link
        key={entry.path}
        to={target}
        ref={(n) => {
          triggers.current[entry.path] = n;
        }}
        aria-current={active ? 'page' : undefined}
        aria-label={raised ? t(entry.label) : undefined}
        data-slot={compact ? entry.path : undefined}
        data-no-glide={raised || undefined}
        // A dragged link cancels the pointer, which would break sliding from the tab into its menu.
        draggable={false}
        className={`${styles.item} ${raised ? styles.raised : ''} ${active ? styles.active : ''}`}
        {...(holds ? holdHandlers(entry.path, entry.label) : {})}
      >
        <Icon name={swapped?.icon ?? entry.icon} size={24} />
        {raised ? (
          <span className={styles.twoLines} aria-hidden="true">
            <span>Stuby</span>
            <span>Tutor</span>
          </span>
        ) : (
          <span key={target} className={`${styles.label} ${text.length > 10 ? styles.long : ''}`}>
            {text}
          </span>
        )}
      </Link>
    );
  };

  const ask = (e: React.FormEvent) => {
    e.preventDefault();
    const text = question.trim();
    setQuestion('');
    navigate(TUTOR_PATH, { state: text ? { question: text } : null });
  };

  return (
    <>
      <span id="dock-hold-hint" className="sr-only">
        {t('Tekan lama, atau tekan panah atas, untuk melihat halaman terkait.')}
      </span>

      {compact && menu && (
        <>
          <div className={`${styles.scrim} ${menu.closing ? styles.scrimOut : ''}`} onClick={() => closeMenu()} aria-hidden="true" />
          <div
            ref={menuRef}
            role="menu"
            aria-label={t('Halaman {name}', { name: t(menu.label) })}
            className={`${styles.holdMenu} ${menu.closing ? styles.holdMenuOut : ''}`}
            style={{ left: menuLeft, width: menuWidth, '--caret': `${caret}px` } as React.CSSProperties}
            onKeyDown={onMenuKeyDown}
          >
            <div className={styles.holdHead}>{t(menu.label)}</div>
            {menuEntries.map((e, i) => {
              const current = isRouteActive(location.pathname, e.path);
              return (
                <Link
                  key={e.path}
                  to={e.path}
                  role="menuitem"
                  data-menu-path={e.path}
                  aria-current={current ? 'page' : undefined}
                  className={`${styles.holdItem} ${current ? styles.holdItemCurrent : ''} ${hot === e.path ? styles.holdItemHot : ''}`}
                  // Items build upward: the one nearest the bar appears first.
                  style={{ '--d': `${(menuEntries.length - 1 - i) * 36 + 40}ms` } as React.CSSProperties}
                  onClick={() => {
                    slots.pick(menu.key, e.path);
                    closeMenu();
                  }}
                >
                  <span className={styles.holdIcon}>
                    <Icon name={e.icon} size={18} />
                  </span>
                  <span className={styles.holdLabel}>{t(e.label)}</span>
                  {e.soon && <span className={styles.soonTag}>{t('Segera')}</span>}
                  {current && !e.soon && <Icon name="check" size={16} />}
                </Link>
              );
            })}
            <span className={styles.holdCaret} aria-hidden="true" />
          </div>
        </>
      )}

      {compact && hint && !menu && (
        <div className={styles.hint} role="status">
          <Icon name="info" size={16} />
          {t('Tahan sebuah tombol untuk melihat halaman lain')}
        </div>
      )}

      <div className={styles.wrap} data-app-bar>
        <nav
          ref={glider.ref}
          aria-label={t('Navigasi Utama')}
          className={`${styles.dock} ${compact ? styles.compact : ''} ${glider.style ? styles.gliding : ''}`}
        >
          {glider.style && <span className={styles.glider} style={glider.style} aria-hidden="true" />}
          {compact ? (
            PHONE_BAR.map(item)
          ) : (
            <>
              {DESKTOP_BAR_START.map(item)}
              <form className={styles.composer} onSubmit={ask} role="search" aria-label={t('Tanya tutor AI')}>
                <Icon name="message" size={22} className={styles.composerIcon} />
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder={t(tutorPlaceholder(location.pathname))}
                  aria-label={t('Pertanyaan untuk tutor AI')}
                  autoComplete="off"
                />
                <button type="submit" className={styles.send} aria-label={t('Kirim pertanyaan')}>
                  <Icon name="send" size={20} />
                </button>
              </form>
              {DESKTOP_BAR_END.map(item)}
            </>
          )}
        </nav>
      </div>
    </>
  );
}
