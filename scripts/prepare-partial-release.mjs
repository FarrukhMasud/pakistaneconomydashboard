import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATASETS } from './data-catalog.mjs';
import { writeDataFile } from './lib/data-writer.mjs';
import { heldDataset, checkDatasetHold } from './lib/dataset-holds.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

try {
  const dataset = DATASETS.find(item => item.id === process.argv[2]);
  if (!dataset || process.argv.length !== 3) throw new Error('Usage: node scripts/prepare-partial-release.mjs <dataset-id>');
  const readData = async filename => JSON.parse(await readFile(resolve(root, 'public', 'data', filename), 'utf8'));
  const hold = {
    schemaVersion: 1, dataset: dataset.id, createdAt: new Date().toISOString(),
    reason: `${dataset.label} is temporarily withheld pending two-person review of material historical revisions in official-source data. Other independently verified datasets are published separately.`,
    preview: await readData('update-preview.json'),
    proposedData: await readData(dataset.file),
  };
  const withheld = { ...heldDataset(hold), title: dataset.label, sourceUrl: dataset.sourceUrl };
  checkDatasetHold(hold, withheld);
  const reviewDir = resolve(root, '.github', 'data-reviews');
  await mkdir(reviewDir, { recursive: true });
  await writeFile(resolve(reviewDir, `${dataset.id}.json`), `${JSON.stringify(hold, null, 2)}\n`, { flag: 'wx' });
  await writeDataFile(dataset.file, withheld, { trackRevisions: false });
  console.log(`${dataset.label}: withheld; full proposed observations and anomaly preview preserved in .github/data-reviews/${dataset.id}.json`);
  console.log('Regenerate published revisions, KPIs, metadata, API and release identity; all publication checks remain required.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
