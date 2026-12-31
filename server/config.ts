import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

export type Config = {
  /** The public address, such as https://aerolink.example. */
  origin: string;
  /** Shared with the front door, so nobody can reach this server around it and make up an address. */
  frontKey: string;
  /** Keys the hash that tells visitors apart. */
  secret: string;
  adminEmail: string;
  google: { id: string; secret: string };
  /** Sites that run t.js and can report how long a visit lasted. */
  ownSites: string[];
};

/** What every request can reach. */
export type App = { Variables: { owner: string } };

/** Columns that came later, for databases and copies made before them. */
const ADDED = {
  links: ['timed INTEGER NOT NULL DEFAULT 0'],
  visits: ['lat REAL', 'lon REAL', 'zone TEXT', 'language TEXT', 'depth INTEGER', 'pages TEXT', 'screen TEXT', 'until INTEGER'],
};

export function openDatabase(path: string) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000');
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  for (const [table, columns] of Object.entries(ADDED)) {
    const has = new Set(db.prepare('SELECT name FROM pragma_table_info(?)').all(table).map((column) => column.name));
    for (const column of columns) if (!has.has(column.split(' ')[0])) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column}`);
  }
  return db;
}

export function readConfig(env = process.env): Config {
  const need = (name: string) => {
    const value = env[name];
    if (!value) throw new Error(`${name} is missing`);
    return value;
  };
  return {
    origin: need('ORIGIN'),
    frontKey: need('FRONT_KEY'),
    secret: need('SECRET'),
    adminEmail: need('ADMIN_EMAIL').toLowerCase(),
    // Sign-in stays off until both are set.
    google: { id: env.GOOGLE_CLIENT_ID ?? '', secret: env.GOOGLE_CLIENT_SECRET ?? '' },
    ownSites: (env.OWN_SITES ?? '').split(',').filter(Boolean),
  };
}
