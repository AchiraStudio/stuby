import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  Button,
  EmptyState,
  ErrorState,
  Icon,
  Select,
  Skeleton,
  StatusBadge,
  SurfaceCard,
  useToast,
} from '../../components/ui';
import { errorMessage, useRpcQuery } from '../../hooks/useRpcQuery';
import { dropCache, rpcCall } from '../../services/api/rpc';
import kit from '../../components/ui/kit.module.css';
import { parseScope, type ConceptRow, type GameHub } from './types';
import { ARCADE } from './arcade/games';
import styles from './Games.module.css';
import { tr } from '../../services/i18n';

const SCOPE_KEY = 'stuby-play-scope';

function readScope(): string {
  try {
    return window.localStorage.getItem(SCOPE_KEY) || 'all';
  } catch {
    return 'all';
  }
}

export function GamesHub() {
  const { data, loading, error, reload } = useRpcQuery<GameHub>('play_hub');
  const [scope, setScope] = useState<string>(readScope);

  const scopeOptions = useMemo(() => {
    const opts = [{ value: 'all', label: tr('Semua materi') }];
    for (const s of data?.subjects ?? []) opts.push({ value: `s:${s.id}`, label: tr('Mata pelajaran: {a}', { a: s.name }) });
    for (const d of data?.documents ?? []) opts.push({ value: `d:${d.id}`, label: d.title });
    return opts;
  }, [data]);

  // A remembered scope may point at a deleted document: fall back to "all".
  const effectiveScope = scopeOptions.some((o) => o.value === scope) ? scope : 'all';

  const onScope = (value: string) => {
    setScope(value);
    try {
      window.localStorage.setItem(SCOPE_KEY, value);
    } catch {
      /* ignore */
    }
  };

  if (loading && !data) {
    return (
      <div className={styles.page} aria-busy="true" aria-label={tr('Memuat game')}>
        <Skeleton height="300px" borderRadius="24px" />
        <div className={styles.arcade}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height="170px" borderRadius="20px" />
          ))}
        </div>
      </div>
    );
  }
  if (error || !data) return <ErrorState message={error ?? tr('Game tidak tersedia.')} onRetry={reload} />;

  const noDocs = data.documents.length === 0;
  const { profile } = data;
  const xpPct = profile.next > profile.level_start ? ((profile.xp - profile.level_start) / (profile.next - profile.level_start)) * 100 : 0;

  return (
    <div className={styles.page}>
      <header className={kit.head}>
        <div>
          <h1 className={kit.headTitle}>{tr('Game')}</h1>
          <p className={kit.headSub}>{tr('Selesaikan jalurnya, satu konsep demi satu konsep.')}</p>
        </div>
        <div className={kit.headActions}>
          <Link to="/kartu" className={kit.btn}>
            <Icon name="cards" size={18} /> {data.cards.due}{' '}{tr('kartu')}
          </Link>
          <Link to="/game/peta" className={kit.btn}>
            <Icon name="network" size={18} />{' '}{tr('Peta konsep')}
          </Link>
        </div>
      </header>

      {data.active && <ActiveRunCard run={data.active} onChanged={() => { dropCache(); reload(); }} />}

      <div className={styles.board}>
        {noDocs ? (
          <EmptyState
            icon="game"
            title={tr('Belum ada materi siap')}
            description={tr('Game dibuat dari materimu. Unggah materi dan tunggu catatannya selesai diproses.')}
            actionLabel={tr('Unggah materi')}
            onAction={() => (window.location.hash = '#/materi')}
          />
        ) : (
          <QuestPath scope={effectiveScope} />
        )}

        <section className={`${kit.ink} ${styles.level}`} aria-label={tr('Kemajuanmu')}>
          <div className={styles.levelHead}>
            <span className={styles.ring} style={{ '--pct': `${Math.max(0, Math.min(100, xpPct))}%` } as React.CSSProperties}>
              <span>
                <strong>{profile.level}</strong>
                <small>level</small>
              </span>
            </span>
            <div>
              <div className={styles.xp}>{`${profile.xp} XP`}</div>
              <div className={kit.inkMuted}>
                {Math.max(0, profile.next - profile.xp)}{' '}{tr('XP lagi ke level')}{' '}{profile.level + 1}
              </div>
              <div className={kit.inkAccent}>{tr('{n} hari beruntun', { n: data.streak.current })}</div>
            </div>
          </div>

          <h2 className={styles.todayTitle}>{tr('Misi harian')}</h2>
          {data.quests.length === 0 ? (
            <p className={kit.inkMuted}>{tr('Belum ada misi hari ini.')}</p>
          ) : (
            <ul className={styles.quests} data-stagger>
              {data.quests.map((q) => (
                <li key={q.key}>
                  <Icon name={q.done ? 'check-circle' : 'target'} size={20} />
                  <span>{q.title}</span>
                  <span className={kit.inkAccent}>{q.done ? tr('Selesai') : `+${q.xp} XP`}</span>
                </li>
              ))}
            </ul>
          )}

          {!data.active && (
            <Link to="/game/arcade/bamboo" className={`${kit.btn} ${kit.onInk} ${kit.primary} ${kit.block}`}>
              <Icon name="play" size={18} />
              {tr('Main sekarang')}
            </Link>
          )}
        </section>
      </div>

      <section aria-labelledby="arcade-h" className={styles.scopeRow}>
        <div>
          <h2 id="arcade-h" className={kit.cardTitle}>
            {tr('Tiga game belajar')}
          </h2>
          <p className={styles.muted}>{tr('Prototipe yang bisa dimainkan, isinya contoh. Isi buatan AI dari materimu belum tersambung.')}</p>
        </div>
        {!noDocs && (
          <div className={styles.scopeSelect}>
            <Select label={tr('Cakupan materi')} value={effectiveScope} onChange={(e) => onScope(e.target.value)} options={scopeOptions} />
          </div>
        )}
      </section>

      <div className={styles.arcade} data-stagger>
        {ARCADE.map((g) => (
          <Link key={g.key} to={`/game/arcade/${g.key}`} className={styles.modeCard}>
            <Icon name={g.icon} size={36} />
            <span className={styles.modeTitle}>{g.title}</span>
            <span className={styles.modeDesc}>{tr(g.desc)}</span>
          </Link>
        ))}
      </div>

      <p className={kit.muted}>
        {tr('Tantangan harian, turnamen, dan papan peringkat membutuhkan layanan sosial serta penilaian di server, jadi belum tersedia.')}
      </p>
    </div>
  );
}

