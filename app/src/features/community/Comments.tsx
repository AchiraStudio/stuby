import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { Icon } from '../../components/ui';
import { useI18n } from '../../services/i18n';
import { authorByHandle, type Comment } from './samples';
import styles from './Reels.module.css';

/** The comments sheet: most of the screen on a phone, a side panel on a wide screen. */
export function Comments({ comments, onSend, onClose }: { comments: Comment[]; onSend: (text: string) => void; onClose: () => void }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      before?.focus?.({ preventScroll: true });
    };
    // Focus moves in once, when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [comments.length]);

  // The feed is its own layer under the bottom bar; the sheet has to be above that bar.
  return createPortal(
    <>
      <div className={styles.scrim} onClick={onClose} aria-hidden="true" />
      <section className={styles.sheet} role="dialog" aria-label={t('Komentar')}>
        <span className={styles.grip} aria-hidden="true" />
        <header>
          <h2>
            {t('Komentar')} <span>{comments.length}</span>
          </h2>
          <button ref={close} type="button" onClick={onClose} aria-label={t('Tutup')}>
            <Icon name="x" size={22} />
          </button>
        </header>
        <ul ref={list}>
          {comments.length === 0 && <li className={styles.none}>{t('Belum ada komentar. Mulai dengan pertanyaan pertama.')}</li>}
          {comments.map((c, i) => {
            const author = authorByHandle(c.author);
            const name = author?.name ?? t('Kamu');
            const to = author ? `/komunitas/u/${author.handle}` : '/profil';
            return (
              <li key={`${c.author}-${i}`}>
                <Link to={to} className={styles.avatar} aria-label={name}>
                  {name.slice(0, 2).toUpperCase()}
                </Link>
                <div>
                  <Link to={to} className={styles.commentName}>
                    {name}
                  </Link>
                  <p>{c.text}</p>
                </div>
              </li>
            );
          })}
        </ul>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const text = draft.trim();
            if (!text) return;
            onSend(text);
            setDraft('');
          }}
        >
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t('Tulis komentar')} aria-label={t('Tulis komentar')} maxLength={500} />
          <button type="submit" aria-label={t('Kirim')}>
            <Icon name="send" size={20} />
          </button>
        </form>
        <p className={styles.local}>{t('Komentarmu hanya tersimpan di perangkat ini.')}</p>
      </section>
    </>,
    document.body,
  );
}
