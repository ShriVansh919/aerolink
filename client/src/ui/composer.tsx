import type { useComposer } from '@/use-composer';

/** The inside of the "Paste a long link" box. Each page draws its own box around it. */
export function ComposerFields({ composer, problemId, big }: { composer: ReturnType<typeof useComposer>; problemId: string; big?: boolean }) {
  return (
    <>
      <input
        value={composer.text}
        onChange={(e) => composer.type(e.target.value)}
        aria-label="Long link"
        aria-invalid={!!composer.problem}
        aria-describedby={problemId}
        placeholder="Paste a long link"
        inputMode="url"
        autoComplete="off"
        className={`h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted ${big ? 'text-lg' : ''}`}
      />
      <button className={`press h-full bg-accent font-semibold text-on-accent hover:bg-accent-hover ${big ? 'rounded-[13px] px-6 text-lg' : 'rounded-[12px] px-5'}`}>
        Shorten
      </button>
    </>
  );
}
