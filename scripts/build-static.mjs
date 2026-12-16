import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist');
const folders = ['about', 'api', 'assets', 'classroom-snacks', 'find-hidden-object', 'fonts',
  'plant-coloring', 'plant-jigsaw', 'plant-memory-flip', 'plant-nonogram', 'privacy', 'signal-drift'];
const staticExtension = /\.(?:html|css|js|xml|txt|png|webp|svg|ico)$/;
const pagesFiles = new Set(['_headers', '_routes.json']);

await rm(output, { force: true, recursive: true });
await mkdir(output);
const files = (await readdir(root, { withFileTypes: true }))
  .filter(entry => entry.isFile() && (staticExtension.test(entry.name) || pagesFiles.has(entry.name)))
  .map(entry => entry.name);
await Promise.all([...folders, ...files].map(path => cp(join(root, path), join(output, path), { recursive: true })));
console.log(`Built catalog assets in ${output}`);
