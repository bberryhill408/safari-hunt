import * as THREE from '../lib/three.module.min.js';

// A tuft has several crowns, with arching leaves below the flowering stems.
// Bake four silhouettes once. Red stores blade brightness, green marks seed
// heads, so even green riverbank grass can carry pale gold seed heads.
export function grassAtlas(fallback) {
  if (typeof document === 'undefined') return fallback;
  const sheet = document.createElement('canvas');
  sheet.width = 2048;
  sheet.height = 256;
  const ctx = sheet.getContext('2d');
  if (!ctx) return fallback;
  let seed = 124351;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const blade = (x, y, dx, dy, bend, width) => {
    ctx.beginPath();
    ctx.moveTo(x - width, y);
    ctx.quadraticCurveTo(x + dx * 0.3 - width, y + dy * 0.68 - bend, x + dx, y + dy);
    ctx.quadraticCurveTo(x + dx * 0.3 + width, y + dy * 0.68 - bend, x + width, y);
    ctx.fill();
  };
  for (let tile = 0; tile < 4; tile++) {
    ctx.save();
    ctx.translate(tile * 512, 256);
    ctx.beginPath();
    ctx.rect(6, -253, 500, 253);
    ctx.clip();
    const count = [4, 6, 3, 5][tile],
      lean = rand() * 64 - 32;
    for (let i = 0; i < count; i++) {
      const root = 134 + ((i + 0.18 + rand() * 0.64) / count) * 244,
        height = 114 + rand() * 94 - Math.abs(256 - root) * 0.22;
      for (let j = 0; j < 114; j++) {
        const spread = rand() * 2 - 1,
          x = root + 13 * spread,
          dx = 132 * spread + lean + 90 * (rand() - 0.5),
          h = height * (0.26 + rand() * 0.83) * (1 - spread * spread * 0.31);
        ctx.fillStyle = `rgb(${Math.round(24 + rand() * 231)},0,0)`;
        blade(x, 6, dx, -h, rand() * 58, 0.64 + rand() * 1.45);
      }
      // Each ear is a tapering pair of ranks of fine, angled spikelets.
      const ears = Math.floor(rand() * [3, 1, 2, 5][tile]);
      for (let j = 0; j < ears; j++) {
        const x = root + 34 * (rand() - 0.5),
          dx = lean + (rand() - 0.5) * 100,
          h = Math.min(211, height * (0.91 + rand() * 0.24));
        ctx.strokeStyle = 'rgb(226,70,0)';
        ctx.lineWidth = 1.18;
        ctx.beginPath();
        ctx.moveTo(x, 5);
        ctx.quadraticCurveTo(x + dx * 0.3, -h * 0.65, x + dx, -h);
        ctx.stroke();
        ctx.save();
        ctx.translate(x + dx, -h);
        ctx.rotate(Math.atan2(dx * 2, h));
        ctx.fillStyle = 'rgb(249,242,0)';
        for (let k = 0; k < 17; k++) {
          const side = k % 2 ? 1 : -1;
          blade(0, -k * 1.6, side * (1 - k / 22) * (2 + rand() * 3), -5 - rand() * 7, 0, 0.92);
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(sheet);
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 2;
  return texture;
}
