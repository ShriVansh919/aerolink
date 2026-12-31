import { AnimatePresence, motion } from 'motion/react';

/** A number whose digits roll when they change. Also takes one already in words, such as 2m 10s. */
export function Count({ value }: { value: number | string }) {
  const text = value.toLocaleString('en');
  const digits = text.split('');
  return (
    <span className="inline-flex whitespace-pre tabular-nums">
      <span className="sr-only">{text}</span>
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
