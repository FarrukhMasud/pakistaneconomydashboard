import { readFile, readdir, writeFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';

/** Restore canonical JSON on failure, retaining honest source-acquisition receipts. */
export async function withDataTransaction(operation, dataDir) {
  const jsonFiles = async () => (await readdir(dataDir, { withFileTypes: true }))
    .filter(entry => entry.isFile() && entry.name.endsWith('.json') && entry.name !== 'source-artifacts.json')
    .map(entry => resolve(dataDir, entry.name));
  const previous = new Map(await Promise.all((await jsonFiles()).map(async path => [path, await readFile(path)])));
  try {
    return await operation();
  } catch (error) {
    try {
      for (const [path, bytes] of previous) await writeFile(path, bytes);
      for (const path of await jsonFiles()) {
        if (!previous.has(path)) await unlink(path);
      }
    } catch (rollbackError) {
      throw new AggregateError([error, rollbackError], 'Ingestion failed and canonical data rollback failed; do not publish');
    }
    throw error;
  }
}
