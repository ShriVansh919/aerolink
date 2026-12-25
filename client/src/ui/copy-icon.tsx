import { Check, Copy } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

const swap = { opacity: 0, scale: 0.25, filter: 'blur(4px)' };

export function CopyIcon({ copied, size = 18 }: { copied: boolean; size?: number }) {
  const Icon = copied ? Check : Copy;
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span key={String(copied)} initial={swap} animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }} exit={swap}>
        <Icon size={size} strokeWidth={1.75} aria-hidden />
      </motion.span>
    </AnimatePresence>
  );
}
