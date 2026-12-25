import { AnimatePresence, motion } from 'motion/react';

/** A number whose digits roll when they change. */
export function Count({ value }: { value: number }) {
  const digits = value.toLocaleString('en').split('');
  return (
    <span className="inline-flex tabular-nums">
      <span className="sr-only">{value.toLocaleString('en')}</span>
      {digits.map((digit, i) => (
        <span key={digits.length - i} aria-hidden className="relative inline-block overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={digit}
              className="inline-block"
              initial={{ y: '-70%', opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: '70%', opacity: 0 }}
            >
              {digit}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}
