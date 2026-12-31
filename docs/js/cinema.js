// This tiny player starts before the engine imports Three.js and loads the reserve.
// A failed or blocked movie must never delay entry into the game.
(() => {
  const byId = (id) => document.getElementById(id);
  const film = byId('wildlife'),
    menu = byId('menu'),
    toggle = byId('filmToggle'),
    speaker = byId('filmSound'),
    watch = byId('watchFilm');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const saveData = navigator.connection?.saveData;
  const atMenu = () => document.body.classList.contains('menu');
  let wanted = !reduced.matches && !saveData,
    // Inline autoplay starts silent. Only an explicit play or sound gesture
    // opts in, and a subsequent mute takes priority over expanding the film.
    sound = null,
    watching = false,
    timer,
    failed = false;
  const icon = toggle.querySelector('use');
  function reflect() {
    const action = film.muted ? 'Unmute' : 'Mute';
    speaker.querySelector('use').setAttribute('href', film.muted ? '#i-muted' : '#i-volume');
    speaker.querySelector('span').textContent = action;
    speaker.setAttribute('aria-label', action + ' film');
    icon.setAttribute('href', film.paused ? '#i-play' : '#i-pause');
    toggle.setAttribute('aria-label', film.paused ? 'Play film' : 'Pause film');
  }

  // In portrait, aim the crop at each animal instead of cutting off the subject.
  // [first frame at 24 fps, horizontal focus as a percentage of the frame].
  const shots = [
    [0, 64], // lion
    [101, 54], // lake
    [167, 68], // giraffe
    [243, 37], // ostrich
    [299, 55], // warthog
    [358, 60], // baboon
    [419, 65], // kudu
    [483, 46], // impala
    [534, 48], // cheetah
    [606, 53], // zebra
    [668, 56], // rhino
    [745, 54], // buffalo
    [805, 44], // wildebeest
    [864, 56], // hippo
    [932, 46], // crocodile
    [986, 60], // leopard
    [1072, 58], // hyena
    [1142, 55], // kruger
    [1216, 56], // elephant
    [1296, 60], // samburu
    [1380, 61], // closing
  ];
  let active = -1;
  function compose(seconds) {
    let i = 0;
    while (i + 1 < shots.length && shots[i + 1][0] <= seconds * 24 + 0.1) i++;
    if (i === active) return;
    active = i;
    film.style.setProperty('--focus', shots[i][1] + '%');
  }
  if (film.requestVideoFrameCallback) {
    const present = (_, frame) => {
      compose(frame.mediaTime);
      film.requestVideoFrameCallback(present);
    };
    film.requestVideoFrameCallback(present);
  } else film.addEventListener('timeupdate', () => compose(film.currentTime));

  function sync() {
    if (!atMenu() || document.hidden || !wanted || failed) {
      film.pause();
      return;
    }
    if (!film.hasAttribute('src')) {
      // The hosted worker implements Safari's range requests. Standalone
      // static builds continue to use the adjacent MP4 directly.
      const hosted = location.hostname.endsWith('.chatgpt.site');
      film.src = new URL(hosted ? '/api/film.mp4' : 'film/reserve.mp4', document.baseURI).href;
    }
    film.muted = sound !== true;
    reflect();
    film.play()?.catch((error) => {
      // Safari can require a fresh gesture when an audible page returns.
      if (error.name === 'NotAllowedError' && sound && wanted && atMenu() && !document.hidden) {
        sound = null;
        sync();
      } else reflect();
    });
  }
  speaker.onclick = () => {
    sound = film.muted;
    if (sound) wanted = true;
    film.muted = !sound;
    reflect();
    sync();
    reveal();
  };
  toggle.onclick = () => {
    wanted = film.paused;
    if (wanted) sound ??= true;
    sync();
    reveal();
  };
  function reveal() {
    clearTimeout(timer);
    menu.classList.add('awake');
    if (watching) timer = setTimeout(() => menu.classList.remove('awake'), 2300);
  }
  function expand(on) {
    watching = on;
    menu.classList.toggle('watching', on);
    watch.querySelector('span').textContent = on ? 'Back to menu' : 'View film';
    watch.setAttribute('aria-label', on ? 'Back to menu' : 'View film');
    watch.querySelector('use').setAttribute('href', on ? '#i-close' : '#i-expand');
    if (on) {
      wanted = true;
      sound ??= true;
      if (film.readyState >= 1) film.currentTime = 0;
      sync();
      reveal();
    } else clearTimeout(timer);
  }
  watch.onclick = () => expand(!watching);
  menu.addEventListener('pointermove', () => {
    if (watching) reveal();
  });
  menu.addEventListener('click', (e) => {
    if (watching && e.target === menu) expand(false);
  });
  document.addEventListener('keydown', (e) => {
    if (!watching) return;
    if (e.key === 'Escape') expand(false);
    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      toggle.click();
    }
    reveal();
  });
  film.onvolumechange = film.onplay = film.onpause = reflect;
  film.onerror = () => {
    if (film.src.endsWith('/api/film.mp4')) {
      film.src = new URL('film/reserve.mp4', document.baseURI).href;
      sync();
      return;
    }
    failed = true;
    expand(false);
    film.hidden = watch.hidden = toggle.hidden = speaker.hidden = true;
  };
  reduced.addEventListener?.('change', () => {
    wanted = !reduced.matches && !saveData;
    sync();
  });
  document.addEventListener('visibilitychange', sync);
  addEventListener('pagehide', () => film.pause());
  addEventListener('pageshow', sync);
  let previous = atMenu();
  new MutationObserver(() => {
    if (previous === atMenu()) return;
    previous = atMenu();
    expand(false);
    sync();
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  reflect();
  sync();
})();
