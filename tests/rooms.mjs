import test from 'node:test';
import assert from 'node:assert/strict';
import { memoryStore } from '../tools/duo.mjs';
import { rooms } from '../server/rooms.js';
test('rooms enforce two distinct seats, reject forged frames, relay both directions and expire', async () => {
  const db = memoryStore();
  let t = Date.now();
  async function call(op, data = {}, status = 200) {
    const req = new Request('https://example.org/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op, ...data }),
    });
    const r = await rooms(req, db, t);
    assert.equal(r.status, status);
    return r.json();
  }
  const a = await call('open');
  const id = a.id;
  const frame = { player: Array(14).fill(0), serial: 1, hits: [], herd: [Array(8).fill(3)], time: [7, 0] };
  await call('sync', { ...a, frame });
  const b = await call('join', { id });
  assert.deepEqual(frame, b.other);
  delete b.other;
  await call('join', { id }, 409);
  const guest = { player: Array(14).fill(1), serial: 2, hits: [[1, 5, 100]] };
  await call('sync', { ...b, frame: guest });
  assert.deepEqual((await call('sync', { ...a, frame })).other, guest);
  await call('sync', { ...b, host: true, frame }, 410);
  await call('sync', { ...b, frame: { ...guest, player: [0] } }, 400);
  await call('leave', b);
  const c = await call('join', { id });
  await call('sync', { ...b, frame: guest }, 410);
  t += 121000;
  await call('sync', { ...c, frame: guest }, 410);
  await call('join', { id }, 409);
});
