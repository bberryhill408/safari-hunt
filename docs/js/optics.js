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
  return function focus(camera, animals, zoom) {
    for (const a of portraits) a.mesh.geometry = a.model.geos[a.near ? 'near' : 'far'];
    portraits.length = candidates.length = 0;
    const scale = camera.projectionMatrix.elements[5];
    if (zoom < 2 || scale < 4) {
      previous = null;
      anchored = false;
      return null;
    }
    camera.updateMatrixWorld();
    const view = camera.matrixWorldInverse;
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
      const field = depth / scale;
      const offset = Math.hypot(sample.x, sample.y);
      if (offset > field * Math.max(1, camera.aspect) * 1.12 + radius) continue;
      const score = offset / (field + radius) + depth * 0.0003 - (previous === a ? 0.12 : 0);
      if (a.near && a.model.geos.portrait && radius > 0.15 * field) {
        a.detailScore = score + (field / radius) * 0.28;
        candidates.push(a);
      }
      if (score < best && radius > 0.085 * field) {
        subject = a;
        best = score;
      }
    }
    // Cap the extra vertices even where multiple herds cross.
    candidates.sort((a, b) => a.detailScore - b.detailScore);
    for (let i = 0; i < Math.min(4, candidates.length); i++) {
      const a = candidates[i];
      a.mesh.geometry = a.model.geos.portrait;
      portraits.push(a);
    }
    // Keep scenery anchored during a miss, or a pan between neighbours.
    // Otherwise the grass cells and shadows disappear at the edge of the lens.
    if (subject && (!anchored || previous === subject || center.distanceToSquared(subject.p) > 12.25)) {
      center.copy(subject.p);
      anchored = true;
    }
    previous = subject;
    return anchored ? center : null;
  };
}
