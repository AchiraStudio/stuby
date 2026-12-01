import { describe, expect, it } from 'vitest';
import { createBambooDrop } from './core/bambooDrop';
import { createBlockStudy, SIZE } from './core/blockStudy';
import { createDailyWord, guess, markGuess, shareText } from './core/dailyWord';
import { DEMO_PACK, buildPackPrompt, parsePack } from './core/pack';

describe('content pack', () => {
  it('accepts the demo pack, also as fenced JSON from a model', () => {
    const fenced = '```json\n' + JSON.stringify(DEMO_PACK) + '\n```';
    expect(parsePack(fenced).pack?.items).toHaveLength(DEMO_PACK.items.length);
  });

  it('drops items the games cannot show and refuses a pack that is too small', () => {
    const six = DEMO_PACK.items.slice(0, 6);
    const long = { term: 'X', short: 'a meaning far too long to fit inside any bubble' };
    const kept = parsePack({ title: 't', items: [...six, long, six[0]] });
    expect(kept.pack?.items).toHaveLength(6);
    expect(kept.errors).toHaveLength(2);
    expect(parsePack({ items: six.slice(0, 3) }).pack).toBeNull();
    expect(parsePack('nonsense').pack).toBeNull();
  });

  it('puts the material into the AI instruction', () => {
    expect(buildPackPrompt('Photosynthesis makes sugar.')).toContain('Photosynthesis makes sugar.');
  });
});

describe('Bamboo Drop', () => {
  const run = (g: ReturnType<typeof createBambooDrop>, seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) g.step();
  };

  it('pops a term that lands on its own meaning', () => {
    const g = createBambooDrop(DEMO_PACK, { script: [{ term: 'TCP', side: 'term' }, { term: 'TCP', side: 'meaning' }] });
    g.drop();
    run(g, 1.5);
    g.drop();
    run(g, 1.5);
    expect(g.state.pops.map((p) => p.item.term)).toEqual(['TCP']);
    expect(g.state.bubbles).toHaveLength(0);
    expect(g.state.score).toBe(10);
  });

  it('keeps different pairs and ends when the jar overflows', () => {
    const terms = DEMO_PACK.items.map((i) => ({ term: i.term, side: 'term' as const }));
    const g = createBambooDrop(DEMO_PACK, { script: [...terms, ...terms, ...terms] });
    for (let i = 0; i < 40 && g.state.status === 'playing'; i++) {
      g.aim(200);
      g.drop();
      run(g, 0.8);
    }
    run(g, 5);
    expect(g.state.status).toBe('over');
    expect(g.state.struggled.size).toBeGreaterThan(0);
    expect(g.state.bubbles.every((b) => Number.isFinite(b.x) && Number.isFinite(b.y))).toBe(true);
  });
});

describe('Daily Word', () => {
  it('gives the same word for the same day', () => {
    expect(createDailyWord(DEMO_PACK, '2026-11-30')?.answer).toBe(createDailyWord(DEMO_PACK, '2026-11-30')?.answer);
  });

  it('marks repeated letters once', () => {
    expect(markGuess('PORT', 'OOPS')).toEqual(['miss', 'hit', 'near', 'miss']);
  });

  it('wins, and shares without letters', () => {
    const start = createDailyWord(DEMO_PACK, '2026-11-30')!;
    expect(guess(start, 'x')).toBe(start);
    const won = guess(start, start.answer);
    expect(won.status).toBe('won');
    expect(shareText(won, '2026-11-30')).not.toContain(start.answer);
  });
});

describe('Block Study', () => {
  it('asks a question once the three blocks are used, then deals new ones', () => {
    const g = createBlockStudy(DEMO_PACK, { seed: 3 });
    for (let slot = 0; slot < 3; slot++) {
      let placed = false;
      for (let r = 0; r < SIZE && !placed; r++) for (let c = 0; c < SIZE && !placed; c++) placed = g.place(slot, r, c);
    }
    expect(g.state.question).not.toBeNull();
    expect(g.canPlace(0, 7, 7)).toBe(false);
    expect(g.answer(g.state.question!.answer)).toBe(true);
    expect(g.state.streak).toBe(1);
    expect(g.state.tray.filter(Boolean)).toHaveLength(3);
  });
});
