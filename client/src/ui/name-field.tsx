import { useLayoutEffect, useRef, useState } from 'react';
import { cleanSlug } from '@shared/rules';
import { rename, type Link } from '@/links';

/** The link's name at the largest size that fits its line. Type over it to change it; Escape puts it back. */
export function NameField({ link, onType, className = '' }: { link: Link; onType?: (length: number) => void; className?: string }) {
  const [text, setText] = useState(link.slug);
  const [problem, setProblem] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const line = useRef<HTMLDivElement>(null);
  const ruler = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const [room, wide] = [line.current?.clientWidth ?? 0, ruler.current?.offsetWidth ?? 1];
      setScale(Math.min(1, (room * 0.98) / wide));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(line.current!);
    watch.observe(ruler.current!);
    return () => watch.disconnect();
  }, [text]);

  const save = async () => setProblem(await rename(link, text));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div ref={line} className={`relative flex h-[1.22em] items-center overflow-hidden font-display leading-none font-medium tracking-[-0.045em] ${className}`}>
        <span ref={ruler} aria-hidden className="invisible absolute whitespace-pre">
          /{text || 'name'}
        </span>
        <div className="flex h-full w-full items-center transition-[font-size] duration-200 ease-out" style={{ fontSize: `${scale}em` }}>
          <span aria-hidden className="text-accent">
            /
          </span>
          <input
            value={text}
            onChange={(e) => {
              setText(cleanSlug(e.target.value));
              setProblem(null);
              onType?.(e.target.value.length);
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return;
              setText(link.slug);
              setProblem(null);
            }}
            onBlur={() => void save()}
            placeholder="name"
            aria-label="Short name"
            aria-invalid={!!problem}
            aria-describedby="name-problem"
            spellCheck={false}
            autoComplete="off"
            className="h-full w-full min-w-0 bg-transparent outline-none placeholder:text-ink/25"
          />
        </div>
      </div>
      <p id="name-problem" role="alert" className="text-lg text-warn not-empty:pt-1">
        {problem}
      </p>
    </form>
  );
}
