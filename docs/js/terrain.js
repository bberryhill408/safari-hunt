export const SIZE = 800,
  BOUND = 330,
  WATER = -1.1;
export const N = 200,
  CELL = SIZE / N;
export const smooth = (a, b, x) => {
  x = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
export const lerp = (a, b, t) => a + (b - a) * t;

export const riverX = (z) => 95 + 45 * Math.sin(z * 0.013) + 18 * Math.sin(z * 0.034 + 1);
export const riverSlope = (z) => 0.585 * Math.cos(z * 0.013) + 0.612 * Math.cos(z * 0.034 + 1);
export const riverDist = (x, z) => Math.abs(x - riverX(z)) / Math.hypot(1, riverSlope(z));

const hash = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function noise(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = smooth(0, 1, x - i),
    g = smooth(0, 1, y - j);
  return lerp(lerp(hash(i, j), hash(i + 1, j), f), lerp(hash(i, j + 1), hash(i + 1, j + 1), f), g);
}
export { noise, hash };

// Coordinates in metres. Map, vehicle contact and the terrain shader all
// use these same paths, including the two shallow river crossings.
export const LANDMARKS = [
  { name: 'Mara Camp', x: 0, z: 0 },
  { name: 'Lookout Ridge', x: -155, z: 135 },
  { name: 'Elephant Hollow', x: -158, z: -93 },
  { name: 'Kingfisher Ford', x: 39, z: -101 },
  { name: 'River Watch', x: 123, z: 115 },
  { name: 'Twin Kopjes', x: 220, z: -90 },
  { name: 'Leopard Wood', x: -220, z: 84 },
  { name: 'Vulture Rock', x: -110, z: -218 },
];

function curve(points) {
  const out = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 2] || points[0],
      b = points[i - 1],
      c = points[i],
      d = points[i + 1] || c;
    const n = Math.ceil(Math.hypot(b[0] - c[0], b[1] - c[1]) / 4);
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push(
        [0, 1].map(
          (j) =>
            lerp(b[j], c[j], t * t * (3 - 2 * t)) +
            0.5 * t * (1 - t) * ((1 - t) * (c[j] - a[j]) - t * (d[j] - b[j])),
        ),
      );
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export const ROAD_PATHS = [
  // Track leaving camp, running clockwise through the western hills.
  curve([
    [0, 0],
    [-18, 34],
    [-52, 68],
    [-106, 87],
    [-149, 134],
    [-202, 133],
    [-230, 83],
    [-247, 16],
    [-215, -51],
    [-160, -85],
    [-115, -120],
    [-46, -117],
    [-5, -99],
    [17, -57],
    [0, 0],
  ]),
  // Cross the river, wind through the kopjes and return along the escarpment.
  curve([
    [-5, -99],
    [43, -101],
    [112, -135],
    [168, -159],
    [219, -105],
    [253, -35],
    [225, 43],
    [208, 113],
    [183, 145],
    [123, 115],
    [65, 99],
    [17, 62],
    [-18, 34],
  ]),
  curve([
    [-160, -85],
    [-199, -145],
    [-184, -196],
    [-103, -224],
    [-42, -215],
    [-7, -168],
    [-5, -99],
  ]),
  curve([
    [-149, 134],
    [-123, 203],
    [-55, 250],
    [23, 187],
    [65, 99],
  ]),
];

// Signed offsets are unnecessary: use the same wheel tracks on either side
// of a centreline. Index the segments by expanded bounds for O(local) queries.
const segments = [],
  cells = new Map();
const cellKey = (x, z) => x * 256 + z;
for (const path of ROAD_PATHS)
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i - 1],
      [u, v] = path[i],
      dx = u - x,
      dz = v - z;
    const s = { x, z, dx, dz, inv: 1 / (dx * dx + dz * dz) };
    segments.push(s);
    for (let a = Math.floor((Math.min(x, u) - 10) / 16); a <= Math.floor((Math.max(x, u) + 10) / 16); a++) {
      for (let b = Math.floor((Math.min(z, v) - 10) / 16); b <= Math.floor((Math.max(z, v) + 10) / 16); b++) {
        const id = cellKey(a, b);
        if (!cells.has(id)) cells.set(id, []);
        cells.get(id).push(s);
      }
    }
  }

