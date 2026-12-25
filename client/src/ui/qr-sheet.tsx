import { Download, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { Link } from '@/links';
import { QrCode, saveSvg } from './qr';

const PAPER = '#ffb477';
const INK = '#3a0a18';

/** The QR code of one link, held up large. The browser's own dialog handles focus and Escape. */
export function QrSheet({ link, onClose }: { link: Link; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const code = useRef<SVGSVGElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog
      ref={dialog}
      aria-label={`QR code for /${link.slug}`}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      className="sheet m-auto w-[min(420px,calc(100vw-32px))] rounded-[32px] p-6"
      style={{ backgroundColor: PAPER, color: INK }}
    >
      <QrCode ref={code} link={link} paper={PAPER} ink={INK} className="w-full" />
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <span className="min-w-0 flex-1 truncate pl-1 max-sm:basis-full font-display text-2xl font-medium">/{link.slug}</span>
        <button
          onClick={() => code.current && saveSvg(code.current, link.slug)}
          className="press flex h-12 items-center gap-2 rounded-full px-5 font-semibold outline-current"
          style={{ backgroundColor: INK, color: PAPER }}
        >
          <Download size={18} strokeWidth={2} aria-hidden />
          Download
        </button>
        <button onClick={() => dialog.current?.close()} aria-label="Close" className="press grid size-12 place-items-center rounded-full outline-current hover:bg-black/10">
          <X size={20} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
    </dialog>
  );
}
