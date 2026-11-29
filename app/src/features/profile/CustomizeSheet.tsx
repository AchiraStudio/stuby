import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, Icon, useToast } from '../../components/ui';
import { useI18n } from '../../services/i18n';
import { imageFileToCover } from './avatar';
import { ALIGNS, BACKGROUNDS, COVERS, DEFAULT_STYLE, FONTS, GRIDS, RINGS, SHAPES, type Hideable, type ProfileStyle, type SectionId } from './profileStyle';
import styles from './Customize.module.css';

export interface Look {
  style: ProfileStyle;
  cover: string | null;
}

const ACCENTS = ['#8DC63F', '#F5C73A', '#FF8A5B', '#FF5C8A', '#B58CFF', '#5AA9FF', '#37D6C4', '#F4F6EE'];
const THEMES: [string, string][] = [
  ['#1F2A44', '#4B2E5A'],
  ['#0F3D33', '#0E1210'],
  ['#3B1524', '#120A10'],
  ['#F7E8C9', '#F3C9B5'],
  ['#E4F2CC', '#CDE7F0'],
  ['#101418', '#2A3340'],
];

const NAMES: Record<string, string> = {
  app: 'Bawaan', solid: 'Warna polos', gradient: 'Gradasi', none: 'Tanpa', photo: 'Foto',
  circle: 'Bulat', squircle: 'Lembut', square: 'Kotak', hexagon: 'Segi enam',
  accent: 'Warna aksen', rainbow: 'Pelangi',
  sans: 'Modern', serif: 'Klasik', mono: 'Mesin tik',
  side: 'Samping', center: 'Tengah',
  tall: 'Tiga kolom', two: 'Dua kolom', original: 'Bentuk asli',
};
const SECTION_NAMES: Record<SectionId, string> = { about: 'Bio dan tautan', actions: 'Tombol', highlights: 'Lingkaran sorotan', posts: 'Kiriman' };
const TOGGLES: [Hideable, string][] = [
  ['about', 'Bio dan tautan'],
  ['highlights', 'Lingkaran sorotan'],
  ['stat:posts', 'Angka kiriman'],
  ['stat:followers', 'Angka pengikut'],
  ['stat:following', 'Angka mengikuti'],
  ['stat:streak', 'Angka hari beruntun'],
  ['stat:quizzes', 'Angka kuis selesai'],
  ['hl:new', 'Lingkaran "Baru"'],
  ['hl:streak', 'Lingkaran hari beruntun'],
  ['hl:subjects', 'Lingkaran mata pelajaran'],
];
const PANES = [
  ['colour', 'Warna'],
  ['photo', 'Foto'],
  ['layout', 'Tata letak'],
  ['sections', 'Bagian'],
] as const;

/**
 * The profile editor: a sheet over the lower part of the screen, so the real profile above it changes
 * as you choose. Nothing is stored until you save.
 */
