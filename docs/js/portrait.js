import { BufferAttribute, BufferGeometry, Vector3 } from '../lib/three.module.min.js';

// One curved subdivision in bind space. Each species shares the result,
// including the original UV islands, rig and alpha-tested hair group.
export function portraitMesh(base) {
  const { position, normal, uv, skinIndex, skinWeight, occlusion } = base.attributes;
  const start = position.count,
    body = base.groups[0].count;
  const limit = start + body;
  const positions = new Float32Array(3 * limit),
    normals = new Int8Array(3 * limit);
  const uvs = new Float32Array(2 * limit),
    weights = new Uint8Array(4 * limit),
    joints = new Uint8Array(4 * limit);
  const shade = new Uint8Array(limit);
  positions.set(position.array);
  normals.set(normal.array);
  uvs.set(uv.array);
  weights.set(skinWeight.array);
  joints.set(skinIndex.array);
  shade.set(occlusion.array);
  const source = base.index.array,
    index = new Uint16Array(body * 3 + source.length);
  // Keep split UVs but use the same tangent plane on both sides of a seam.
  const byPosition = new Map(),
    directions = [];
  for (let i = 0; i < start; i++) {
    const key = position.getX(i) + ',' + position.getY(i) + ',' + position.getZ(i);
    let v = byPosition.get(key);
    if (!v) byPosition.set(key, (v = new Vector3()));
    v.x += normal.getX(i);
    v.y += normal.getY(i);
    v.z += normal.getZ(i);
    directions.push(v);
  }
  for (const v of byPosition.values()) v.normalize();

  const sums = new Uint16Array(32);
  const used = [];
  function skin(a, b, i) {
    used.length = 0;
    for (let k = 0; k < 8; k++) {
      const source = (k < 4 ? a : b) * 4 + (k % 4);
      const bone = joints[source],
        w = weights[source];
      if (!w) continue;
      if (!sums[bone]) used.push(bone);
      sums[bone] += w;
    }
    if (used.length > 4) used.sort((x, y) => sums[y] - sums[x]);
    const count = Math.min(4, used.length);
    let total = 0,
      assigned = 0,
      cumulative = 0;
    for (let j = 0; j < count; j++) total += sums[used[j]];
    for (let j = 0; j < count; j++) {
      joints[i * 4 + j] = used[j];
      cumulative += sums[used[j]];
      const target = Math.round((255 * cumulative) / total);
      weights[i * 4 + j] = target - assigned;
      assigned = target;
    }
    for (const id of used) sums[id] = 0;
  }
  let count = start;
  const edges = new Map(),
    d = new Vector3(),
    p = new Vector3(),
    q = new Vector3(),
    bend = new Vector3();
  function midpoint(a, b) {
    const key = Math.min(a, b) * start + Math.max(a, b);
    const known = edges.get(key);
    if (known !== undefined) return known;
    const i = count++;
    edges.set(key, i);
    p.fromBufferAttribute(position, a);
    q.fromBufferAttribute(position, b);
    d.subVectors(q, p);
    const u = directions[a],
      v = directions[b];
    // Hermite midpoint with projected edge tangents. Limit the displacement
    // on small, sharp features (horns, toes and the rims of ears).
    bend.copy(u).multiplyScalar(-u.dot(d)).addScaledVector(v, v.dot(d));
    bend.multiplyScalar(0.125 * Math.max(0, u.dot(v))).clampLength(0, d.length() * 0.065);
    p.lerp(q, 0.5)
      .add(bend)
      .toArray(positions, i * 3);
    p.fromBufferAttribute(normal, a).add(q.fromBufferAttribute(normal, b)).normalize().multiplyScalar(127);
    p.toArray(normals, i * 3);
    for (let j = 0; j < 2; j++) uvs[i * 2 + j] = (uvs[a * 2 + j] + uvs[b * 2 + j]) * 0.5;
    shade[i] = Math.round((shade[a] + shade[b]) * 0.5);
    skin(a, b, i);
    return i;
  }
  for (let j = 0; j < body; j += 3) {
    const a = source[j],
      b = source[j + 1],
      c = source[j + 2];
    const ab = midpoint(a, b),
      bc = midpoint(b, c),
      ca = midpoint(c, a);
    index.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], j * 4);
  }
  index.set(source.subarray(body), body * 4);
  const result = new BufferGeometry();
  function attr(key, array, n, normalized = false) {
    result.setAttribute(key, new BufferAttribute(array.slice(0, count * n), n, normalized));
  }
  attr('position', positions, 3);
  attr('normal', normals, 3, true);
  attr('uv', uvs, 2);
  attr('skinIndex', joints, 4);
  attr('skinWeight', weights, 4, true);
  attr('occlusion', shade, 1, true);
  result.setIndex(new BufferAttribute(index, 1));
  result.addGroup(0, body * 4, 0);
  if (body < source.length) result.addGroup(body * 4, source.length - body, 1);
  result.boundingSphere = base.boundingSphere;
  return result;
}

// Transfer raw vertex buffers, leaving Three's GPU objects on the render
// thread. The original meshes remain usable throughout startup.
export function packGeometry(g) {
  const attributes = Object.entries(g.attributes).map(([name, a]) => [
    name,
    a.array,
    a.itemSize,
    a.normalized,
  ]);
  return { attributes, index: g.index.array, groups: g.groups };
}
export function restoreGeometry({ attributes, index, groups }) {
  const g = new BufferGeometry();
  for (const [name, array, size, normalized] of attributes)
    g.setAttribute(name, new BufferAttribute(array, size, normalized));
  g.setIndex(new BufferAttribute(index, 1));
  g.groups = groups;
  return g;
}
export function preparePortraits(models) {
  if (!models.length || !window.Worker) return;
  let worker;
  try {
    worker = new Worker(new URL('./portrait-worker.js', import.meta.url), { type: 'module' });
  } catch {
    return;
  }
  let index = 0;
  const send = () => worker.postMessage(packGeometry(models[index].geos.near));
  worker.onmessage = ({ data }) => {
    const geos = models[index].geos;
    geos.portrait = restoreGeometry(data);
    geos.portrait.boundingSphere = geos.near.boundingSphere;
    if (++index < models.length) send();
    else worker.terminate();
  };
  worker.onerror = () => worker.terminate();
  send();
}
