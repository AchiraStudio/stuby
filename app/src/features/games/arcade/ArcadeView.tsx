import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Icon, useToast } from '../../../components/ui';
import kit from '../../../components/ui/kit.module.css';
import { tr } from '../../../services/i18n';
import { BambooDrop } from './BambooDrop';
import { BlockStudy } from './BlockStudy';
import { DailyWord } from './DailyWord';
import { DEMO_PACK, buildPackPrompt, parsePack, type ContentPack } from './core/pack';
import { ARCADE } from './games';
import { loadPack, savePack } from './store';
import styles from './Arcade.module.css';

export function ArcadeView() {
  const { game } = useParams<{ game: string }>();
  const toast = useToast();
  const [pack, setPack] = useState<ContentPack>(loadPack);
  const file = useRef<HTMLInputElement>(null);
  const meta = ARCADE.find((g) => g.key === game) ?? ARCADE[0]!;
  const isDemo = pack === DEMO_PACK;

  const use = async (chosen: File | undefined) => {
    if (!chosen) return;
    const parsed = parsePack(await chosen.text());
    if (!parsed.pack) {
      toast.error(tr('Paket tidak bisa dipakai: {a}', { a: parsed.errors[0] ?? '' }));
      return;
    }
    savePack(parsed.pack);
    setPack(parsed.pack);
  };

  return (
    <div className={styles.page}>
      <header className={kit.head}>
        <div>
          <h1 className={kit.headTitle}>{meta.title}</h1>
          <p className={kit.headSub}>{tr(meta.desc)}</p>
        </div>
        <div className={kit.headActions}>
          <Link to="/game" className={kit.btn}>
            <Icon name="game" size={18} /> {tr('Semua game')}
          </Link>
        </div>
      </header>

      {meta.key === 'bamboo' && <BambooDrop key={pack.title} pack={pack} />}
      {meta.key === 'word' && <DailyWord key={pack.title} pack={pack} />}
      {meta.key === 'block' && <BlockStudy key={pack.title} pack={pack} />}

      <section className={styles.source} aria-label={tr('Isi game')}>
        <p>
          <strong>{pack.title}</strong>
          {' · '}
          {tr('{n} istilah', { n: pack.items.length })}
          {isDemo && ` · ${tr('contoh buatan tangan')}`}
        </p>
        <div className={styles.sourceActions}>
          <button
            type="button"
            className={kit.btn}
            onClick={() => {
              void navigator.clipboard?.writeText(buildPackPrompt('')).then(() => toast.success(tr('Perintah AI tersalin')));
            }}
          >
            {tr('Salin perintah AI')}
          </button>
          <button type="button" className={kit.btn} onClick={() => file.current?.click()}>
            {tr('Muat paket (.json)')}
          </button>
          {!isDemo && (
            <button
              type="button"
              className={kit.btn}
              onClick={() => {
                savePack(null);
                setPack(DEMO_PACK);
              }}
            >
              {tr('Pakai contoh')}
            </button>
          )}
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => void use(e.target.files?.[0])} />
        </div>
      </section>
    </div>
  );
}
