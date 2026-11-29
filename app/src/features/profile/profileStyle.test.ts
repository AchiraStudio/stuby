import { describe, expect, it } from 'vitest';
import { readExtras, writeExtras } from './profileModel';
import { DEFAULT_STYLE, contrast, inkOn, readStyle, readableEnds, styleVariables } from './profileStyle';

describe('profile style', () => {
  it('falls back to the default for anything unknown or unsafe', () => {
    const style = readStyle({ accent: 'red; background:url(x)', shape: 'star', order: ['posts', 'nonsense'], hidden: ['about', 'x'] });
    expect(style.accent).toBe(DEFAULT_STYLE.accent);
    expect(style.shape).toBe('circle');
    expect(style.order).toEqual(['posts', 'about', 'actions', 'highlights']);
    expect(style.hidden).toEqual(['about']);
  });

  it('keeps text readable on any colour a person can pick', () => {
    for (let r = 0; r <= 255; r += 51) {
      for (let g = 0; g <= 255; g += 51) {
        for (let b = 0; b <= 255; b += 51) {
          const hex = `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
          expect(contrast(hex, inkOn(hex))).toBeGreaterThanOrEqual(4.5);
          const vars = styleVariables({ ...DEFAULT_STYLE, background: 'solid', from: hex });
          for (const surface of ['--canvas', '--card', '--canvas-tint']) {
            expect(contrast(vars[surface]!, vars['--text-primary']!), `${surface} on ${hex}`).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    }
    const [from, to] = readableEnds('#FFFFFF', '#000000');
    expect(inkOn(from)).toBe(inkOn(to));
    expect(styleVariables({ ...DEFAULT_STYLE, background: 'solid', from: '#101418' })['--text-primary']).toBe('#FFFFFF');
  });

  it('survives a round trip through the profile record without touching other keys', () => {
    const extras = readExtras({});
    const saved = writeExtras({ someoneElses: 1 }, { ...extras, style: { ...extras.style, shape: 'hexagon' }, cover: 'data:image/png;base64,AAAA' });
    expect(saved.someoneElses).toBe(1);
    expect(readExtras(saved).style.shape).toBe('hexagon');
    expect(readExtras(saved).cover).toBe('data:image/png;base64,AAAA');
    expect(writeExtras({}, extras)).not.toHaveProperty('style');
  });
});
