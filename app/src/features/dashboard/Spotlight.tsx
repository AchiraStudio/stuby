import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Icon, useToast } from '../../components/ui';
import kit from '../../components/ui/kit.module.css';
import { useI18n } from '../../services/i18n';
import { reducedMotion } from '../../services/motion/preference';
import { useBanners } from '../banners';
import { fetchOpportunities, trackOpportunity } from '../opportunities/api';
import type { Opportunity } from '../opportunities/types';
import { categoryLabel, deadlineState, formatDeadline } from '../opportunities/utils';
import styles from './Dashboard.module.css';

const AUTO_MS = 6500;

interface Slide {
  key: string;
  eyebrow: string;
  title: string;
  body?: string;
  cta: string;
  to?: string;
  href?: string;
  /** Set for opportunity slides: offers "save the deadline". */
  opportunityId?: number;
}

/**
 * The dark panel at the top of Home: open scholarships and competitions from the server, then the
 * banner slots. Paid placements are always labelled "Iklan". It rotates unless the person pauses it,
 * points at it, focuses inside it, or asked the system for reduced motion.
 */
export function Spotlight({ phone }: { phone: boolean }) {
  const { t } = useI18n();
  const toast = useToast();
  const banners = useBanners('hero');
  const [opps, setOpps] = useState<Opportunity[]>([]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchOpportunities({ limit: 12 }, controller.signal)
      .then((list) =>
        setOpps(
          list
            .filter((o) => deadlineState(o.deadline).kind !== 'closed')
            .sort((a, b) => a.deadline - b.deadline)
            .slice(0, 2),
        ),
      )
      .catch(() => undefined); // No opportunities service: the banners still show.
    return () => controller.abort();
  }, []);

  const slides = useMemo<Slide[]>(
    () => [
      ...opps.map((o) => ({
        key: `opp-${o.id}`,
        eyebrow: `${categoryLabel(o.category)} · ${deadlineState(o.deadline).label}`,
        title: o.title,
        body: [o.organizer, formatDeadline(o.deadline)].filter(Boolean).join(' · '),
        cta: t('Lihat detail'),
        to: '/peluang',
        opportunityId: o.id,
      })),
      ...banners.map((b) => ({
        key: b.id,
        eyebrow: b.kind === 'ad' ? t('Iklan') : t('Promo'),
        title: t(b.title),
        body: b.body ? t(b.body) : undefined,
        cta: t(b.cta),
        to: b.to,
        href: b.href,
      })),
    ],
    [opps, banners, t],
  );

  const count = slides.length;
  const current = slides[Math.min(index, count - 1)];

  useEffect(() => {
    if (paused || held || count < 2) return;
    if (reducedMotion()) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % count), AUTO_MS);
    return () => window.clearInterval(id);
  }, [paused, held, count]);

  if (!current) return null;

  const save = async (id: number) => {
    setSaving(true);
    try {
      await trackOpportunity(id);
      toast.success(t('Disimpan ke daftarmu'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Gagal menyimpan peluang.'));
    } finally {
      setSaving(false);
    }
  };

  const step = (by: number) => setIndex((i) => (Math.min(i, count - 1) + by + count) % count);

  return (
    <section
      className={`${kit.ink} ${styles.spotlight}`}
      aria-roledescription={t('korsel')}
      aria-label={t('Sorotan')}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setHeld(false)}
    >
      <div className={styles.slide} key={current.key}>
        <p className={`${styles.eyebrow} ${kit.inkAccent}`}>{current.eyebrow}</p>
        <h2 className={styles.slideTitle}>{current.title}</h2>
        {current.body && <p className={`${styles.slideBody} ${kit.inkMuted}`}>{current.body}</p>}
        <div className={styles.slideActions}>
          {current.href ? (
            <a className={`${kit.btn} ${kit.onInk} ${kit.primary}`} href={current.href} target="_blank" rel="sponsored noopener noreferrer">
              {current.cta}
              <Icon name="external-link" size={16} />
            </a>
          ) : (
            <Link className={`${kit.btn} ${kit.onInk} ${kit.primary}`} to={current.to ?? '/'}>
              {current.cta}
            </Link>
          )}
          {current.opportunityId !== undefined && !phone && (
            <button
              type="button"
              className={`${kit.btn} ${kit.onInk}`}
              disabled={saving}
              onClick={() => void save(current.opportunityId as number)}
            >
              {t('Simpan tenggat')}
            </button>
          )}
        </div>
      </div>

      {count > 1 && (
        <div className={styles.spotFoot}>
          <span className={kit.inkMuted}>
            {t('{n} dari {total}', { n: Math.min(index, count - 1) + 1, total: count })}
          </span>
          <div className={styles.spotControls}>
            <button type="button" aria-label={paused ? t('Putar sorotan') : t('Jeda sorotan')} onClick={() => setPaused((p) => !p)}>
              <Icon name={paused ? 'play' : 'pause'} size={20} />
            </button>
            <button type="button" aria-label={t('Sorotan sebelumnya')} onClick={() => step(-1)}>
              <Icon name="chevron-left" size={20} />
            </button>
            <button type="button" aria-label={t('Sorotan berikutnya')} onClick={() => step(1)}>
              <Icon name="chevron-right" size={20} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
