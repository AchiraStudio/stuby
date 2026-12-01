/**
 * Block Study: place pieces on an 8x8 board and clear full rows and columns. When the three pieces
 * are used up, answering a question earns the next three: easy shapes if right, awkward if wrong.
 */
import { rng, shuffle, type ContentPack, type PackItem } from './pack';

export const SIZE = 8;
export type Cell = readonly [row: number, col: number];

export interface Piece {
  cells: Cell[];
  tone: number;
}

export interface Question {
  item: PackItem;
  prompt: string;
  options: string[];
  answer: number;
}

export interface BlockState {
  board: number[][];
  tray: (Piece | null)[];
  question: Question | null;
  score: number;
  streak: number;
  lines: number;
  status: 'playing' | 'over';
  /** Rows and columns cleared by the last placement, for the animation. */
  cleared: { rows: number[]; cols: number[] };
  missed: Set<string>;
}

const shape = (...rows: string[]): Cell[] =>
  rows.flatMap((line, r) => [...line].flatMap((ch, c): Cell[] => (ch === '#' ? [[r, c]] : [])));

export const EASY: Cell[][] = [shape('#'), shape('##'), shape('#', '#'), shape('###'), shape('#', '#', '#'), shape('##', '##'), shape('##', '#.'), shape('#.', '##')];
export const HARD: Cell[][] = [shape('###', '###', '###'), shape('#####'), shape('#..', '#..', '###'), shape('.#.', '###'), shape('##.', '.##'), shape('#', '#', '#', '#', '#')];

export interface BlockGame {
  readonly state: BlockState;
  canPlace(slot: number, row: number, col: number): boolean;
  place(slot: number, row: number, col: number): boolean;
  answer(choice: number): boolean;
}

export function createBlockStudy(pack: ContentPack, options: { seed?: number } = {}): BlockGame {
  const random = rng(options.seed ?? 1);
  let order = shuffle(pack.items, random);
  let asked = 0;

  const deal = (from: Cell[][]): Piece[] =>
    [0, 1, 2].map(() => ({ cells: from[Math.floor(random() * from.length)] as Cell[], tone: 1 + Math.floor(random() * 4) }));

  const state: BlockState = {
    board: Array.from({ length: SIZE }, () => Array<number>(SIZE).fill(0)),
    tray: deal(EASY),
    question: null,
    score: 0,
    streak: 0,
    lines: 0,
    status: 'playing',
    cleared: { rows: [], cols: [] },
    missed: new Set(),
  };

  const fits = (piece: Piece, row: number, col: number) =>
    piece.cells.every(([r, c]) => row + r >= 0 && row + r < SIZE && col + c >= 0 && col + c < SIZE && state.board[row + r]![col + c] === 0);

  const anyMove = () =>
    state.tray.some((p) => p !== null && state.board.some((line, r) => line.some((_, c) => fits(p, r, c))));

  function makeQuestion(): Question {
    if (asked >= order.length) {
      order = shuffle(order, random);
      asked = 0;
    }
    const item = order[asked++] as PackItem;
    const others = shuffle(pack.items.filter((i) => i.id !== item.id), random).slice(0, 2);
    const choices = shuffle([item, ...others], random);
    return { item, prompt: item.short, options: choices.map((i) => i.term), answer: choices.indexOf(item) };
  }

  function canPlace(slot: number, row: number, col: number): boolean {
    const piece = state.tray[slot];
    return state.status === 'playing' && !state.question && !!piece && fits(piece, row, col);
  }

  return {
    state,
    canPlace,
    place(slot, row, col) {
      if (!canPlace(slot, row, col)) return false;
      const piece = state.tray[slot] as Piece;
      for (const [r, c] of piece.cells) state.board[row + r]![col + c] = piece.tone;
      state.tray[slot] = null;
      const index = [...Array(SIZE).keys()];
      const rows = index.filter((r) => state.board[r]!.every(Boolean));
      const cols = index.filter((c) => state.board.every((line) => line[c]));
      for (const r of rows) state.board[r]!.fill(0);
      for (const c of cols) for (const line of state.board) line[c] = 0;
      state.cleared = { rows, cols };
      const n = rows.length + cols.length;
      state.lines += n;
      state.score += piece.cells.length + n * n * 20;
      if (state.tray.every((p) => p === null)) state.question = makeQuestion();
      else if (!anyMove()) state.status = 'over';
      return true;
    },
    answer(choice) {
      const q = state.question;
      if (!q || state.status !== 'playing') return false;
      const right = choice === q.answer;
      state.streak = right ? state.streak + 1 : 0;
      if (right) state.score += 10 * state.streak;
      else state.missed.add(q.item.id);
      state.question = null;
      state.tray = deal(right ? EASY : HARD);
      if (!anyMove()) state.status = 'over';
      return right;
    },
  };
}
