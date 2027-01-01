const $ = (id) => document.getElementById(id);
const storageKey = 'safari-controls-v2';
const config = [
  ['Graphics'],
  ['quality', 'Graphics quality', 'auto', ['auto', 'low', 'medium', 'high', 'ultra']],
  ['weather', 'Weather', 'auto', ['auto', 'clear', 'cloud', 'rain', 'fog']],
  ['fov', 'Field of view', 60, 50, 85, 1],
  ['distance', 'Camera distance', 1, 0.7, 1.4, 0.05],
  ['motion', 'Camera effects', matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1, 0, 1, 0.05],
  ['stats', 'Show performance', false],
  ['Controls'],
  ['sensitivity', 'Look speed', 1, 0.25, 2.5, 0.05],
  ['aimSpeed', 'Aiming speed', 1, 0.25, 2.5, 0.05],
  ['steering', 'Steering response', 1, 0.5, 2, 0.05],
  ['invert', 'Invert vertical look', false],
  ['toggleAim', 'Right-click toggles aim', false],
  ['freeCursor', 'Free cursor aim (middle drag to look)', false],
  ['assist', 'Touch aim assist', true],
  ['leftHanded', 'Left-handed touch layout', false],
  ['size', 'Touch button size', 1, 0.9, 1.2, 0.05],
  ['opacity', 'Touch opacity', 0.9, 0.4, 1, 0.05],
  ['Audio'],
  ['volume', 'Game volume', 0.8, 0, 1, 0.05],
  ['effects', 'Effects', 1, 0, 1, 0.05],
  ['ambience', 'Ambience', 0.7, 0, 1, 0.05],
];
const defaults = {
  moveUp: ['Forward / Gas', 'KeyW'],
  moveDown: ['Back / Brake', 'KeyS'],
  moveLeft: ['Left', 'KeyA'],
  moveRight: ['Right', 'KeyD'],
  sprint: ['Sprint', 'ShiftLeft'],
  crouch: ['Crouch', 'KeyC'],
  drive: ['Enter / Exit truck', 'KeyE'],
  handbrake: ['Toggle aim / Handbrake', 'Space'],
  camera: ['Change vehicle camera', 'KeyV'],
  recenter: ['Center view', 'KeyX'],
  recover: ['Recover truck', 'KeyT'],
  shoulder: ['Switch shoulder', 'KeyQ'],
  reload: ['Reload', 'KeyR'],
  binoculars: ['Binoculars', 'KeyB'],
  swap: ['Switch raid weapon', 'KeyF'],
  rifle: ['Rifle', 'Digit1'],
  ar15: ['AR-15 in raids', 'Digit2'],
  map: ['Map', 'KeyM'],
  pause: ['Field journal', 'KeyJ'],
};
const label = (code) => code.replace(/^(Key|Digit)/, '').replace(/(Left|Right)$/, ' $1');
const validKey =
  /^(Key[A-Z]|Digit\d|Shift(Left|Right)|Space|Minus|Equal|Comma|Period|Semicolon|Quote|Slash|Bracket(Left|Right))$/;
function valid(value, initial, min, max) {
  if (typeof initial === 'number') return Number.isFinite(value) && min <= value && value <= max;
  if (typeof initial === 'string') return min.includes(value);
  return typeof value === 'boolean';
}
function append(parent, type, text) {
  const node = document.createElement(type);
  if (text) node.textContent = text;
  parent.appendChild(node);
  return node;
}

