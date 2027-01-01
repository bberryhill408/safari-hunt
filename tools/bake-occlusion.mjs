// Regenerate with node tools/bake-occlusion.mjs after changing a packed animal.
import { readFileSync, writeFileSync } from 'node:fs';
import { bake } from './vertex-occlusion.mjs';
import { unpack } from '../docs/js/assets.js';
import { SPECIES } from '../docs/js/species.js';

const folder = new URL('../docs/assets/', import.meta.url);
const chunks = [],
  offsets = {};
let offset = 0;
for (const kind of [...Object.keys(SPECIES), 'lioness'].sort()) {
  if (kind === 'ostrich') continue;
  const buf = readFileSync(new URL(kind + '.bin', folder));
  const model = unpack(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  offsets[kind] = offset;
  for (const g of [model.geos.near, model.geos.far]) {
    const data = bake(g, model.width * 1.45);
    chunks.push(data);
    offset += data.length;
  }
}
const header = Buffer.from(JSON.stringify(offsets) + '\n');
writeFileSync(new URL('occlusion.bin', folder), Buffer.concat([header, ...chunks]));
