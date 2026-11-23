import { datasetPreviewHash, evaluateUpdatePreview, previewHash } from './preview-validation.mjs';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export async function isDatasetHeld(dataset, data, {
  readHold = async id => JSON.parse(await readFile(resolve(root, '.github', 'data-reviews', `${id}.json`), 'utf8')),
} = {}) {
  if (data.publication?.status !== 'withheld' || !data.publication.pendingPreviewHash) return false;
  if (!/^[a-z0-9-]+$/.test(dataset)) throw new Error('Invalid held dataset identifier');
  const hold = await readHold(dataset);
  if (hold.dataset !== dataset) throw new Error('Dataset hold identifier mismatch');
  checkDatasetHold(hold, data);
  return true;
}

const WITHHELD_METADATA = new Set([
  'title', 'dataSource', 'sourceUrl', 'lastUpdated', 'lastChecked',
  'publication', 'reviewRequired', 'reviewReason',
]);

export function heldDataset(hold) {
  return {
    title: hold.proposedData.title || hold.dataset,
    dataSource: hold.proposedData.dataSource,
    sourceUrl: hold.proposedData.sourceUrl,
    reviewRequired: true,
    reviewReason: hold.reason,
    publication: {
      policy: 'official-only', status: 'withheld', reason: hold.reason,
      withheldFields: [''], pendingPreviewHash: previewHash(hold.preview),
    },
  };
}

export function checkDatasetHold(hold, data, approvals = []) {
  if (hold.schemaVersion !== 1 || !/^[a-z0-9-]+$/.test(hold.dataset)
    || typeof hold.reason !== 'string' || !hold.reason.trim()
    || !hold.proposedData || !hold.preview?.datasetContentHashes?.[hold.dataset]
    || datasetPreviewHash(hold.proposedData) !== hold.preview.datasetContentHashes[hold.dataset]
    || !hold.preview.newRevisions?.some(revision => revision.dataset === hold.dataset
      && revision.kind === 'historical-revision' && Math.abs(revision.changePct ?? 0) > 25)) {
    throw new Error('Invalid held dataset or stale review binding');
  }
  if (data.publication?.status === 'withheld') {
    const exposed = Object.keys(data).filter(key => !WITHHELD_METADATA.has(key));
    if (exposed.length || data.publication.policy !== 'official-only'
      || data.publication.pendingPreviewHash !== previewHash(hold.preview)
      || data.publication.reason !== hold.reason
      || data.publication.withheldFields?.length !== 1 || data.publication.withheldFields[0] !== '') {
      throw new Error(`${hold.dataset}: held observations must be removed, not merely labelled withheld`);
    }
    return { withheld: true };
  }
  if (!evaluateUpdatePreview(hold.preview, approvals).approved) {
    throw new Error(`${hold.dataset}: restoring held observations requires two-person review (${previewHash(hold.preview)})`);
  }
  if (datasetPreviewHash(data) !== hold.preview.datasetContentHashes[hold.dataset]) {
    throw new Error(`${hold.dataset}: restored observations differ from the approved held snapshot`);
  }
  return { withheld: false };
}
