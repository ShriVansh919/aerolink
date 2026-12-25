import { useRef, useState } from 'react';
import { say, shortUrl, type Link } from '@/links';
import { CopyIcon } from './copy-icon';

export function CopyButton({ link, className = '' }: { link: Link; className?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  async function copy() {
    try {
      await navigator.clipboard.writeText(shortUrl(link));
    } catch {
      return say({ text: 'Your browser blocked copying' });
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  }
  return (
    <button onClick={() => void copy()} className={`press flex items-center gap-2 bg-accent font-semibold text-on-accent hover:bg-accent-hover ${className}`}>
      <CopyIcon copied={copied} />
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}
