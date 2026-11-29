import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Dialog, Button, Icon, useToast } from '../../components/ui';
import kit from '../../components/ui/kit.module.css';
import { rpcCall } from '../../services/api/rpc';
import { useI18n } from '../../services/i18n';
import { Comments } from './Comments';
import { Reel } from './Reel';
import { SAMPLE_QUIZ, type Post } from './samples';
import { MAX_MEDIA_BYTES, measureMedia, usePosts, useReactions } from './store';
import styles from './Reels.module.css';

type Item = { kind: 'post'; post: Post } | { kind: 'quiz' } | { kind: 'break'; watched: number };

/** A quick check after a few posts, and a stop at the end instead of an endless feed. */
function arrange(posts: Post[]): Item[] {
  const items: Item[] = posts.map((post) => ({ kind: 'post', post }));
  const firstSample = posts.findIndex((p) => p.scene);
  if (firstSample >= 0) items.splice(Math.min(items.length, firstSample + 3), 0, { kind: 'quiz' });
  items.push({ kind: 'break', watched: posts.length });
  return items;
}

export function ReelsFeed({ startAt, tabs }: { startAt: string | null; tabs: React.ReactNode }) {
  const { t } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const { posts, add, remove } = usePosts();
  const { reactions, toggle, comment } = useReactions();
  const feed = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [index, setIndex] = useState(0);
  const [talking, setTalking] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ file: File; url: string; width: number; height: number } | null>(null);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);

  const items = arrange(posts);
  const talkingPost = posts.find((p) => p.id === talking);
  const commentsOf = (p: Post) => [...p.comments, ...(reactions.comments[p.id] ?? [])];

  // Which item is on screen: items are exactly one feed-height tall.
  const onScroll = useCallback(() => {
    const el = feed.current;
    if (el?.clientHeight) setIndex(Math.round(el.scrollTop / el.clientHeight));
  }, []);

  // Open at a given post (from someone's profile).
  const started = useRef<string | null>(null);
  useEffect(() => {
    if (!startAt || started.current === startAt) return;
    const target = feed.current?.querySelector<HTMLElement>(`[data-post="${CSS.escape(startAt)}"]`);
    if (!target) return;
    started.current = startAt;
    feed.current!.scrollTop = target.offsetTop;
    onScroll();
  }, [startAt, posts.length, onScroll]);

  // Scroll snapping would keep you on the post you were watching when one is added above it, so
  // go to the top once the new one is really on the page.
  const fresh = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!fresh.current || posts[0]?.id !== fresh.current || !feed.current) return;
    fresh.current = null;
    feed.current.scrollTop = 0;
    setIndex(0);
  }, [posts]);

  const step = (by: number) => feed.current?.scrollBy({ top: by * feed.current.clientHeight, behavior: 'smooth' });

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/^(image|video)\//.test(file.type)) return void toast.error(t('Pilih foto atau video.'));
    if (file.size > MAX_MEDIA_BYTES) return void toast.error(t('Berkas terlalu besar. Batasnya 80 MB.'));
    const url = URL.createObjectURL(file);
    try {
      const size = await measureMedia(url, file.type.startsWith('video'));
      setDraft({ file, url, ...size });
      setCaption('');
    } catch {
      URL.revokeObjectURL(url);
      toast.error(t('Berkas itu tidak bisa dibuka.'));
    }
  };

  const closeDraft = () => {
    if (draft) URL.revokeObjectURL(draft.url);
    setDraft(null);
  };

  const publish = async () => {
    if (!draft || busy) return;
    setBusy(true);
    try {
      const post = await add(draft.file, caption.trim(), { width: draft.width, height: draft.height });
      fresh.current = post.id;
      closeDraft();
      toast.success(t('Tersimpan di perangkat ini'));
    } catch {
      toast.error(t('Perangkat ini tidak bisa menyimpan berkasnya.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.screen} data-immersive>
      <header className={styles.top}>
        {tabs}
        <button type="button" className={styles.post} onClick={() => picker.current?.click()}>
          <Icon name="plus" size={18} />
          {t('Unggah')}
        </button>
        <input
          ref={picker}
          type="file"
          accept="image/*,video/*"
          className="sr-only"
          tabIndex={-1}
          aria-label={t('Pilih foto atau video')}
          onChange={(e) => {
            void pickFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </header>

      <div
        ref={feed}
        className={styles.feed}
        onScroll={onScroll}
        tabIndex={0}
        aria-label={t('Umpan kiriman')}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            step(e.key === 'ArrowDown' ? 1 : -1);
          }
        }}
      >
        {items.map((item, i) => {
          if (item.kind === 'quiz') return <Quiz key="quiz" />;
          if (item.kind === 'break') return <Break key="break" watched={item.watched} onAgain={() => feed.current?.scrollTo({ top: 0, behavior: 'smooth' })} />;
          const p = item.post;
          return (
            <Reel
              key={p.id}
              post={p}
              active={i === index && !talking}
              liked={reactions.liked.includes(p.id)}
              saved={reactions.saved.includes(p.id)}
              following={reactions.following.includes(p.author)}
              commentCount={commentsOf(p).length}
              onLike={(on) => toggle('liked', p.id, on)}
              onSave={() => toggle('saved', p.id)}
              onFollow={() => toggle('following', p.author)}
              onComments={() => setTalking(p.id)}
              onAsk={() => navigate('/asisten', { state: { question: p.caption } })}
              onRemove={p.author === 'you' ? () => void remove(p.id) : undefined}
            />
          );
        })}
      </div>

      {talkingPost && <Comments comments={commentsOf(talkingPost)} onSend={(text) => comment(talkingPost.id, text)} onClose={() => setTalking(null)} />}

      <Dialog
        open={draft !== null}
        onClose={closeDraft}
        title={t('Kiriman baru')}
        description={t('Hanya tersimpan di perangkat ini. Belum ada server komunitas, jadi orang lain tidak melihatnya.')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={closeDraft}>
              {t('Batal')}
            </Button>
            <Button loading={busy} onClick={publish}>
              {t('Unggah')}
            </Button>
          </>
        }
      >
        {draft && (
          <div className={styles.draft}>
            {draft.file.type.startsWith('video') ? <video src={draft.url} muted loop autoPlay playsInline /> : <img src={draft.url} alt="" />}
            <textarea value={caption} onChange={(e) => setCaption(e.target.value)} placeholder={t('Apa yang bisa dipelajari dari ini?')} aria-label={t('Keterangan')} rows={3} maxLength={600} />
          </div>
        )}
      </Dialog>
    </div>
  );
}

function Quiz() {
  const { t } = useI18n();
  const [picked, setPicked] = useState<number | null>(null);
  const right = picked === SAMPLE_QUIZ.answer;
  return (
    <section className={`${styles.reel} ${styles.card}`} aria-label={t('Cek cepat')}>
      <div className={styles.quiz}>
        <span className={styles.tag}>{t('Cek cepat dari yang baru kamu tonton')}</span>
        <h2>{SAMPLE_QUIZ.question}</h2>
        {SAMPLE_QUIZ.options.map((o, i) => (
          <button key={o} type="button" className={`${styles.option} ${picked === i ? (right ? styles.right : styles.wrong) : ''}`} onClick={() => setPicked(i)}>
            <b>{'ABC'[i]}</b> {o}
          </button>
        ))}
        <p role="status">{picked === null ? t('Ketuk sebuah jawaban.') : right ? t('Benar. Geser ke atas.') : t('Belum tepat. Coba lagi.')}</p>
      </div>
    </section>
  );
}

function Break({ watched, onAgain }: { watched: number; onAgain: () => void }) {
  const { t } = useI18n();
  const [due, setDue] = useState(0);
  useEffect(() => {
    let alive = true;
    rpcCall<{ counts?: { due?: number } }>('cards_stats')
      .then((r) => alive && setDue(r?.counts?.due ?? 0))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return (
    <section className={`${styles.reel} ${styles.card}`} aria-label={t('Jeda belajar')}>
      <div className={styles.quiz}>
        <h2>{t('Itu {n} kiriman. Kembali ke belajarmu?', { n: watched })}</h2>
        <p>{due > 0 ? t('Umpan sengaja berhenti di sini. Ada {n} kartu jatuh tempo.', { n: due }) : t('Umpan sengaja berhenti di sini.')}</p>
        <div className={kit.headActions}>
          <Link to="/kartu" className={`${kit.btn} ${kit.primary}`}>
            {t('Ulangi kartu')}
          </Link>
          <button type="button" className={styles.again} onClick={onAgain}>
            {t('Tonton lagi')}
          </button>
        </div>
      </div>
    </section>
  );
}
