import { Vector3 } from '../lib/three.module.min.js';
import { ROAD_PATHS, LANDMARKS, riverX, THICKETS, cover } from './world.js';
export function createMinimap(mc, game, car, cam, animals, raid, trial, atlas) {
  const at = new Vector3();
  const mg = mc.getContext('2d');
  function drawMap() {
    const S = 220,
      R = 130,
      P = game.focus,
      k = S / 2 / R,
      c = Math.cos(cam.yaw),
      s = Math.sin(cam.yaw),
      to = (x, z) => {
        x -= P.x;
        z -= P.z;
        return [S / 2 - (x * c - z * s) * k, S / 2 - (x * s + z * c) * k];
      };
    mg.clearRect(0, 0, S, S);
    mg.save();
    mg.beginPath();
    mg.arc(S / 2, S / 2, S / 2, 0, 7);
    mg.clip();
    mg.fillStyle = '#3a3420cc';
    mg.fillRect(0, 0, S, S);
    mg.fillStyle = '#55702fcc';
    for (const t of THICKETS) {
      mg.beginPath();
      mg.arc(...to(t.x, t.z), t.r * k, 0, 7);
      mg.fill();
    }
    mg.strokeStyle = '#5fb0b8';
    mg.lineWidth = 20 * k;
    mg.beginPath();
    for (let z = P.z - 190; z < P.z + 190; z += 8) mg.lineTo(...to(riverX(z), z));
    mg.stroke();

    mg.strokeStyle = '#ddba7b';
    mg.lineWidth = 2.5;
    for (const path of ROAD_PATHS) {
      mg.beginPath();
      for (const [x, z] of path) mg.lineTo(...to(x, z));
      mg.stroke();
    }
    for (const l of LANDMARKS) {
      const [x, y] = to(l.x, l.z);
      mg.strokeStyle = '#fff3da';
      mg.strokeRect(x - 4, y - 4, 8, 8);
    }
    for (const a of animals.all) {
      if (a.dead && a.dead > 22) continue;
      const [x, y] = to(a.p.x, a.p.z);
      if (
        Math.hypot(x - S / 2, y - S / 2) > S / 2 ||
        ((a.kind === 'crocodile' || (a.kind === 'leopard' && cover(a.p.x, a.p.z) > 0.2)) &&
          a.state !== 'attack' &&
          !a.dead)
      )
        continue;
      mg.fillStyle = a.dead ? '#8d8671' : a.spec.dmg ? '#ff6a4d' : '#f3dfa2';
      mg.beginPath();
      mg.arc(x, y, a.state === 'attack' ? 6 : 4, 0, 7);
      mg.fill();
    }
    for (const g of raid.alive) {
      const q = g.where(at);
      let [x, y] = to(q.x, q.z);
      const dx = x - S / 2,
        dy = y - S / 2,
        d = Math.hypot(dx, dy),
        m = S / 2 - 9;
      if (d > m) {
        x = S / 2 + (dx / d) * m;
        y = S / 2 + (dy / d) * m;
      }
      mg.fillStyle = '#fff';
      mg.beginPath();
      mg.arc(x, y, 8, 0, 7);
      mg.fill();
      mg.fillStyle = '#d3260c';
      mg.beginPath();
      mg.arc(x, y, 6, 0, 7);
      mg.fill();
    }
    if (!game.driving) {
      let [x, y] = to(car.p.x, car.p.z);
      const dx = x - S / 2,
        dy = y - S / 2,
        d = Math.hypot(dx, dy),
        m = S / 2 - 12;
      if (d > m) {
        x = S / 2 + (dx / d) * m;
        y = S / 2 + (dy / d) * m;
      }
      mg.fillStyle = '#9fd36a';
      mg.fillRect(x - 7, y - 7, 14, 14);
    }

    if (game.partner) {
      const [x, y] = to(game.partner.x, game.partner.z);
      const scale = Math.max(1, Math.hypot(x - 110, y - 110) / 100);
      mg.beginPath();
      mg.arc(110 + (x - 110) / scale, 110 + (y - 110) / scale, 7, 0, Math.PI * 2);
      mg.fillStyle = '#58dcff';
      mg.fill();
      mg.lineWidth = 2;
      mg.strokeStyle = '#fff';
      mg.stroke();
    }
    const pin = trial.gate || atlas.pin;
    if (pin) {
      let [x, y] = to(pin.x, pin.z);
      const d = Math.max(1, Math.hypot(x - 110, y - 110) / 100);
      mg.beginPath();
      mg.arc(110 + (x - 110) / d, 110 + (y - 110) / d, 8, 0, 7);
      mg.fillStyle = trial.gate ? '#ffc353' : '#ff8053';
      mg.fill();
      mg.strokeStyle = '#fff';
      mg.stroke();
    }
    mg.restore();
    mg.fillStyle = '#fff';
    mg.beginPath();
    mg.moveTo(S / 2, S / 2 - 11);
    mg.lineTo(S / 2 + 8, S / 2 + 8);
    mg.lineTo(S / 2 - 8, S / 2 + 8);
    mg.fill();
  }
  return drawMap;
}
