import { strict as assert } from 'node:assert';
import test from 'node:test';
import worker from '../server/rooms.js';

test('hosted film serves Safari probes, seeks, suffixes and invalid ranges from a static 200 response', async () => {
  const env = {
    ASSETS: {
      fetch(req) {
        assert.equal(new URL(req.url).pathname, '/film/reserve.mp4');
        return new Response('0123456789', { headers: { 'content-length': '10' } });
      },
    },
  };
  const get = (range, method = 'GET') =>
    worker.fetch(
      new Request('https://test.invalid/api/film.mp4', { method, headers: range ? { Range: range } : {} }),
      env,
    );
  for (const [range, content, span] of [
    ['bytes=0-', '0123456789', '0-9'],
    ['bytes=0-1', '01', '0-1'],
    ['bytes=4-', '456789', '4-9'],
    ['bytes=-3', '789', '7-9'],
    ['bytes=8-15', '89', '8-9'],
  ]) {
    const r = await get(range);
    assert.equal(r.status, 206);
    assert.equal(r.headers.get('content-range'), 'bytes ' + span + '/10');
    assert.equal(r.headers.get('content-type'), 'video/mp4');
    assert.equal(await r.text(), content);
  }
  for (const invalid of ['bytes=11-', 'bytes=2-1', 'bytes=-', 'bytes=4-5,8-9'])
    assert.equal((await get(invalid)).status, 416);
  assert.equal((await get(null, 'HEAD')).headers.get('content-length'), '10');
  assert.equal(await (await get()).text(), '0123456789');
  assert.equal((await get(null, 'POST')).status, 405);
});
