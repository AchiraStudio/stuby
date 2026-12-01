/**
 * Bamboo Drop: bubbles holding a term or its meaning fall into a jar. A term that touches its own
 * meaning pops. The jar overflowing, or the clock running out, ends the run.
 * Pure state and physics: no DOM, fixed time step, so a run can be replayed exactly.
 */
import { rng, shuffle, type ContentPack, type PackItem } from './pack';

export const JAR = { width: 400, height: 560, radius: 47, danger: 100, dropY: 52, seconds: 180 } as const;
export const STEP = 1 / 60;

const GRAVITY = 1500;
const COOLDOWN = 0.55;
const OVERFLOW_AFTER = 2.5;
const SUBSTEPS = 4;

export type Side = 'term' | 'meaning';

export interface Bubble {
  key: number;
  item: PackItem;
  side: Side;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
  over: number;
}

export interface Pop {
  item: PackItem;
  x: number;
  y: number;
  at: number;
  combo: number;
}

export interface BambooState {
  bubbles: Bubble[];
  next: { item: PackItem; side: Side };
  pops: Pop[];
  score: number;
  combo: number;
  time: number;
  cooldown: number;
  status: 'playing' | 'over' | 'done';
  /** Items still unmatched when the run ended, or that waited a long time. */
  struggled: Set<string>;
  aim: number;
}

export interface BambooGame {
  readonly state: BambooState;
  aim(x: number): void;
  drop(): boolean;
  step(dt?: number): void;
}

export interface BambooOptions {
  seed?: number;
  /** Item ids missed last time: they come first. */
  first?: readonly string[];
  /** A fixed drop order, used by tests and the video. */
  script?: ReadonlyArray<{ term: string; side: Side }>;
}

export function createBambooDrop(pack: ContentPack, options: BambooOptions = {}): BambooGame {
  const random = rng(options.seed ?? 1);
  const first = new Set(options.first ?? []);
  const deck = shuffle(pack.items, random).sort((a, b) => Number(first.has(b.id)) - Number(first.has(a.id)));
  const script = [...(options.script ?? [])];
  let opened = 0;
  let keys = 0;
  let lastPop = -10;

  const state: BambooState = {
    bubbles: [],
    next: { item: deck[0] as PackItem, side: 'term' },
    pops: [],
    score: 0,
    combo: 0,
    time: 0,
    cooldown: 0,
    status: 'playing',
    struggled: new Set(),
    aim: JAR.width / 2,
  };

  /** Mostly hands out partners of bubbles already waiting, so the jar can always be cleared. */
  function pickNext(): BambooState['next'] {
    const scripted = script.shift();
    if (scripted) {
      const found = pack.items.find((i) => i.term === scripted.term);
      if (found) return { item: found, side: scripted.side };
    }
    const waiting = state.bubbles.filter((b) => !state.bubbles.some((o) => o.item.id === b.item.id && o.side !== b.side));
    if (waiting.length >= 4 || (waiting.length > 0 && random() < 0.55)) {
      const b = waiting[Math.floor(random() * waiting.length)] as Bubble;
      return { item: b.item, side: b.side === 'term' ? 'meaning' : 'term' };
    }
    for (let tries = 0; tries < deck.length; tries++) {
      const candidate = deck[opened++ % deck.length] as PackItem;
      if (!state.bubbles.some((b) => b.item.id === candidate.id)) {
        return { item: candidate, side: random() < 0.5 ? 'term' : 'meaning' };
      }
    }
    return { item: deck[0] as PackItem, side: 'term' };
  }
  state.next = pickNext();

  function finish(status: 'over' | 'done') {
    state.status = status;
    state.bubbles.forEach((b) => state.struggled.add(b.item.id));
  }

  function pop(a: Bubble, b: Bubble) {
    const x = (a.x + b.x) / 2;
    const y = (a.y + b.y) / 2;
    state.combo = state.time - lastPop < 3 ? state.combo + 1 : 1;
    lastPop = state.time;
    state.score += 10 * state.combo;
    state.pops.push({ item: a.item, x, y, at: state.time, combo: state.combo });
    state.bubbles = state.bubbles.filter((o) => o !== a && o !== b);
    // The burst shoves its neighbours, which is what makes chains happen.
    for (const o of state.bubbles) {
      const dx = o.x - x;
      const dy = o.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 170) {
        const push = (1 - d / 170) * 420;
        o.vx += (dx / d) * push;
        o.vy += (dy / d) * push - 90;
      }
    }
  }

  function physics(dt: number) {
    for (const b of state.bubbles) {
      b.vy += GRAVITY * dt;
      b.vx *= 0.995;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }
    const list = state.bubbles;
    const matched: Array<[Bubble, Bubble]> = [];
    const used = new Set<Bubble>();
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i] as Bubble;
        const b = list[j] as Bubble;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.001;
        const min = a.r + b.r;
        if (d > min + 1.5) continue;
        if (a.item.id === b.item.id && a.side !== b.side && !used.has(a) && !used.has(b)) {
          used.add(a).add(b);
          matched.push([a, b]);
          continue;
        }
        if (d >= min) continue;
        const nx = dx / d;
        const ny = dy / d;
        const shift = (min - d) / 2;
        a.x -= nx * shift;
        a.y -= ny * shift;
        b.x += nx * shift;
        b.y += ny * shift;
        const speed = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (speed < 0) {
          const impulse = speed * 0.6;
          a.vx += nx * impulse;
          a.vy += ny * impulse;
          b.vx -= nx * impulse;
          b.vy -= ny * impulse;
        }
      }
    }
    for (const b of state.bubbles) {
      if (b.x < b.r) {
        b.x = b.r;
        b.vx = Math.abs(b.vx) * 0.3;
      }
      if (b.x > JAR.width - b.r) {
        b.x = JAR.width - b.r;
        b.vx = -Math.abs(b.vx) * 0.3;
      }
      if (b.y > JAR.height - b.r) {
        b.y = JAR.height - b.r;
        b.vy = -Math.abs(b.vy) * 0.18;
        b.vx *= 0.9;
      }
    }
    for (const [a, b] of matched) pop(a, b);
  }

  return {
    state,
    aim(x) {
      state.aim = Math.max(JAR.radius, Math.min(JAR.width - JAR.radius, x));
    },
    drop() {
      if (state.status !== 'playing' || state.cooldown > 0) return false;
      const { item, side } = state.next;
      state.bubbles.push({ key: keys++, item, side, x: state.aim, y: JAR.dropY, vx: 0, vy: 60, r: JAR.radius, age: 0, over: 0 });
      state.cooldown = COOLDOWN;
      state.next = pickNext();
      return true;
    },
    step(dt = STEP) {
      if (state.status !== 'playing') return;
      state.time += dt;
      state.cooldown = Math.max(0, state.cooldown - dt);
      for (let i = 0; i < SUBSTEPS; i++) physics(dt / SUBSTEPS);
      for (const b of state.bubbles) {
        b.age += dt;
        if (b.age > 20) state.struggled.add(b.item.id);
        b.over = b.age > 1 && b.y - b.r < JAR.danger ? b.over + dt : 0;
        if (b.over > OVERFLOW_AFTER) return finish('over');
      }
      if (state.time >= JAR.seconds) finish('done');
    },
  };
}
