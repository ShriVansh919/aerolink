import { useState } from 'react';
import { readUrl } from '@shared/rules';
import { shorten, signIn, useStore, type Link } from './links';

/** Holds the "Paste a long link" form: what is typed, what is wrong with it, and what happens on submit. */
export function useComposer(onMade: (link: Link) => void) {
  const { me, canSignIn } = useStore();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  return {
    text,
    problem,
    type(next: string) {
      setText(next);
      setProblem('');
    },
    async submit(event: React.FormEvent) {
      event.preventDefault();
      if (busy) return;
      const url = readUrl(text);
      if (!url) return setProblem(text.trim() ? 'That isn’t a web address' : 'Paste a link first');
      if (!me && canSignIn) return signIn(url);
      setBusy(true);
      try {
        onMade(await shorten(url));
        setText('');
      } catch (error) {
        setProblem((error as Error).message);
      } finally {
        setBusy(false);
      }
    },
  };
}
