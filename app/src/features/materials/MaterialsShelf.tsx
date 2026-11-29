import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ErrorState, Icon, Skeleton, type IconName } from '../../components/ui';
import kit from '../../components/ui/kit.module.css';
import { rpcCall } from '../../services/api/rpc';
import { tr } from '../../services/i18n';
import { SubjectManageDialog } from './SubjectManageDialog';
import type { MaterialDoc, SubjectItem } from './types';
import { UploadDialog } from './UploadDialog';
import styles from './Shelf.module.css';

/** How many covers the shelf shows before "all materials" takes over. */
const ON_SHELF = 3;
const COVERS = ['coverInk', 'coverLeaf', 'coverSun'] as const;

const WAYS: { tab: string; icon: IconName; title: string; hint: string }[] = [
  { tab: 'catatan', icon: 'file-text', title: 'Catatan', hint: 'Baca ringkasannya' },
  { tab: 'kuis', icon: 'quiz', title: 'Kuis', hint: 'Uji pemahamanmu' },
  { tab: 'mindmap', icon: 'network', title: 'Peta pikiran', hint: 'Lihat hubungan antar gagasan' },
  { tab: 'chat', icon: 'message', title: 'Tanya materi ini', hint: 'Jawaban dengan nomor halaman' },
];

/** The server may send the time as epoch seconds or as a date string; without either, the id orders. */
const stamp = (d: MaterialDoc): number => {
  const v: unknown = d.updated_at ?? d.created_at;
  if (typeof v === 'number') return v;
  return typeof v === 'string' ? Date.parse(v) || 0 : 0;
};
const byNewest = (a: MaterialDoc, b: MaterialDoc) => stamp(b) - stamp(a) || b.id - a.id;

