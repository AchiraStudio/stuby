import React from 'react';
import { NavLink } from 'react-router';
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
  return (
    <nav className={styles.tabs} aria-label={t('Bagian Materi')} data-scroll-x>
      {TABS.map((tab) => (
        <NavLink key={tab.to} to={tab.to} end className={({ isActive }) => `${styles.tab} ${isActive ? styles.on : ''}`}>
          {t(tab.label)}
        </NavLink>
      ))}
    </nav>
  );
}
