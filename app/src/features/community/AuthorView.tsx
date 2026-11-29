import React, { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Icon, useToast } from '../../components/ui';
import kit from '../../components/ui/kit.module.css';
import { copyText } from '../../services/files';
import { useI18n } from '../../services/i18n';
import { PostGrid, ProfileLayout } from '../social/ProfileLayout';
import social from '../social/Social.module.css';
import { SAMPLE_POSTS, authorByHandle } from './samples';
import { useReactions } from './store';
import styles from './Reels.module.css';

/** Someone's profile, reached by tapping their name in the feed. Same layout as your own. */
export function AuthorView() {
  const { handle = '' } = useParams<{ handle: string }>();
  const { t } = useI18n();
  const toast = useToast();
  const { reactions, toggle } = useReactions();
  const [tab, setTab] = useState('posts');
  const author = authorByHandle(handle);

  if (!author) {
    return (
      <section className={kit.hollow}>
        <h1>{t('Profil tidak ditemukan')}</h1>
        <Link to="/komunitas" className={`${kit.btn} ${kit.primary}`}>
          {t('Kembali ke komunitas')}
        </Link>
      </section>
    );
  }

  const posts = SAMPLE_POSTS.filter((p) => p.author === author.handle);
  const following = reactions.following.includes(author.handle);
  const likes = posts.reduce((sum, p) => sum + p.likes + (reactions.liked.includes(p.id) ? 1 : 0), 0);

  const share = async () => {
    if (await copyText(`Stuby @${author.handle}`)) toast.success(t('Tautan disalin'));
    else toast.error(t('Tidak bisa menyalin tautan.'));
  };

  return (
    <div className={styles.author}>
      <Link to="/komunitas" className={styles.backLink}>
        <Icon name="arrow-left" size={18} />
        {t('Komunitas')}
      </Link>
      <ProfileLayout
        name={author.name}
        avatar={
          <span className={social.avatar} aria-hidden="true">
            {author.name.slice(0, 2).toUpperCase()}
          </span>
        }
        stats={[
          { value: posts.length, label: t('kiriman') },
          { value: likes, label: t('suka') },
        ]}
        about={
          <>
            <p className={social.handle}>
              @{author.handle} · {author.field}
            </p>
            <p>{author.bio}</p>
            <p className={social.handle}>{t('Profil contoh. Belum ada server komunitas, jadi orang ini tidak nyata.')}</p>
          </>
        }
        actions={
          <>
            <button type="button" className={`${social.action} ${following ? '' : social.main}`} aria-pressed={following} onClick={() => toggle('following', author.handle)}>
              {following ? t('Mengikuti') : t('Ikuti')}
            </button>
            <button type="button" className={social.action} onClick={() => void share()}>
              {t('Bagikan profil')}
            </button>
          </>
        }
        tabs={[{ id: 'posts', label: t('Kiriman'), icon: 'grid' }]}
        tab={tab}
        onTab={setTab}
      >
        <PostGrid posts={posts} empty={<p>{t('Belum ada kiriman.')}</p>} />
      </ProfileLayout>
    </div>
  );
}
