import { motion } from 'motion/react';
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

export const pill = 'press rounded-full bg-raised font-semibold hover:bg-line';

/** Amounts are always drawn in the same four steps of one colour. */
export const SHADES = ['#79362b', '#a54b34', '#d3613d', '#ff7645'];
export function shade(n: number, most: number): React.CSSProperties {
  if (!n) return { background: 'var(--color-panel)', color: 'var(--color-muted)' };
  const step = Math.min(3, Math.floor(((n - 1) / Math.max(most, 4)) * 4));
  return { background: SHADES[step], color: step > 1 ? 'var(--color-on-accent)' : 'var(--color-ink)' };
}

type Spot = Pick<DOMRect, 'left' | 'top' | 'width'> & { height?: number };
let tip: { at: Spot; text: string; beside?: boolean } | null = null;
let draw = () => {};
export function showTip(at: Spot | null, text = '', beside = false) {
  tip = at && { at, text, beside };
  draw();
}
/** For anything that says more when it is pointed at or reached with the keyboard. In a list the tip goes beside, to keep off the other rows. */
export const tells = (text: string, beside = false) => ({
  onPointerEnter: (e: React.PointerEvent) => showTip(e.currentTarget.getBoundingClientRect(), text, beside),
  onPointerLeave: () => showTip(null),
  onFocus: (e: React.FocusEvent) => e.currentTarget.matches(':focus-visible') && showTip(e.currentTarget.getBoundingClientRect(), text, beside),
  onBlur: () => showTip(null),
});

/** The one tip on the page, above whatever is being pointed at. */
export function Tip() {
  const shown = useSyncExternalStore(
    (tell) => {
      draw = tell;
      addEventListener('scroll', hide, true);
      return () => removeEventListener('scroll', hide, true);
    },
    () => tip,
  );
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!shown || !box.current) return;
    const { offsetWidth: w, offsetHeight: h } = box.current;
    const { left, top, width, height = 0 } = shown.at;
    const [x, y] = shown.beside && left > w + 16 ? [left - w - 8, top + height / 2 - h / 2] : [left + width / 2 - w / 2, top - h - 8];
    box.current.style.translate = `${Math.max(8, Math.min(x, innerWidth - w - 8))}px ${Math.max(8, y)}px`;
  }, [shown]);
  if (!shown) return null;
  return (
    <div ref={box} aria-hidden className="pointer-events-none fixed top-0 left-0 z-40 rounded-xl bg-ink px-3.5 py-2 whitespace-nowrap text-ground">
      {shown.text}
    </div>
  );
}
const hide = () => tip && showTip(null);

/** A row of choices with one picked. The mark behind it slides to the next. */
export function Pills<T extends string>({ of, picked, name, onPick, label }: { of: readonly T[]; picked: T; name: (one: T) => string; onPick: (one: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex w-fit shrink-0 rounded-full bg-panel p-1">
      {of.map((one) => (
        <button key={one} aria-pressed={one === picked} onClick={() => onPick(one)} className="relative rounded-full px-4 py-1.5 font-medium">
          {one === picked && <motion.span layoutId={label} className="absolute inset-0 rounded-full bg-line" />}
          <span className={`relative z-10 transition-colors duration-150 ${one === picked ? 'text-ink' : 'text-muted hover:text-ink'}`}>{name(one)}</span>
        </button>
      ))}
    </div>
  );
}

/** Lets the arrow keys walk a grid of buttons, which is then one stop for Tab and not hundreds. */
export function useGrid(columns: number) {
  const [at, setAt] = useState(0);
  const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
  return {
    cell: (i: number) => ({ 'data-cell': i, tabIndex: i === at ? 0 : -1, onFocusCapture: () => setAt(i) }),
    onKeyDown(e: React.KeyboardEvent<HTMLElement>) {
      if (!(e.key in steps)) return;
      e.preventDefault();
      const cells = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-cell]')];
      // Holes in the grid are skipped.
      for (let next = at + steps[e.key]; next >= 0 && next <= Number(cells.at(-1)?.dataset.cell); next += steps[e.key]) {
        const cell = cells.find((c) => c.dataset.cell === String(next));
        if (cell) return cell.focus();
      }
    },
  };
}

export const Title = ({ children }: { children: React.ReactNode }) => <h2 className="font-display text-[28px] leading-9 font-medium tracking-[-0.02em]">{children}</h2>;

/** Marks someone who is on one of the pages at this moment. */
export const Here = () => (
  <span aria-label="Here now" role="img" className="relative inline-block size-2 shrink-0 rounded-full bg-accent">
    <span className="absolute inset-0 animate-ping rounded-full bg-accent" />
  </span>
);