/** Zig-zag positions of the path's stops, as fractions of the panel. */
const STOPS = [
  [0.1, 0.8],
  [0.26, 0.52],
  [0.43, 0.72],
  [0.59, 0.38],
  [0.75, 0.64],
  [0.9, 0.26],
] as const;
/** A concept counts as cleared from this server score. */
const CLEARED = 70;

/**
 * The first concepts of one material, in order, with their real mastery. Nothing is locked: the green
 * stops are the ones already scored well, the dark one is the next to work on.
 */
function QuestPath({ scope }: { scope: string }) {
  const sel = useMemo(() => parseScope(scope as Parameters<typeof parseScope>[0]), [scope]);
  const payload = useMemo(
    () => (sel.scope_kind === 'document' ? { document_id: sel.scope_id } : sel.scope_kind === 'subject' ? { subject_id: sel.scope_id } : {}),
    [sel],
  );
  const { data } = useRpcQuery<{ concepts: ConceptRow[] }>('concepts_list', payload);

  const all = Array.isArray(data?.concepts) ? data.concepts : [];
  const first = all[0]?.doc_title;
  const stops = all.filter((c) => c.doc_title === first).slice(0, STOPS.length);
  const cleared = (c: ConceptRow) => c.evidence_n > 0 && c.score >= CLEARED;
  const next = stops.findIndex((c) => !cleared(c));

  return (
    <section className={styles.path} aria-labelledby="path-h">
      <h2 id="path-h" className={styles.pathTitle}>
        {first ?? tr('Jalur konsep')}
      </h2>
      <p className={kit.muted}>
        {stops.length > 0
          ? tr('{n} dari {total} dikuasai', { n: stops.filter(cleared).length, total: stops.length })
          : tr('Konsep akan muncul setelah materimu selesai diproses.')}
      </p>
      {stops.length > 0 && (
        <div className={styles.map}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <polyline points={STOPS.slice(0, stops.length).map(([x, y]) => `${x * 100},${y * 100}`).join(' ')} />
          </svg>
          <ol>
            {stops.map((c, i) => {
              const [x, y] = STOPS[i] as readonly [number, number];
              const state = cleared(c) ? 'done' : i === next ? 'next' : 'later';
              return (
                <li key={c.id} className={styles.stop} data-state={state} style={{ left: `${x * 100}%`, top: `${y * 100}%` }}>
                  <span className={styles.node} aria-hidden="true">
                    {state === 'done' ? <Icon name="check" size={22} /> : state === 'next' ? <Icon name="play" size={22} /> : i + 1}
                  </span>
                  <span className={styles.stopName}>{c.term}</span>
                  <span className="sr-only">
                    {state === 'done' ? tr('sudah dikuasai') : state === 'next' ? tr('berikutnya') : tr('belum')}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}

function ActiveRunCard({ run, onChanged }: { run: NonNullable<GameHub['active']>; onChanged: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const abandon = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await rpcCall('play_abandon', { run_id: run.id });
      toast.success('Sesi ditinggalkan');
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err, tr('Gagal meninggalkan sesi.')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SurfaceCard className={styles.activeRun}>
      <div className={styles.activeText}>
        <StatusBadge status="processing" label={tr('Sesi berjalan')} />
        <h2 className={styles.panelTitle}>{run.title}</h2>
        <p className={styles.muted}>
          {run.scope_title ? `${run.scope_title} · ` : ''}{tr('giliran {a} dari {b} · {c}/{d} benar · {xp} XP', { a: run.turn_count, b: run.max_turns, c: run.correct, d: run.total, xp: run.xp })}
        </p>
      </div>
      <div className={styles.activeActions}>
        <Button icon="play" onClick={() => navigate(`/game/main/${run.id}`)}>
          {tr('Lanjutkan')}
        </Button>
        <Button variant="ghost" loading={busy} onClick={abandon}>
          {tr('Tinggalkan')}
        </Button>
      </div>
    </SurfaceCard>
  );
}

