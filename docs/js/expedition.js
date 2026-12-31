import { LANDMARKS, BOUND } from './terrain.js';
import { SPECIES } from './species.js';

const KEY = 'mara.expedition.v1';
const finite = (n, max) => Number.isFinite(n) && Math.abs(n) <= max;
const count = (n) => Number.isSafeInteger(n) && n >= 0;
const pose = (o) => [o.p.x, o.p.z, o.yaw];
const validPose = (p) =>
  Array.isArray(p) &&
  p.length === 3 &&
  p.every(Number.isFinite) &&
  Math.hypot(p[0], p[1]) <= BOUND + 6 &&
  finite(p[2], 1e7);
const species = (k) => Object.hasOwn(SPECIES, k);
export function loadExpedition() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (
      s?.v !== 1 ||
      !validPose(s.car) ||
      !validPose(s.man) ||
      !count(s.score) ||
      !count(s.kills) ||
      !finite(s.hp, 100) ||
      s.hp <= 0 ||
      !finite(s.hour, 24) ||
      !finite(s.distance, 1e9) ||
      !finite(s.record, 300) ||
      !s.places.every((n) => LANDMARKS.some((p) => p.name === n)) ||
      !s.photos.every(species) ||
      !s.bag.every(([k, n]) => species(k) && count(n)) ||
      !s.down.every(([i, t]) => count(i) && finite(t, 1e8) && t > 0) ||
      !count(s.raidCount) ||
      !count(s.ammo) ||
      s.ammo > 5 ||
      (s.magnumAmmo !== undefined && (!count(s.magnumAmmo) || s.magnumAmmo > 5)) ||
      (s.pin && !validPose([s.pin.x, s.pin.z, 0]))
    )
      return null;
    return s;
  } catch {
    return null;
  }
}

export function checkpoint(state) {
  try {
    if (state) localStorage.setItem(KEY, JSON.stringify(state));
    else localStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}

export function poseSave(man, car, game, raid, gun, animals) {
  return {
    v: 1,
    man: pose(game.driving ? car : man),
    car: pose(car),
    driving: game.driving,
    explorer: game.explorer,
    hp: man.hp,
    raidCount: Math.max(0, raid.count - Number(raid.active)),
    ammo: gun.mags.rifle,
    magnumAmmo: gun.mags.magnum,
    down: animals.all.flatMap((a, i) => (a.dead ? [[i, a.dead]] : [])),
  };
}

export function createLog(saved) {
  const photos = new Set(saved?.photos);
  const places = new Set(saved?.places || [LANDMARKS[0].name]);
  let distance = saved?.distance ?? 0,
    record = saved?.record ?? 0;
  return {
    places,
    photos,
    get record() {
      return record;
    },
    get distance() {
      return distance;
    },
    shot(d) {
      record = Math.max(record, Math.round(d));
    },
    travel(p, metres) {
      distance += metres;
      for (const l of LANDMARKS)
        if (!places.has(l.name) && Math.hypot(p.x - l.x, p.z - l.z) < 20) {
          places.add(l.name);
          return l.name;
        }
    },
    objective(explorer, kills) {
      if (distance < 150 && places.size < 2)
        return 'Drive the trail  ·  ' + Math.floor(distance) + ' / 150 m';
      if (!photos.size) return 'Photograph wildlife with binoculars';
      if (places.size < 3) return 'Find landmarks  ·  ' + places.size + ' / 3';
      if (!explorer && kills < 5) return 'Complete the hunt  ·  ' + kills + ' / 5';
      if (photos.size < 5) return 'Photograph species  ·  ' + photos.size + ' / 5';
      if (places.size < LANDMARKS.length)
        return 'Explore the reserve  ·  ' + places.size + ' / ' + LANDMARKS.length;
      if (photos.size < Object.keys(SPECIES).length)
        return 'Complete the album  ·  ' + photos.size + ' / ' + Object.keys(SPECIES).length;
      return 'Master naturalist  ·  Reserve complete';
    },
    save() {
      return { photos: [...photos], places: [...places], distance, record };
    },
  };
}
