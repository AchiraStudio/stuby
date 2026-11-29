import React from 'react';
import kit from './kit.module.css';

/** The design's two-part header: a dark panel with the one action, a white panel with the facts. */
export function SplitHero({ main, side }: { main: React.ReactNode; side: React.ReactNode }) {
  return (
    <section className={kit.split}>
      <div className={`${kit.ink} ${kit.splitMain}`}>{main}</div>
      <div className={kit.splitSide}>{side}</div>
    </section>
  );
}
