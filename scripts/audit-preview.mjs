import { readFile, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateUpdatePreview } from './lib/preview-validation.mjs';
import { checkDatasetHold } from './lib/dataset-holds.mjs';
import { DATASETS } from './data-catalog.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = resolve(root, 'public', 'data');
try {
  const preview = JSON.parse(await readFile(resolve(dataDir, 'update-preview.json'), 'utf8'));
  let approvals = [];
  try {
    const reviews = JSON.parse(await readFile(resolve(dataDir, 'publication-reviews.json'), 'utf8'));
    if (!Array.isArray(reviews.approvals)) throw new Error('Invalid publication review ledger');
    approvals = reviews.approvals;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const reviewDir = resolve(root, '.github', 'data-reviews');
  let holds = [];
  try {
    holds = (await readdir(reviewDir)).filter(name => name.endsWith('.json'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  for (const filename of holds) {
    const hold = JSON.parse(await readFile(resolve(reviewDir, filename), 'utf8'));
    const dataset = DATASETS.find(item => item.id === hold.dataset);
    if (!dataset || filename !== `${dataset.id}.json`) throw new Error(`Invalid dataset hold: ${filename}`);
    const data = JSON.parse(await readFile(resolve(dataDir, dataset.file), 'utf8'));
    const status = checkDatasetHold(hold, data, approvals);
    console.log(`${dataset.id}: ${status.withheld ? 'withheld pending review' : 'held snapshot restored with recorded approval'}`);
  }
  const result = evaluateUpdatePreview(preview, approvals);
  if (!result.approved) throw new Error(`Update requires two-person review (${result.previewHash}):\n${result.problems.join('\n')}`);
  console.log(`Update anomaly review passed${result.problems.length ? ' with recorded approval' : ''}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
