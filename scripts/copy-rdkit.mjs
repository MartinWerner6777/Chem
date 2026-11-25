// Copies the RDKit WebAssembly build into /public so it is served as a static asset.
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules/@rdkit/rdkit/dist');
const dst = join(root, 'public/rdkit');
mkdirSync(dst, { recursive: true });
for (const f of ['RDKit_minimal.js', 'RDKit_minimal.wasm']) cpSync(join(src, f), join(dst, f));
console.log('RDKit copied to public/rdkit');
