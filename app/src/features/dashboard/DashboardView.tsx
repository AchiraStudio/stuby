import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ErrorState, Icon, Skeleton } from '../../components/ui';
import kit from '../../components/ui/kit.module.css';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { rpcCall } from '../../services/api/rpc';
import { currentLocale, useI18n } from '../../services/i18n';
import { buildDashboardModel, pointSeconds, ratio, type DashboardModel } from './normalize';
import { Spotlight } from './Spotlight';
import type { DashboardResponse, RecentDoc } from './types';
import { fmtDur, greeting } from './utils';
import styles from './Dashboard.module.css';

/** One thing to do today. These stand where the design shows calendar sessions: all are real work. */
interface Task {
  key: string;
  title: string;
  hint: string;
  to: string;
  action: string;
  /** Accessible name of the button, when the visible word alone would be ambiguous. */
  label: string;
}

interface MaterialScore {
  name: string;
  pct: number;
}

const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Monday to Sunday of the week holding `today`. */
function weekOf(today: Date): Date[] {
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
}

/** The server's `progress.documents`: quiz accuracy per material. */
function materialScores(raw: unknown): MaterialScore[] {
  const docs = (raw as { documents?: unknown[] } | null)?.documents;
  if (!Array.isArray(docs)) return [];
  return docs
    .map((d) => {
      const row = d as { title?: string; acc?: number; mastery_rate?: number };
      const pct = row.acc ?? row.mastery_rate;
      return typeof pct === 'number' && row.title ? { name: row.title, pct: Math.round(pct) } : null;
    })
    .filter((x): x is MaterialScore => x !== null)
    .slice(0, 3);
}

