import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Icon, type IconName } from '../../components/ui';
import { useI18n } from '../../services/i18n';
import { reducedMotion } from '../../services/motion/preference';
import { POSTER_T, authorByHandle, drawScene, type Post } from './samples';
import styles from './Reels.module.css';

export interface ReelProps {
  post: Post;
  active: boolean;
  liked: boolean;
  saved: boolean;
  following: boolean;
  commentCount: number;
  onLike: (on?: boolean) => void;
  onSave: () => void;
  onFollow: () => void;
  onComments: () => void;
  onAsk: () => void;
  onRemove?: () => void;
}

const DOUBLE_TAP_MS = 280;

/**
 * One post. The media is shown WHOLE at whatever aspect ratio it has, over a blurred copy of itself;
 * when it is already close to the screen's shape it fills the screen. The caption and buttons move out
 * of the picture's way unless it fills.
 */
export function Reel(props: ReelProps) {
  const { post, active, liked } = props;
  const { t } = useI18n();
  const [paused, setPaused] = useState(false);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'auto' | 'fill' | 'whole'>('auto');
  const [filled, setFilled] = useState(false);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [bursts, setBursts] = useState<{ id: number; x: number; y: number }[]>([]);

  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const info = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const back = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLElement>(null);
  const lastTap = useRef(0);
  const tapTimer = useRef(0);

  const author = authorByHandle(post.author);
  const name = author?.name ?? t('Kamu');
  const profile = post.author === 'you' ? '/profil' : `/komunitas/u/${post.author}`;

  /* ---- fit the picture ---- */
  const fit = useCallback(() => {
    const box = root.current?.getBoundingClientRect();
    const holder = stage.current;
    if (!box || !box.width || !holder) return;
    const ratio = post.width / post.height;
    const wide = window.matchMedia?.('(min-width: 900px)').matches ?? false;
    const close = Math.abs(Math.log(ratio / (box.width / box.height))) < 0.2;
    const fill = mode === 'auto' ? close && !wide : mode === 'fill';
    setFilled(fill);
    const bottom = (info.current?.offsetHeight ?? 0) + (rail.current?.offsetHeight ?? 0) + 24;
    // Room for the picture: under the header, above the caption (phone) or between the side columns.
    const sides = wide ? 600 : 0;
    const top = fill ? 0 : 56;
    const below = fill ? 0 : wide ? 124 : bottom + 96;
    const W = box.width - sides;
    const H = box.height - top - below;
    const [w, h] = fill ? [W, box.height] : W / H > ratio ? [H * ratio, H] : [W, W / ratio];
    holder.style.setProperty('--pt', `${top}px`);
    holder.style.setProperty('--pb', `${below}px`);
    setSize({ width: Math.max(0, w), height: Math.max(0, h) });
  }, [post.width, post.height, mode]);

  useLayoutEffect(() => {
    fit();
    // The caption's height decides the picture's room, so measure again once the layout settled.
    const frame = window.requestAnimationFrame(fit);
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    if (watch && root.current) watch.observe(root.current);
    return () => {
      window.cancelAnimationFrame(frame);
      watch?.disconnect();
    };
  }, [fit, open, filled]);

  /* ---- play ---- */
  const paintBack = useCallback((source: CanvasImageSource | null) => {
    const ctx = back.current?.getContext('2d');
    if (!ctx || !source) return;
    try {
      ctx.drawImage(source, 0, 0, 48, 48);
    } catch {
      /* a frame that is not ready yet */
    }
  }, []);

  useEffect(() => {
    if (!post.scene) return;
    drawScene(canvas.current, post, POSTER_T);
    paintBack(canvas.current);
    if (!active || paused || !post.seconds || reducedMotion()) return;
    let frame = 0;
    let count = 0;
    const start = performance.now();
    const step = (now: number) => {
      const at = (((now - start) / 1000) % post.seconds!) / post.seconds!;
      drawScene(canvas.current, post, at);
      // Blurred beyond recognising, so it need not repaint on every frame.
      if (count++ % 8 === 0) paintBack(canvas.current);
      if (bar.current) bar.current.style.transform = `scaleX(${at})`;
      frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [post, active, paused, paintBack]);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (active && !paused) el.play?.()?.catch(() => setPaused(true));
    else el.pause?.();
  }, [active, paused]);

  useEffect(() => {
    if (!active) setPaused(false);
  }, [active]);

  /* ---- gestures ---- */
  const burst = (x: number, y: number) => {
    const id = performance.now();
    setBursts((b) => [...b, { id, x, y }]);
    window.setTimeout(() => setBursts((b) => b.filter((h) => h.id !== id)), 850);
    navigator.vibrate?.(14);
  };

  const onTap = (e: React.MouseEvent) => {
    const now = performance.now();
    const box = root.current!.getBoundingClientRect();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      window.clearTimeout(tapTimer.current);
      lastTap.current = 0;
      props.onLike(true);
      burst(e.clientX - box.left, e.clientY - box.top);
      return;
    }
    lastTap.current = now;
    tapTimer.current = window.setTimeout(() => setPaused((p) => !p), DOUBLE_TAP_MS + 10);
  };
  useEffect(() => () => window.clearTimeout(tapTimer.current), []);

  const action = (key: string, icon: IconName, label: string, text: React.ReactNode, onClick: () => void, pressed?: boolean) => (
    <button key={key} type="button" className={styles.act} onClick={onClick} aria-label={label} aria-pressed={pressed}>
      <span className={styles.round}>
        <Icon name={icon} size={22} />
      </span>
      <span className={styles.actText}>{text}</span>
    </button>
  );

  return (
    <article ref={root} className={styles.reel} data-filled={filled} data-post={post.id} aria-label={post.caption || name}>
      <canvas ref={back} className={styles.back} width={48} height={48} aria-hidden="true" />
      <div
        ref={stage}
        className={styles.stage}
        role="button"
        tabIndex={0}
        aria-label={t('Jeda atau putar. Ketuk dua kali untuk menyukai.')}
        onClick={onTap}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            setPaused((p) => !p);
          } else if (e.key.toLowerCase() === 'l') props.onLike();
        }}
      >
        {post.scene ? (
          <canvas ref={canvas} className={`${styles.media} ${paused ? styles.held : ''}`} width={post.width} height={post.height} style={size ?? undefined} />
        ) : post.video ? (
          <video
            ref={video}
            className={`${styles.media} ${paused ? styles.held : ''}`}
            src={post.url}
            style={size ?? undefined}
            muted
            loop
            playsInline
            preload="metadata"
            onLoadedData={(e) => paintBack(e.currentTarget)}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              paintBack(v);
              if (bar.current && v.duration) bar.current.style.transform = `scaleX(${v.currentTime / v.duration})`;
            }}
          />
        ) : (
          <img className={styles.media} src={post.url} alt={post.caption} style={size ?? undefined} onLoad={(e) => paintBack(e.currentTarget)} />
        )}
      </div>

      {paused && (post.scene || post.video) && (
        <span className={styles.paused} aria-hidden="true">
          <Icon name="play" size={34} />
        </span>
      )}
      {bursts.map((h) => (
        <span key={h.id} className={styles.burst} style={{ left: h.x, top: h.y }} aria-hidden="true">
          <Icon name="heart" size={96} />
        </span>
      ))}

      <div className={styles.ui}>
        <div ref={info} className={styles.info}>
          <div className={styles.who}>
            <Link to={profile} className={styles.person}>
              <span className={styles.avatar}>{name.slice(0, 2).toUpperCase()}</span>
              <span>{name}</span>
            </Link>
            {author && (
              <button type="button" className={styles.follow} aria-pressed={props.following} onClick={props.onFollow}>
                {props.following ? t('Mengikuti') : t('Ikuti')}
              </button>
            )}
          </div>
          {post.caption && (
            <button type="button" className={`${styles.caption} ${open ? styles.open : ''}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              {post.caption}
            </button>
          )}
          <div className={styles.tags}>
            {post.tag && <span className={styles.tag}>{post.tag}</span>}
            <span className={`${styles.tag} ${styles.honest}`}>{author ? t('Contoh') : t('Hanya di perangkat ini')}</span>
          </div>
        </div>
        <div ref={rail} className={styles.rail}>
          {action('like', 'heart', t('Suka'), post.likes + (liked ? 1 : 0), () => props.onLike(), liked)}
          {action('talk', 'message', t('Komentar'), props.commentCount, props.onComments)}
          {action('save', 'bookmark', t('Simpan'), props.saved ? t('Tersimpan') : t('Simpan'), props.onSave, props.saved)}
          {action('ask', 'sparkles', t('Tanya Stuby Tutor'), 'Tutor', props.onAsk)}
          {action('fit', filled ? 'shrink' : 'expand', filled ? t('Tampilkan utuh') : t('Penuhi layar'), filled ? t('Utuh') : t('Penuh'), () =>
            setMode(filled ? 'whole' : 'fill'),
          )}
          {props.onRemove && action('remove', 'trash', t('Hapus kiriman'), t('Hapus'), props.onRemove)}
        </div>
      </div>

      {(post.scene ? Boolean(post.seconds) : post.video) && (
        <span className={styles.progress} aria-hidden="true">
          <i ref={bar} />
        </span>
      )}
    </article>
  );
}