export function CustomizeSheet({ value, saving, onChange, onSave, onClose }: { value: Look; saving: boolean; onChange: (next: Look) => void; onSave: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [pane, setPane] = useState<(typeof PANES)[number][0]>('colour');
  const file = useRef<HTMLInputElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const { style } = value;
  const set = (patch: Partial<ProfileStyle>) => onChange({ ...value, style: { ...style, ...patch } });

  useEffect(() => {
    close.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choices = <T extends string>(label: string, all: readonly T[], current: T, pickOne: (v: T) => void) => (
    <fieldset className={styles.group}>
      <legend>{t(label)}</legend>
      <div className={styles.chips}>
        {all.map((v) => (
          <button key={v} type="button" className={styles.chip} aria-pressed={current === v} onClick={() => pickOne(v)}>
            {t(v === 'square' && label === 'Kisi kiriman' ? 'Persegi' : (NAMES[v] ?? v))}
          </button>
        ))}
      </div>
    </fieldset>
  );

  const colourInput = (label: string, current: string, pickOne: (v: string) => void) => (
    <label className={styles.custom}>
      <input type="color" value={current.toLowerCase()} onChange={(e) => pickOne(e.target.value.toUpperCase())} />
      <span>{t(label)}</span>
    </label>
  );

  const move = (id: SectionId, by: number) => {
    const order = [...style.order];
    const from = order.indexOf(id);
    const to = from + by;
    if (to < 0 || to >= order.length) return;
    [order[from], order[to]] = [order[to]!, order[from]!];
    set({ order });
  };

  const addCover = async (picked: File | undefined) => {
    if (!picked) return;
    try {
      const cover = await imageFileToCover(picked);
      onChange({ cover, style: { ...style, cover: 'photo' } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('Gambar ini tidak bisa diproses. Coba berkas lain.'));
    }
  };

  return createPortal(
    <section className={styles.sheet} role="dialog" aria-label={t('Hias profil')}>
      <header>
        <h2>{t('Hias profil')}</h2>
        <button ref={close} type="button" className={styles.icon} onClick={onClose} aria-label={t('Tutup')}>
          <Icon name="x" size={22} />
        </button>
      </header>
      <div className={styles.panes} role="tablist" aria-label={t('Hias profil')}>
        {PANES.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={pane === id} onClick={() => setPane(id)}>
            {t(label)}
          </button>
        ))}
      </div>

      <div className={styles.body}>
        {pane === 'colour' && (
          <>
            <fieldset className={styles.group}>
              <legend>{t('Warna aksen')}</legend>
              <div className={styles.swatches}>
                {ACCENTS.map((c) => (
                  <button key={c} type="button" style={{ background: c }} aria-label={c} aria-pressed={style.accent === c} onClick={() => set({ accent: c })} />
                ))}
                {colourInput('Warna lain', style.accent, (accent) => set({ accent }))}
              </div>
            </fieldset>
            {choices('Latar halaman', BACKGROUNDS, style.background, (background) => set({ background }))}
            {style.background !== 'app' && (
              <fieldset className={styles.group}>
                <legend>{t('Warna latar')}</legend>
                <div className={styles.swatches}>
                  {THEMES.map(([from, to]) => (
                    <button key={from} type="button" style={{ background: `linear-gradient(160deg, ${from}, ${to})` }} aria-label={`${from} ${to}`} aria-pressed={style.from === from && style.to === to} onClick={() => set({ from, to })} />
                  ))}
                  {colourInput('Warna pertama', style.from, (from) => set({ from }))}
                  {style.background === 'gradient' && colourInput('Warna kedua', style.to, (to) => set({ to }))}
                </div>
              </fieldset>
            )}
          </>
        )}

        {pane === 'photo' && (
          <>
            {choices('Sampul', COVERS, style.cover, (cover) => {
              if (cover === 'photo' && !value.cover) file.current?.click();
              else set({ cover });
            })}
            <Button variant="outline" icon="camera" onClick={() => file.current?.click()}>
              {t('Pilih foto sampul')}
            </Button>
            <input
              ref={file}
              type="file"
              accept="image/*"
              hidden
              tabIndex={-1}
              onChange={(e) => {
                void addCover(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            {choices('Bentuk foto profil', SHAPES, style.shape, (shape) => set({ shape }))}
            {choices('Bingkai foto', RINGS, style.ring, (ring) => set({ ring }))}
          </>
        )}

        {pane === 'layout' && (
          <>
            {choices('Posisi nama', ALIGNS, style.align, (align) => set({ align }))}
            {choices('Gaya huruf', FONTS, style.font, (font) => set({ font }))}
            {choices('Kisi kiriman', GRIDS, style.grid, (grid) => set({ grid }))}
          </>
        )}

        {pane === 'sections' && (
          <>
            <fieldset className={styles.group}>
              <legend>{t('Urutan')}</legend>
              <ol className={styles.order}>
                {style.order.map((id, i) => (
                  <li key={id}>
                    <span>{t(SECTION_NAMES[id])}</span>
                    <button type="button" className={styles.icon} disabled={i === 0} onClick={() => move(id, -1)} aria-label={t('Naikkan {name}', { name: t(SECTION_NAMES[id]) })}>
                      <Icon name="chevron-up" size={20} />
                    </button>
                    <button type="button" className={styles.icon} disabled={i === style.order.length - 1} onClick={() => move(id, 1)} aria-label={t('Turunkan {name}', { name: t(SECTION_NAMES[id]) })}>
                      <Icon name="chevron-down" size={20} />
                    </button>
                  </li>
                ))}
              </ol>
            </fieldset>
            <fieldset className={styles.group}>
              <legend>{t('Tampilkan')}</legend>
              {TOGGLES.map(([id, label]) => (
                <label key={id} className={styles.toggle}>
                  <span>{t(label)}</span>
                  <input
                    type="checkbox"
                    checked={!style.hidden.includes(id)}
                    onChange={(e) => set({ hidden: e.target.checked ? style.hidden.filter((x) => x !== id) : [...style.hidden, id] })}
                  />
                </label>
              ))}
            </fieldset>
          </>
        )}
      </div>

      <footer>
        <Button variant="ghost" onClick={() => onChange({ cover: null, style: DEFAULT_STYLE })}>
          {t('Kembalikan bawaan')}
        </Button>
        <Button loading={saving} onClick={onSave}>
          {t('Simpan')}
        </Button>
      </footer>
    </section>,
    document.body,
  );
}
