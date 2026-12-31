import { LANDMARKS, ROAD_PATHS, BOUND, riverX, ground, cover } from './world.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const gold = '#ffc353';
export function createAtlas(game, car, cam, resume, trial) {
  const panel = document.createElement('section');
  panel.id = 'reserve';
  panel.hidden = true;
  panel.innerHTML = `<canvas aria-label="Reserve map"></canvas>
  <header><strong>Mara Reserve</strong><span>Drag to pan · Tap to pin</span></header>
  <div><button aria-label="Zoom out">−</button><button aria-label="Zoom in">+</button><button>Locate</button><button>Clear pin</button><button>Resume</button></div>
  <style>
  #reserve{position:fixed;inset:0;background:#182522;z-index:19;color:#fff3da;touch-action:none}
  #reserve canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}
  #reserve header,#reserve div{position:absolute;left:50%;transform:translateX(-50%);display:flex;gap:5px;white-space:nowrap;align-items:center}
  #reserve header{top:calc(10px + env(safe-area-inset-top));pointer-events:none;flex-direction:column;text-shadow:1px 1px 5px black}
  #reserve strong{font-size:22px}
  #reserve span{font-size:13px}
  #reserve div{bottom:calc(12px + env(safe-area-inset-bottom))}
  #reserve button{border:1px solid #ffffff35;background:#161e1b;color:inherit;font:bold 14px system-ui;min-width:42px;height:44px;padding:0 clamp(6px,2vw,20px);border-radius:10px}
  #reserve button:last-child{background:#ffc353;color:#161e1b}
  </style>`;
  document.body.append(panel);
  const canvas = panel.querySelector('canvas'),
    ctx = canvas.getContext('2d');
  const buttons = panel.querySelectorAll('button');
  let x = 0,
    z = 0,
    zoom = 1,
    k = 1,
    pin = null,
    visited,
    base = null,
    drag = null;
  // North is +Z. East is -X in the game's right-handed space.
  function terrain() {
    const layer = document.createElement('canvas');
    layer.width = layer.height = 360;
    const c = layer.getContext('2d');
    for (let i = 0; i < 360; i++)
      for (let j = 0; j < 360; j++) {
        const X = 360 - 2 * i,
          Z = 360 - 2 * j,
          h = ground(X, Z);
        const v = Math.round(cover(X, Z) * 6);
        c.fillStyle =
          h < -1
            ? '#4d96a3'
            : 'hsl(' + (44 + v * 6) + ' 25% ' + (37 + Math.floor(h * 1.4) * 2 - v * 2) + '%)';
        c.fillRect(i, j, 1, 1);
      }
    return layer;
  }
  const a = (X) => innerWidth * 0.5 + (x - X) * k,
    b = (Z) => innerHeight * 0.5 + (z - Z) * k;
  function draw() {
    if (panel.hidden) return;
    const w = innerWidth,
      h = innerHeight,
      dpr = Math.min(2, devicePixelRatio);
    k = (Math.min(w - 16, h - 112) / 680) * zoom;
    k = Math.max(0.27, k);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.arc(a(0), b(0), BOUND * k, 0, 7);
    ctx.clip();
    base ??= terrain();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(base, a(360), b(360), 720 * k, 720 * k);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#ffffff25';
    ctx.beginPath();
    for (let i = -300; i <= 300; i += 50) {
      ctx.moveTo(a(i), b(-340));
      ctx.lineTo(a(i), b(340));
      ctx.moveTo(a(-340), b(i));
      ctx.lineTo(a(340), b(i));
    }
    ctx.stroke();
    ctx.lineWidth = 17 * k;
    ctx.strokeStyle = '#438499';
    ctx.beginPath();
    for (let j = -350; j <= 350; j += 5) ctx.lineTo(a(riverX(j)), b(j));
    ctx.stroke();
    ctx.strokeStyle = '#f2d498';
    ctx.lineWidth = Math.max(1, 2.5 * k);
    for (const path of ROAD_PATHS) {
      ctx.beginPath();
      for (const [X, Z] of path) ctx.lineTo(a(X), b(Z));
      ctx.stroke();
    }
    if (game.trial) {
      ctx.beginPath();
      for (const [X, Z] of ROAD_PATHS[0]) ctx.lineTo(a(X), b(Z));
      ctx.lineWidth = Math.max(3, 4 * k);
      ctx.strokeStyle = gold;
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = '#f2d49890';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(a(0), b(0), BOUND * k, 0, 7);
    ctx.stroke();
    function point(p, color, r, label) {
      ctx.fillStyle = color;
      ctx.strokeStyle = '#182522';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(a(p.x), b(p.z), r, 0, 7);
      ctx.fill();
      ctx.stroke();
      if (label) {
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.font = 'bold ' + (k < 0.5 ? 10 : 13) + 'px system-ui';
        const u = clamp(a(p.x), 50, w - 50),
          v = b(p.z) - (Math.hypot(p.x - game.focus.x, p.z - game.focus.z) * k < 24 ? 24 : 10);
        if (Math.abs(u - a(p.x)) < 60) {
          ctx.strokeText(label, u, v);
          ctx.fillText(label, u, v);
        }
      }
    }
    for (const l of LANDMARKS) point(l, visited.has(l.name) ? gold : '#fff3da', 4, l.name);
    if (!game.driving) point(car.p, '#8ad59a', 6);
    if (game.partner) point(game.partner, '#58dcff', 7, 'Partner');
    if (trial.gate) point(trial.gate, gold, 7, 'Next gate');
    if (pin) point(pin, '#ff8053', 7, 'Waypoint');
    ctx.translate(a(game.focus.x), b(game.focus.z));
    ctx.rotate(-cam.yaw);
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(8, 9);
    ctx.lineTo(0, 6);
    ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.fillStyle = 'white';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();
    buttons[3].disabled = !pin;
  }
  function scale(n) {
    zoom = clamp(zoom * n, 1, 6);
    draw();
  }
  buttons[0].onclick = () => scale(0.66);
  buttons[1].onclick = () => scale(1.5);
  buttons[2].onclick = () => {
    x = game.focus.x;
    z = game.focus.z;
    zoom = 2;
    draw();
  };
  buttons[3].onclick = () => {
    pin = null;
    draw();
  };
  buttons[4].onclick = resume;
  canvas.onwheel = (e) => {
    e.preventDefault();
    scale(e.deltaY > 0 ? 0.83 : 1.2);
  };
  canvas.onpointerdown = (e) => {
    if (drag) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, u: e.clientX, v: e.clientY, x, z };
  };
  canvas.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    x = clamp(drag.x + (e.clientX - drag.u) / k, -BOUND, BOUND);
    z = clamp(drag.z + (e.clientY - drag.v) / k, -BOUND, BOUND);
    draw();
  };
  canvas.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - drag.u, e.clientY - drag.v) < 7) {
      let X = x + (innerWidth / 2 - e.clientX) / k,
        Z = z + (innerHeight / 2 - e.clientY) / k;
      const near = LANDMARKS.find((l) => Math.hypot(X - l.x, Z - l.z) * k < 16);
      if (near) {
        X = near.x;
        Z = near.z;
      }
      if (Math.hypot(X, Z) <= BOUND) pin = { x: X, z: Z };
    }
    drag = null;
    draw();
  };
  canvas.onlostpointercapture = (e) => {
    if (drag?.id === e.pointerId) drag = null;
  };
  addEventListener('resize', draw);
  return {
    get pin() {
      return pin;
    },
    set pin(p) {
      pin = p;
    },
    open(places) {
      visited = places;
      x = z = 0;
      zoom = 1;
      panel.hidden = false;
      document.body.classList.add('atlas');
      draw();
    },
    close() {
      drag = null;
      panel.hidden = true;
      document.body.classList.remove('atlas');
    },
    get active() {
      return !panel.hidden;
    },
  };
}
