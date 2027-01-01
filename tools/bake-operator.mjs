// Bake the local occlusion of the carrier, helmet and other equipment into
// the original rig. Run with node tools/bake-operator.mjs after mesh changes.
import { readFileSync, writeFileSync } from 'node:fs';
import { BufferGeometry, Float32BufferAttribute, Vector3 } from '../docs/lib/three.module.min.js';
import { unpack } from '../docs/js/assets.js';
import { operatorKit } from '../docs/js/operator-kit.js';
import { uniformGeometry } from '../docs/js/ranger.js';
import { bake } from './vertex-occlusion.mjs';

const dir = new URL('../docs/assets/', import.meta.url);
const data = readFileSync(new URL('hunter.bin', dir));
const model = unpack(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
const { gear, pack } = operatorKit(model.joints);
pack.translate(...model.joints[1]);
const parts = [uniformGeometry(model.geos.near), gear, pack];
const ids = new Map(),
  positions = [],
  normals = [],
  index = [],
  mapping = [];
const p = new Vector3(),
  n = new Vector3();
// The mesh builder emits unindexed triangles. Evaluate each distinct
// position and normal just once, then expand into the original order.
for (const g of parts) {
  const begin = mapping.length;
  for (let i = 0; i < g.attributes.position.count; i++) {
    p.fromBufferAttribute(g.attributes.position, i);
    n.fromBufferAttribute(g.attributes.normal, i);
    const key = [...p, ...n].join(',');
    if (!ids.has(key)) {
      ids.set(key, ids.size);
      positions.push(...p);
      normals.push(...n);
    }
    mapping.push(ids.get(key));
  }
  if (g.index) for (const i of g.index.array) index.push(mapping[begin + i]);
  else for (let i = begin; i < mapping.length; i++) index.push(mapping[i]);
}
const mesh = new BufferGeometry();
mesh.setIndex(index);
mesh.setAttribute('position', new Float32BufferAttribute(positions, 3));
mesh.setAttribute('normal', new Float32BufferAttribute(normals, 3));
const occlusion = bake(mesh, 0.139);
const result = Buffer.from(mapping.map((i) => occlusion[i]));
writeFileSync(new URL('operator-ao.bin', dir), result);
console.log('Baked', ids.size, 'samples for', result.length, 'vertices');
