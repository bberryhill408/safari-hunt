import { resetPull, steerScope } from './scope.js';
import { preferences } from './preferences.js';

const $ = (id) => document.getElementById(id);
const clamp = (x) => Math.max(-1, Math.min(1, x));
const dead = (x, d) => (Math.abs(x) > d ? (x - Math.sign(x) * d) / (1 - d) : 0);
const blank = { x: 0, y: 0, sprint: false, crouch: false, fire: false, tap: false, handbrake: false };
const aliases = {
  ArrowUp: 'moveUp',
  ArrowDown: 'moveDown',
  ArrowLeft: 'moveLeft',
  ArrowRight: 'moveRight',
  ControlLeft: 'crouch',
  ControlRight: 'crouch',
};

export function createControls(actions) {
  const { settings, bindings } = preferences(actions);
  const pad = $('pad'),
    stick = $('stick'),
    knob = $('knob'),
    root = document.documentElement;
  const input = {
    ...blank,
    cursor: null,
    press: null,
    mouseLook: false,
    touch: matchMedia('(pointer:coarse)').matches,
  };
  const contacts = new Map(),
    keys = new Set();
  const playing = () => actions.mode() === 'play' && !$('duoPanel').open;
  let lastForward = -Infinity,
    lastKey,
    doubleRun = false;
  // Mirror the default Shift binding unless the other Shift has a custom action.
  const alternateShift = () => {
    const other = bindings.sprint === 'ShiftLeft' ? 'ShiftRight' : 'ShiftLeft';
    return bindings.sprint.startsWith('Shift') && !Object.values(bindings).includes(other) ? other : null;
  };
  let joy = null,
    pinch = null,
    mouseDown = false,
    heldAim = false,
    selection = 0,
    wasLocked = false;
  let wheel = 0,
    wheelTime = 0,
    gestureScale = null;
  let edgeX = 0,
    edgeY = 0,
    previous = null,
    keySteer = 0;
  let wasDriving = false,
    previousButtons = 0,
    padFire = false;
  root.toggleAttribute('data-touch', input.touch);

  // Normalized device coordinates, independent of display density and the renderer's quality setting.
  function point(e) {
    const x = clamp((e.clientX / innerWidth) * 2 - 1);
    const y = clamp(1 - (e.clientY / innerHeight) * 2);
    input.cursor = { x, y, clientX: e.clientX, clientY: e.clientY };
    const hud = $('hud');
    hud.style.setProperty('--aim-x', e.clientX + 'px');
    hud.style.setProperty('--aim-y', e.clientY + 'px');
    root.setAttribute('data-mouse', '');
  }
  function clearMotion() {
    previous = null;
    edgeX = edgeY = 0;
  }
  function center() {
    // Entering or leaving the truck resets held keys. Keep the last
    // screen sample so the next unlocked mouse movement still counts.
    if (playing()) edgeX = edgeY = 0;
    else clearMotion();
    input.cursor = input.press = null;
    root.removeAttribute('data-mouse');
  }
  function touchMode(touch) {
    if (input.touch === touch) return;
    if (touch) {
      clearMotion();
      center();
      if (document.pointerLockElement === pad) document.exitPointerLock();
    }
    input.mouseLook = !touch && !settings.freeCursor;
    input.touch = touch;
    root.toggleAttribute('data-touch', touch);
  }
  function rest() {
    joy = null;
    stick.style.left = stick.style.top = knob.style.transform = '';
    stick.classList.remove('on');
  }
  function reset() {
    for (const p of contacts.values()) p.target.classList.remove('active');
    contacts.clear();
    pinch = null;
    root.removeAttribute('data-pinch');
    showTurn(0);
    keys.clear();
    lastForward = -Infinity;
    doubleRun = false;
    document.body.classList.remove('sprinting');
    wheel = keySteer = 0;
    gestureScale = null;
    input.mouseLook = !input.touch && !settings.freeCursor;
    rest();
    mouseDown = padFire = false;
    center();
    if (heldAim) {
      heldAim = false;
      actions.aim(false);
    }
    Object.assign(input, blank);
    $('crouch').classList.remove('on');
  }
  function pause() {
    reset();
    if (playing()) actions.pause();
  }
  // Request capture during the click that starts/resumes play. A multiplayer
  // join can finish outside user activation, so retry on the next pad click.
  function lock() {
    if (!playing() || input.touch || settings.freeCursor || document.pointerLockElement) return;
    try {
      pad.requestPointerLock?.()?.catch?.(() => {});
    } catch {
      // Embedded frames may block capture. The edge controls stay active.
    }
  }
  $('duoPanel').addEventListener('close', lock);
  const resume = actions.resume;
  const modes = [
    ['safariMode', 'Track wildlife and survive the hunt.'],
    ['explorerMode', 'Explore safely with a camera.'],
    ['trialMode', 'Race the clock through the hills.'],
  ];
  modes.forEach(([id, hint], index) => {
    $(id).onclick = () => {
      selection = index;
      modes.forEach(([button], i) => $(button).setAttribute('aria-pressed', i === selection));
      $('how').textContent = hint;
      $('launch').classList.add('fresh');
      if (!$('go').disabled)
        $('go').textContent = ['Start Safari', 'Start Explorer', 'Start Ridge Run'][selection];
    };
  });
  function launch(continuing) {
    actions.start(continuing, selection !== 0, selection === 2 && !continuing);
    // Returning to the menu should put the player's checkpoint first.
    selection = 0;
    $('launch').classList.remove('fresh');
    modes.forEach(([button], i) => $(button).setAttribute('aria-pressed', i === selection));
    $('how').textContent = modes[selection][1];
  }
  $('go').onclick = () => {
    if (selection !== 2 && !$('continue').hidden) $('replaceSave').showModal();
    else launch(false);
  };
  $('keepSave').onclick = () => $('replaceSave').close();
  $('newSave').onclick = () => {
    $('replaceSave').close();
    launch(false);
  };
  $('continue').onclick = () => launch(true);
  $('pause').onclick = $('log').onclick = pause;
  $('resume').onclick = resume;
  $('quit').onclick = actions.quit;
  $('retryRun').onclick = () => {
    resume();
    actions.retryRun();
  };
  $('recover').onclick = () => {
    resume();
    actions.recover();
  };
  $('openMap').onclick = () => {
    if (playing()) actions.map();
  };
  function toggleDrive() {
    const before = actions.driving();
    actions.toggleDrive();
    if (actions.driving() !== before) {
      reset();
      wasDriving = actions.driving();
      lock();
    }
  }
  const commands = {
    drive: toggleDrive,
    aim: () => {
      heldAim = false;
      actions.aim(!actions.isAiming());
    },
    crouch: () => {
      input.crouch = !input.crouch;
      $('crouch').classList.toggle('on', input.crouch);
    },
    reload: actions.reload,
    swap: () => actions.swap(),
    rifle: () => actions.swap('rifle'),
    ar15: () => actions.swap('ar15'),
    camera: actions.camera,
    recenter: actions.recenter,
    recover: actions.recover,
    binoculars: actions.binoculars,
    shoulder: actions.shoulder,
    zoomIn: () => actions.zoom(1),
    zoomOut: () => actions.zoom(-1),
    map: actions.map,
    pause,
  };
  function command(key) {
    if (!playing() || !key) return;
    if (['camera', 'recover'].includes(key) && !actions.driving()) return;
    if (
      [
        'aim',
        'crouch',
        'reload',
        'swap',
        'rifle',
        'ar15',
        'binoculars',
        'shoulder',
        'zoomIn',
        'zoomOut',
      ].includes(key) &&
      actions.driving()
    )
      return;
    commands[key]?.();
  }

  function look(dx, dy, scale = 1) {
    if (!playing() || !Number.isFinite(dx + dy)) return;
    if (!dx && !dy) return;
    const speed = (actions.isAiming() ? settings.aimSpeed : settings.sensitivity) * scale;
    actions.look(dx * speed, dy * (settings.invert ? -speed : speed));
  }

  // Mouse buttons use independent down/up events, since pointerdown only
  // fires for the first pressed button during simultaneous aim + fire.
  pad.addEventListener('mousedown', (e) => {
    if (!playing()) return;
    e.preventDefault();
    touchMode(false);
    input.mouseLook = !settings.freeCursor;
    lock();
    if (actions.driving()) return;
    if (settings.freeCursor) point(e);
    if (e.button === 2) {
      if (settings.toggleAim) command('aim');
      else if (!actions.isAiming()) {
        heldAim = true;
        actions.aim(true);
      }
    } else if (e.button === 0) {
      input.press = input.cursor;
      mouseDown = input.tap = true;
    }
  });
  addEventListener('mouseup', (e) => {
    if (e.button === 0) mouseDown = false;
    if (e.button === 2 && heldAim) {
      heldAim = false;
      actions.aim(false);
    }
  });
  // A full turn takes about 1,900 mouse counts at 100%. Consume relative
  // motion once, independent of the render rate and the physics timestep.
  const mouseGain = 0.75;
  // A click on Start or Resume gives the unlocked view its initial origin.
  document.addEventListener('click', (e) => {
    if (playing() && !captured() && !input.touch && e.detail) previous = { x: e.clientX, y: e.clientY };
  });
  const captured = () => document.pointerLockElement === pad;
  function edgeTurn(position, size, delta, active) {
    const width = Math.min(36, size * 0.04);
    const strength = Math.max(0, 1 - Math.min(position, size - position) / width);
    if (!strength) return 0;
    if (!delta) return active;
    const side = position < size / 2 ? -1 : 1;
    return delta * side > 0 ? side * strength : 0;
  }
  document.addEventListener('mousemove', (e) => {
    if (!playing() || contacts.size || (!captured() && e.target !== pad)) return;
    if (e.sourceCapabilities?.firesTouchEvents || (input.touch && !e.movementX && !e.movementY)) return;
    touchMode(false);
    input.mouseLook = !settings.freeCursor;
    if (captured()) return look(e.movementX, e.movementY, mouseGain);
    if (settings.freeCursor && !actions.driving()) {
      point(e);
      if (e.buttons & 4) look(e.movementX, e.movementY, mouseGain);
      return;
    }
    // Client deltas also work in WebKit views without movementX/Y.
    const prev = previous;
    previous = { x: e.clientX, y: e.clientY };
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    look(dx, dy, mouseGain);
    // With no lock, hold against a side to continue a turn. Stop as soon
    // as the player pulls back, even before leaving the edge band.
    edgeX = edgeTurn(e.clientX, innerWidth, dx, edgeX);
    edgeY = edgeTurn(e.clientY, innerHeight, dy, edgeY);
  });
  pad.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse' || captured()) return;
    clearMotion();
    mouseDown = false;
  });
  addEventListener('resize', () => {
    clearMotion();
    if (input.cursor) point(input.cursor);
  });
  document.addEventListener('pointerlockchange', () => {
    clearMotion();
    const locked = captured();
    if (locked && (!playing() || input.touch || settings.freeCursor)) {
      document.exitPointerLock();
      return;
    }
    const lost = !locked && wasLocked;
    wasLocked = locked;
    if (lost && playing() && !input.touch) pause();
  });

  function magnifyBy(ratio) {
    if (actions.driving() || !(ratio > 0) || ratio === 1) return;
    edgeX = edgeY = 0;
    if (!actions.isAiming()) {
      if (ratio < 1) return;
      command('aim');
    }
    actions.magnify(actions.scopePower() * ratio);
  }
  // Safari supplies a cumulative scale. Applying consecutive ratios lets a
  // pinch reverse immediately after reaching either end of the scope.
  for (const event of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(
      event,
      (e) => {
        if (!playing()) return;
        e.preventDefault();
        if (input.touch || contacts.size) return;
        if (event === 'gesturestart') gestureScale = 1;
        if (event === 'gesturechange' && gestureScale && e.scale > 0) {
          magnifyBy(e.scale / gestureScale);
          gestureScale = e.scale;
        }
        if (event === 'gestureend') gestureScale = null;
      },
      { passive: false },
    );
  }
  document.addEventListener(
    'wheel',
    (e) => {
      if (!playing()) return;
      // A browser can report both a pinch and a Ctrl-wheel for one gesture.
      // Consume the duplicate too, or the page can scale around the scope.
      e.preventDefault();
      if (input.touch || contacts.size || gestureScale !== null) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
      // Chromium and Firefox encode trackpad pinch as a Ctrl-wheel stream.
      if (e.ctrlKey) {
        wheel = 0;
        magnifyBy(Math.exp((-e.deltaY * unit) / 100));
        return;
      }
      if (!actions.isAiming() || !e.deltaY) return;
      if (e.timeStamp - wheelTime > 160 || wheel * e.deltaY < 0) wheel = 0;
      wheelTime = e.timeStamp;
      wheel += e.deltaMode ? Math.sign(e.deltaY) * 60 : e.deltaY;
      if (Math.abs(wheel) < 36) return;
      command(wheel < 0 ? 'zoomIn' : 'zoomOut');
      wheel = 0;
    },
    { passive: false },
  );
  addEventListener('contextmenu', (e) => {
    if (playing()) e.preventDefault();
  });
  addEventListener('keydown', (e) => {
    if ($('preferences').open || $('duoPanel').open || e.metaKey || e.altKey) return;
    if (e.repeat) {
      if (
        playing() &&
        (aliases[e.code] || Object.values(bindings).includes(e.code) || e.code === alternateShift())
      )
        e.preventDefault();
      return;
    }
    if (e.code === bindings.map && document.body.classList.contains('atlas')) {
      e.preventDefault();
      resume();
      return;
    }
    if (e.code === 'Escape') {
      if (playing()) pause();
      else if (actions.mode() === 'pause' || document.body.classList.contains('atlas')) resume();
      return;
    }
    if (!playing()) return;
    const key =
      aliases[e.code] ||
      Object.keys(bindings).find((k) => bindings[k] === e.code) ||
      (e.code === alternateShift() ? 'sprint' : null);
    if (!key) return;
    e.preventDefault();
    if (key === 'moveUp' && !actions.driving() && !keys.has(bindings.moveUp) && !keys.has('ArrowUp')) {
      doubleRun = lastKey === e.code && e.timeStamp - lastForward < 290;
      lastKey = e.code;
      lastForward = doubleRun ? -Infinity : e.timeStamp;
    }
    keys.add(e.code);
    if (!input.touch && !settings.freeCursor) input.mouseLook = true;
    command(key === 'handbrake' && !actions.driving() ? 'aim' : key);
  });
  addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (!keys.has(bindings.moveUp) && !keys.has('ArrowUp')) doubleRun = false;
  });

  function moveStick(x, y) {
    const dx = x - joy.ox,
      dy = actions.driving() ? 0 : y - joy.oy;
    const length = Math.hypot(dx, dy),
      radius = joy.radius;
    const fraction = dead(Math.min(length / radius, 1), 0.09);
    // A little slack keeps a running thumb from alternating between speeds.
    joy.running = fraction >= (joy.running ? 0.67 : 0.82);
    joy.x = (dx / (length || 1)) * fraction;
    joy.y = (-dy / (length || 1)) * fraction;
    knob.style.transform = 'translate(' + joy.x * 39 + 'px,' + -joy.y * 39 + 'px)';
  }
  function drag(p, amount) {
    if (!p.pendingX && !p.pendingY) return;
    const x = p.pendingX * amount,
      y = p.pendingY * amount;
    p.pendingX -= x;
    p.pendingY -= y;
    actions.dragScope(x * settings.aimSpeed, y * settings.aimSpeed * (settings.invert ? -1 : 1));
  }
  let turnSign = 0;
  function showTurn(rate) {
    if (turnSign === Math.sign(rate)) return;
    turnSign = Math.sign(rate);
    if (turnSign) root.dataset.turn = turnSign < 0 ? 'left' : 'right';
    else root.removeAttribute('data-turn');
  }
  const canSteer = (p) => p.type === 'look' || p.type === 'fire';
  const span = (a, b) => Math.max(16, Math.hypot(a.x - b.x, a.y - b.y));
  function joinPinch(p) {
    if (!actions.scoped() || !canSteer(p)) return;
    if (pinch) {
      // A third fingertip cannot take over the pair or arm another shot.
      p.type = 'ignored';
      p.target.classList.remove('active');
      return;
    }
    for (const a of contacts.values()) {
      if (!canSteer(a)) continue;
      // Both fingers become camera contacts, even if one began on Fire.
      // Releasing either of them can no longer discharge the rifle.
      for (const finger of [a, p]) {
        finger.type = 'look';
        finger.target.classList.remove('active');
      }
      pinch = { a, b: p, span: span(a, p), power: actions.scopePower() };
      actions.magnify(pinch.power);
      root.setAttribute('data-pinch', '');
      showTurn(0);
      return;
    }
  }
  function endPinch() {
    // Rebase the remaining finger before it resumes steering.
    for (const p of [pinch.a, pinch.b]) resetPull(p);
    pinch = null;
    root.removeAttribute('data-pinch');
  }
  function begin(e) {
    if (!playing()) return;
    const surface = e.currentTarget === pad;
    if (e.pointerType === 'mouse' && surface) return;
    e.preventDefault();
    if (e.pointerType !== 'mouse') touchMode(true);
    const target = e.currentTarget;
    const p = { target, type: target.id, x: e.clientX, y: e.clientY };
    try {
      target.setPointerCapture(e.pointerId);
    } catch {}
    if (surface) {
      const left = settings.leftHanded ? innerWidth - e.clientX : e.clientX;
      if (!joy && left < innerWidth * 0.45) {
        const bounds = stick.getBoundingClientRect();
        const cx = bounds.left + bounds.width / 2,
          cy = bounds.top + bounds.height / 2;
        // Drag from anywhere or press a direction on the visible stick.
        const anchored = Math.abs(cx - p.x) < bounds.width / 2 && Math.abs(cy - p.y) < bounds.height / 2;
        // In the scope, either half of the glass accepts a thumb or pinch.
        // Only a touch starting by the stick owns movement. If already
        // walking, the existing joystick contact always keeps its role.
        const nearStick = Math.hypot(cx - p.x, cy - p.y) <= bounds.width * 0.68;
        if (actions.scoped() && !nearStick) p.type = 'look';
        else {
          joy = p;
          p.type = 'stick';
          p.ox = anchored ? cx : p.x;
          p.oy = anchored ? cy : p.y;
          p.radius = bounds.width * 0.38 || 44;
          stick.style.left = p.ox + 'px';
          stick.style.top = p.oy + 'px';
          stick.classList.add('on');
          moveStick(e.clientX, e.clientY);
        }
      } else p.type = 'look';
    } else if (p.type === 'aim') {
      command('aim');
      if (!actions.isAiming()) return;
      // The same thumb can raise and steer the sight without lifting.
      p.type = 'look';
    } else if (['fire', 'gas', 'brake', 'handbrake'].includes(p.type)) {
      target.classList.add('active');
      if (p.type === 'fire') {
        // A single-shot trigger releases under the aiming thumb.
        p.release = !actions.automatic();
        if (!p.release) input.tap = true;
      }
    } else {
      command(p.type === 'bino' ? 'binoculars' : p.type);
      return;
    }
    if (canSteer(p)) resetPull(p);
    if (e.pointerType === 'touch') joinPinch(p);
    contacts.set(e.pointerId, p);
  }
  pad.addEventListener('pointerdown', begin);
  document
    .querySelectorAll('#actions button')
    .forEach((button) => button.addEventListener('pointerdown', begin));
  addEventListener('pointermove', (e) => {
    const p = contacts.get(e.pointerId);
    if (!p || !playing()) return;
    if (p.type === 'stick') moveStick(e.clientX, e.clientY);
    else if (canSteer(p)) {
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pinch && (pinch.a === p || pinch.b === p)) {
        if (!actions.scoped()) return endPinch();
        const next = span(pinch.a, pinch.b);
        actions.magnify(pinch.power * (next / pinch.span));
      } else if (actions.scoped() && input.touch) {
        // Collect all samples before the next physics step. Event frequency
        // varies considerably between Safari, Chrome and high-refresh phones.
        p.pendingX += dx;
        p.pendingY += dy;
      } else {
        const gain = actions.isAiming() ? Math.min(1.35, 470 / innerHeight) : 1.36;
        look(dx, dy, gain);
      }
    }
  });
  function lift(e) {
    const p = contacts.get(e.pointerId);
    if (!p) return;
    contacts.delete(e.pointerId);
    if (pinch && (pinch.a === p || pinch.b === p)) endPinch();
    if (canSteer(p)) {
      if (e.type === 'pointerup' && actions.scoped() && playing()) drag(p, 1);
      showTurn(0);
    }
    if (p === joy) rest();
    if (p.type === 'fire') {
      if (e.type === 'pointercancel') input.tap = false;
      if (p.release && playing() && e.type === 'pointerup') input.tap = true;
    }
    for (const other of contacts.values()) if (other.target === p.target) return;
    p.target.classList.remove('active');
  }
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) addEventListener(event, lift);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  addEventListener('blur', pause);
  addEventListener('pagehide', pause);
  addEventListener('orientationchange', reset);
  screen.orientation?.addEventListener?.('change', reset);

  const gamepadActions = [
    'drive',
    'crouch',
    'reload',
    'swap',
    'shoulder',
    'binoculars',
    '',
    '',
    'map',
    'pause',
    'sprint',
    'recenter',
    'zoomIn',
    'zoomOut',
    'camera',
    'recover',
  ];
  function update(dt) {
    if (!playing()) return;
    const driving = actions.driving();
    if (wasDriving !== driving) {
      reset();
      wasDriving = driving;
    }
    if ((edgeX || edgeY) && !captured() && input.mouseLook) {
      look(edgeX * 950, edgeY * 420, mouseGain * Math.sqrt(actions.visiblePower()) * dt);
    }
    const pressed = (key, alt) => keys.has(bindings[key]) || keys.has(alt);
    const dx = +pressed('moveRight', 'ArrowRight') - pressed('moveLeft', 'ArrowLeft');
    const dy = +pressed('moveUp', 'ArrowUp') - pressed('moveDown', 'ArrowDown');
    let x = joy?.x || 0,
      y = joy?.y || 0;
    const scoped = input.touch && actions.scoped();
    if (pinch && !scoped) endPinch();
    // Both pointer events in a frame share a reference. Otherwise, a pan
    // at 1× or 35× can clip one finger's change and zoom with the other.
    if (pinch) {
      pinch.power = actions.scopePower();
      pinch.span = span(pinch.a, pinch.b);
    }
    let sweep = 0,
      tilt = 0;
    let fire = mouseDown,
      brake = false,
      gas = false,
      handbrake = driving && keys.has(bindings.handbrake);
    let sprint =
      keys.has(bindings.sprint) ||
      ((keys.has('ShiftLeft') || keys.has('ShiftRight')) && keys.has(alternateShift())) ||
      doubleRun ||
      !!joy?.running;
    for (const p of contacts.values()) {
      if (scoped && !pinch && canSteer(p)) {
        const settled = Math.abs(p.pendingX) + Math.abs(p.pendingY) < 0.08;
        drag(p, settled ? 1 : -Math.expm1(-dt * 54));
        steerScope(p, actions.visiblePower(), innerWidth, innerHeight, dt);
        sweep = p.pan;
        tilt = p.tilt * (settings.invert ? -1 : 1);
      }
      if (p.type === 'gas') gas = true;
      if (p.type === 'brake') brake = true;
      if (p.type === 'handbrake') handbrake = true;
      if (p.type === 'fire' && !p.release) fire = true;
    }
    showTurn(Math.abs(sweep) > 0.001 ? sweep : 0);
    if (sweep || tilt) {
      const speed = settings.aimSpeed * dt;
      actions.turnScope(-sweep * speed, tilt * speed);
    }
    if (driving) y = brake ? -1 : +gas;
    let gp;
    try {
      gp = navigator.getGamepads?.()[0];
    } catch {}
    if (gp?.mapping === 'standard') {
      let buttons = 0;
      for (let i = 0; i < gamepadActions.length; i++) if (gp.buttons[i]?.pressed) buttons |= 1 << i;
      if (buttons || gp.axes.some((axis) => Math.abs(axis) > 0.15)) {
        input.mouseLook = false;
        center();
      }
      const down = buttons & ~previousButtons;
      previousButtons = buttons;
      if (down & (1 << 9)) return pause();
      for (let i = 0; i < gamepadActions.length; i++) {
        if (down & (1 << i) && i !== 1 && i !== 10) command(gamepadActions[i]);
      }
      if (!playing() || driving !== actions.driving()) return;
      const lt = gp.buttons[6].value,
        rt = gp.buttons[7].value;
      x ||= dead(gp.axes[0], 0.15);
      if (driving) {
        y ||= lt > 0.08 ? -lt : rt;
        handbrake ||= !!(buttons & 2);
      } else {
        y ||= -dead(gp.axes[1], 0.15);
        if (down & 2) command('crouch');
        if (down & 64) command('aim');
        sprint ||= !!(buttons & (1 << 10));
        fire ||= rt > 0.35;
        if (rt > 0.35 && !padFire) input.tap = true;
        padFire = rt > 0.35;
      }
      const rx = dead(gp.axes[2], 0.12),
        ry = dead(gp.axes[3], 0.12);
      if (rx || ry) {
        const fine = actions.isAiming() ? 0.25 + 0.75 * Math.min(1, Math.hypot(rx, ry)) : 1;
        look(rx, ry, 590 * dt * fine);
      }
    }
    if (dy) y = dy;
    if (driving && dx) {
      // Short taps make small corrections. A sustained press reaches full
      // steering in 0.16 s. Release hands control straight back to the rack.
      if (dx * keySteer <= 0) keySteer = 0.32 * dx;
      keySteer = clamp(keySteer + dx * dt * 4.25 * settings.steering);
      x = keySteer;
    } else {
      keySteer = 0;
      if (driving) x = Math.sign(x) * Math.pow(Math.abs(x), 1.25 / settings.steering);
      else if (dx) x = dx;
    }
    input.x = clamp(x);
    input.y = clamp(y);
    input.handbrake = handbrake;
    input.sprint = !driving && sprint;
    input.fire = !!fire && !driving;
  }
  function desktopHint() {
    const aim = bindings.handbrake.replace(/^(Key|Digit)/, '');
    if (actions.driving()) return 'Arrows to drive · ' + aim + ' to handbrake · Mouse to look';
    const sprint = bindings.sprint.replace(/^(Key|Digit)/, '').replace(/^Shift(Left|Right)$/, 'Shift');
    if (settings.freeCursor) return sprint + ' to run · Point to aim · Middle drag to look · Click to fire';
    const movement = bindings.moveUp === 'KeyW' ? 'WASD or arrows' : 'Arrows';
    return movement + ' to move · ' + sprint + ' to run · Mouse to look · ' + aim + ' to aim · Click to fire';
  }
  return { input, settings, reset, update, lock, desktopHint };
}
