// The title screen: snow, the nine crabs as pixel art, and Opus, the big one.
(function () {
  'use strict';
  const PX = 4, H = 34; // one art pixel in CSS pixels; scene height in art pixels
  const SMALL = [
    'cc.........cc',
    'c.c.......c.c',
    '.cc.bbbbb.cc.',
    '..cbbbbbbbc..',
    '...bebbbeb...',
    '...bebbbeb...',
    '...bbbbbbb...',
  ];
  const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let scene, g, snow, sg, W = 0, crabs = [], flakes = [], opus, last = 0, hopAll = 0;

  function rect(x, y, w, h, c) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); }

  function drawSmall(c, t) {
    const hop = c.hop > 0 ? Math.sin((1 - c.hop) * Math.PI) * 7 : 0, x = Math.round(c.x), y = Math.round(H - 9 - hop);
    const shut = (t + c.ph) % 4.3 < 0.13;
    SMALL.forEach((row, j) => { for (let i = 0; i < row.length; i++) { const k = row[i]; if (k !== '.') rect(x + i, y + j, 1, 1, k === 'e' && !(shut && j === 4) ? '#141413' : k === 'c' ? c.dark : c.color); } });
    const step = c.walk ? Math.floor(t * 8 + c.ph) % 2 : 0;
    [3, 5, 7, 9].forEach((i, n) => rect(x + i, y + 7, 1, (n + step) % 2 && c.walk ? 1 : 2, c.dark));
  }

  function drawOpus(o, t) {
    const b = '#d97757', d = '#b85c3e', hop = o.hop > 0 ? Math.sin((1 - o.hop) * Math.PI) * 5 : 0;
    const x = Math.round(o.x), y = Math.round(H - 23 - hop + (Math.sin(t * 1.8) > 0.3 && !hop ? 1 : 0)), low = H - Math.round(hop);
    const wave = o.wave > 0 ? Math.floor(t * 7) % 2 * 2 : 0;
    [[0, wave], [31, o.wave > 0 ? 2 - wave : 0]].forEach(([k, up], i) => { // claws, open at the top
      rect(x + k, y - up, 7, 7, d); rect(x + k + 2, y - up, 3, 3, '#1a1a19'); rect(x + (i ? k : k + 3), y + 7 - up, 4, 4 + up, d);
    });
    rect(x + 7, y + 4, 24, 14, b); rect(x + 5, y + 9, 28, 5, b);
    [9, 14, 22, 27].forEach(i => rect(x + i, y + 18, 2, low - y - 18, d));
    const shut = t % 5 < 0.14, look = o.look;
    [12, 23].forEach(i => rect(x + i + look, y + (shut ? 10 : 8), 3, shut ? 1 : 5, '#141413'));
    if (!shut) [12, 23].forEach(i => rect(x + i + look, y + 8, 1, 1, '#faf9f5'));
    rect(x + 8, y + 3, 22, 1, '#faf9f5'); rect(x + 10, y + 2, 9, 1, '#faf9f5'); rect(x + 21, y + 2, 6, 1, '#faf9f5'); // snow settles on Opus
    rect(x + 9, y + 4, 4, 1, '#faf9f5'); rect(x + 24, y + 4, 3, 1, '#faf9f5');
  }

  // Small portraits on the boss buttons
  function portrait(c) {
    const f = c.dataset.boss === 'fable', keep = g; g = c.getContext('2d'); const b = f ? '#5a1512' : '#d97757', d = f ? '#8e2415' : '#b85c3e', e = f ? '#ffb03c' : '#141413';
    [[1, 0], [32, 1]].forEach(([k, i]) => { rect(k, 4, 7, 7, d); g.clearRect(k + 2, 4, 3, 3); rect(i ? k : k + 3, 11, 4, 4, d); });
    rect(8, 8, 24, 13, b); rect(6, 13, 28, 4, b); [10, 15, 23, 28].forEach(x => rect(x, 21, 2, 6, d)); [13, 24].forEach(x => rect(x, 11, 3, 5, e));
    if (f) { [[11, 9], [27, 29]].forEach(([x, y], i) => { rect(x, 4, 3, 4, '#2a1214'); rect(i ? x + 1 : x, 1, 2, 3, '#ff6a1f'); }); [[17, 9], [19, 11], [18, 18], [21, 19], [9, 14], [29, 14]].forEach(([x, y]) => rect(x, y, 2, 1, '#ff6a1f')); }
    g = keep;
  }

  function drawMan(x) {
    const w = '#f4f3ee', s = '#d3dce2';
    rect(x + 1, H - 7, 9, 7, w); rect(x, H - 5, 11, 4, w); rect(x + 8, H - 5, 2, 4, s);
    rect(x + 2, H - 13, 7, 6, w); rect(x + 7, H - 12, 1, 4, s);
    rect(x + 3, H - 11, 1, 1, '#141413'); rect(x + 6, H - 11, 1, 1, '#141413'); rect(x + 4, H - 10, 3, 1, '#d97757');
    rect(x + 5, H - 5, 1, 1, '#141413'); rect(x + 5, H - 3, 1, 1, '#141413');
    rect(x + 1, H - 14, 9, 1, '#6b6963'); rect(x + 3, H - 18, 5, 4, '#6b6963'); rect(x + 3, H - 15, 5, 1, '#d97757');
  }

  function size() {
    const w = scene.clientWidth; if (!w) return;
    W = Math.floor(w / PX); scene.width = W; scene.height = H;
    opus.x = W - 42;
    // on narrow screens fewer crabs fit
    const n = W > 120 ? 9 : 3; crabs.forEach((c, i) => { c.on = i < n; c.x = Math.min(c.x, W - 14); });
    snow.width = innerWidth; snow.height = innerHeight;
    flakes = Array.from({ length: Math.min(170, Math.round(innerWidth * innerHeight / 9000)) }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, s: Math.random() < 0.25 ? 3 : 2, v: 10 + Math.random() * 22, a: 0.2 + Math.random() * 0.5, p: Math.random() * 6 }));
  }

  function paint(t, dt) {
    g.clearRect(0, 0, W, H);
    if (W > 120) drawMan(W - 55);
    drawOpus(opus, t);
    for (const c of crabs) if (c.on) drawSmall(c, t);
    sg.clearRect(0, 0, snow.width, snow.height); sg.fillStyle = '#faf9f5';
    for (const f of flakes) {
      f.y += f.v * dt; if (f.y > snow.height) { f.y = -4; f.x = Math.random() * snow.width; }
      sg.globalAlpha = f.a; sg.fillRect(Math.round(f.x + Math.sin(t * 0.6 + f.p) * 8), Math.round(f.y), f.s, f.s);
    }
  }

  function move(t, dt) {
    const right = (W > 120 ? W - 56 : W - 42) - 13;
    for (const c of crabs) {
      c.hop = Math.max(0, c.hop - dt * 2.2);
      if ((c.wait -= dt) < 0) { c.walk = !c.walk; c.wait = c.walk ? 1 + Math.random() * 3 : 0.6 + Math.random() * 2.5; if (Math.random() < 0.5) c.dir *= -1; }
      if (c.walk) c.x += c.dir * c.speed * dt;
      if (c.x < 0) { c.x = 0; c.dir = 1; } if (c.x > right) { c.x = right; c.dir = -1; }
    }
    const was = opus.hop; opus.hop = Math.max(0, opus.hop - dt * 1.8); opus.wave = Math.max(0, opus.wave - dt);
    if (was > 0 && !opus.hop) for (const c of crabs) c.hop = 1; // Opus lands and everyone bounces
    if ((hopAll -= dt) < 0) { hopAll = 7 + Math.random() * 5; if (Math.random() < 0.5) opus.hop = 1; else opus.wave = 1.6; }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!scene.offsetParent) return;
    if (scene.clientWidth && Math.floor(scene.clientWidth / PX) !== W) size();
    if (quiet) { if (!frame.done) { paint(1, 0); frame.done = W; } else if (frame.done !== W) { paint(1, 0); frame.done = W; } return; }
    move(now / 1000, dt); paint(now / 1000, dt);
  }

  function init() {
    scene = document.getElementById('menu-scene'); snow = document.getElementById('menu-snow'); if (!scene) return;
    g = scene.getContext('2d'); sg = snow.getContext('2d');
    opus = { x: 0, hop: 0, wave: 2, look: 0 };
    const dark = hex => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.76).toString(16).padStart(2, '0')).join('');
    crabs = CC.CRABS.map((c, i) => ({ color: c.color, dark: dark(c.color), x: 2 + i * 11, dir: i % 2 ? 1 : -1, speed: 5 + Math.random() * 6, ph: i * 1.7, hop: 0, walk: i % 2 === 0, wait: Math.random() * 3, on: true }));
    document.querySelectorAll('[data-boss]').forEach(portrait);
    size(); addEventListener('resize', size);
    const at = e => { const r = scene.getBoundingClientRect(); return (e.clientX - r.left) / r.width * W; };
    scene.addEventListener('pointermove', e => { opus.look = CC.clamp(Math.round((at(e) - opus.x - 19) / 12), -2, 2); });
    scene.addEventListener('pointerdown', e => { const x = at(e); let hit = false; for (const c of crabs) if (c.on && x > c.x - 1 && x < c.x + 14 && !c.hop) { c.hop = 1; hit = true; } if (!hit && x > opus.x && !opus.hop) opus.hop = 1; });
    requestAnimationFrame(frame);
  }
  addEventListener('DOMContentLoaded', init);
})();
