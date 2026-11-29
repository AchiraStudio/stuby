import React from 'react';
import { Link, useOutletContext } from 'react-router';
import { MORE_ENTRIES, MORE_PHONE_ONLY, entryForPath } from '../../components/layout/navigation';
import { Icon } from '../../components/ui';
import kit from '../../components/ui/kit.module.css';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useI18n } from '../../services/i18n';
import styles from './Platform.module.css';

/** Everything the bottom bar has no slot for. */
export function MoreView() {
  const { t } = useI18n();
  const phone = useMediaQuery('(max-width: 768px)');
  // Provided by the app shell; a phone has no top bar, so this page is where search lives.
  const shell = useOutletContext<{ openSearch?: () => void } | null>();
  const entries = phone ? [...MORE_PHONE_ONLY, ...MORE_ENTRIES] : MORE_ENTRIES;

  return (
    <div className={styles.more}>
      <h1 className={kit.headTitle}>{t('Lainnya')}</h1>
      <ul className={`${kit.card} ${styles.moreGrid}`} data-stagger>
        {phone && shell?.openSearch && (
          <li>
            <button type="button" className={kit.row} onClick={shell.openSearch}>
              <span className={kit.rowIcon}>
                <Icon name="search" size={22} />
              </span>
              <span className={kit.rowText}>
                <span className={kit.rowTitle}>{t('Cari')}</span>
                <span className={kit.rowHint}>{t('Halaman dan materi')}</span>
              </span>
              <Icon name="chevron-right" size={20} className={kit.chevron} />
            </button>
          </li>
        )}
        {entries.map(({ path, hint }) => {
          const entry = entryForPath(path);
          if (!entry) return null;
          return (
            <li key={path}>
              <Link to={path} className={kit.row}>
                <span className={kit.rowIcon}>
                  <Icon name={entry.icon} size={22} />
                </span>
                <span className={kit.rowText}>
                  <span className={kit.rowTitle}>{t(entry.label)}</span>
                  <span className={kit.rowHint}>{entry.soon ? t('Belum tersedia') : t(hint)}</span>
                </span>
                <Icon name="chevron-right" size={20} className={kit.chevron} />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
