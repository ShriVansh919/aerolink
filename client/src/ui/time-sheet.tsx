import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { time, type Link } from '@/links';
import { CopyButton } from './copy-button';
import { Switch } from './switch';

/** What it takes to know how long people stay: one line in the page the link opens. */
export function TimeSheet({ link, onClose }: { link: Link; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const line = `<script async src="${location.origin}/t.js"></script>`;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="time-title"
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      className="sheet m-auto w-[min(600px,calc(100vw-32px))] rounded-[32px] bg-panel p-6 text-ink sm:p-8"
    >
      <div className="flex items-start justify-between gap-4">
        <h2 id="time-title" className="font-display text-3xl font-medium tracking-[-0.02em]">
          Time their stay
        </h2>
        <button onClick={() => dialog.current?.close()} aria-label="Close" className="press -mt-1 -mr-1 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-raised hover:text-ink">
          <X size={20} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      <p className="mt-2 text-lg text-pretty text-muted">Paste this line into the page your link opens. It only works on pages you can edit.</p>
      <div className="mt-6 flex items-center gap-2 rounded-[20px] border border-edge bg-ground p-1.5 pl-5">
        <code className="min-w-0 flex-1 py-2 font-sans wrap-anywhere">{line}</code>
        <CopyButton text={line} className="h-12 rounded-[14px] px-5" />
      </div>
      <div className="mt-6 flex items-center justify-between gap-4 text-lg">
        <span className="min-w-0 truncate">Time visits to /{link.slug}</span>
        <Switch on={link.timed} onToggle={() => time(link)} label={`Time visits to /${link.slug}`} />
      </div>
    </dialog>
  );
}
