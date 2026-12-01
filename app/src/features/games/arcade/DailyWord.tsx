import { useState, type FormEvent } from 'react';
import kit from '../../../components/ui/kit.module.css';
import { tr } from '../../../services/i18n';
import { TRIES, createDailyWord, guess, shareText, shownClues } from './core/dailyWord';
import type { ContentPack } from './core/pack';
import styles from './Arcade.module.css';

export function DailyWord({ pack }: { pack: ContentPack }) {
  const day = new Date().toLocaleDateString('sv');
  const [state, setState] = useState(() => createDailyWord(pack, day));
  const [typed, setTyped] = useState('');
  const [copied, setCopied] = useState(false);

  if (!state) return <p className={kit.muted}>{tr('Paket ini tidak punya istilah satu kata untuk ditebak.')}</p>;

  const length = state.answer.length;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = guess(state, typed);
    if (next === state) return;
    setState(next);
    setTyped('');
  };

  return (
    <div className={styles.play}>
      <div className={styles.grid} aria-label={tr('Tebakan')}>
        {Array.from({ length: TRIES }, (_, row) => {
          const done = state.guesses[row];
          const open = row === state.guesses.length && state.status === 'playing';
          return (
            <div key={row} className={styles.row} style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 46px))` }}>
              {Array.from({ length }, (_, i) => (
                <span key={i} className={styles.tile} data-mark={done?.marks[i]}>
                  {done ? done.word[i] : open ? typed[i]?.toUpperCase() : ''}
                  {done && <span className="sr-only">{done.marks[i] === 'hit' ? tr('tepat') : done.marks[i] === 'near' ? tr('salah tempat') : tr('tidak ada')}</span>}
                </span>
              ))}
            </div>
          );
        })}
      </div>

      <ul className={styles.clues} aria-live="polite">
        {shownClues(state).map((clue) => (
          <li key={clue}>{clue}</li>
        ))}
      </ul>

      {state.status === 'playing' ? (
        <form className={styles.guessForm} onSubmit={submit}>
          <input
            className={styles.input}
            value={typed}
            maxLength={length}
            onChange={(e) => setTyped(e.target.value.replace(/[^A-Za-z]/g, ''))}
            aria-label={tr('Tebakanmu, {n} huruf', { n: length })}
            placeholder={tr('Tebakanmu, {n} huruf', { n: length })}
            autoComplete="off"
            autoCapitalize="characters"
          />
          <button type="submit" className={`${kit.btn} ${kit.primary}`} disabled={typed.length !== length}>
            {tr('Tebak')}
          </button>
        </form>
      ) : (
        <div className={styles.result} role="status">
          <h2>{state.status === 'won' ? tr('Kamu menemukannya') : tr('Jawabannya {a}', { a: state.answer })}</h2>
          <p>{state.item.detail}</p>
          <button
            type="button"
            className={`${kit.btn} ${kit.primary}`}
            onClick={() => {
              void navigator.clipboard?.writeText(shareText(state, day)).then(() => setCopied(true));
            }}
          >
            {copied ? tr('Tersalin') : tr('Salin hasil tanpa bocoran')}
          </button>
        </div>
      )}
    </div>
  );
}
