import { randomInt } from 'node:crypto';
import mongoose, { type InferSchemaType } from 'mongoose';
import { DYES, HOUR, HOURS_KEPT, type Link as SharedLink } from '../shared/rules.ts';

const schema = new mongoose.Schema(
  {
    owner: { type: String, required: true, index: true },
    slug: { type: String, required: true, unique: true },
    url: { type: String, required: true },
    on: { type: Boolean, default: true },
    dye: { type: Number, required: true },
    sample: { type: Boolean, default: false },
    clicks: { type: Number, default: 0 },
    /** Clicks per hour, keyed by the hour since 1970, so counting one is a single atomic $inc. */
    hours: { type: Map, of: Number, default: {} },
    lastFrom: String,
    /** Deleted links wait an hour in case of Undo, then MongoDB removes them. */
    deletedAt: { type: Date, expires: 3600 },
    /** Sample links clear themselves away after a while. */
    expiresAt: { type: Date, expires: 0 },
  },
  { timestamps: true },
);

export const Link = mongoose.model('Link', schema);
type Stored = Omit<InferSchemaType<typeof schema>, 'hours'> & { _id: unknown; hours: Record<string, number> };

export const thisHour = () => Math.floor(Date.now() / HOUR);

export function toShared(link: Stored): SharedLink {
  const { slug, url, on, dye, sample, clicks, hours } = link;
  const first = thisHour() - HOURS_KEPT + 1;
  return {
    id: String(link._id),
    slug,
    url,
    on,
    dye,
    sample,
    clicks,
    hours: Array.from({ length: HOURS_KEPT }, (_, i) => hours[first + i] ?? 0),
  };
}

export const linksOf = (owner: string) =>
  Link.find({ owner, deletedAt: null }).sort({ createdAt: -1, _id: -1 }).lean<Stored[]>();

const isTaken = (error: unknown) => (error as { code?: number }).code === 11000;

/** Saves a link under the first name that is free. */
async function save(link: Partial<InferSchemaType<typeof schema>>, names: (attempt: number) => string) {
  for (let attempt = 0; ; attempt++) {
    try {
      const made = await new Link({ ...link, slug: names(attempt) }).save();
      return made.toObject<Stored>({ flattenMaps: true });
    } catch (error) {
      if (!isTaken(error) || attempt > 20) throw error;
    }
  }
}

const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const randomSlug = () => Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

export async function createLink(owner: string, url: string) {
  const dye = (await Link.countDocuments({ owner })) % DYES;
  return save({ owner, url, dye }, randomSlug);
}

export type Change = { slug?: string; on?: boolean; deleted?: boolean };

/** Returns the changed link, null when it is not theirs, or 'taken' when the name is in use. */
export async function changeLink(owner: string, _id: string, { deleted, ...fields }: Change) {
  const change = deleted === undefined ? { $set: fields } : deleted ? { $set: { deletedAt: new Date() } } : { $unset: { deletedAt: 1 } };
  try {
    return await Link.findOneAndUpdate({ _id, owner }, change, { returnDocument: 'after' }).lean<Stored>();
  } catch (error) {
    if (isTaken(error)) return 'taken';
    throw error;
  }
}

/** Counts one click on a live link. The change itself is what tells open pages about it (see live.ts). */
export const countClick = (which: { slug: string } | { _id: string; owner: string; sample: true }, from: string) =>
  Link.findOneAndUpdate(
    { ...which, on: true, deletedAt: null },
    { $inc: { clicks: 1, [`hours.${thisHour()}`]: 1 }, $set: { lastFrom: from, updatedAt: new Date() } },
    { returnDocument: 'after' },
  ).lean<Stored>();

const SAMPLES: [name: string, url: string, busy: number, peak: number][] = [
  ['loom', 'https://en.wikipedia.org/wiki/Loom#Types_of_looms', 9, 19],
  ['bread', 'https://en.wikipedia.org/wiki/Sourdough#Preparation_of_the_starter', 6, 9],
  ['stars', 'https://apod.nasa.gov/apod/archivepix.html', 5, 23],
  ['grid', 'https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Basic_concepts_of_grid_layout', 4, 15],
  ['moss', 'https://en.wikipedia.org/wiki/Moss#Cultivation', 2, 12],
];

/** Gives a new visitor five links with a month of made-up clicks, so there is something to look at. */
export function plantSamples(owner: string) {
  const now = Date.now();
  return Promise.all(
    SAMPLES.map(([name, url, busy, peak], dye) => {
      const hours = new Map<string, number>();
      let clicks = 0;
      for (let hour = thisHour() - HOURS_KEPT + 1; hour <= thisHour(); hour++) {
        const apart = Math.abs((hour % 24) - peak);
        const count = Math.round(busy * Math.exp(-(Math.min(apart, 24 - apart) ** 2) / 26) * (0.55 + Math.random() * 0.7));
        if (count) hours.set(String(hour), count);
        clicks += count;
      }
      return save(
        { owner, url, dye, hours, clicks, sample: true, createdAt: new Date(now - dye * 1000), expiresAt: new Date(now + 60 * 24 * HOUR) },
        (attempt) => (attempt ? `${name}${randomInt(10, 10 ** Math.min(attempt + 1, 5))}` : name),
      );
    }),
  );
}
