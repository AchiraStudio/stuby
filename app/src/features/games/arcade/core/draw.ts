/** Canvas drawing shared by the app and the product video, so the footage is the real game. */
import { JAR, type BambooState, type Bubble } from './bambooDrop';
import { SIZE, type BlockState } from './blockStudy';
import { TRIES, shownClues, type DailyState, type Mark } from './dailyWord';

export const INK = '#141816';
export const GREEN = '#8DC63F';
export const SUN = '#FFE58F';
export const PAPER = '#FFFFFF';
export const TONES = ['#F1F3EA', GREEN, SUN, '#FFD9D4', '#CDE8F6'] as const;
const FONT = 'Bricolage, "Bricolage Grotesque", system-ui, sans-serif';

function wrap(ctx: CanvasRenderingContext2D, label: string, width: number): string[] {
  const lines: string[] = [''];
  for (const word of label.split(' ')) {
    const tried = `${lines[lines.length - 1]} ${word}`.trim();
    if (ctx.measureText(tried).width > width && lines[lines.length - 1]) lines.push(word);
    else lines[lines.length - 1] = tried;
  }
  return lines;
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

export function drawBubble(ctx: CanvasRenderingContext2D, b: Pick<Bubble, 'x' | 'y' | 'r' | 'side' | 'item'>) {
  const term = b.side === 'term';
  disc(ctx, b.x, b.y, b.r - 1.5, term ? GREEN : SUN);
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = term ? b.item.term : b.item.short;
  let size = term ? 22 : 15;
  ctx.font = `800 ${size}px ${FONT}`;
  while (term && size > 12 && ctx.measureText(label).width > b.r * 1.7) ctx.font = `800 ${--size}px ${FONT}`;
  const lines = term ? [label] : wrap(ctx, label, b.r * 1.55);
  lines.forEach((l, i) => ctx.fillText(l, b.x, b.y + (i - (lines.length - 1) / 2) * (size + 2)));
}

export function drawBamboo(ctx: CanvasRenderingContext2D, state: BambooState) {
  ctx.clearRect(0, 0, JAR.width, JAR.height);
  ctx.fillStyle = '#F6F8EF';
  ctx.fillRect(0, 0, JAR.width, JAR.height);

  ctx.setLineDash([9, 9]);
  ctx.strokeStyle = state.bubbles.some((b) => b.over > 0) ? '#D6455D' : 'rgba(20,24,22,.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, JAR.danger);
  ctx.lineTo(JAR.width, JAR.danger);
  ctx.moveTo(state.aim, JAR.dropY);
  ctx.lineTo(state.aim, JAR.height);
  ctx.stroke();
  ctx.setLineDash([]);

  for (const b of state.bubbles) drawBubble(ctx, b);
  if (state.status === 'playing') {
    ctx.globalAlpha = state.cooldown > 0 ? 0.35 : 1;
    drawBubble(ctx, { x: state.aim, y: JAR.dropY, r: JAR.radius, side: state.next.side, item: state.next.item });
    ctx.globalAlpha = 1;
  }

  // a pop is a ring of bamboo leaves and its points
  for (const pop of state.pops) {
    const k = (state.time - pop.at) / 0.9;
    if (k < 0 || k >= 1) continue;
    const ease = 1 - (1 - k) ** 3;
    ctx.globalAlpha = 1 - k;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.4;
      ctx.save();
      ctx.translate(pop.x + Math.cos(a) * (26 + 62 * ease), pop.y + Math.sin(a) * (26 + 62 * ease));
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(0, 0, 15, 6, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#4F9A2C';
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(`+${10 * pop.combo}`, pop.x, pop.y - 34 * ease);
    ctx.globalAlpha = 1;
  }
}

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, radius = 10) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

const MARK: Record<Mark, string> = { hit: GREEN, near: SUN, miss: '#C9CEC4' };

/** `typing` fills the open row; `reveal` (0..1) flips in the newest row. */
export function drawDaily(ctx: CanvasRenderingContext2D, state: DailyState, width: number, height: number, typing = '', reveal = 1) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const n = state.answer.length;
  const gap = 8;
  const cell = Math.min(54, (width - 40 - gap * (n - 1)) / n);
  const left = (width - (cell * n + gap * (n - 1))) / 2;
  for (let row = 0; row < TRIES; row++) {
    const done = state.guesses[row];
    const open = row === state.guesses.length && state.status === 'playing';
    for (let i = 0; i < n; i++) {
      const x = left + i * (cell + gap);
      const y = 24 + row * (cell + gap);
      const newest = row === state.guesses.length - 1;
      const turn = done ? (newest ? Math.max(0, Math.min(1, reveal * (n + 1) - i)) : 1) : 0;
      const squash = done && turn > 0 && turn < 1 ? Math.abs(Math.cos(turn * Math.PI)) : 1;
      ctx.save();
      ctx.translate(x + cell / 2, y + cell / 2);
      ctx.scale(1, Math.max(0.06, squash));
      box(ctx, -cell / 2, -cell / 2, cell, cell, done && turn >= 0.5 ? MARK[done.marks[i] as Mark] : PAPER);
      const letter = done ? done.word[i] : open ? typing[i] : '';
      if (letter) {
        ctx.fillStyle = INK;
        ctx.font = `800 ${Math.round(cell * 0.54)}px ${FONT}`;
        ctx.fillText(letter, 0, 2);
      }
      ctx.restore();
    }
  }
  const clues = shownClues(state).slice(-3);
  const top = 24 + TRIES * (cell + gap) + 12;
  ctx.font = `650 17px ${FONT}`;
  clues.forEach((clue, i) => {
    box(ctx, 20, top + i * 40, width - 40, 34, i === clues.length - 1 ? SUN : '#F1F3EA');
    ctx.fillStyle = INK;
    ctx.fillText(clue, width / 2, top + i * 40 + 18);
  });
}

export function drawBoard(ctx: CanvasRenderingContext2D, board: BlockState['board'], x: number, y: number, size: number) {
  const cell = size / SIZE;
  board.forEach((line, r) =>
    line.forEach((tone, c) => {
      box(ctx, x + c * cell + 2, y + r * cell + 2, cell - 4, cell - 4, TONES[tone] as string, 8);
    }),
  );
}
