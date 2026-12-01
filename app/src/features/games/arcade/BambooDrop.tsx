import { useEffect, useRef, useState } from 'react';
import kit from '../../../components/ui/kit.module.css';
import { tr } from '../../../services/i18n';
import { JAR, STEP, createBambooDrop, type BambooGame } from './core/bambooDrop';
import type { ContentPack } from './core/pack';
import { drawBamboo } from './core/draw';
import { readMissed, saveMissed } from './store';
import styles from './Arcade.module.css';

interface Hud {
  score: number;
  left: number;
  status: 'playing' | 'over' | 'done';
  learned: string;
  struggled: string[];
}

const KEY_STEP = 34;

export function BambooDrop({ pack }: { pack: ContentPack }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef<BambooGame | null>(null);
  const [run, setRun] = useState(1);
  const [hud, setHud] = useState<Hud>({ score: 0, left: JAR.seconds, status: 'playing', learned: '', struggled: [] });

  useEffect(() => {
    const g = createBambooDrop(pack, { seed: Date.now() % 100000, first: readMissed() });
    game.current = g;
    const ctx = canvas.current?.getContext('2d');
    let frame = 0;
    let last = performance.now();
    let owed = 0;
    let shown = '';
    const tick = (now: number) => {
      owed += Math.min(0.1, (now - last) / 1000);
      last = now;
      for (; owed >= STEP; owed -= STEP) g.step();
      if (ctx) drawBamboo(ctx, g.state);
      const { score, time, status, pops, struggled } = g.state;
      const popped = pops[pops.length - 1];
      const left = Math.max(0, Math.ceil(JAR.seconds - time));
      const stamp = `${score}|${left}|${status}|${pops.length}`;
      if (stamp !== shown) {
        shown = stamp;
        if (status !== 'playing') saveMissed([...struggled]);
        setHud({
          score,
          left,
          status,
          learned: popped?.item.detail ?? '',
          struggled: status === 'playing' ? [] : pack.items.filter((i) => struggled.has(i.id)).slice(0, 3).map((i) => `${i.term}: ${i.short}`),
        });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [pack, run]);

  const aimAt = (clientX: number) => {
    const rect = canvas.current?.getBoundingClientRect();
    if (rect?.width) game.current?.aim(((clientX - rect.left) / rect.width) * JAR.width);
  };

  return (
    <div className={styles.play}>
      <div className={styles.stats}>
        <span>
          <strong>{hud.score}</strong> {tr('poin')}
        </span>
        <span>
          <strong>{`${Math.floor(hud.left / 60)}:${String(hud.left % 60).padStart(2, '0')}`}</strong> {tr('tersisa')}
        </span>
      </div>
      <canvas
        ref={canvas}
        className={styles.jar}
        width={JAR.width}
        height={JAR.height}
        tabIndex={0}
        role="application"
        aria-label={tr('Toples Bamboo Drop. Panah kiri dan kanan membidik, spasi menjatuhkan.')}
        onPointerMove={(e) => aimAt(e.clientX)}
        onPointerDown={(e) => aimAt(e.clientX)}
        onPointerUp={(e) => {
          aimAt(e.clientX);
          game.current?.drop();
        }}
        onKeyDown={(e) => {
          const g = game.current;
          if (!g) return;
          if (e.key === 'ArrowLeft') g.aim(g.state.aim - KEY_STEP);
          else if (e.key === 'ArrowRight') g.aim(g.state.aim + KEY_STEP);
          else if (e.key === ' ' || e.key === 'Enter') g.drop();
          else return;
          e.preventDefault();
        }}
      />
      <p className={styles.learned} aria-live="polite">
        {hud.learned || tr('Pasangkan istilah (hijau) dengan artinya (kuning).')}
      </p>
      {hud.status !== 'playing' && (
        <div className={styles.result} role="status">
          <h2>{hud.status === 'over' ? tr('Toplesnya penuh') : tr('Waktu habis')}</h2>
          {hud.struggled.length > 0 && (
            <>
              <p>{tr('Ulangi yang ini:')}</p>
              <ul>
                {hud.struggled.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </>
          )}
          <button type="button" className={`${kit.btn} ${kit.primary}`} onClick={() => setRun((n) => n + 1)}>
            {tr('Main lagi')}
          </button>
        </div>
      )}
    </div>
  );
}
