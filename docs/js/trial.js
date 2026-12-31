import * as THREE from '../lib/three.module.min.js';
import { ROAD_PATHS, ground } from './terrain.js';

export function lapTime(seconds) {
  const n = Math.round(seconds * 100);
  return (
    Math.floor(n / 6000) +
    ':' +
    String(Math.floor(n / 100) % 60).padStart(2, '0') +
    '.' +
    String(n % 100).padStart(2, '0')
  );
}

export function course(path = ROAD_PATHS[0]) {
  let total = 0;
  const gates = [];
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i],
      [u, v] = path[i - 1];
    total += Math.hypot(x - u, z - v);
    if (total > 43 || i === path.length - 1) {
      if (total < 17) gates.pop();
      gates.push({ x, z, yaw: Math.atan2(x - u, z - v) });
      total = 0;
    }
  }
  return gates;
}

export function createTrial(scene, store) {
  const gates = course();
  const group = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: '#241f17' });
  const pole = new THREE.CylinderGeometry(0.045, 0.055, 3, 6);
  const banner = new THREE.PlaneGeometry(0.74, 2.2);
  // Bold chevrons in two colours make the next two gates readable at speed.
  const fabric = document.createElement('canvas');
  fabric.width = 96;
  fabric.height = 256;
  const ctx = fabric.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 96, 256);
  ctx.fillStyle = '#14201f';
  for (let i = 0; i < 3; i++) {
    const y = 40 + i * 68;
    ctx.beginPath();
    ctx.moveTo(0, y - 28);
    ctx.lineTo(96, y + 4);
    ctx.lineTo(0, y + 36);
    ctx.lineTo(0, y + 14);
    ctx.lineTo(50, y + 4);
    ctx.lineTo(0, y - 6);
    ctx.fill();
  }
  const map = new THREE.CanvasTexture(fabric);
  const pairs = ['#ffba39', '#eee3ca'].map((color) => {
    const cloth = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, map, color });
    return [-1, 1].map((side) => {
      const post = new THREE.Mesh(pole, dark),
        flag = new THREE.Mesh(banner, cloth);
      flag.position.set(-side * 0.37, 0.4, 0);
      flag.scale.x = side;
      post.add(flag);
      group.add(post);
      return post;
    });
  });
  scene.add(group);
  const timer = createTimer(gates, store);
  function place() {
    const index = timer.passed;
    pairs.forEach((pair, n) =>
      pair.forEach((post, i) => {
        const g = gates[index + n];
        post.visible = !!g;
        if (!g) return;
        const offset = i ? 4.5 : -4.5;
        const x = g.x + Math.cos(g.yaw) * offset,
          z = g.z - Math.sin(g.yaw) * offset;
        post.position.set(x, ground(x, z) + 1.4, z);
        post.rotation.y = g.yaw;
      }),
    );
  }
  return Object.assign(timer, {
    reset(active) {
      group.visible = active;
      timer.clear(active);
      place();
    },
    update(dt, car) {
      if (!timer.tick(dt, car)) return false;
      place();
      return true;
    },
  });
}

// The same gate order drives timing, flags and the map. Require a crossing
// between the posts, with a small allowance for a truck straddling one.
export function createTimer(gates, store) {
  let active = false,
    index = 0,
    elapsed = 0,
    started = false,
    previous = null,
    splits = [];
  let record = [];
  try {
    const data = JSON.parse(store.get('ridge-splits'));
    if (
      Array.isArray(data) &&
      data.length === gates.length &&
      data.every((n, i) => Number.isFinite(n) && n > (data[i - 1] || 0))
    )
      record = data;
  } catch {}
  return {
    get passed() {
      return index;
    },
    get gate() {
      return active ? gates[index] : null;
    },
    get result() {
      return started && !gates[index] ? lapTime(elapsed) : null;
    },
    get record() {
      return record.length ? lapTime(record.at(-1)) : '—';
    },
    get split() {
      if (!record.length || !index) return null;
      const delta = splits[index - 1] - record[index - 1];
      return (delta < 0 ? '−' : '+') + Math.abs(delta).toFixed(2) + ' s  ·  vs best';
    },
    get status() {
      if (this.result) return 'Finish ' + this.result + ' · Best ' + this.record;
      if (!started) return 'Accelerate to start';
      return lapTime(elapsed) + '  ·  Gate ' + (index + 1) + ' / ' + gates.length;
    },
    clear(on) {
      active = on;
      index = elapsed = 0;
      started = false;
      previous = null;
      splits = [];
    },
    tick(dt, car) {
      const gate = this.gate;
      if (!gate) return false;
      if (!started && Math.abs(car.v) < 0.1) return false;
      started = true;
      elapsed += dt;
      const dx = car.p.x - gate.x,
        dz = car.p.z - gate.z;
      const sin = Math.sin(gate.yaw),
        cos = Math.cos(gate.yaw);
      const along = dx * sin + dz * cos,
        across = dx * cos - dz * sin;
      const crossed = previous !== null && previous * along <= 0 && Math.abs(along - previous) < 1;
      previous = along;
      if (!crossed || Math.abs(across) > 4.85) return false;
      previous = null;
      splits.push(elapsed);
      index++;
      if (!this.gate && (!record.length || elapsed < record.at(-1))) {
        record = splits;
        store.set('ridge-splits', JSON.stringify(record));
      }
      return true;
    },
  };
}
