import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Logo } from '../../components/brand/Logo';
import { Icon, type IconName } from '../../components/ui';
import kit from '../../components/ui/kit.module.css';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { rpcCall } from '../../services/api/rpc';
import { tr } from '../../services/i18n';
import styles from './Platform.module.css';

interface Suggestion {
  icon: IconName;
  title: string;
  hint: string;
}

const SUGGESTIONS: Suggestion[] = [
  { icon: 'lightbulb', title: 'Jelaskan dengan sederhana', hint: 'Satu topik dari materimu, tanpa istilah sulit' },
  { icon: 'quiz', title: 'Uji aku', hint: 'Soal dari bagian yang masih keliru' },
  { icon: 'calendar', title: 'Susun mingguku', hint: 'Jadwal ulang menjelang tenggat' },
  { icon: 'file-text', title: 'Ringkas satu bab', hint: 'Satu halaman, dengan nomor halaman' },
];

/** The question the bottom bar sent here, if any. */
function askedQuestion(state: unknown): string {
  const q = (state as { question?: unknown } | null)?.question;
  return typeof q === 'string' ? q : '';
}

/**
 * The AI tutor. The server has no assistant yet, so a question is shown back with a plain statement of
 * that and two things that do work. No answer is ever invented.
 */
export function AssistantView() {
  const location = useLocation();
  const navigate = useNavigate();
  const phone = useMediaQuery('(max-width: 768px)');
  const [draft, setDraft] = useState('');
  const [docs, setDocs] = useState<{ id: number; title: string }[]>([]);
  const question = askedQuestion(location.state);

  useEffect(() => {
    let alive = true;
    rpcCall<unknown>('list_documents')
      .then((res) => {
        const list = Array.isArray(res) ? res : ((res as { documents?: unknown } | null)?.documents ?? []);
        if (alive && Array.isArray(list)) setDocs(list.slice(0, 3) as { id: number; title: string }[]);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const ask = (text: string) => {
    const q = text.trim();
    if (!q) return;
    setDraft('');
    navigate('/asisten', { state: { question: q } });
  };

  return (
    <div className={styles.tutor}>
      {question ? (
        <div className={styles.thread}>
          <button type="button" className={styles.back} onClick={() => navigate('/asisten', { state: null })}>
            <Icon name="arrow-left" size={18} />
            {tr('Tutor AI')}
          </button>
          <h1 className="sr-only">{tr('Tutor AI')}</h1>
          <p className={styles.bubble}>{question}</p>
          <div className={styles.reply} role="status">
            <Logo variant="mark" tile size={44} />
            <div>
              <h2>{tr('Tutor AI belum dikonfigurasi di server ini')}</h2>
              <p>{tr('Pertanyaanmu tidak dikirim ke mana pun. Sementara itu, kamu bisa membaca catatan atau mengerjakan kuis dari materimu.')}</p>
              <div className={kit.headActions}>
                <Link to="/materi" className={`${kit.btn} ${kit.primary}`}>
                  {tr('Buka materi')}
                </Link>
                <Link to="/kuis" className={kit.btn}>
                  {tr('Kerjakan kuis')}
                </Link>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className={styles.start}>
          <Logo variant="mark" tile size={96} />
          <h1 className={styles.startTitle}>{tr('Hari ini mau memahami apa?')}</h1>
          <p className={kit.muted}>{tr('Tutor AI belum dikonfigurasi di server ini.')}</p>
          <div className={`${kit.chips} ${styles.docs}`}>
            {docs.map((d) => (
              <Link key={d.id} to={`/materi/${d.id}`} className={kit.chip}>
                <Icon name="file-text" size={16} />
                <span className={styles.chipText}>{d.title}</span>
              </Link>
            ))}
            <Link to="/materi" className={kit.chip}>
              <Icon name="plus" size={16} />
              {tr('Tambah materi')}
            </Link>
          </div>
          <ul className={`${kit.rows} ${styles.suggestions}`} data-stagger>
            {SUGGESTIONS.map((s) => (
              <li key={s.title}>
                <button type="button" className={kit.row} onClick={() => ask(tr(s.title))}>
                  <span className={kit.rowIcon}>
                    <Icon name={s.icon} size={20} />
                  </span>
                  <span className={kit.rowText}>
                    <span className={kit.rowTitle}>{tr(s.title)}</span>
                    <span className={kit.rowHint}>{tr(s.hint)}</span>
                  </span>
                  <Icon name="arrow-right" size={18} className={kit.chevron} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* The desktop input lives in the bottom bar; a phone gets it here. */}
      {phone && (
        <form
          className={styles.ask}
          onSubmit={(e) => {
            e.preventDefault();
            ask(draft);
          }}
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={tr('Tanya apa saja')}
            aria-label={tr('Pertanyaan untuk tutor AI')}
          />
          <button type="submit" aria-label={tr('Kirim pertanyaan')}>
            <Icon name="send" size={20} />
          </button>
        </form>
      )}
    </div>
  );
}
