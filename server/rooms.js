// Two seats. The invitation is a random room ID. Seat tokens never travel in links.
// A single atomic update per exchange both refreshes the lease and reads the peer.
const ID = /^[a-f0-9]{32}$/;
const token = () => crypto.randomUUID().replaceAll('-', '');
const reply = (data, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (message, status) => reply({ error: message }, status);
const MAX = 28000;
export async function rooms(request, db, now = Date.now()) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return fail('Invalid origin', 403);
  if (request.method !== 'POST' || !request.headers.get('Content-Type')?.startsWith('application/json'))
    return fail('JSON required', 400);
  if (+request.headers.get('Content-Length') > MAX) return fail('Frame too large', 413);
  const raw = await request.text();
  if (raw.length > MAX) return fail('Frame too large', 413);
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return fail('Invalid frame', 400);
  }
  if (!data || typeof data !== 'object') return fail('Invalid frame', 400);
  const { op, id, key, frame } = data;
  const cutoff = now - 120000;
  if (op === 'open') {
    const id = token(),
      key = token();
    await db.prepare('DELETE FROM rooms WHERE hostSeen < ?').bind(cutoff).run();
    await db.prepare('INSERT INTO rooms(id,host,hostSeen) VALUES (?,?,?)').bind(id, key, now).run();
    return reply({ id, key, host: true });
  }
  if (!ID.test(id) || typeof id !== 'string') return fail('Invalid invite', 400);
  if (op === 'join') {
    const seat = token();
    const accepted = await db
      .prepare(
        'UPDATE rooms SET guest=?,guestSeen=?,guestState=NULL WHERE id=? AND hostSeen>=? AND (guest IS NULL OR guestSeen < ?) RETURNING hostState',
      )
      .bind(seat, now, id, cutoff, now - 30000)
      .first();
    if (!accepted) return fail('Room full or expired. Ask for a fresh invitation.', 409);
    return reply({ id, key: seat, host: false, other: JSON.parse(accepted.hostState) });
  }
  if (!ID.test(key) || typeof key !== 'string') return fail('Unknown seat', 403);
  const isHost = data.host === true;
  if (op === 'leave') {
    const sql = isHost
      ? 'DELETE FROM rooms WHERE id=? AND host=?'
      : 'UPDATE rooms SET guest=NULL, guestSeen=0, guestState=NULL WHERE id=? AND guest=?';
    await db.prepare(sql).bind(id, key).run();
    return reply({ left: true });
  }
  if (op !== 'sync' || !validFrame(frame, isHost)) return fail('Invalid frame', 400);
  const me = isHost ? 'host' : 'guest',
    other = isHost ? 'guest' : 'host';
  const result = await db
    .prepare(
      `UPDATE rooms SET ${me}State=?,${me}Seen=? WHERE id=? AND ${me}=? AND hostSeen>=? RETURNING ${other}State AS state,${other}Seen AS seen`,
    )
    .bind(JSON.stringify(frame), now, id, key, cutoff)
    .first();
  if (!result) return fail('Room closed or expired', 410);
  return reply({ other: now - result.seen < 12000 ? JSON.parse(result.state) : null });
}
const vector = (v, n) =>
  Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x) && Math.abs(x) < 1e7);
export function validFrame(f, host) {
  if (!f || !vector(f.player, 14) || !Number.isSafeInteger(f.serial) || f.serial < 0) return false;
  if (
    !Array.isArray(f.hits) ||
    f.hits.length > 12 ||
    !f.hits.every(
      (v) => vector(v, 3) && v.every(Number.isInteger) && v[0] > 0 && v[1] >= 0 && v[2] > 0 && v[2] <= 320,
    )
  )
    return false;
  if (!host) return true;
  return (
    vector(f.time, 2) &&
    Array.isArray(f.herd) &&
    f.herd.length <= 300 &&
    f.herd.every((a) => vector(a, 8) || (vector(a, 11) && a[8] > 0 && a[8] <= 2))
  );
}
// The static host sometimes answers byte ranges with the complete MP4.
// WebKit requires 206 even for its initial two-byte capability check. Keep
// the common full-body request streaming and slice only when necessary.
export async function film(request, assets) {
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  const url = new URL('/film/reserve.mp4', request.url);
  const range = request.headers.get('Range');
  const source = await assets.fetch(new Request(url, { headers: range ? { Range: range } : {} }));
  if (source.status !== 200) return source;
  const size = Number(source.headers.get('Content-Length'));
  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Content-Type': 'video/mp4',
    'Cache-Control': 'private, no-store',
  });
  if (size) headers.set('Content-Length', String(size));
  if (request.method === 'HEAD') {
    await source.body?.cancel();
    return new Response(null, { headers });
  }
  if (!range) return new Response(source.body, { headers });
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
  if (size && range === 'bytes=0-') {
    headers.set('Content-Range', 'bytes 0-' + (size - 1) + '/' + size);
    return new Response(source.body, { status: 206, headers });
  }
  const file = await source.blob();
  const total = file.size;
  const start = match?.[1] ? Number(match[1]) : Math.max(0, total - Number(match?.[2]));
  const end = match?.[1] && match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
  if (!match || !Number.isSafeInteger(start) || start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + total } });
  }
  headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + total);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(file.slice(start, end + 1, 'video/mp4'), { status: 206, headers });
}
export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === '/api/film.mp4' && env.ASSETS) return film(request, env.ASSETS);
    if (new URL(request.url).pathname === '/api/rooms') return rooms(request, env.DB);
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
  },
};
