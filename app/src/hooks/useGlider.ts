import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

/** Where each remembered glider last was, so one that remounts on the next page still travels from there. */
const memory = new Map<string, CSSProperties>();

/**
 * The position of a marker that glides to the current item of a navigation: measure the element
 * matching `[aria-current="page"]` inside the container. `null` when there is nothing to mark or
 * nothing can be measured, so the caller can fall back to styling the item itself.
 */
export function useGlider<T extends HTMLElement>(current: string, memoryKey?: string) {
  const ref = useRef<T>(null);
  const [style, setStyle] = useState<CSSProperties | null>(() => (memoryKey ? (memory.get(memoryKey) ?? null) : null));

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    let frame = 0;
    const measure = () => {
      const item = box.querySelector<HTMLElement>('[aria-current="page"]:not([data-no-glide])');
      const next = item && item.offsetWidth ? { width: item.offsetWidth, transform: `translateX(${item.offsetLeft}px)` } : null;
      if (memoryKey) {
        if (next) memory.set(memoryKey, next);
        else memory.delete(memoryKey);
      }
      setStyle(next);
    };
    // A remembered marker is painted at its old place first, then sent to the new one.
    if (memoryKey && memory.has(memoryKey)) frame = window.requestAnimationFrame(measure);
    else measure();
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    watch?.observe(box);
    return () => {
      window.cancelAnimationFrame(frame);
      watch?.disconnect();
    };
  }, [current, memoryKey]);

  return { ref, style };
}
