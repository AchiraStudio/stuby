import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { Icon, type IconName } from '../../components/ui';
import { useI18n } from '../../services/i18n';
import { POSTER_T, drawScene, type Post } from '../community/samples';
import styles from './Social.module.css';

/*
 * The shape every profile shares, yours or someone else's: picture and numbers side by side, the
 * words underneath, a row of buttons, a row of circles, then icon tabs over a three-column grid.
 */

export interface ProfileLayoutProps {
  avatar: React.ReactNode;
  name: string;
  stats: { value: React.ReactNode; label: string }[];
  /** Handle, bio, links: everything written under the picture. */
  about?: React.ReactNode;
  actions: React.ReactNode;
  highlights?: React.ReactNode;
  tabs: { id: string; label: string; icon: IconName }[];
  tab: string;
  onTab: (id: string) => void;
  children: React.ReactNode;
}

export function ProfileLayout({ avatar, name, stats, about, actions, highlights, tabs, tab, onTab, children }: ProfileLayoutProps) {
  const { t } = useI18n();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const index = Math.max(0, tabs.findIndex((x) => x.id === tab));

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (index + step + tabs.length) % tabs.length;
    onTab(tabs[next]!.id);
    buttons.current[next]?.focus();
  };

  return (
    <div className={styles.profile}>
      <header className={styles.head}>
        <div className={styles.picture}>{avatar}</div>
        <div className={styles.beside}>
          <h1 className={styles.name}>{name}</h1>
          <dl className={styles.stats}>
            {stats.map((s) => (
              <div key={s.label}>
                <dd>{s.value}</dd>
                <dt>{s.label}</dt>
              </div>
            ))}
          </dl>
        </div>
      </header>

      {about && <div className={styles.about}>{about}</div>}
      <div className={styles.actions}>{actions}</div>
      {highlights && (
        <ul className={styles.highlights} data-scroll-x data-stagger>
          {highlights}
        </ul>
      )}

      <div className={styles.tabs} role="tablist" aria-label={t('Bagian profil')} onKeyDown={onKey}>
        {tabs.map((x, i) => (
          <button
            key={x.id}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`ptab-${x.id}`}
            aria-controls="ppanel"
            aria-selected={x.id === tab}
            tabIndex={x.id === tab ? 0 : -1}
            aria-label={x.label}
            title={x.label}
            onClick={() => onTab(x.id)}
          >
            <Icon name={x.icon} size={24} />
          </button>
        ))}
        <span className={styles.ink} style={{ width: `${100 / tabs.length}%`, transform: `translateX(${index * 100}%)` }} aria-hidden="true" />
      </div>

      <div key={tab} id="ppanel" role="tabpanel" aria-labelledby={`ptab-${tab}`}>
        {children}
      </div>
    </div>
  );
}

/** A circle with a label under it: a link, or a button that does something. */
export function Highlight({ label, to, onClick, plain, children }: { label: string; to?: string; onClick?: () => void; plain?: boolean; children: React.ReactNode }) {
  const inner = (
    <>
      <span className={`${styles.ring} ${plain ? styles.plain : ''}`}>
        <span>{children}</span>
      </span>
      <span className={styles.ringLabel}>{label}</span>
    </>
  );
  return (
    <li>
      {to ? (
        <Link to={to} className={styles.highlight}>
          {inner}
        </Link>
      ) : (
        <button type="button" className={styles.highlight} onClick={onClick}>
          {inner}
        </button>
      )}
    </li>
  );
}

function Still({ post }: { post: Post }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    drawScene(canvas.current, post, POSTER_T);
  }, [post]);
  if (post.scene) return <canvas ref={canvas} width={post.width} height={post.height} />;
  // `#t=0.1` makes a phone show a frame instead of a black box.
  if (post.video) return <video src={`${post.url}#t=0.1`} muted playsInline preload="metadata" />;
  return <img src={post.url} alt="" />;
}

/** Posts as a three-column grid; tapping one opens it in the feed, whole and at its own shape. */
export function PostGrid({ posts, empty }: { posts: Post[]; empty: React.ReactNode }) {
  const { t } = useI18n();
  if (posts.length === 0) return <div className={styles.empty}>{empty}</div>;
  return (
    <ul className={styles.grid} data-stagger>
      {posts.map((p) => (
        <li key={p.id}>
          <Link to={`/komunitas?post=${p.id}`} aria-label={p.caption || t('Kiriman tanpa keterangan')}>
            <Still post={p} />
            {(p.video || (p.scene && p.seconds)) && <Icon name="play" size={18} className={styles.kind} />}
          </Link>
        </li>
      ))}
    </ul>
  );
}
