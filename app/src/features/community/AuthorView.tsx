import React, { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router';
import { Icon } from '../../components/ui';
import kit from '../../components/ui/kit.module.css';
import { SplitHero } from '../../components/ui/SplitHero';
import { useI18n } from '../../services/i18n';
import { POSTER_T, SAMPLE_POSTS, authorByHandle, drawScene, type Post } from './samples';
import { useReactions } from './store';
import styles from './Reels.module.css';

/** A post's still picture, at its own shape. */
function Thumb({ post }: { post: Post }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    drawScene(ref.current, post, POSTER_T);
  }, [post]);
  return <canvas ref={ref} width={post.width} height={post.height} />;
}

/** Someone's profile, reached by tapping their name in the feed. */
export function AuthorView() {
  const { handle = '' } = useParams<{ handle: string }>();
  const { t } = useI18n();
  const { reactions, toggle } = useReactions();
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

  return (
    <div className={styles.author}>
      <Link to="/komunitas" className={styles.backLink}>
        <Icon name="arrow-left" size={18} />
        {t('Komunitas')}
      </Link>
      <SplitHero
        main={
          <>
            <span className={styles.bigAvatar}>{author.name.slice(0, 2).toUpperCase()}</span>
            <h1 className={kit.splitBig}>{author.name}</h1>
            <p className={kit.inkMuted}>
              @{author.handle} · {author.field}
            </p>
            <p>{author.bio}</p>
            <div className={kit.splitActions}>
              <button
                type="button"
                className={`${kit.btn} ${kit.onInk} ${following ? '' : kit.primary}`}
                aria-pressed={following}
                onClick={() => toggle('following', author.handle)}
              >
                {following ? t('Mengikuti') : t('Ikuti')}
              </button>
            </div>
          </>
        }
        side={
          <>
            <dl className={kit.figures}>
              <div>
                <dt>{t('Kiriman')}</dt>
                <dd>{posts.length}</dd>
              </div>
              <div>
                <dt>{t('Suka')}</dt>
                <dd>{likes}</dd>
              </div>
            </dl>
            <p className={kit.muted}>{t('Profil contoh. Belum ada server komunitas, jadi orang ini tidak nyata.')}</p>
          </>
        }
      />
      <ul className={styles.grid} data-stagger>
        {posts.map((p) => (
          <li key={p.id}>
            <Link to={`/komunitas?post=${p.id}`} aria-label={p.caption}>
              <Thumb post={p} />
              <span>{p.tag}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
