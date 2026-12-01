import { useReducer, useRef, useState } from 'react';
import kit from '../../../components/ui/kit.module.css';
import { tr } from '../../../services/i18n';
import { SIZE, createBlockStudy, type BlockGame } from './core/blockStudy';
import type { ContentPack } from './core/pack';
import styles from './Arcade.module.css';

export function BlockStudy({ pack }: { pack: ContentPack }) {
  const game = useRef<BlockGame | null>(null);
  game.current ??= createBlockStudy(pack, { seed: Date.now() % 100000 });
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [slot, setSlot] = useState(0);
  const [verdict, setVerdict] = useState('');
  const g = game.current;
  const { state } = g;

  const selected = state.tray[slot] ? slot : state.tray.findIndex(Boolean);

  const restart = () => {
    game.current = createBlockStudy(pack, { seed: Date.now() % 100000 });
    setVerdict('');
    setSlot(0);
    redraw();
  };

  return (
    <div className={styles.play}>
      <div className={styles.stats}>
        <span>
          <strong>{state.score}</strong> {tr('poin')}
        </span>
        <span>
          <strong>{state.streak}</strong> {tr('benar beruntun')}
        </span>
      </div>

      <div className={styles.board} style={{ gridTemplateColumns: `repeat(${SIZE}, minmax(0, 1fr))` }}>
        {state.board.map((line, r) =>
          line.map((tone, c) => (
            <button
              key={`${r}-${c}`}
              type="button"
              className={styles.cell}
              data-tone={tone}
              data-fits={selected >= 0 && g.canPlace(selected, r, c) ? '' : undefined}
              aria-label={tr('Baris {a}, kolom {b}', { a: r + 1, b: c + 1 })}
              onClick={() => {
                if (selected >= 0 && g.place(selected, r, c)) redraw();
              }}
            />
          )),
        )}
      </div>

      {state.question ? (
        <div className={styles.result}>
          <p>{tr('Istilah mana yang artinya "{a}"?', { a: state.question.prompt })}</p>
          <div className={styles.options}>
            {state.question.options.map((option, i) => (
              <button
                key={option}
                type="button"
                className={kit.btn}
                onClick={() => {
                  const detail = state.question?.item.detail ?? '';
                  setVerdict(g.answer(i) ? tr('Benar. Balok mudah untukmu.') : tr('Belum tepat. {a}', { a: detail }));
                  setSlot(0);
                  redraw();
                }}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className={styles.tray} role="group" aria-label={tr('Balokmu')}>
          {state.tray.map((piece, i) =>
            piece ? (
              <button key={i} type="button" className={styles.piece} aria-pressed={i === selected} aria-label={tr('Balok {n}', { n: i + 1 })} onClick={() => setSlot(i)}>
                <span className={styles.shape}>
                  {piece.cells.map(([r, c]) => (
                    <i key={`${r}-${c}`} data-tone={piece.tone} style={{ gridRow: r + 1, gridColumn: c + 1 }} />
                  ))}
                </span>
              </button>
            ) : (
              <span key={i} className={styles.piece} />
            ),
          )}
        </div>
      )}

      <p className={styles.learned} aria-live="polite">
        {verdict || tr('Pilih balok, lalu ketuk petak untuk meletakkannya.')}
      </p>

      {state.status === 'over' && (
        <div className={styles.result} role="status">
          <h2>{tr('Tidak ada tempat lagi')}</h2>
          <button type="button" className={`${kit.btn} ${kit.primary}`} onClick={restart}>
            {tr('Main lagi')}
          </button>
        </div>
      )}
    </div>
  );
}
