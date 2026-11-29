import React from 'react';
import { Link, useLocation } from 'react-router';
import { greeting } from '../../features/dashboard/utils';
import { useI18n } from '../../services/i18n';
import { useTheme } from '../../services/theme/ThemeContext';
import { Logo } from '../brand/Logo';
import { Icon } from '../ui/Icon';
import { titleForPath } from './navigation';
import { useDesktopWindow, WindowControls } from './windowChrome';
import styles from './TopBar.module.css';

export interface TopBarProps {
  title?: string;
  onSearchClick?: () => void;
  children?: React.ReactNode;
  /** A desktop window narrowed to phone width: just the brand, theme and window buttons. */
  compact?: boolean;
}

/**
 * The one bar across the top of the desktop app: brand, where you are, then search, notifications,
 * theme and profile. In the desktop (Tauri) window it is also the title bar (there is no system one):
 * empty space drags the window, and minimise / maximise / close sit at the end. A phone has none: each
 * page carries its own heading.
 */
export function TopBar({ title, onSearchClick, children, compact = false }: TopBarProps) {
  const location = useLocation();
  const { theme, toggleTheme, resolvedTheme } = useTheme();
  const { t } = useI18n();
  const win = useDesktopWindow();

  const displayTitle = title ?? (location.pathname === '/' ? `${greeting()}.` : titleForPath(location.pathname));

  const themeIcon = theme === 'system' ? 'laptop' : resolvedTheme === 'dark' ? 'sun' : 'moon';
  const themeTitle =
    theme === 'system'
      ? t('Tema: Otomatis (Mengikuti Sistem)')
      : theme === 'dark'
        ? t('Tema: Gelap')
        : t('Tema: Terang');

  return (
    <header
      className={styles.topBar}
      data-chrome={win ? '' : undefined}
      data-platform={win?.platform}
      data-compact={compact || undefined}
      aria-label={win ? t('Bilah judul aplikasi') : undefined}
      onMouseDown={win?.onDragMouseDown}
    >
      <Link to="/" className={styles.brand} title={t('Beranda Stuby')}>
        <Logo variant="mark" tile size={compact ? 28 : 36} />
        <span className={styles.brandName}>stuby</span>
      </Link>

      {!compact && <p className={styles.pageTitle}>{displayTitle}</p>}

      <div className={styles.rightSection}>
        {!compact && (
          <>
            <button
              type="button"
              onClick={onSearchClick}
              className={styles.iconBtn}
              aria-label={t('Cari materi atau topik')}
              title={t('Cari (Ctrl+K)')}
            >
              <Icon name="search" size={22} />
            </button>
            <Link to="/notifikasi" className={styles.iconBtn} aria-label={t('Notifikasi')} title={t('Notifikasi')}>
              <Icon name="bell" size={22} />
            </Link>
          </>
        )}
        <button type="button" onClick={toggleTheme} className={styles.iconBtn} aria-label={themeTitle} title={themeTitle}>
          <Icon name={themeIcon} size={22} />
        </button>
        {!compact && (
          <Link to="/profil" className={`${styles.iconBtn} ${styles.avatar}`} aria-label={t('Profil')} title={t('Profil')}>
            <Icon name="user" size={22} />
          </Link>
        )}
        {children}
      </div>

      {win && <WindowControls win={win} />}
    </header>
  );
}
