import { HOUR } from '@shared/rules';
import { DAY, NO_PLACE, rank, totals, type Click, type Key, type Range, type Scope, type Span } from './tally';

export { length } from '@/words';

/** How the admin's pages put numbers and times into words. */
export const count = (n: number) => n.toLocaleString('en');
export const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;

export function ago(at: number, now: number) {
  const past = now - at;
  if (past < 60_000) return 'just now';
  if (past < HOUR) return `${Math.floor(past / 60_000)} min ago`;
  if (past < DAY) return `${Math.floor(past / HOUR)} h ago`;
  return new Date(at).toLocaleDateString('en', { day: 'numeric', month: 'short', year: past > 300 * DAY ? 'numeric' : undefined });
}

export const clock = (at: number, timeZone?: string) => new Date(at).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit', timeZone });
export function dayName(at: number, now: number) {
  const [day, today] = [new Date(at).toDateString(), new Date(now)];
  if (day === today.toDateString()) return 'Today';
  today.setDate(today.getDate() - 1);
  return day === today.toDateString() ? 'Yesterday' : new Date(at).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' });
}
export const date = (at: number) => new Date(at).toLocaleDateString('en', { day: 'numeric', month: 'long' });
export const moment = (at: number, now: number) => `${now - at < DAY ? dayName(at, now) : date(at)}, ${clock(at)}`;

/** The time a step of the chart covers. */
export function stepName({ from, size }: Span, step: number, short = false) {
  const at = new Date(from + step * size);
  if (size === HOUR) return at.toLocaleTimeString('en', { hour: 'numeric' });
  const day = (date: Date) => date.toLocaleDateString('en', { weekday: short ? undefined : 'short', day: 'numeric', month: 'short' });
  return size === DAY || short ? day(at) : `${day(at)} to ${day(new Date(at.getTime() + size - DAY))}`;
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const WEEK = WEEKDAYS.map((day) => day.slice(0, 3));
export const hourName = (hour: number) => `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;
/** Turns "1-21" into "Tuesday, 9 PM". */
export function weekHour(value: string) {
  const [day, hour] = value.split('-').map(Number);
  return `${WEEKDAYS[day]}, ${hourName(hour)}`;
}

const PERIODS: Record<Range, string> = { '24h': 'in the last 24 hours', '7d': 'in the last 7 days', '30d': 'in the last 30 days', '90d': 'in the last 90 days', all: 'so far' };

/** The page's answer in one sentence, and what stands out about it. */
export function headline(clicks: Click[], scope: Scope, robots: number): [answer: string, more: string] {
  const { people } = totals(clicks);
  const when = PERIODS[scope.range];
  if (scope.robots) return [`${clicks.length ? plural(clicks.length, 'click') : 'No clicks'} by robots ${when}.`, clicks.length ? 'They are never counted as people.' : ''];
  const who = people === 0 ? 'Nobody' : people === 1 ? 'One person' : `${count(people)} people`;
  const answer = `${who} opened your links ${when}.`;
  if (!people) return [answer, robots ? `Only ${plural(robots, 'robot')} did.` : ''];
  /** The one that is clearly ahead, if there is one. */
  const ahead = (of: Click[], key: Key) => {
    const [first, second] = rank(of, key);
    return people > 1 && !scope.link && first.clicks > (second?.clicks ?? 0) && first.name !== NO_PLACE ? first.name : null;
  };
  const place = !scope.place && ahead(clicks.filter((c) => c.door), 'place');
  if (place) return [answer, `${place} brought the most.`];
  const opened = !scope.goes && ahead(clicks, 'goes');
  return [answer, opened ? `They opened ${opened} the most.` : ''];
}

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];
export function bytes(n: number) {
  const step = Math.min(UNITS.length - 1, Math.floor(Math.log2(Math.max(n, 1)) / 10));
  const value = n / 1024 ** step;
  return `${value.toFixed(step > 1 && value < 10 ? 1 : 0)} ${UNITS[step]}`;
}