export function DashboardView() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [dueCards, setDueCards] = useState(0);
  const [scores, setScores] = useState<MaterialScore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { t } = useI18n();
  const phone = useMediaQuery('(max-width: 768px)');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await rpcCall<DashboardResponse>('dashboard'));
    } catch (err: any) {
      setError(err?.message || t('Gagal memuat ringkasan belajar'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Extras: Home still works if either fails.
  useEffect(() => {
    let alive = true;
    rpcCall<{ counts?: { due?: number } }>('cards_stats')
      .then((r) => alive && setDueCards(r?.counts?.due ?? 0))
      .catch(() => undefined);
    rpcCall<unknown>('progress')
      .then((r) => alive && setScores(materialScores(r)))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const model = useMemo(() => (data ? buildDashboardModel(data) : null), [data]);

  if (loading) {
    return (
      <div className={styles.home} aria-busy="true" aria-label={t('Memuat beranda')}>
        <div className={styles.top}>
          <Skeleton height="344px" borderRadius="24px" />
          <Skeleton height="344px" borderRadius="24px" />
        </div>
        <div className={styles.bottom}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height="340px" borderRadius="24px" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data || !model) {
    return (
      <div className={styles.home} aria-label={t('Error beranda')}>
        <ErrorState
          title={t('Gagal Memuat Beranda')}
          message={error || t('Terjadi kesalahan saat memuat data dasbor.')}
          onRetry={loadDashboard}
        />
      </div>
    );
  }

  const docs = data.recent_docs ?? [];
  const lastDoc = docs[0];
  const weakCount = data.weak_count ?? 0;
  const weakest = data.weak_topics?.[0]?.topic;
  const firstDay = docs.length === 0 && model.attempts === 0;

  const tasks: Task[] = [];
  if (weakCount > 0) {
    tasks.push({
      key: 'weak',
      title: t('Ulangi {n} soal lemah', { n: weakCount }),
      hint: weakest ? t('Paling lemah: {topic}', { topic: weakest }) : t('Soal yang pernah salah'),
      to: '/soal-lemah',
      action: t('Mulai'),
      label: t('Ulangi {n} soal lemah', { n: weakCount }),
    });
  }
  if (dueCards > 0) {
    tasks.push({
      key: 'cards',
      title: t('{n} kartu jatuh tempo', { n: dueCards }),
      hint: t('Ulangan berjadwal'),
      to: '/kartu',
      action: t('Mulai'),
      label: t('Ulangi {n} kartu', { n: dueCards }),
    });
  }
  if (lastDoc) {
    tasks.push({
      key: 'doc',
      title: t('Lanjutkan materi terakhir'),
      hint: lastDoc.subject_name || t('Catatan dan kuis'),
      to: `/materi/${lastDoc.id}`,
      action: t('Buka'),
      label: t('Lanjutkan: {title}', { title: lastDoc.title }),
    });
  }

  const greet = `${greeting()}.`;
  const tasksLine = tasks.length > 0 ? t('{n} hal menunggu hari ini', { n: tasks.length }) : t('Belum ada yang menunggu hari ini');

  const header = phone ? (
    <header className={styles.phoneHead}>
      <div>
        <h1 className={kit.headTitle}>{greet}</h1>
        <p className={kit.headSub}>{firstDay ? t('Hari pertama. Mulai yang ringan.') : tasksLine}</p>
      </div>
      <Link to="/notifikasi" className={styles.roundLink} aria-label={t('Notifikasi')}>
        <Icon name="bell" size={22} />
      </Link>
      <Link to="/profil" className={`${styles.roundLink} ${styles.avatar}`} aria-label={t('Profil')}>
        <Icon name="user" size={22} />
      </Link>
    </header>
  ) : (
    <h1 className="sr-only">{greet}</h1>
  );

  const calendar = <StudyCalendar data={data} tasks={tasks} phone={phone} />;

  if (firstDay) {
    return (
      <div className={styles.home} aria-label={t('Beranda')}>
        {header}
        <div className={styles.top}>
          <section className={`${kit.ink} ${styles.spotlight}`}>
            <p className={`${styles.eyebrow} ${kit.inkAccent}`}>{t('Selamat datang di Stuby')}</p>
            <h2 className={styles.slideTitle}>{t('Tambah satu materi. Sisanya menyusul.')}</h2>
            <p className={`${styles.slideBody} ${kit.inkMuted}`}>
              {t('Unggah berkas, lalu daftar belajar, kuis, dan progresmu mulai terisi.')}
            </p>
            <div className={styles.slideActions}>
              <Link to="/materi" className={`${kit.btn} ${kit.onInk} ${kit.primary}`}>
                <Icon name="upload" size={18} />
                {t('Unggah materi')}
              </Link>
            </div>
          </section>
          {calendar}
        </div>
        <div className={styles.starters}>
          <Starter
            icon="folder"
            title={t('Belum ada materi belajar')}
            text={t('Materi dan kuismu akan berbaris di sini.')}
            to="/materi"
            action={t('Unggah Materi Pertama')}
          />
          <Starter
            icon="flame"
            title={t('{n} hari beruntun', { n: model.streakCount })}
            text={t('Selesaikan satu sesi hari ini untuk mulai menghitung.')}
            to="/pengaturan"
            action={t('Atur target harian')}
          />
          <Starter
            icon="users"
            title={t('Komunitas')}
            text={t('Pratinjau reels komunitas berisi kiriman contoh. Fotomu sendiri hanya tersimpan di perangkat ini.')}
            to="/komunitas"
            action={t('Buka komunitas')}
          />
        </div>
      </div>
    );
  }

  const next = <StudyNext docs={docs} />;
  const streak = <Streak model={model} scores={scores} />;
  const community = (
    <section className={`${kit.card} ${styles.community}`} aria-labelledby="home-community">
      <div className={kit.cardHead}>
        <h2 id="home-community" className={kit.cardTitle}>
          {t('Komunitas')}
        </h2>
        <Link to="/komunitas" className={kit.link}>
          {t('Buka komunitas')}
        </Link>
      </div>
      <p className={styles.communityText}>
        {t('Pratinjau reels komunitas berisi kiriman contoh. Fotomu sendiri hanya tersimpan di perangkat ini.')}
      </p>
      <Link to="/bantuan" className={styles.fauxInput}>
        {t('Baca aturan keamanan komunitas')}
      </Link>
    </section>
  );

  return (
    <div className={styles.home} aria-label={t('Beranda')}>
      {header}
      {phone ? (
        <>
          {calendar}
          {streak}
          {next}
          <Spotlight phone />
          {community}
        </>
      ) : (
        <>
          <div className={styles.top}>
            <Spotlight phone={false} />
            {calendar}
          </div>
          <div className={styles.bottom} data-stagger>
            {next}
            {streak}
            {community}
          </div>
        </>
      )}
    </div>
  );
}

function StudyCalendar({ data, tasks, phone }: { data: DashboardResponse; tasks: Task[]; phone: boolean }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const today = new Date();
  const studied = new Set(
    (data.heatmap ?? []).filter((p) => pointSeconds(p) > 0).map((p) => (p.day ?? p.date ?? '').slice(0, 10)),
  );
  const month = today.toLocaleDateString(currentLocale(), { month: 'long', year: 'numeric' });

  return (
    <section className={`${styles.calendar} ${phone ? kit.card : ''}`} aria-labelledby="home-calendar">
      <div className={styles.calendarHead}>
        <h2 id="home-calendar" className={kit.cardTitle}>
          {t('Kalender belajar')}
        </h2>
        <span className={kit.muted}>{month}</span>
      </div>

      <ol className={styles.week} data-stagger>
        {weekOf(today).map((d) => {
          const key = isoDay(d);
          const isToday = key === isoDay(today);
          const done = studied.has(key);
          return (
            <li key={key} className={isToday ? styles.today : undefined} aria-current={isToday ? 'date' : undefined}>
              <span className={styles.weekday}>
                {d.toLocaleDateString(currentLocale(), { weekday: 'short' }).replace('.', '')}
              </span>
              <span className={styles.date}>{d.getDate()}</span>
              <span className={done ? styles.dot : styles.noDot} aria-hidden="true" />
              {done && <span className="sr-only">{t('ada sesi belajar')}</span>}
            </li>
          );
        })}
      </ol>

      {tasks.length === 0 ? (
        <p className={styles.noTasks}>{t('Belum ada sesi. Daftarnya muncul setelah unggahan pertamamu.')}</p>
      ) : (
        <ul className={kit.rows} data-stagger>
          {tasks.map((task, i) => (
            <li key={task.key} className={styles.task}>
              <span className={kit.rowText}>
                <span className={kit.rowTitle}>{task.title}</span>
                <span className={kit.rowHint}>{task.hint}</span>
              </span>
              <button
                type="button"
                className={`${kit.btn} ${i === 0 ? kit.primary : ''}`}
                aria-label={task.label}
                onClick={() => navigate(task.to)}
              >
                {task.action}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function StudyNext({ docs }: { docs: RecentDoc[] }) {
  const { t } = useI18n();
  const hint = (d: RecentDoc) => {
    if (d.status === 'ready') return d.page_count ? t('{n} halaman · siap dipelajari', { n: d.page_count }) : t('Siap dipelajari');
    if (d.status === 'error') return t('Gagal diproses');
    return t('Sedang diproses');
  };

  return (
    <section className={`${kit.card} ${styles.next}`} aria-labelledby="home-next">
      <div className={kit.cardHead}>
        <h2 id="home-next" className={kit.cardTitle}>
          {t('Belajar berikutnya')}
        </h2>
        <Link to="/materi" className={kit.link}>
          {t('Semua materi')}
        </Link>
      </div>
      {docs.length === 0 ? (
        <p className={kit.muted}>{t('Belum ada materi belajar')}</p>
      ) : (
        <ul className={kit.rows}>
          {docs.slice(0, 3).map((d) => (
            <li key={d.id}>
              <Link to={`/materi/${d.id}`} className={kit.row}>
                <span className={kit.rowText}>
                  <span className={kit.rowTitle}>{d.title}</span>
                  <span className={kit.rowHint}>{hint(d)}</span>
                </span>
                <Icon name="chevron-right" size={20} className={kit.chevron} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link to="/materi" className={`${kit.btn} ${kit.block} ${styles.nextButton}`}>
        <Icon name="plus" size={20} />
        {t('Unggah materi')}
      </Link>
    </section>
  );
}

function Streak({ model, scores }: { model: DashboardModel; scores: MaterialScore[] }) {
  const { t } = useI18n();
  const goal = model.goalSeconds;
  const today = model.todaySeconds;
  const weekLine =
    model.weekGoalSeconds != null
      ? t('{done} dari {goal} minggu ini', { done: fmtDur(model.weekSeconds), goal: fmtDur(model.weekGoalSeconds) })
      : t('{done} minggu ini', { done: fmtDur(model.weekSeconds) });

  return (
    <section className={`${kit.card} ${styles.streak}`} aria-labelledby="home-streak">
      <div className={styles.streakHead}>
        <span className={styles.badge} aria-hidden="true">
          {model.streakCount}
        </span>
        <div>
          <h2 id="home-streak" className={styles.streakTitle}>
            <span className="sr-only">{model.streakCount} </span>
            {t('hari beruntun')}
          </h2>
          <p className={kit.muted}>{weekLine}</p>
        </div>
      </div>

      {scores.length === 0 ? (
        <p className={styles.noScores}>{t('Selesaikan kuis untuk melihat nilai tiap materi.')}</p>
      ) : (
        <ul className={styles.bars} aria-label={t('Akurasi kuis per materi')}>
          {scores.map((s) => (
            <li key={s.name}>
              <span className={styles.track} aria-hidden="true">
                <span data-grow="y" style={{ height: `${Math.max(4, Math.min(100, s.pct))}%` }} />
              </span>
              <strong>{s.pct}%</strong>
              <span className={styles.barName} title={s.name}>
                {s.name}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className={styles.todayLine} role="group" aria-label={t('Belajar hari ini')}>
        <span>
          {t('Hari ini')}: <strong>{today != null ? fmtDur(today) : '–'}</strong>
        </span>
        <span className={kit.muted}>
          {goal != null ? t('Target harian {goal}', { goal: fmtDur(goal) }) : t('Target harian belum tersedia')}
        </span>
        {today != null && goal != null && (
          <span
            className={styles.meter}
            role="img"
            aria-label={t('Belajar {time} dari target {goal} hari ini', { time: fmtDur(today), goal: fmtDur(goal) })}
          >
            <span style={{ width: `${ratio(today, goal) * 100}%` }} />
          </span>
        )}
      </div>
    </section>
  );
}

function Starter({ icon, title, text, to, action }: { icon: 'folder' | 'flame' | 'users'; title: string; text: string; to: string; action: string }) {
  return (
    <section className={`${kit.card} ${styles.starter}`}>
      <span className={kit.rowIcon}>
        <Icon name={icon} size={22} />
      </span>
      <h2 className={styles.streakTitle}>{title}</h2>
      <p className={kit.muted}>{text}</p>
      <Link to={to} className={kit.btn}>
        {action}
      </Link>
    </section>
  );
}
