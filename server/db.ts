import { mkdir } from 'node:fs/promises';
import mongoose from 'mongoose';

/** Connects to MONGODB_URI, or starts a small local MongoDB that remembers its data between runs. */
export async function connect() {
  await mongoose.connect(process.env.MONGODB_URI || (await startLocal()));
}

async function startLocal() {
  const { MongoMemoryReplSet } = await import('mongodb-memory-server');
  const dbPath = new URL('../.data', import.meta.url).pathname;
  await mkdir(dbPath, { recursive: true });
  // Live clicks use change streams, which MongoDB only offers on a replica set.
  const local = await MongoMemoryReplSet.create({
    replSet: { storageEngine: 'wiredTiger' },
    instanceOpts: [{ dbPath, port: 27027, storageEngine: 'wiredTiger' }],
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void local.stop({ doCleanup: false }).finally(() => process.exit()));
  }
  return local.getUri('aerolink');
}
