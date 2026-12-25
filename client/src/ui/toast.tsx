import { AnimatePresence, motion } from 'motion/react';
import { say, useStore } from '@/links';

export function Toast() {
  const { notice } = useStore();
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      <AnimatePresence mode="popLayout">
        {notice && (
          <motion.div
            key={notice.text}
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, transition: { duration: 0.15 } }}
            className="pointer-events-auto flex min-h-13 items-center gap-4 rounded-full bg-ink py-1.5 pr-1.5 pl-6 text-ground shadow-[0_16px_40px_-12px_#000a]"
          >
            <span className={notice.undo ? '' : 'pr-5'}>{notice.text}</span>
            {notice.undo && (
              <button
                onClick={() => {
                  notice.undo?.();
                  say(null);
                }}
                className="press h-10 rounded-full bg-ground px-5 font-semibold text-ink"
              >
                Undo
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
