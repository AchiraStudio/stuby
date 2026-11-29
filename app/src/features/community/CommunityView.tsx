import React from 'react';
import { Link, useSearchParams } from 'react-router';
import { Logo } from '../../components/brand/Logo';
import kit from '../../components/ui/kit.module.css';
import { useI18n } from '../../services/i18n';
import { ReelsFeed } from './ReelsFeed';
import styles from './Reels.module.css';

/** Community: the reels preview, and the text questions that still wait for a server. */
export function CommunityView() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const questions = params.get('tab') === 'questions';

  const tabs = (
    <div className={styles.tabs} role="tablist" aria-label={t('Tampilan komunitas')}>
      <button type="button" role="tab" aria-selected={!questions} onClick={() => setParams({}, { replace: true })}>
        Reels
      </button>
      <button type="button" role="tab" aria-selected={questions} onClick={() => setParams({ tab: 'questions' }, { replace: true })}>
        {t('Tanya jawab')}
      </button>
      <span aria-hidden="true" style={{ transform: `translateX(${questions ? '100%' : '0'})` }} />
    </div>
  );

  if (!questions) {
    return (
      <>
        <h1 className="sr-only">{t('Komunitas')}</h1>
        <ReelsFeed startAt={params.get('post')} tabs={tabs} />
      </>
    );
  }

  return (
    <div>
      <header className={kit.head}>
        <h1 className={kit.headTitle}>{t('Komunitas')}</h1>
        {tabs}
      </header>
      <section className={kit.hollow}>
        <Logo variant="mark" tile size={96} />
        <h2>{t('Tanya jawab belum dibuka')}</h2>
        <p>{t('Diskusi dengan orang lain baru dibuka setelah server, pelaporan, dan moderasinya benar-benar berjalan. Tidak ada kiriman contoh di sini.')}</p>
        <Link to="/bantuan" className={`${kit.btn} ${kit.primary}`}>
          {t('Baca pusat bantuan & keamanan')}
        </Link>
      </section>
    </div>
  );
}
