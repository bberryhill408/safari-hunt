import { Vector3 } from '../lib/three.module.min.js';

// Spend the existing shadow map and close-ground detail where the lens
// resolves it. This affects rendering only. It never moves the camera or
// changes the hit test, even when the animal is behind cover.
export function opticFocus() {
  const center = new Vector3(),
    sample = new Vector3();
  let previous,
    anchored = false;
  const portraits = [];
  const candidates = [];
  return function focus(camera, animals, zoom, cursor) {
    candidates.length = 0;
    const projection = camera.projectionMatrix.elements;
    const scale = projection[5];
    // Hold the local ground grid through small zoom reversals. The same
    // glass covers the short dimension of a portrait viewport.
    const glassScale = scale * Math.min(1, camera.aspect);
    if (zoom < (anchored ? 1.55 : 2) || glassScale < (anchored ? 2.6 : 3.35)) {
      for (const a of portraits) a.mesh.geometry = a.model.geos[a.near ? 'near' : 'far'];
      portraits.length = 0;
      previous = null;
      anchored = false;
      return null;
    }
    camera.updateMatrixWorld();
    const view = camera.matrixWorldInverse;
    // The lens follows the free cursor inside the off-axis camera crop.
    const axisX = (projection[8] + (cursor?.x ?? 0)) / projection[0];
    const axisY = (projection[9] + (cursor?.y ?? 0)) / projection[5];
    let subject;
    let best = Infinity;
    for (const a of animals) {
      if (!a.root.visible) continue;
      sample.copy(a.p);
      sample.y += a.model.body[0] * a.scale;
      sample.applyMatrix4(view);
      const depth = -sample.z;
      if (depth <= 0) continue;
      const radius = a.scale * Math.max(a.length * 0.52, a.model.height * 0.62);
      const field = depth / glassScale;
      const offset = Math.hypot(sample.x - depth * axisX, sample.y - depth * axisY);
      if (offset > field * 1.14 + radius) continue;
      const score = offset / (field + radius) + depth * 0.0003 - (previous === a ? 0.12 : 0);
      const detailed = portraits.includes(a);
      if (a.near && a.model.geos.portrait && radius > (detailed ? 0.095 : 0.125) * field) {
        // A close contest for the fourth slot shouldn't toggle two meshes
        // every frame as neighbouring animals trade places.
        a.detailScore = score + (field / radius) * 0.25 - (detailed ? 0.16 : 0);
        candidates.push(a);
      }
      if (score < best && radius > 0.085 * field) {
        subject = a;
        best = score;
      }
    }
    // Cap the extra vertices even where multiple herds cross.
    candidates.sort((a, b) => a.detailScore - b.detailScore);
    candidates.length = Math.min(4, candidates.length);
    for (const a of portraits) {
      if (!candidates.includes(a)) a.mesh.geometry = a.model.geos[a.near ? 'near' : 'far'];
    }
    portraits.length = 0;
    for (let i = 0; i < candidates.length; i++) {
      const a = candidates[i];
      a.mesh.geometry = a.model.geos.portrait;
      portraits.push(a);
    }
    // Keep scenery anchored during a miss, or a pan between neighbours.
    // Otherwise the grass cells and shadows disappear at the edge of the lens.
    if (subject) {
      // One 36 m shadow tile covers a whole group. Leave it in place
      // while crossing nearby bodies. Follow runners at the edge of its
      // central region without a jump to the centre of each new animal.
      const distance = center.distanceTo(subject.p);
      if (!anchored || distance > 16) center.copy(subject.p);
      else if (distance > 9) center.lerp(subject.p, (distance - 9) / distance);
      anchored = true;
      previous = subject;
    }
    return anchored ? center : null;
  };
}
