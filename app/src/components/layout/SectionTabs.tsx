import React from 'react';
import { NavLink, useLocation } from 'react-router';
import { useGlider } from '../../hooks/useGlider';
import { useI18n } from '../../services/i18n';
import styles from './SectionTabs.module.css';

const TABS = [
  { to: '/materi/semua', label: 'Materi' },
  { to: '/kuis', label: 'Kuis' },
  { to: '/kartu', label: 'Kartu Belajar' },
  { to: '/progres', label: 'Progres' },
];

/** The Materials section: all materials, quizzes, flashcards and progress sit side by side. */
export function SectionTabs() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const glider = useGlider<HTMLElement>(`${pathname}|${t('Kuis')}`, 'section-tabs');
  return (
    <nav ref={glider.ref} className={`${styles.tabs} ${glider.style ? styles.gliding : ''}`} aria-label={t('Bagian Materi')} data-scroll-x>
      {glider.style && <span className={styles.glider} style={glider.style} aria-hidden="true" />}
      {TABS.map((tab) => (
        <NavLink key={tab.to} to={tab.to} end className={({ isActive }) => `${styles.tab} ${isActive ? styles.on : ''}`}>
          {t(tab.label)}
        </NavLink>
      ))}
    </nav>
  );
}
