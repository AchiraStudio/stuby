import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  Select,
  Skeleton,
  StatusBadge,
  SurfaceCard,
  useToast,
  type IconName,
} from '../../components/ui';
import { errorMessage, isUnavailableMessage, useRpcQuery } from '../../hooks/useRpcQuery';
import { dropCache, rpcCall } from '../../services/api/rpc';
import kit from '../../components/ui/kit.module.css';
import { parseScope, type ConceptRow, type GameHub, type GameMode } from './types';
import styles from './Games.module.css';
import { tr } from '../../services/i18n';

const MODE_ICON: Record<string, IconName> = {
  ajari: 'message',
  detektif: 'search',
  petualangan: 'compass',
  kasus: 'lightbulb',
  kilat: 'zap',
  boss: 'trophy',
};

const MODE_TIPS: Record<string, string> = {
  ajari: 'Jelaskan dengan kata-katamu sendiri. Murid AI akan bertanya kritis, lalu menilai penjelasanmu dengan rubrik.',
  detektif: 'Cari 1–2 kalimat keliru di dalam penjelasan yang tampak meyakinkan. Koreksi opsional dinilai AI.',
  petualangan: 'Cerita bercabang dengan 3 nyawa. Tiap rintangan adalah tantangan dari materimu.',
  kasus: 'Pilih tindakan untuk skenario dunia nyata, lalu jelaskan alasanmu.',
  kilat: 'Soal cepat, satu tangan. Cocok untuk 5–10 menit.',
  boss: 'Ujian lintas topik tanpa petunjuk dan tanpa umpan balik sampai selesai, ditutup rapor.',
};

const SCOPE_KEY = 'stuby-play-scope';

function newClientKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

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
  const [picked, setPicked] = useState<GameMode | null>(null);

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
        <div className={styles.modes}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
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
  const firstMode = data.modes[0] ?? null;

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

          {!noDocs && firstMode && !data.active && (
            <button type="button" className={`${kit.btn} ${kit.onInk} ${kit.primary} ${kit.block}`} onClick={() => setPicked(firstMode)}>
              <Icon name="play" size={18} />
              {tr('Main sekarang')}
            </button>
          )}
        </section>
      </div>

      {!noDocs && (
        <>
          <section aria-labelledby="scope-h" className={styles.scopeRow}>
            <h2 id="scope-h" className={kit.cardTitle}>
              {tr('Atau pilih mode')}
            </h2>
            <div className={styles.scopeSelect}>
              <Select label={tr('Cakupan materi')} value={effectiveScope} onChange={(e) => onScope(e.target.value)} options={scopeOptions} />
            </div>
          </section>

          <div className={styles.modes} data-stagger>
            {data.modes.map((m) => (
              <button key={m.key} type="button" className={styles.modeCard} onClick={() => setPicked(m)} data-mode={m.key}>
                <Icon name={MODE_ICON[m.key] ?? 'game'} size={36} />
                <span className={styles.modeTitle}>{m.title}</span>
                <span className={styles.modeDesc}>{m.desc}</span>
                <span className={styles.modeMeta}>
                  {m.hints ? tr('{n} giliran · ada petunjuk', { n: m.turns.default }) : tr('{n} giliran · tanpa petunjuk', { n: m.turns.default })}
                </span>
              </button>
            ))}
          </div>
        </>
      )}

      <p className={kit.muted}>
        {tr('Tantangan harian, turnamen, dan papan peringkat membutuhkan layanan sosial serta penilaian di server, jadi belum tersedia.')}
      </p>

      <StartDialog mode={picked} scope={effectiveScope} onClose={() => setPicked(null)} />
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

function StartDialog({ mode, scope, onClose }: { mode: GameMode | null; scope: string; onClose: () => void }) {
  const navigate = useNavigate();
  const [turns, setTurns] = useState('');
  const [level, setLevel] = useState('sedang');
  const [theme, setTheme] = useState('fantasi');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ text: string; unavailable: boolean } | null>(null);
  // One key per dialog opening: a double-click or retry reuses it, so the server can de-duplicate.
  const clientKey = useRef(newClientKey());
  const modeKey = mode?.key;

  useEffect(() => {
    if (!mode) return;
    clientKey.current = newClientKey();
    setTurns(String(mode.turns.default));
    setFailure(null);
    // Reset only when a different mode is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeKey]);

  const start = async () => {
    if (!mode || busy) return;
    const n = Math.max(mode.turns.min, Math.min(mode.turns.max, Number(turns) || mode.turns.default));
    setBusy(true);
    setFailure(null);
    try {
      const res = await rpcCall<{ run: { id: number } }>(
        'play_turn',
        {
          op: 'start',
          game: mode.key,
          ...parseScope(scope),
          options: { jumlah_giliran: n, tingkat: level, ...(mode.key === 'petualangan' ? { tema: theme } : {}) },
          client_key: clientKey.current,
        },
        { timeoutMs: 180_000 },
      );
      dropCache();
      onClose();
      navigate(`/game/main/${res.run.id}`);
    } catch (err) {
      const text = errorMessage(err, tr('Gagal memulai game.'));
      setFailure({ text, unavailable: isUnavailableMessage(text) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={mode !== null}
      onClose={onClose}
      title={mode?.title ?? ''}
      description={mode ? tr(MODE_TIPS[mode.key] ?? mode.desc) : undefined}
      size="sm"
      dismissible={!busy}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {tr('Batal')}
          </Button>
          <Button icon="play" loading={busy} onClick={start}>
            {tr('Mulai')}
          </Button>
        </>
      }
    >
      {mode && (
        <div className={styles.startForm}>
          <Input
            label={`Jumlah giliran (${mode.turns.min}–${mode.turns.max})`}
            type="number"
            min={mode.turns.min}
            max={mode.turns.max}
            inputMode="numeric"
            value={turns}
            onChange={(e) => setTurns(e.target.value)}
            data-autofocus
          />
          <Select
            label={tr('Tingkat')}
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            options={[
              { value: 'mudah', label: 'Mudah' },
              { value: 'sedang', label: 'Sedang' },
              { value: 'sulit', label: 'Sulit' },
            ]}
          />
          {mode.key === 'petualangan' && (
            <Select
              label={tr('Tema cerita')}
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              options={[
                { value: 'fantasi', label: 'Fantasi' },
                { value: 'detektif', label: 'Detektif' },
                { value: 'scifi', label: 'Sains fiksi' },
                { value: 'kantor', label: 'Kantor' },
              ]}
            />
          )}
          {!mode.hints && <p className={styles.muted}>{tr('Mode ini tanpa petunjuk dan tanpa umpan balik sampai selesai.')}</p>}
          {failure && (
            <div className={failure.unavailable ? styles.alertInfo : styles.alertError} role="alert">
              <Icon name={failure.unavailable ? 'info' : 'alert-circle'} size={18} />
              <div>
                <strong>{failure.unavailable ? tr('Game belum bisa dimulai') : tr('Gagal memulai game')}</strong>
                <p>{failure.text}</p>
              </div>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