export function preferences(actions) {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(storageKey));
  } catch {}
  const settings = {},
    bindings = {},
    remap = {};
  const prefs = $('prefs'),
    dialog = $('preferences'),
    guide = $('guideContent');
  let selected = null,
    previousVolume = 0.8;
  function save(key) {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ settings, bindings }));
    } catch {}
    apply();
    if (['quality', 'weather', 'stats', 'volume', 'effects', 'ambience'].includes(key))
      actions.configure(settings);
  }
  function apply() {
    document.documentElement.toggleAttribute('data-left', settings.leftHanded);
    document.documentElement.style.setProperty('--opacity', settings.opacity);
    const icon = settings.volume ? 'volume' : 'muted';
    document.querySelectorAll('.mute').forEach((button) => {
      button.querySelector('use').setAttribute('href', '#i-' + icon);
      button.setAttribute('aria-label', settings.volume ? 'Mute' : 'Unmute');
    });
    fitControls();
  }
  function fitControls() {
    const landscape = innerWidth >= innerHeight;
    const factor = landscape ? Math.min(innerHeight / 357, innerWidth / 620) : innerWidth / 380;
    const limit = landscape ? 1.2 : 1.05;
    document.documentElement.style.setProperty(
      '--scale',
      Math.max(0.84, Math.min(settings.size, limit, factor)),
    );
  }
  addEventListener('resize', fitControls);

  for (const [key, name, initial, min, max, step] of config) {
    if (!name) {
      append(prefs, 'h3', key);
      continue;
    }
    const row = append(prefs, 'label', name);
    const value = saved?.settings?.[key];
    settings[key] = valid(value, initial, min, max) ? value : initial;
    if (typeof initial === 'boolean') {
      const box = append(row, 'input');
      box.type = 'checkbox';
      box.checked = settings[key];
      box.onchange = () => {
        settings[key] = box.checked;
        save(key);
      };
    } else if (Array.isArray(min)) {
      const menu = append(row, 'select');
      for (const opt of min) append(menu, 'option', opt).value = opt;
      menu.value = settings[key];
      menu.onchange = () => {
        settings[key] = menu.value;
        save(key);
      };
    } else {
      const out = append(row, 'output');
      const slider = append(row, 'input');
      Object.assign(slider, { type: 'range', min, max, step, value: settings[key], id: 'pref-' + key });
      row.htmlFor = slider.id;
      const refresh = () => {
        out.value = key === 'fov' ? slider.value + '°' : Math.round(slider.value * 100) + '%';
      };
      refresh();
      slider.oninput = () => {
        settings[key] = slider.valueAsNumber;
        refresh();
        save(key);
      };
    }
  }

  function showBindings() {
    $('bindings').replaceChildren();
    for (const [action, [name]] of Object.entries(defaults)) {
      const code = label(bindings[action]);
      remap[action].textContent = selected === action ? 'Press key' : code;
      remap[action].classList.toggle('on', action === selected);
      append(append($('bindings'), 'div', name), 'b', code);
    }
    for (const action of ['drive', 'swap']) $(action).dataset.key = label(bindings[action]);
  }
  const keyboard = append(prefs, 'details');
  append(keyboard, 'summary', 'Keyboard bindings');
  append(
    keyboard,
    'p',
    'Choose a control and press a letter, number, Shift, Space or punctuation key. Duplicate keys swap. Esc cancels.',
  );
  const used = new Set();
  const custom = Object.keys(defaults).every((key) => {
    const code = saved?.bindings?.[key];
    if (typeof code !== 'string' || !validKey.test(code) || used.has(code)) return false;
    used.add(code);
    return true;
  });
  for (const [key, [name, code]] of Object.entries(defaults)) {
    bindings[key] = custom ? saved.bindings[key] : code;
    const row = append(keyboard, 'div', name);
    row.className = 'line';
    remap[key] = append(row, 'button');
    remap[key].onclick = () => {
      selected = selected === key ? null : key;
      showBindings();
    };
  }
  append(keyboard, 'button', 'Default keys').onclick = () => {
    selected = null;
    for (const [key, [, code]] of Object.entries(defaults)) bindings[key] = code;
    showBindings();
    save();
  };
  dialog.addEventListener('keydown', (e) => {
    if (!selected || e.metaKey || e.altKey || e.ctrlKey) return;
    if (e.code === 'Escape') e.preventDefault();
    else if (validKey.test(e.code)) {
      e.preventDefault();
      const duplicate = Object.keys(bindings).find((key) => bindings[key] === e.code);
      if (duplicate) bindings[duplicate] = bindings[selected];
      bindings[selected] = e.code;
      save();
    } else return;
    selected = null;
    showBindings();
  });
  function open(isGuide) {
    selected = null;
    showBindings();
    prefs.hidden = isGuide;
    guide.hidden = !isGuide;
    $('prefTitle').textContent = isGuide ? 'Field guide' : 'Settings';
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  $('done').onclick = () => dialog.close();
  document.querySelectorAll('.openSettings').forEach((b) => (b.onclick = () => open(false)));
  document.querySelectorAll('.guide').forEach((b) => (b.onclick = () => open(true)));
  document.querySelectorAll('.mute').forEach(
    (b) =>
      (b.onclick = () => {
        const slider = $('pref-volume');
        if (settings.volume) {
          previousVolume = settings.volume;
          slider.value = 0;
        } else slider.value = previousVolume;
        slider.oninput();
      }),
  );

  const clock = append(prefs, 'details');
  clock.id = 'timeOfDay';
  append(clock, 'summary', 'Set time of day');
  const presets = append(clock, 'div');
  presets.className = 'tools';
  for (const [name, hour] of [
    ['Dawn', 6.5],
    ['Noon', 12],
    ['Dusk', 17.5],
    ['Night', 22],
  ]) {
    append(presets, 'button', name).onclick = () => {
      actions.hour(hour);
      for (const button of presets.children) button.classList.toggle('on', button.textContent === name);
    };
  }
  showBindings();
  apply();
  return { settings, bindings };
}
