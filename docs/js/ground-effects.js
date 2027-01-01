import * as THREE from '../lib/three.module.min.js';
import { ground, WATER } from './world.js';
import { contactMaterial, wetness } from './materials.js';
export function groundEffects(scene, camera, game, animals, raid, car, man, hunter) {
  const blobs = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    contactMaterial(),
    animals.all.length + 11,
  );
  blobs.frustumCulled = false;
  scene.add(blobs);
  const slot = new THREE.Object3D(),
    foot = new THREE.Vector3(),
    upv = new THREE.Vector3(0, 1, 0),
    tn = new THREE.Vector3(),
    spinQ = new THREE.Quaternion();
  /** Soft contact shadows under everything that moves. */
  function contact() {
    let n = 0;
    const put = (x, z, yaw, w, l) => {
      tn.set(
        ground(x - 0.7, z) - ground(x + 0.7, z),
        1.4,
        ground(x, z - 0.7) - ground(x, z + 0.7),
      ).normalize();
      slot.position.set(x, ground(x, z) + 0.045, z);
      slot.quaternion.setFromUnitVectors(upv, tn).multiply(spinQ.setFromAxisAngle(upv, yaw));
      slot.scale.set(w, 1, l);
      slot.updateMatrix();
      blobs.setMatrixAt(n++, slot.matrix);
    };
    for (const a of animals.all)
      if (
        a.root.visible &&
        (a.near || a.p.distanceToSquared(camera.position) < 14400) &&
        !(a.kind === 'crocodile' && a.p.y < WATER)
      )
        put(a.p.x, a.p.z, a.yaw, a.radius * 1.3 * a.scale, a.length * 0.5 * a.scale);
    put(car.p.x, car.p.z, car.yaw, 1.45, 2.7);
    if (!game.driving && hunter.root.visible) {
      put(man.p.x, man.p.z, man.yaw, 0.54, 0.67);
      // Use each boot's interpolated position so its shadow follows the
      // planted foot on slopes and shrinks as the heel lifts.
      for (const id of [11, 14]) {
        hunter.bones[id].getWorldPosition(foot);
        const weight = 1 - THREE.MathUtils.smoothstep(foot.y - ground(foot.x, foot.z), 0.15, 0.34);
        if (weight > 0.02)
          put(
            foot.x + 0.06 * Math.sin(man.yaw),
            foot.z + 0.06 * Math.cos(man.yaw),
            man.yaw,
            0.166 * weight,
            0.28 * weight,
          );
      }
    }
    if (raid.truck.root.visible) put(raid.car.p.x, raid.car.p.z, raid.car.yaw, 1.4, 2.8);
    for (const g of raid.gang) if (g.on && !g.aboard) put(g.p.x, g.p.z, 0, 0.5, 0.5);
    blobs.count = n;
    blobs.instanceMatrix.needsUpdate = true;
  }
  const dustTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d'),
      k = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    k.addColorStop(0, '#fff');
    k.addColorStop(0.4, '#fff8');
    k.addColorStop(1, '#fff0');
    g.fillStyle = k;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const dust = Array.from({ length: 26 }, () => {
    const m = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: dustTex,
        color: '#c99f6b',
        transparent: true,
        depthWrite: false,
        opacity: 0,
      }),
    );
    m.visible = false;
    m.userData = { t: 0, v: new THREE.Vector3() };
    scene.add(m);
    return m;
  });
  let dustT = 0;
  function kick(x, z, size, power) {
    const m = dust.find((d) => d.userData.t <= 0);
    if (!m) return;
    m.visible = true;
    m.userData.t = 1;
    m.userData.size = size;
    m.userData.power = power;
    m.position.set(x, ground(x, z) + 0.2, z);
    m.userData.v.set(Math.random() - 0.5, 0.5 + Math.random() * 0.5, Math.random() - 0.5);
  }
  function moveDust(dt) {
    if ((dustT -= dt) < 0) {
      dustT = 0.06;
      for (const a of animals.all)
        if (a.speed > 7 && !a.dead && Math.random() < 0.18 && a.p.distanceToSquared(camera.position) < 2500)
          kick(a.p.x, a.p.z, 0.7, 0.25);
    }
    for (const m of dust)
      if (m.userData.t > 0) {
        const u = m.userData;
        u.t -= dt * 1.1;
        m.position.addScaledVector(u.v, dt);
        m.scale.setScalar(u.size * (2.2 - u.t * 1.5));
        m.material.opacity = Math.max(0, u.t * u.power);
        if (u.t <= 0) m.visible = false;
      }
  }

  return {
    moveDust,
    contact,
    footfall(id) {
      if (wetness.value > 0.36) return;
      hunter.bones[id].getWorldPosition(foot);
      kick(foot.x, foot.z, 0.28, 0.17 * (1 - wetness.value));
    },
    reset() {
      for (const d of dust) {
        d.visible = false;
        d.userData.t = 0;
      }
    },
  };
}
