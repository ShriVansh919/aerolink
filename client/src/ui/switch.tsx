import { motion } from 'motion/react';

export function Switch({ on, onToggle, label, big }: { on: boolean; onToggle: () => void; label: string; big?: boolean }) {
  const size = big ? 'h-[76px] w-[136px] p-2' : 'h-8 w-14 p-1 before:absolute before:-inset-2';
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      className={`relative flex shrink-0 items-center rounded-full border transition-colors duration-200 ${size} ${on ? 'justify-end border-accent bg-accent' : 'justify-start border-edge bg-raised'}`}
    >
      <motion.span layout="position" className={`aspect-square h-full rounded-full transition-colors duration-200 ${on ? 'bg-on-accent' : 'bg-muted'}`} />
    </button>
  );
}
