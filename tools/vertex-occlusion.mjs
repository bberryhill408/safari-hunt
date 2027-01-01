// Each triangle is a small disc. Approximate how much of the outward
// hemisphere it blocks at each vertex, including between the legs, under
// the jaw and in folds. Only short-range occlusion belongs in the bake.
// Moving limbs and surrounding scenery still cast live shadows.
import { Vector3 } from '../docs/lib/three.module.min.js';

export function bake(g, radius) {
  const { position, normal } = g.attributes;
  const index = g.index.array;
  // Only the first group contributes when the rest is transparent hair.
  const end = g.groups[0]?.count ?? index.length;
  const faces = new Float32Array((end / 3) * 7);
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  for (let j = 0, k = 0; j < end; j += 3, k += 7) {
    a.fromBufferAttribute(position, index[j]);
    b.fromBufferAttribute(position, index[j + 1]);
    c.fromBufferAttribute(position, index[j + 2]);
    faces[k] = (a.x + b.x + c.x) / 3;
    faces[k + 1] = (a.y + b.y + c.y) / 3;
    faces[k + 2] = (a.z + b.z + c.z) / 3;
    b.sub(a).cross(c.sub(a));
    faces[k + 6] = b.length() / (2 * Math.PI);
    b.normalize().toArray(faces, k + 3);
  }
  const result = Buffer.alloc(position.count);
  const reach = radius * radius;
  for (let i = 0; i < position.count; i++) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(normal, i).normalize();
    let sum = 0;
    for (let k = 0; k < faces.length; k += 7) {
      const x = faces[k] - a.x,
        y = faces[k + 1] - a.y,
        z = faces[k + 2] - a.z;
      const d = x * x + y * y + z * z;
      if (d > reach || d < 1e-9) continue;
      const facing = x * b.x + y * b.y + z * b.z;
      if (facing <= 0) continue;
      const blocked = -(x * faces[k + 3] + y * faces[k + 4] + z * faces[k + 5]);
      if (blocked <= 0) continue;
      const disc = faces[k + 6];
      sum += ((((facing * blocked) / d) * disc) / (d + disc)) * (1 - d / reach);
    }
    result[i] = Math.round(255 * Math.exp(-sum));
  }
  return result;
}
