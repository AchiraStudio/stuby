/** What counts as a control worth acknowledging. */
const CONTROLS = 'button:not(:disabled), a[href], [role="tab"], summary';

/**
 * A short ripple where the pointer lands on a control. It is drawn as its own fixed element, never
 * inside the control, so it cannot disturb layout or React's tree. Returns the uninstaller.
 */
export function installTapRipple(doc: Document = document): () => void {
  const onDown = (e: PointerEvent) => {
    if (e.button > 0 || doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const control = (e.target as Element | null)?.closest?.(CONTROLS);
    if (!control) return;
    const ripple = doc.createElement('span');
    ripple.className = 'tap-ripple';
    ripple.setAttribute('aria-hidden', 'true');
    ripple.style.left = `${e.clientX}px`;
    ripple.style.top = `${e.clientY}px`;
    // An open <dialog> sits above everything in <body>, so the ripple goes inside it.
    (control.closest('dialog') ?? doc.body).append(ripple);
    doc.defaultView?.setTimeout(() => ripple.remove(), 560);
  };
  doc.addEventListener('pointerdown', onDown, { passive: true });
  return () => doc.removeEventListener('pointerdown', onDown);
}
