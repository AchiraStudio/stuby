/**
 * Daily Word: one term a day from the pack, six tries, a new clue after each miss. The word depends
 * only on the pack and the date, so a whole class gets the same one.
 */
import type { ContentPack, PackItem } from './pack';

export const TRIES = 6;
export type Mark = 'hit' | 'near' | 'miss';

export interface Guess {
  word: string;
  marks: Mark[];
}

export interface DailyState {
  item: PackItem;
  answer: string;
  guesses: Guess[];
  status: 'playing' | 'won' | 'lost';
}

/** Terms that can be spelled on a letter keyboard. */
export function wordItems(pack: ContentPack): PackItem[] {
  return pack.items.filter((i) => /^[A-Za-z]{3,10}$/.test(i.term));
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function createDailyWord(pack: ContentPack, day: string): DailyState | null {
  const words = wordItems(pack);
  if (!words.length) return null;
  const item = words[hash(`${pack.title}|${day}`) % words.length] as PackItem;
  return { item, answer: item.term.toUpperCase(), guesses: [], status: 'playing' };
}

export function markGuess(answer: string, word: string): Mark[] {
  const marks: Mark[] = Array<Mark>(answer.length).fill('miss');
  const left: Record<string, number> = {};
  for (let i = 0; i < answer.length; i++) {
    if (word[i] === answer[i]) marks[i] = 'hit';
    else left[answer[i] as string] = (left[answer[i] as string] ?? 0) + 1;
  }
  for (let i = 0; i < answer.length; i++) {
    const c = word[i] as string;
    if (marks[i] !== 'hit' && (left[c] ?? 0) > 0) {
      marks[i] = 'near';
      left[c] = (left[c] as number) - 1;
    }
  }
  return marks;
}

/** A new state, or the same one when the guess cannot be accepted. */
export function guess(state: DailyState, raw: string): DailyState {
  const word = raw.trim().toUpperCase();
  if (state.status !== 'playing' || word.length !== state.answer.length || !/^[A-Z]+$/.test(word)) return state;
  const guesses = [...state.guesses, { word, marks: markGuess(state.answer, word) }];
  const status = word === state.answer ? 'won' : guesses.length >= TRIES ? 'lost' : 'playing';
  return { ...state, guesses, status };
}

/** One clue at the start, one more after each miss. */
export function shownClues(state: DailyState): string[] {
  return state.item.clues.slice(0, state.guesses.length + 1);
}

/** Spoiler-free: shapes only, never letters. */
export function shareText(state: DailyState, day: string): string {
  const shape: Record<Mark, string> = { hit: '■', near: '▣', miss: '□' };
  const score = state.status === 'won' ? String(state.guesses.length) : 'X';
  return [`Stuby Daily Word ${day} ${score}/${TRIES}`, ...state.guesses.map((g) => g.marks.map((m) => shape[m]).join(''))].join('\n');
}