function distanceSquared(x, z, s) {
  const px = x - s.x,
    pz = z - s.z;
  const t = Math.min(1, Math.max(0, (px * s.dx + pz * s.dz) * s.inv));
  return (px - s.dx * t) ** 2 + (pz - s.dz * t) ** 2;
}

export function roadDistance(x, z) {
  const local = cells.get(cellKey(Math.floor(x / 16), Math.floor(z / 16)));
  if (!local) return 10;
  let best = 100;
  for (const segment of local) best = Math.min(best, distanceSquared(x, z, segment));
  return Math.sqrt(best);
}

// Rasterise just a narrow strip along each segment into a one-channel distance
// field. Filtering this mask keeps the painted ruts attached to the ground.
export function roadMask(n) {
  const data = new Uint8Array(n * n).fill(255),
    step = SIZE / n;
  for (const s of segments) {
    const i0 = Math.floor((s.x + SIZE / 2) / step);
    const j0 = Math.floor((s.z + SIZE / 2) / step);
    const pad = Math.ceil(10 / step);
    for (let j = j0 - pad; j <= j0 + pad; j++) {
      const z = (j + 0.5) * step - SIZE / 2;
      for (let i = i0 - pad; i <= i0 + pad; i++) {
        const x = (i + 0.5) * step - SIZE / 2;
        const idx = j * n + i;
        const dist = Math.sqrt(distanceSquared(x, z, s));
        if (dist < 5) data[idx] = Math.min(data[idx], Math.round(dist * 51));
      }
    }
  }
  return data;
}

export function rockiness(x, z) {
  return Math.max(
    1 - smooth(8, 38, Math.hypot(x - 220, z + 90)),
    1 - smooth(8, 36, Math.hypot(x + 110, z + 218)),
    1 - smooth(12, 45, Math.hypot(x + 155, z - 135)),
  );
}

function rawHeight(x, z) {
  const d = riverDist(x, z),
    r = Math.hypot(x, z),
    road = roadDistance(x, z);
  const rough = smooth(2, 9, road);
  let h =
    Math.max(0, noise(x * 0.012 + 9, z * 0.012 + 4) * 9 - 2) +
    noise(x * 0.05, z * 0.05) * (0.42 + rough * 0.82);
  // Shallow, rideable hill crests with valley views.
  h += 17 * (1 - smooth(12, 100, Math.hypot(x + 155, z - 135)));
  h += 11 * (1 - smooth(8, 88, Math.hypot(x - 220, z + 90)));
  h += 10 * (1 - smooth(8, 75, Math.hypot(x + 110, z + 218)));
  h *= smooth(14, 70, d) * lerp(0.15, 1, smooth(18, 60, r));
  h -= (1.53 + 1.07 * smooth(3, 10, road)) * (1 - smooth(5, 15, d));
  return h + smooth(BOUND, 400, r) * 10 * smooth(10, 40, d);
}
export const H = new Float32Array((N + 1) ** 2);
for (let j = 0; j <= N; j++)
  for (let i = 0; i <= N; i++) H[j * (N + 1) + i] = rawHeight(i * CELL - SIZE / 2, j * CELL - SIZE / 2);
export function ground(x, z) {
  const u = Math.min(N - 0.001, Math.max(0, (x + SIZE / 2) / CELL)),
    w = Math.min(N - 0.001, Math.max(0, (z + SIZE / 2) / CELL));
  const i = u | 0,
    j = w | 0,
    f = u - i,
    g = w - j,
    k = j * (N + 1) + i;
  const a = H[k],
    b = H[k + 1],
    c = H[k + N + 1],
    d = H[k + N + 2];
  return f + g < 1 ? a + (b - a) * f + (c - a) * g : d + (c - d) * (1 - f) + (b - d) * (1 - g);
}

export function surfaceAt(x, z) {
  const d = riverDist(x, z);
  if (d < 15 && ground(x, z) < WATER) return 'water';
  if (d < 13) return 'mud';
  if (roadDistance(x, z) < 3) return rockiness(x, z) > 0.3 ? 'gravel' : 'dirt';
  if (d < 17) return 'sand';
  if (rockiness(x, z) > 0.42) return 'rock';
  if (Math.hypot(x, z) < 12 || noise(x * 0.021 + 40, z * 0.021) > 0.73) return 'dirt';
  return 'grass';
}
