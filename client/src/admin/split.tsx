import { ChevronLeft } from 'lucide-react';
import { Link as To, useLocation } from 'react-router';

type Props = {
  title: string;
  /** Something was picked, so a phone shows that and not the list. */
  open: boolean;
  /** The id of what is shown, so each starts at its top. */
  of?: string;
  back: string;
  /** Nothing stands above it, so it needs its own space at the top. */
  alone?: boolean;
  tools?: React.ReactNode;
  index: React.ReactNode;
  children: React.ReactNode;
};

/** A list beside the one thing picked from it. A phone shows one at a time. */
export function Split({ title, open, of, back, alone, tools, index, children }: Props) {
  const { search } = useLocation();
  return (
    <div className={`lg:grid lg:h-full lg:min-h-0 lg:grid-cols-[388px_minmax(0,1fr)] ${alone ? 'pt-8 lg:pt-9' : ''}`}>
      <div className={`min-h-0 flex-col lg:flex ${open ? 'max-lg:hidden' : ''}`}>
        <div className="px-6 pt-2 pb-5 md:pl-9">
          <h1 className="px-3 font-display text-[28px] leading-9 font-medium tracking-[-0.02em]">{title}</h1>
          <div className="mt-3 empty:hidden">{tools}</div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto px-6 pb-10 md:pl-9">{index}</ul>
      </div>
      <div key={of} className={`min-h-0 min-w-0 lg:overflow-y-auto ${open ? '' : 'max-lg:hidden'}`}>
        <To to={{ pathname: back, search }} className="mx-6 mb-4 inline-flex items-center gap-1 rounded font-medium text-muted hover:text-ink md:mx-12 lg:hidden">
          <ChevronLeft size={18} aria-hidden /> {title}
        </To>
        {children}
      </div>
    </div>
  );
}
