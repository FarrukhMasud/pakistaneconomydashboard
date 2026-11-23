import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDatasetHold, heldDataset, isDatasetHeld } from '../lib/dataset-holds.mjs';
import { datasetPreviewHash, previewHash } from '../lib/preview-validation.mjs';

const proposedData = { monthly: [{ date: '2026-04', net_fdi: 111 }], dataSource: 'SBP' };
const preview = {
  datasetContentHashes: { fdi: datasetPreviewHash(proposedData) },
  newRevisions: [{
    dataset: 'fdi', path: 'monthly[date=2026-04].net_fdi',
    from: 54, to: 111, changePct: 105.6, kind: 'historical-revision',
  }],
};
const hold = { schemaVersion: 1, dataset: 'fdi', reason: 'Pending two-person review', preview, proposedData };
const approval = {
  previewHash: previewHash(preview), approvedAt: '2026-10-21T18:00:00Z',
  reason: 'Reviewed the exact historical restatement against its archived official evidence',
  reviewers: ['first', 'second'],
};

test('a partial release withholds claims and preserves the original review requirement', () => {
  const data = heldDataset(hold);
  assert.deepEqual(checkDatasetHold(hold, data), { withheld: true });
  assert.equal(data.monthly, undefined);
  assert.equal(hold.proposedData.monthly[0].net_fdi, 111);
  assert.equal(hold.preview.newRevisions[0].from, 54);
  assert.throws(() => checkDatasetHold(hold, proposedData), /requires two-person review/);
});

test('a withheld label cannot conceal observations in a published canonical payload', () => {
  assert.throws(() => checkDatasetHold(hold, { ...proposedData, ...heldDataset(hold) }), /must be removed/);
  assert.throws(() => checkDatasetHold(hold, {
    ...heldDataset(hold), publication: { ...heldDataset(hold).publication, pendingPreviewHash: 'changed' },
  }), /must be removed/);
});

test('restoring FDI requires distinct reviewers bound to the original full preview and exact dataset', () => {
  assert.deepEqual(checkDatasetHold(hold, proposedData, [approval]), { withheld: false });
  assert.throws(() => checkDatasetHold(hold, proposedData, [{
    ...approval, reviewers: ['first', ' FIRST '],
  }]), /requires two-person review/);
  assert.throws(() => checkDatasetHold(hold, proposedData, [{
    ...approval, previewHash: previewHash({ ...preview, newObservations: [{ dataset: 'trade' }] }),
  }]), /requires two-person review/);
  assert.throws(() => checkDatasetHold(hold, {
    ...proposedData, monthly: [{ date: '2026-04', net_fdi: 112 }],
  }, [approval]), /differ from the approved/);
});

test('a modified held snapshot cannot inherit the old review binding', () => {
  assert.throws(() => checkDatasetHold({
    ...hold, proposedData: { ...proposedData, monthly: [{ date: '2026-04', net_fdi: 112 }] },
  }, heldDataset(hold)), /stale review binding/);
});

test('refreshes retain only valid existing holds without reacquiring held observations', async () => {
  let reads = 0;
  const options = { readHold: async () => { reads++; return hold; } };
  assert.equal(await isDatasetHeld('fdi', proposedData, options), false);
  assert.equal(reads, 0);
  assert.equal(await isDatasetHeld('fdi', heldDataset(hold), options), true);
  await assert.rejects(isDatasetHeld('fdi', { ...heldDataset(hold), monthly: proposedData.monthly }, options), /must be removed/);
  await assert.rejects(isDatasetHeld('fiscal', heldDataset(hold), options), /identifier mismatch/);
});
