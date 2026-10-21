import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { withDataTransaction } from '../lib/data-transaction.mjs';

test('failed ingestion restores exact dataset and ledger bytes and removes newly created JSON', async t => {
  const dir = await mkdtemp(resolve(tmpdir(), 'pak-eco-transaction-'));
  t.after(() => rm(dir, { recursive: true }));
  const original = '{ "publication": { "status": "partial" } }\r\n';
  await writeFile(resolve(dir, 'trade.json'), original);
  await writeFile(resolve(dir, 'revisions.json'), '{"entries":[]}');
  await writeFile(resolve(dir, 'source-artifacts.json'), '{"failures":[]}');
  const failure = new Error('services reconciliation failed');
  await assert.rejects(withDataTransaction(async () => {
    await writeFile(resolve(dir, 'trade.json'), '{"topExportCountries":[1]}');
    await writeFile(resolve(dir, 'revisions.json'), '{"entries":[1]}');
    await writeFile(resolve(dir, 'new.json'), '{}');
    await writeFile(resolve(dir, 'source-artifacts.json'), '{"failures":["API unavailable"]}');
    throw failure;
  }, dir), error => error === failure);
  assert.equal(await readFile(resolve(dir, 'trade.json'), 'utf8'), original);
  assert.equal(await readFile(resolve(dir, 'revisions.json'), 'utf8'), '{"entries":[]}');
  assert.equal(await readFile(resolve(dir, 'source-artifacts.json'), 'utf8'), '{"failures":["API unavailable"]}');
  assert.deepEqual((await readdir(dir)).sort(), ['revisions.json', 'source-artifacts.json', 'trade.json']);
});

test('successful ingestion retains all writes and returns its result', async t => {
  const dir = await mkdtemp(resolve(tmpdir(), 'pak-eco-transaction-'));
  t.after(() => rm(dir, { recursive: true }));
  assert.equal(await withDataTransaction(async () => {
    await writeFile(resolve(dir, 'trade.json'), '{"monthly":[]}');
    return 42;
  }, dir), 42);
  assert.equal(await readFile(resolve(dir, 'trade.json'), 'utf8'), '{"monthly":[]}');
});
