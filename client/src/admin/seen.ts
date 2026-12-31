import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Person, Seen, Visit } from '@shared/rules';
import { call, hear, say } from '@/links';

type State = {
  /** Null until the server has answered. */
  visits: Visit[] | null;
  people: Map<string, Person>;
  /** How far this computer's clock is ahead of the server's. */
  ahead: number;
  failed: boolean;
  /** When the made-up visits were switched on, if they are. */
  sample: number | null;
};

let state: State = { visits: null, people: new Map(), ahead: 0, failed: false, sample: null };
const listeners = new Set<() => void>();
function set(change: Partial<State>) {
  state = { ...state, ...change };
  for (const tell of listeners) tell();
}
const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};
export const useSeen = () => useSyncExternalStore(subscribe, () => state);

export async function loadVisits() {
  try {
    const { now, visits, people } = await call<Seen>('GET', '/admin/visits');
    set({ visits, people: new Map(people.map((p) => [p.person, p])), ahead: Date.now() - now, failed: false });
  } catch {
    set({ failed: !state.visits });
  }
}

/** Loads the visits and keeps them up to date. A visit is told again each time there is more to say about it. */
export function useLiveVisits() {
  useEffect(() => {
    void loadVisits();
    return hear({
      again: () => void loadVisits(),
      visit: (visit) => state.visits && set({ visits: [visit, ...state.visits.filter((v) => v.id !== visit.id)] }),
    });
  }, []);
}

/** The server's time. */
export function useNow(every: number) {
  const { ahead } = useSeen();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now - ahead;
}

export const showSample = (on: boolean) => set({ sample: on ? Date.now() - state.ahead : null, people: on ? new Map() : state.people });

/** Names someone, or says whether they count. Shown at once, and taken back if the server says no. */
export function describe(person: string, change: { name?: string; counted?: boolean }) {
  const before = state.people;
  const now = { person, name: null, counted: true, ...before.get(person), ...change };
  set({ people: new Map(before).set(person, { ...now, name: now.name || null }) });
  if (state.sample) return;
  call('PATCH', `/admin/people/${person}`, change).catch((error: Error) => {
    set({ people: before });
    say({ text: error.message });
  });
}
