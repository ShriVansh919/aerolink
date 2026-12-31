import { existsSync, statfsSync, statSync } from 'node:fs';
import { availableParallelism, freemem, loadavg, totalmem, uptime } from 'node:os';
import { dirname } from 'node:path';
import type { Health } from '../shared/rules.ts';

/** The daily copies of the database, one for each day of the week. */
export const copyOf = (file: string, day: number) => `${file}.${day}`;

const time = (file: string) => (existsSync(file) ? statSync(file).mtimeMs : 0);
const size = (file: string) => (existsSync(file) ? statSync(file).size : 0);

export function health(file: string): Health {
  const disk = statfsSync(dirname(file));
  const cores = availableParallelism();
  return {
    since: Date.now() - uptime() * 1000,
    memory: [totalmem() - freemem(), totalmem()],
    storage: [(disk.blocks - disk.bfree) * disk.bsize, disk.blocks * disk.bsize],
    busy: Math.min(1, loadavg()[0] / cores),
    cores,
    database: size(file) + size(`${file}-wal`),
    copied: Math.max(...[0, 1, 2, 3, 4, 5, 6].map((day) => time(copyOf(file, day)))) || null,
  };
}
