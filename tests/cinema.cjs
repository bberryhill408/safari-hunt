// Isolate the title screen so startup playback is tested independently of WebGL.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const url = process.env.GAME_URL || 'http://127.0.0.1:8090/';
async function run(engine) {
  const mobile = engine === webkit;
  const name = engine.name();
  const browser = await engine.launch({
    executablePath: mobile ? process.env.WEBKIT_PATH : process.env.CHROMIUM_PATH,
  });
  try {
    const page = await browser.newPage({
      viewport: mobile ? { width: 844, height: 390 } : { width: 1280, height: 720 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/js/main.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      const click = (id) => (mobile ? page.tap(id) : page.click(id));
      await page.waitForFunction(() => wildlife.currentTime > 0.12);
      assert.ok(
        await page.evaluate(
          () =>
            wildlife.loop && wildlife.muted && wildlife.playsInline && Math.abs(wildlife.duration - 60) < 0.1,
        ),
      );
      assert.ok(await page.isDisabled('#go'));
      await click('#filmToggle');
      await page.waitForFunction(() => wildlife.paused);
      await click('#watchFilm');
      assert.ok(await page.isHidden('#go'));
      await page.waitForFunction(() => !wildlife.paused && !wildlife.muted && !wildlife.seeking);
      assert.ok(await page.evaluate(() => wildlife.currentTime < 3), 'expanded film starts at the opening');
      await click('#filmSound');
      assert.ok(await page.evaluate(() => wildlife.muted && !wildlife.paused));
      await click('#filmSound');
      assert.ok(await page.evaluate(() => !wildlife.muted));
      await page.evaluate(() => {
        wildlife.currentTime = 59.5;
      });
      await page.waitForFunction(() => !wildlife.seeking && wildlife.currentTime < 2);
      if (mobile) {
        await page.setViewportSize({ width: 390, height: 844 });
        assert.equal(
          await page.locator('#wildlife').evaluate((v) => getComputedStyle(v).objectFit),
          'contain',
        );
      }
      assert.ok(await page.evaluate(() => !wildlife.muted), 'audio should survive looping');
      await click('#watchFilm');
      assert.ok(await page.isVisible('#go'));
      await click('#filmSound');
      await click('#watchFilm');
      assert.ok(await page.evaluate(() => wildlife.muted), 'expanding respects manual mute');
      await click('#watchFilm');
      await click('#filmSound');
      assert.ok(await page.evaluate(() => !wildlife.muted));
      await page.evaluate(() => {
        document.body.className = 'play';
      });
      await page.waitForFunction(() => wildlife.paused);
      await page.evaluate(() => {
        document.body.className = 'menu';
      });
      await page.waitForFunction(() => !wildlife.paused);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.reload({ waitUntil: 'domcontentloaded' });
      assert.equal(await page.evaluate(() => wildlife.getAttribute('src')), null);
      await click('#filmSound');
      await page.waitForFunction(() => wildlife.currentTime > 0 && !wildlife.muted);
      assert.deepEqual(errors, []);
      // A blocked media file must leave a readable static title screen.
      await page.route('**/film/reserve.mp4', (route) => route.abort());
      await page.route('**/api/film.mp4', (route) => route.abort());
      await page.reload({ waitUntil: 'domcontentloaded' });
      await click('#filmToggle');
      await page.waitForSelector('#watchFilm', { state: 'hidden' });
      assert.ok(await page.isHidden('#filmSound'));
      assert.ok(await page.isVisible('#go'));
      console.log(name, 'film passed');
    } catch (e) {
      console.error(
        name,
        await page.evaluate(() => [
          wildlife.currentTime,
          wildlife.paused,
          wildlife.readyState,
          wildlife.error?.message,
          wildlife.currentSrc,
        ]),
        errors,
      );
      throw e;
    }
  } finally {
    await browser.close();
  }
}
(async () => {
  for (const engine of [chromium, webkit]) await run(engine);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
