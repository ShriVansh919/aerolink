import { motion } from 'motion/react';
import { useState } from 'react';
import { DYES } from '@/dyes';
import { useClicks, type Link } from '@/links';

const TURNS = [3, 7.5, 12, 16.5];

/** A link's ball of thread. It takes a turn whenever the link is clicked. */
export function Spool({ link, className }: { link: Link; className?: string }) {
  const [clicks, setClicks] = useState(0);
  useClicks((c) => c.link === link.id && setClicks((n) => n + 1));
  const [light, middle, deep] = DYES[link.dye];
  return (
    <motion.svg
      viewBox="0 0 40 40"
      aria-hidden
      className={className}
      animate={{ rotate: clicks * 90 - 28 }}
      initial={false}
      transition={{ type: 'spring', duration: 0.9, bounce: 0 }}
      style={{ opacity: link.on ? 1 : 0.4 }}
    >
      <circle cx="20" cy="20" r="18.5" fill={deep} />
      <g fill="none" strokeWidth="1.7">
        {TURNS.map((ry, i) => (
          <ellipse key={ry} cx="20" cy="20" rx="18" ry={ry} stroke={i % 2 ? middle : light} />
        ))}
        {TURNS.slice(0, 3).map((rx, i) => (
          <ellipse key={rx} cx="20" cy="20" rx={rx} ry="18" stroke={i % 2 ? light : middle} strokeOpacity="0.75" />
        ))}
      </g>
    </motion.svg>
  );
}
