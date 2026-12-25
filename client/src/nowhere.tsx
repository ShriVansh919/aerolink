import { Link as To } from 'react-router';
import { Strand } from './ui/strand';

const FLAT = [1, 1];

/** Where a short link lands when it doesn't exist or has been switched off. */
export default function Nowhere() {
  return (
    <main className="flex h-dvh flex-col items-center gap-8 px-6 pt-[16vh] text-center">
      <title>Nothing here</title>
      <h1 className="font-display text-6xl font-medium tracking-[-0.03em] md:text-8xl">Nothing here</h1>
      <To to="/" className="press rounded-full bg-accent px-8 py-4 text-lg font-semibold text-on-accent hover:bg-accent-hover">
        Make a link
      </To>
      <Strand values={FLAT} slack threads={40} className="-mx-6 min-h-0 w-[calc(100%+48px)] flex-1" />
    </main>
  );
}