/** The front page of Materials: the latest files as book covers, where you stopped, and ways to study. */
export function MaterialsShelf() {
  const navigate = useNavigate();
  const [docs, setDocs] = useState<MaterialDoc[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [accuracy, setAccuracy] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [managing, setManaging] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [subjectRes, docRes] = await Promise.all([
        rpcCall<{ subjects: SubjectItem[] }>('list_subjects'),
        rpcCall<{ documents: MaterialDoc[] }>('list_documents', {}, { bypassCache: silent }),
      ]);
      setSubjects(subjectRes.subjects || []);
      setDocs([...(docRes.documents || [])].sort(byNewest));
    } catch (err: any) {
      if (!silent) setError(err?.message || tr('Gagal memuat katalog materi.'));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Quiz accuracy per material, where the server has it. The shelf works without.
  useEffect(() => {
    let alive = true;
    rpcCall<{ documents?: { id?: number; document_id?: number; acc?: number; mastery_rate?: number }[] }>('progress')
      .then((res) => {
        if (!alive || !Array.isArray(res?.documents)) return;
        const map: Record<string, number> = {};
        for (const d of res.documents) {
          const pct = d.acc ?? d.mastery_rate;
          const id = d.id ?? d.document_id;
          if (typeof pct === 'number' && id !== undefined) map[id] = Math.round(pct);
        }
        setAccuracy(map);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  // Keep a file that is still being read up to date.
  useEffect(() => {
    if (!docs.some((d) => d.status === 'processing' || d.status === 'queued')) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load(true);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [docs, load]);

  if (loading) {
    return (
      <div aria-busy="true" aria-label={tr('Memuat katalog materi')} className={styles.shelf}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} height="250px" borderRadius="16px" />
        ))}
      </div>
    );
  }
  if (error) {
    return <ErrorState title={tr('Gagal Memuat Materi')} message={error} onRetry={() => load()} />;
  }

  const current = docs.find((d) => d.status === 'ready');
  const busy = docs.filter((d) => d.status === 'processing' || d.status === 'queued').length;
  const subtitle =
    docs.length === 0
      ? tr('Rakmu masih kosong.')
      : busy > 0
        ? tr('{n} materi di rakmu, {busy} masih diproses.', { n: docs.length, busy })
        : tr('{n} materi di rakmu.', { n: docs.length });

  const coverLine = (d: MaterialDoc) => {
    if (d.status === 'error') return tr('Gagal diproses');
    if (d.status !== 'ready') return tr('Sedang diproses');
    if (accuracy[d.id] !== undefined) return tr('akurasi kuis');
    return d.quiz_count ? tr('{n} kuis siap', { n: d.quiz_count }) : tr('Siap dipelajari');
  };
  const coverFigure = (d: MaterialDoc) => {
    if (accuracy[d.id] !== undefined) return `${accuracy[d.id]}%`;
    if (d.status !== 'ready') return d.job_progress != null ? `${Math.round(d.job_progress)}%` : '…';
    return d.page_count ? tr('{n} hal.', { n: d.page_count }) : '–';
  };

  const addCard = (
    <button type="button" className={styles.add} onClick={() => setUploading(true)}>
      <Icon name="upload" size={28} />
      <strong>{tr('Tambah materi')}</strong>
      <span className={kit.muted}>{tr('PDF, slide, catatan, atau foto')}</span>
    </button>
  );

  return (
    <div>
      <header className={kit.head}>
        <div>
          <h1 className={kit.headTitle}>{tr('Materi')}</h1>
          <p className={kit.headSub}>{subtitle}</p>
        </div>
        <div className={kit.headActions}>
          <button type="button" className={`${kit.btn} ${kit.primary}`} onClick={() => setUploading(true)}>
            <Icon name="upload" size={18} />
            {tr('Unggah materi')}
          </button>
          <button type="button" className={kit.btn} onClick={() => setManaging(true)}>
            <Icon name="folder" size={18} />
            {tr('Mata pelajaran')}
          </button>
          {docs.length > 0 && (
            <Link to="/materi/semua" className={kit.btn}>
              <Icon name="list" size={18} />
              {tr('Semua materi')}
            </Link>
          )}
        </div>
      </header>

      {docs.length === 0 ? (
        <section className={kit.hollow}>
          {addCard}
          <h2>{tr('Taruh buku pertamamu di rak')}</h2>
          <p>{tr('Unggah berkas untuk dipelajari: catatan, kuis, dan kartu belajar dibuat darinya.')}</p>
        </section>
      ) : (
        <>
          <ul className={styles.shelf} data-stagger aria-label={tr('Rak materi')} data-scroll-x>
            {docs.slice(0, ON_SHELF).map((d, i) => (
              <li key={d.id}>
                <Link to={`/materi/${d.id}`} className={`${styles.cover} ${styles[COVERS[i % COVERS.length] as string]}`}>
                  <span className={styles.subject}>{d.subject_name || tr('Tanpa mata pelajaran')}</span>
                  <span className={styles.coverTitle}>{d.title}</span>
                  <span className={styles.figure}>{coverFigure(d)}</span>
                  <span className={styles.coverLine}>{coverLine(d)}</span>
                  <span className={styles.meter} aria-hidden="true">
                    <span data-grow="x" style={{ width: `${accuracy[d.id] ?? d.job_progress ?? 0}%` }} />
                  </span>
                </Link>
              </li>
            ))}
            <li>{addCard}</li>
          </ul>

          {current && (
            <section className={styles.resume} aria-labelledby="shelf-resume">
              <span className={styles.page} aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </span>
              <div className={kit.rowText}>
                <span className={styles.resumeEyebrow}>{tr('Lanjutkan dari terakhir')}</span>
                <h2 id="shelf-resume" className={kit.cardTitle}>
                  {current.title}
                </h2>
                {current.page_count ? <span className={kit.muted}>{tr('{n} halaman', { n: current.page_count })}</span> : null}
              </div>
              <div className={kit.headActions}>
                <Link to={`/materi/${current.id}`} className={`${kit.btn} ${kit.primary}`}>
                  {tr('Lanjutkan membaca')}
                </Link>
                <Link to={`/materi/${current.id}?tab=chat`} className={kit.btn}>
                  <Icon name="message" size={18} />
                  {tr('Tanya tutor AI')}
                </Link>
              </div>
            </section>
          )}

          {current && (
            <section aria-labelledby="shelf-ways">
              <h2 id="shelf-ways" className={kit.cardTitle}>
                {tr('Pelajari dengan caramu')}
              </h2>
              <ul className={styles.ways} data-stagger>
                {WAYS.map((w) => (
                  <li key={w.tab}>
                    <button type="button" className={kit.row} onClick={() => navigate(`/materi/${current.id}?tab=${w.tab}`)}>
                      <span className={kit.rowIcon}>
                        <Icon name={w.icon} size={20} />
                      </span>
                      <span className={kit.rowText}>
                        <span className={kit.rowTitle}>{tr(w.title)}</span>
                        <span className={kit.rowHint}>{tr(w.hint)}</span>
                      </span>
                      <Icon name="chevron-right" size={20} className={kit.chevron} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <UploadDialog
        isOpen={uploading}
        onClose={() => setUploading(false)}
        subjects={subjects}
        onSuccess={(docId) => {
          load(true);
          navigate(`/materi/${docId}`);
        }}
      />
      <SubjectManageDialog isOpen={managing} onClose={() => setManaging(false)} subjects={subjects} onSubjectsChange={() => load(true)} />
    </div>
  );
}
