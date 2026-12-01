import type { IconName } from '../../../components/ui';

export interface ArcadeGame {
  key: 'bamboo' | 'word' | 'block';
  title: string;
  icon: IconName;
  /** Indonesian source text, translated where shown. */
  desc: string;
}

export const ARCADE: readonly ArcadeGame[] = [
  { key: 'bamboo', title: 'Bamboo Drop', icon: 'sparkles', desc: 'Jatuhkan gelembung. Istilah yang menyentuh artinya akan pecah.' },
  { key: 'word', title: 'Daily Word', icon: 'target', desc: 'Satu istilah sehari, enam tebakan, petunjuk baru tiap kali salah.' },
  { key: 'block', title: 'Block Study', icon: 'game', desc: 'Susun balok, lalu jawab soal untuk mendapat balok berikutnya.' },
];
