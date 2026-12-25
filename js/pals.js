// Tiny Clawds that live in every arena, and the attacks of Haiku, Bloom and Lumen.
(function () {
  'use strict';
  const CC = window.CC, K = CC.weapons.kit, { DO, trace, D, shove, delayed, snd } = K;
  const TINTS = ['#d97757', '#d97757', '#e59a7e', '#f0bca6', '#6a9bcc', '#8fae6a', '#faf3e6', '#e8b45a'], MAX = 1600;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), eye = new THREE.Vector3(), dir = new THREE.Vector3(), o = new THREE.Object3D(), col = new THREE.Color();
  const rnd = (a, b) => a + Math.random() * (b - a), H = n => { const q = Math.sin(n * 127.1) * 43758.5453; return q - Math.floor(q); };
  const lins = {}, lin = c => lins[c] || (lins[c] = new THREE.Color(c).convertSRGBToLinear());
  let minis = [], flying = [], brambles = [], whips = [], novas = [], beams = [], geo, mini, glow, solid, nG = 0, nS = 0, cheer = 0;

  /* ---------- the tiny Clawd ---------- */
  function tiny() { // white, so each one can be tinted; the eyes stay dark
    if (geo) return geo; const b = new CC.vox.Vox();
    b.box(-3, 2, -2, 6, 4, 4, '#ffffff').box(-3, 2, -2, 6, 1, 4, '#dcd2cc').both(3, 3, -1, 1, 2, 2, '#f4ece6').both(2, 0, -2, 1, 2, 1, '#d2c6bf').both(2, 0, 1, 1, 2, 1, '#d2c6bf').both(0, 0, -1, 1, 2, 1, '#d2c6bf');
    b.set(-2, 4, -2, '#1f1e1d').set(1, 4, -2, '#1f1e1d').set(-2, 3, -2, '#1f1e1d').set(1, 3, -2, '#1f1e1d');
    return (geo = b.geo(0.075));
  }
  const tinyMat = () => CC.rim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), 0.7);
  const army = p => minis.reduce((n, m) => n + (m.p === p ? 1 : 0), 0); let size = [0, 0];
  function add(m) { if (m.p && army(m.p) >= CC.NIBBLE.max) minis.splice(minis.findIndex(q => q.p === m.p), 1); if (minis.length >= MAX) return null; m = Object.assign({ y: CC.world.surface(m.x, m.z), vx: 0, vy: 0, vz: 0, yaw: rnd(0, 6.28), s: rnd(0.8, 1.15), c: TINTS[Math.floor(Math.random() * TINTS.length)], life: 1e9, air: false, burn: 0, wait: rnd(0, 3), tx: m.x, tz: m.z, cd: rnd(0, 0.5), hp: CC.NIBBLE.hp, ph: rnd(0, 6), walk: 0 }, m); minis.push(m); return m; }
  const hot = (x, z) => CC.world.fireAt(x, z) > 0.2 || CC.map === 'hell' && CC.world.waterDepth(x, z) > 0.04;
  // Only the fighting ones can die. Your own take half damage from you, like everything else on your side.
  function hurt(m, dmg, by) {
    if (m.big) return bash(m, dmg, by); if (!m.p || m.hp <= 0) return; m.hp -= m.p.id === by ? dmg * 0.5 : dmg; if (m.hp > 0) return;
    m.life = 0; CC.fx.sparks(m.x, m.y + 0.3, m.z, 4, 0xffb090); if (Math.random() < 0.3) snd('thud', m.x, m.y, m.z, 0.3, 2.6);
  }
  const zapLine = (f, t) => CC.fx.bolt(f, t, { color: 0x9fc4ff, width: 0.07, life: 0.18, branches: 1 });
  function cook(p, from, d, len) { // lightning: along the aim, else whatever is close in front, then Clawd to Clawd
    const L = mob().filter(m => m.p && m.p !== p && m.hp > 0); let best = null, bs = 1e9;
    for (const m of L) { const x = m.x - from.x, y = m.y + 0.3 - from.y, z = m.z - from.z, t = x * d.x + y * d.y + z * d.z, l = Math.hypot(x, y, z), off = Math.sqrt(Math.max(0, l * l - t * t)); if (t < -1 || !(off < 0.9 + (m.w || 0) && t < len + 1 || l < 6)) continue; const s = off < 0.9 ? t : l + 10; if (s < bs) { bs = s; best = m; } }
    let at = p.muzzle.clone();
    for (let n = 0; best && n < 5; n++) { const to = new THREE.Vector3(best.x, best.y + 0.3, best.z); zapLine(at, to); hurt(best, 9, p.id); L.splice(L.indexOf(best), 1); at = to; best = null; bs = 4; for (const m of L) { const l = Math.hypot(m.x - at.x, m.y + 0.3 - at.y, m.z - at.z); if (l < bs) { bs = l; best = m; } } }
  }
  function fry(x, z, r, by, spare) { for (const m of mob()) if (m.p && !(spare && m.p.id === by) && Math.hypot(m.x - x, m.z - z) < r + (m.w || 0)) hurt(m, 9, by); }
  // Online, the player being bitten keeps the count. If the two screens still disagree after a moment, put it right.
  let offT = null;
  function match(p, n) {
    const have = army(p); if (have === n) { offT = null; return; } if (offT == null) offT = CC.time; if (CC.time - offT < 1.5) return; offT = null;
    if (have > n) { let k = have - n; for (const m of minis) if (k > 0 && m.p === p) { m.life = 0; k--; } }
    else { const f = CC.foeOf(p); for (let i = have; i < n; i++) add({ x: f.pos.x + rnd(-3, 3), z: f.pos.z + rnd(-3, 3), p }); }
  }
  function launch(x, y, z, r, k, skip, dmg, by) {
    for (const g of giants) { const l = Math.hypot(g.x - x, g.z - z) - g.w; if (dmg && l < r) bash(g, dmg * 10 * Math.min(1, 1.1 - l / r), by); }
    for (const m of minis) { if (skip != null && m.p && m.p.id === skip) continue; const dx = m.x - x, dz = m.z - z, l = Math.hypot(dx, m.y - y, dz); if (l > r) continue; const f = (1.2 - l / r) * k, h = Math.hypot(dx, dz) || 1; m.vx += dx / h * f; m.vz += dz / h * f; m.vy = Math.max(m.vy, 3 + f * 0.8); m.air = true; m.spin = rnd(-9, 9); if (m.p) { m.stun = 5; if (dmg) hurt(m, dmg * (1 - l / r), by); } }
  }
  /* ---------- the giant Clawd: every tiny one in a single body. It cannot be killed, only knocked over ---------- */
  let giants = []; const giant = p => giants.find(g => g.p === p), mob = () => giants.length ? minis.concat(giants) : minis;
  function bash(g, dmg, by) { if (g.dizzy > 0 || g.rage && g.rage.length || g.p.id === by) return; g.sore += dmg; g.shake = 1; if (g.sore < CC.GIANT.tough + g.n * 0.35) return; g.sore = 0; g.dizzy = CC.GIANT.nap; g.wind = 0; CC.foam.react(by, 'topple', 'Giant Clawd knocked over!', '#d97757'); snd('bigboom', g.x, g.y, g.z, 0.9, 0.9); CC.fx.shake(0.3); }
  function ease(p, e) { const g = e && giant(p); if (!g) return; const d = Math.hypot(e[0] - g.x, e[1] - g.z), k = d > 8 ? 1 : 0.04; g.x += (e[0] - g.x) * k; g.z += (e[1] - g.z) * k; } // online, the one it hunts says where it is
  function stepGiant(g, dt) {
    const mad = (g.rage ? g.rage.length : 0) + (g.p.boost > 0 ? 1 : 0), G = CC.GIANT, W = CC.world; g.t = (g.t || 0) + dt; const H = 1.1 * Math.pow(g.n, 0.42); g.H += (H - g.H) * Math.min(1, dt * 2.5); g.w = g.H * 0.55; g.pop = Math.max(0, g.pop - dt); g.shake = Math.max(0, (g.shake || 0) - dt * 4); g.sore = Math.max(0, g.sore - dt * 1.5); g.cd -= dt; g.walk = 0;
    let gy = W.surface(g.x, g.z); for (const b of CC.bodies.blocks) if (b.alive && Math.abs(b.x - g.x) < b.half + g.w * 0.4 && Math.abs(b.z - g.z) < b.half + g.w * 0.4 && b.y + b.half < g.y + 1 + g.H * 0.5) gy = Math.max(gy, b.y + b.half); g.y += (gy - g.y) * Math.min(1, dt * 6);
    for (const s of CC.bodies.list.slice()) if (s.alive && s.onHit && !s.hitDone && s.owner !== g.p.id && !(CC.players[s.owner] && CC.ally(g.p.id, CC.players[s.owner]))) { const x = s.pos.x - g.x, z = s.pos.z - g.z, l = Math.hypot(x, z) || 1; if (l > g.w || s.pos.y < g.y || s.pos.y > g.y + g.H) continue; s.hitDone = true; bash(g, 7, s.owner); s.onHit(s, { speed: 20, x: s.pos.x, y: s.pos.y, z: s.pos.z, nx: x / l, ny: 0, nz: z / l, other: 'ground', water: false }); } // it walks in front of shots
    for (const f of CC.foes(g.p)) if (f.flaming || f.jetting || f.gusting) { const x = g.x - f.pos.x, z = g.z - f.pos.z, l = Math.hypot(x, z) || 1; if (l < 9 + g.w && (-Math.sin(f.yaw) * x - Math.cos(f.yaw) * z) / l > 0.85) bash(g, 7 * dt, f.id); }
    if (g.dizzy > 0) { g.dizzy -= dt; return; } let t = null, bd = 1e9; for (const f of CC.foes(g.p)) if (f.alive && f.hp > 0) { const l = Math.hypot(f.pos.x - g.x, f.pos.z - g.z); if (l < bd) { bd = l; t = f; } } if (!t) return;
    const dx = (t.pos.x - g.x) / (bd || 1), dz = (t.pos.z - g.z) / (bd || 1), e = Math.atan2(-dx, -dz) - g.yaw; g.yaw += Math.atan2(Math.sin(e), Math.cos(e)) * Math.min(1, dt * 4); const reach = g.w + t.radius + 0.4;
    if (g.wind > 0) { if ((g.wind -= dt) > 0) return; const R = g.w + 1.3 + g.H * 0.15, x = g.x + dx * g.w * 0.5, z = g.z + dz * g.w * 0.5; CC.fx.catchRing(x, g.y + 0.2, z, 0xf0a58a); CC.post.shock(x, g.y + 0.3, z, R); snd('bigboom', x, g.y, z, 0.8, 1.5 - Math.min(0.9, g.H * 0.08)); CC.fx.dust(x, g.y + 0.2, z, 14, 0xc9a58f); if (CC.me && CC.me.pos.distanceTo(v.set(x, g.y, z)) < 14) CC.fx.shake(Math.min(0.6, 0.1 + g.H * 0.05));
      for (const q of CC.foes(g.p)) { const l = Math.hypot(q.pos.x - x, q.pos.z - z); if (q.alive && q.hp > 0 && l < R + q.radius && q.pos.y < g.y + 1.2 + g.H * 0.1 && q.pos.y > g.y - 3 - g.H * 0.3) { /* a huge one stands on crates and hills, and still reaches the floor */ CC.damage(q, G.stomp * Math.pow(g.might || g.n, 0.5), { pw: { id: g.p.id, k: 1 }, owner: g.p.id, kind: 'swarm', atk: 'haiku', x, y: g.y, z }); shove(q, [dx, 0, dz], 4 + g.H * 0.6, 5); } } return; } // jump to dodge a small one
    if (bd < reach && g.cd <= 0) { g.cd = G.every / (1 + mad); g.wind = mad ? 0.25 : 0.45; return; }
    const sm = g.smell, sx = sm ? sm.x - g.x : 0, sz = sm ? sm.z - g.z : 0, sl = Math.hypot(sx, sz) || 1; // a potion nearby comes first
    if (bd > reach * 0.8 || sm) { const sp = G.pace * (1 + Math.min(6, mad) * 0.55) * dt; g.x += (sm ? sx / sl : dx) * sp; g.z += (sm ? sz / sl : dz) * sp; g.walk = 1; CC.keepIn(g, 0.6); const was = g.step; g.step += dt * 5 / (0.6 + g.H * 0.16); if (Math.floor(was) !== Math.floor(g.step)) { snd('thud', g.x, g.y, g.z, Math.min(1, 0.25 + g.H * 0.09), 1.3 - Math.min(0.9, g.H * 0.1)); CC.fx.dust(g.x, g.y + 0.1, g.z, 3, 0xc9a58f); if (g.H > 3.5 && CC.me && Math.hypot(CC.me.pos.x - g.x, CC.me.pos.z - g.z) < 16) CC.fx.shake(0.05 + g.H * 0.012); } }
  }
  const boom = CC.explode; CC.explode = e => { boom(e); launch(e.x, e.y, e.z, e.radius * 1.5, 9, null, e.dmg > 0 ? 2.3 : 0, e.owner && typeof e.owner === 'object' ? e.owner.id : e.owner); };
  CC.bus.on('faint', () => { cheer = 2.2; });

  function people() { // the ones that live here, and three that follow each trainer about
    const n = CC.settings.quality === 'low' ? 8 : CC.map === 'grove' ? 16 : 24;
    for (let i = 0; i < n; i++) for (let k = 0; k < 12; k++) { const x = rnd(-1, 1) * CC.ARENA * 0.85, z = rnd(-1, 1) * CC.ARENA * 0.85; if (!CC.inside(x, z, 1) || hot(x, z) || CC.world.waterDepth(x, z) > 0.3) continue; add({ x, z, hx: x, hz: z }); break; }
    for (const p of CC.players) if (p.human && !p.boss) for (let i = 0; i < 3; i++) add({ x: p.human.pos.x + rnd(-1.5, 1.5), z: p.human.pos.z + rnd(-1.5, 1.5), fan: p, s: rnd(0.7, 0.9), c: p.id ? '#d97757' : '#6a9bcc' });
  }
  let settled = false;

  let grid = new Map(); const NONE = []; // blocks by 4 m square, so a huge army stays cheap
  const around = (x, z) => grid.get(Math.floor(x / 4) * 1000 + Math.floor(z / 4)) || NONE;
  function sort() { grid = new Map(); for (const b of CC.bodies.blocks) if (b.alive) { const r = b.half + 0.2; for (let i = Math.floor((b.x - r) / 4); i <= Math.floor((b.x + r) / 4); i++) for (let j = Math.floor((b.z - r) / 4); j <= Math.floor((b.z + r) / 4); j++) { const k = i * 1000 + j, L = grid.get(k); if (L) L.push(b); else grid.set(k, [b]); } } }
  function stepMini(m, dt) {
    const W = CC.world; m.life -= dt; m.cd -= dt; m.stun = Math.max(0, (m.stun || 0) - dt); m.wasLit = Math.max(0, (m.wasLit || 0) - dt); let sp = 0, dx = 0, dz = 0;
    const foe = m.p && CC.foeOf(m.p); // jets, flames and gusts drive them back for a while
    if (foe && (foe.gusting || foe.jetting || foe.flaming)) { const x = m.x - foe.pos.x, z = m.z - foe.pos.z, l = Math.hypot(x, z) || 1; if (l < 9 && (-Math.sin(foe.yaw) * x - Math.cos(foe.yaw) * z) / l > 0.85) { m.vx = x / l * 9; m.vz = z / l * 9; m.vy = 4; m.air = true; m.spin = 8; m.stun = 4; if (foe.flaming) m.toast = 0.3; } }
    if (m.toast > 0) { m.toast -= dt; hurt(m, 6 * dt, foe && foe.id); if (Math.random() < 0.3) CC.fx.flame(v.set(m.x, m.y + 0.4, m.z), w.set(0, 2, 0), 0.35); }
    for (const t of K.twisters) { const x = m.x - t.x, z = m.z - t.z, l = Math.hypot(x, z) || 1; if (l > (t.fire > 0.1 ? 4.5 : 3) * Math.max(1, (t.R || 0) / 4.4) || m.y > 6 * Math.max(1, (t.R || 0) / 4.4)) continue; if (t.fire > 0.1) hurt(m, 6 * dt, t.p.id); m.air = true; m.spin = 9; m.vy += 30 * dt; m.vx += (-z / l * 30 - x / l * 16) * dt; m.vz += (x / l * 30 - z / l * 16) * dt; }
    if (m.air) { m.vy -= CC.G * dt; m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt; m.roll = (m.roll || 0) + m.spin * dt; }
    else {
      if (m.stun > 0) m.vx = m.vz = 0; // dazed
      else if (m.p) { // on the attack for the rest of the match: half go for the crab, half for the trainer, and a big army packs in several rows deep
        let t = null, bd = 1e9; for (const f of CC.foes(m.p)) if (f.alive && f.hp > 0) { const l = Math.hypot(f.pos.x - m.x, f.pos.z - m.z) + (!!f.isHuman === m.ph > 3 ? 0 : 9); if (l < bd) { bd = l; t = f; } }
        if (t) {
          const a = m.ph * 2 + CC.time * 0.8, crowd = Math.min(1.9, Math.sqrt(size[m.p.id] || 0) * 0.16), gap = t.radius + 0.15 + H(m.ph) * crowd, up = t.pos.y - m.y; dx = t.pos.x + Math.cos(a) * gap - m.x; dz = t.pos.z + Math.sin(a) * gap - m.z; sp = 6.8;
          if (Math.hypot(t.pos.x - m.x, t.pos.z - m.z) < t.radius + 0.85 + crowd && Math.abs(up) < 3.5 && m.cd <= 0) {
            m.cd = CC.NIBBLE.every * rnd(0.9, 1.1); m.vy = up > 1 ? 7 : 3.6; m.vx = m.vz = 0; m.air = true; m.spin = 0;
            { CC.damage(t, CC.NIBBLE.bite * (m.bite || 1), { owner: m.p.id, kind: 'swarm', nibble: true, x: m.x, y: m.y, z: m.z }); if (m.burn > 0 && !t.isRemote && t.wet < 0.5 && Math.random() < 0.25) { t.burn = Math.max(t.burn, 1.5); t.burnOwner = m.p.id; } if (Math.random() < 0.4) snd('thud', m.x, m.y, m.z, 0.25, 2.4); }
          }
        }
      } else { // pottering about
        if (m.fan && m.fan.human) { const h = m.fan.human.pos; m.hx = h.x; m.hz = h.z; if (Math.hypot(h.x - m.x, h.z - m.z) > 3.4 && m.wait > 0.2) { m.wait = 1; m.tx = h.x + rnd(-1.6, 1.6); m.tz = h.z + rnd(-1.6, 1.6); m.run = 1; } }
        if ((m.wait -= dt) < 0) { m.wait = rnd(1.2, 4.5); m.run = 0; if (Math.random() < 0.7) { const a = rnd(0, 6.28), r = rnd(0.5, m.fan ? 2 : 4); m.tx = m.hx + Math.cos(a) * r; m.tz = m.hz + Math.sin(a) * r; } else { m.vy = 3; m.air = true; m.spin = 0; m.vx = m.vz = 0; } }
        if (cheer > 0 && Math.random() < dt * 3) { m.vy = rnd(3, 4.5); m.vx = m.vz = 0; m.air = true; m.spin = 0; }
        for (const p of CC.players) if (p.alive && p.hp > 0) { const x = m.x - p.pos.x, z = m.z - p.pos.z, l = Math.hypot(x, z); if (l < 1.5) { m.tx = m.x + x / (l || 1) * 2; m.tz = m.z + z / (l || 1) * 2; m.run = 1; m.wait = 0.8; } }
        dx = m.tx - m.x; dz = m.tz - m.z; sp = m.run ? 5 : 1.7;
      }
      if (m.burn > 0 && !m.stun) { sp = 7; if (!m.p) { dx = Math.cos(m.ph + CC.time * 5); dz = Math.sin(m.ph + CC.time * 5); } }
      const l = Math.hypot(dx, dz), k = l > 0.12 ? Math.min(l, sp * dt) / l : 0, nx = m.x + dx * k, nz = m.z + dz * k; m.walk = k ? sp / 5 : 0;
      if (!m.p && !m.burn && hot(nx, nz) && !hot(m.x, m.z)) { m.tx = m.x; m.tz = m.z; } else { m.x = nx; m.z = nz; }
      if (k) { const e = Math.atan2(-dx, -dz) - m.yaw; m.yaw += Math.atan2(Math.sin(e), Math.cos(e)) * Math.min(1, dt * 10); }
    }
    CC.keepIn(m, 0.5);
    let g = W.surface(m.x, m.z);
    for (const b of around(m.x, m.z)) if (b.alive && Math.abs(b.x - m.x) < b.half + 0.12 && Math.abs(b.z - m.z) < b.half + 0.12) { // hop on low things, walk around tall ones
      const top = b.y + b.half; if (top - m.y < 1.3) { if (top > g) g = top; } else if (b.y - b.half < m.y + 0.4) { const x = m.x - b.x, z = m.z - b.z; if (Math.abs(x) > Math.abs(z)) m.x = b.x + Math.sign(x) * (b.half + 0.14); else m.z = b.z + Math.sign(z) * (b.half + 0.14); if (!m.p) { m.tx = m.x; m.tz = m.z; } }
    }
    if (m.air) { if (m.y <= g && m.vy <= 0) { m.y = g; if (m.vy < -7) { m.vy *= -0.35; m.vx *= 0.5; m.vz *= 0.5; } else { m.air = false; m.vx = m.vy = m.vz = 0; m.roll = 0; if (!m.p) { m.tx = m.x; m.tz = m.z; } } } }
    else if (m.y - g > 0.5) { m.air = true; m.spin = 0; m.vy = 0; } else m.y += (g - m.y) * Math.min(1, dt * 14);
    const wet = W.waterDepth(m.x, m.z) > 0.05;
    if (m.burn > 0) { m.burn = wet && CC.map !== 'hell' ? 0 : Math.max(0, m.burn - dt); m.wasLit = 12; if (Math.random() < 0.35) CC.fx.flame(v.set(m.x, m.y + 0.4, m.z), w.set(0, 2, 0), 0.3); if (m.p && Math.random() < dt * 2.5) W.addFire(m.x, m.z, 0.5, 2.5, m.p.id); }
    else if (m.y < g + 0.4 && !(m.p && m.wasLit > 0) && hot(m.x, m.z)) { m.burn = m.p ? 6 : 2; if (m.p) { CC.foam.react(m.p.id, 'clawds', 'Flaming Clawds!', '#ff5a2c'); } }
    if (m.p && wet && !m.stun && W.chargeAt(m.x, m.z) > 0.1) hurt(m, 9, null);
    if (m.life <= 0) { CC.fx.dust(m.x, m.y + 0.3, m.z, 4, 0xf0bca6); return true; }
    return false;
  }

  /* ---------- attacks ---------- */
  function toss(p, m, speed, size, tag, hit) {
    const s = CC.bodies.spawn({ shape: 'sphere', size, pos: v.fromArray(m.o), vel: w.fromArray(m.d).multiplyScalar(speed), mat: 'stone', life: 4, owner: p.id, tag }); if (!s) return; s.hidden = true;
    s.onHit = (body, h) => { if (body.done) return; body.done = true; hit(h, h.other && h.other.input ? h.other : null); if (h.other && h.other.half) CC.bodies.hitBlock(h.other, 20, w.fromArray(m.d), p.id); delayed.push({ t: 0, fn: () => CC.bodies.remove(body) }); };
    flying.push({ s, p, tag, c: TINTS[Math.floor(Math.random() * 4)] });
  }
  Object.assign(DO, {
    bop(p, m) { // a tiny Clawd, thrown. It gets up and joins in
      snd('throw', m.o[0], m.o[1], m.o[2], 0.7, 1.7);
      for (const s of [0, -0.1, 0.1]) { const c = Math.cos(s), k = Math.sin(s), d = [m.d[0] * c - m.d[2] * k, m.d[1], m.d[0] * k + m.d[2] * c]; toss(p, { o: m.o, d }, 28, 0.24, 'bop', (h, q) => {
        if (q) { CC.damage(q, D('haiku', 0), { owner: p.id, kind: 'swarm', x: m.o[0], y: h.y, z: m.o[2] }); shove(q, m.d, 3, 1); } snd('thud', h.x, h.y, h.z, 0.5, 2);
        const x = h.x - m.d[0] * 0.4, z = h.z - m.d[2] * 0.4; add({ x, z, y: h.y, vx: -m.d[0] * 3, vz: -m.d[2] * 3, vy: 5, air: true, spin: 9, p, bite: CC.mint(p.id).k }); // thrown at 10x speed, each one bites a tenth as hard, like every other sped-up attack
      }); }
    },
swarm(p, m) { // all of them pile up into one big Clawd, and it is here to stay. Later swarms feed it
      const k = Math.min(CC.NIBBLE.max, Math.max(0, m.k | 0)) + CC.GIANT.seed; let g = giant(p); const own = minis.filter(q => q.p === p); snd('catch', m.o[0], m.o[1], m.o[2], 1, 0.7); snd('bigboom', m.o[0], m.o[1], m.o[2], 0.6, 1.6);
      if (!g) { giants.push(g = { p, big: true, n: 0, x: m.o[0] + m.d[0] * 2, z: m.o[2] + m.d[2] * 2, y: m.o[1], yaw: 0, hp: 1, sore: 0, dizzy: 0, cd: 1.5, wind: 0, step: 0, pop: 0, w: 0.5, H: 0.4, from: [] }); CC.keepIn(g, 1); }
      g.from = own.slice(0, 80).map(q => ({ x: q.x, y: q.y, z: q.z, c: q.c })); g.t = 0; minis = minis.filter(q => q.p !== p); offT = null; g.n += k; g.might = (g.might || 0) + CC.GIANT.seed + (k - CC.GIANT.seed) * (own.length ? own.reduce((n, q) => n + (q.bite || 1), 0) / own.length : 1); g.pop = 1; CC.foam.react(p.id, 'giant', 'Giant Clawd: ' + g.n + ' strong!', '#d97757'); if (p !== CC.me && CC.state === 'play') CC.ui.toast('A giant Clawd is coming!', '#d97757'); CC.fx.catchRing(g.x, g.y + 0.5, g.z, 0xf0a58a); CC.fx.shake(0.3);
    },
    whip(p, m) { // Bloom fights up close: it lunges and lashes everything in front of it
      snd('throw', m.o[0], m.o[1], m.o[2], 0.8, 1.5); whips.push({ p, d: m.d, t: 0, s: (K.lash = -(K.lash || 1)), bow: CC.haste(p) > 3 ? 0.5 + Math.random() * 0.8 : 0, u: Math.random() }); /* bow: in a flurry the vines curve out and close in on the target from all sides, instead of sweeping past it */ const at = new THREE.Vector3().fromArray(m.o); let got = 0;
      for (const q of CC.marks(p)) {
        if (!q.alive || q.hp <= 0) continue; v.set(q.pos.x, CC.clamp(at.y, q.pos.y + 0.2, q.pos.y + q.height), q.pos.z).sub(at); const l = v.length() || 1; if (l - q.radius > WHIP) continue; v.multiplyScalar(1 / l); if (l > 1.4 && v.x * m.d[0] + v.y * m.d[1] + v.z * m.d[2] < 0.72) continue;
        const h = trace(at, v.clone(), l + 0.5, p, 0.2); if (h.kind !== 'player' || h.player !== q) continue;
        CC.damage(q, D('bloom', 0), { owner: p.id, kind: 'plant', x: m.o[0], y: m.o[1], z: m.o[2] }); shove(q, m.d, q.isHuman ? 1 : 3, 0.5); if (!(Math.abs(CC.time - (q.petalT || -9)) < 0.25)) { q.petalT = CC.time; CC.fx.dust(q.pos.x, q.pos.y + 0.7, q.pos.z, 5, 0xf58fb0); } got = 1; // at top speed the petals used to hide everything
      }
      for (const n of mob()) if (n.p && n.p !== p && Math.hypot(n.x - m.o[0] - m.d[0] * 2, n.z - m.o[2] - m.d[2] * 2) < 2.2 + (n.w || 0)) hurt(n, 2, p.id);
      const x = m.o[0] + m.d[0] * 2.4, y = m.o[1] + m.d[1] * 2.4, z = m.o[2] + m.d[2] * 2.4; CC.env.by(p.id); CC.bodies.blast(x, y, z, 1.4, 60); CC.env.by(null); CC.combos.shatter(x, z, 1.3);
      if (p.isRemote || p.hp <= 0) return; if (got) p.hp = Math.min(p.maxHp, p.hp + D('bloom', 0) * 0.3 * CC.might(p.id));
      let near = 9; for (const q of CC.foes(p)) if (q.alive && q.hp > 0) near = Math.min(near, Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z)); const go = CC.clamp(12 - p.vel.x * m.d[0] - p.vel.z * m.d[2], 0, 6); if (near > 2) { p.vel.x += m.d[0] * go; p.vel.z += m.d[2] * go; } // lunges do not add up past 12 m/s, or potions throw it into the sea
    },
    bramble(p, m) { const wet = CC.map !== 'hell' && CC.world.waterDepth(m.at[0], m.at[2]) > 0.04; brambles.push({ p, pw: CC.mint(p.id), x: m.at[0], z: m.at[2], t: 0, R: wet ? 5.4 : 3.9, fire: 0, k: Math.floor(m.at[0] * 7 + m.at[2] * 13) }); snd('rock', m.at[0], m.at[1], m.at[2], 0.6, 1.6); CC.env.plant(p.id, m.at[0], m.at[2]); if (wet) CC.foam.react(p.id, 'grow', 'Watered brambles!', '#8fd0a0'); },
    nova(p, m) { // the aim locks here, and both screens draw the ground it will burn
      const l = Math.hypot(m.d[0], m.d[2]) || 1, y = CC.clamp(m.d[1], -0.12, 0.08), k = Math.sqrt(1 - y * y); p.novaD = [m.d[0] / l * k, y, m.d[2] / l * k]; p.nova = NOVA.charge + NOVA.fire; p.novaPw = CC.mint(p.id); p.novaN = 0; p.novaT = 0;
      snd('wave', m.o[0], m.o[1], m.o[2], 1, 0.4); snd('thunder', m.o[0], m.o[1], m.o[2], 1, 0.4); if (p !== CC.me && CC.state === 'play') CC.ui.toast(CC.coop && !p.boss ? 'Your friend is charging a Supernova!' : 'SUPERNOVA INCOMING', '#ff5a2c');
    },
    ray(p, m) { // one pulse of the giant cone. The shooter's screen sends its line, so both screens melt the same canyon
      const W = CC.world, at = new THREE.Vector3().fromArray(m.o), f = new THREE.Vector3().fromArray(m.d), third = (m.k | 0) !== 1 && Math.random() < 0.4; let far = NOVA.range;
      for (let s = 2.5; s < NOVA.range; s += wide(s) * 0.7) { // nothing stops it
        const x = at.x + f.x * s, y = at.y + f.y * s, z = at.z + f.z * s, R = wide(s); if (!CC.inside(x, z, -R * 0.5)) { far = s; break; }
        if (W.waterDepth(x, z) > 0.03) W.boil(x, z, R, 0.6); W.melt(x, z, R, NOVA.melt, y - R * 0.8); if (third || m.k === 1) W.addFire(x, z, R * 0.9, 8, p.id);
        if (Math.random() < 0.6) { const a = rnd(-R, R); CC.fx.flame(v.set(x - f.z * a, W.surface(x, z) + 0.5, z + f.x * a), w.set(rnd(-3, 3), rnd(5, 13), rnd(-3, 3)), 1.6); } if (Math.random() < 0.3) CC.fx.smoke(v.set(x, y, z), w.set(rnd(-2, 2), 8, rnd(-2, 2)), 3, true);
        if (Math.random() < 0.3) CC.bodies.blast(x, y - 0.5, z, Math.min(6, R), 170); CC.combos.shatter(x, z, R); CC.foam.light(x, y, z, R, p.id);
      }
      const end = at.clone().addScaledVector(f, far), hits = (q, x, y, z, r) => { v.set(x, y, z).sub(at); const s = v.dot(f); return s > 0 && s < far + 1 && v.addScaledVector(f, -s).length() < wide(s) + r; }; novas = novas.filter(n => n.p !== p); novas.push({ a: at, f, far, t: 0.34, p });
      for (const q of CC.marks(p)) {
        if (!q.alive || q.hp <= 0 || !hits(q, q.pos.x, q.pos.y + q.height * 0.5, q.pos.z, q.radius)) continue; CC.damage(q, D('lumen', 1) / NOVA.pulses, { owner: p.id, kind: 'light', x: at.x, y: at.y, z: at.z }); shove(q, m.d, q.isHuman ? 1 : 3, 0.6); if (!q.isRemote && !q.boss && q.wet < 0.6) { q.burn = Math.max(q.burn, 4); q.burnOwner = p.id; }
      }
      for (const n of mob()) if (n.p && n.p !== p && hits(n, n.x, n.y + 0.3, n.z, 0.4)) hurt(n, 9, p.id);
      CC.env.by(p.id); let left = 26; for (const b of CC.bodies.blocks.slice()) if (b.alive && hits(b, b.x, b.y, b.z, b.half)) { if (b.mat === 'wood') CC.bodies.ignite(b); if (left-- > 0) CC.bodies.hitBlock(b, 900, w.copy(f), p.id); } CC.env.by(null);
      CC.fx.flashLight(end.x, end.y + 1, end.z, 0xfff4dc, 22, 0.3); CC.fx.flashLight(at.x + f.x * 7, at.y + 3, at.z + f.z * 7, 0xffffff, 18, 0.25); CC.fx.shake(0.75); snd('zap', at.x, at.y, at.z, 1, 0.3); snd('boom', end.x, end.y, end.z, 1, 0.45);
      if (m.k === 1) finale(p, at, f, far, end);
    },
  });
  Object.assign(K.TYPES, { haiku: ['bop', 'swarm'], sonnet: ['chord', 'drop'], bloom: ['whip', 'bramble'], lumen: [null, 'nova'] });
  // The last pulse: a blast where the beam ended, then the whole canyon erupts from end to end
  function finale(p, at, f, far, end) {
    const id = p.id, W = CC.world, e = { x: end.x, z: end.z }; CC.keepIn(e, 2);
    delayed.push({ t: 0.12, fn: () => { CC.explode({ x: e.x, y: Math.max(end.y, W.surface(e.x, e.z) + 0.3), z: e.z, radius: 10, dmg: 24, impulse: 15, kind: 'fire', atk: 'lumen', owner: id }); W.melt(e.x, e.z, 8, 1.5); W.addFire(e.x, e.z, 8, 12, id); CC.post.shock(e.x, end.y + 1, e.z, 14); CC.fx.shake(1); snd('bigboom', e.x, end.y, e.z, 1, 0.35); CC.volcano.light(p, e.x, e.z); } });
    for (let s = 5, i = 0; s < far - 3; s += wide(s) * 0.9, i++) { const x = at.x + f.x * s, z = at.z + f.z * s, R = Math.min(8, wide(s)); delayed.push({ t: 0.35 + i * 0.16, fn: () => {
      const y = W.surface(x, z); CC.explode({ x, y: y + 0.4, z, radius: R, dmg: 8, impulse: 11, kind: 'fire', atk: 'lumen', owner: id }); CC.post.shock(x, y + 1, z, R); CC.fx.shake(0.5);
      for (let k = 0; k < 12; k++) CC.fx.flame(v.set(x + rnd(-R, R) * 0.6, y + 0.3, z + rnd(-R, R) * 0.6), w.set(rnd(-2, 2), 9 + k * 1.6, rnd(-2, 2)), 1.7); CC.fx.smoke(v.set(x, y + 1, z), w.set(0, 7, 0), 3.4, true); } }); }
    CC.foam.react(id, 'hell', 'HELL ON EARTH!', '#ff5a2c');
  }
  const WHIP = 4.2, NOVA = { charge: 6, fire: 2.8, pulses: 14, range: 56, melt: 1.1 }, wide = s => 1.8 + s * 0.3; let doom = 0;
  // Is this spot in the cone somebody is about to burn?
  function inCone(p, x, z, r) { if (!(p.nova > 0) || !p.novaD) return false; const l = Math.hypot(p.novaD[0], p.novaD[2]) || 1, fx = p.novaD[0] / l, fz = p.novaD[2] / l, X = x - p.pos.x, Z = z - p.pos.z, s = X * fx + Z * fz; return s > 0 && s < NOVA.range && Math.abs(X * fz - Z * fx) < wide(s) + r; }
  // The quickest way out of a cone, for trainers and computer players. They need a moment to understand what is coming
  CC.dodge = q => {
    const id = q.isHuman ? q.side : q.id; for (const p of CC.players) { if (p === q || !(p.nova > 0) || p.novaT < (q.isHuman ? 1.5 : 1.7) || !inCone(p, q.pos.x, q.pos.z, 1.2)) continue; if (CC.ally(p.id, CC.players[id])) continue;
      const fx = p.novaD[0], fz = p.novaD[2], side = (q.pos.x - p.pos.x) * -fz + (q.pos.z - p.pos.z) * fx, k = side >= 0 ? 1 : -1; let x = -fz * k, z = fx * k; if (!CC.inside(q.pos.x + x * 3, q.pos.z + z * 3, 0.8)) { x = -fx; z = -fz; } return { x, z }; } return null;
  };
  // The giant cone: rooted to the spot, aim locked, gathering light. Only a knockout stops it
  function charge(p, dt) {
    if (!(p.nova > 0)) return; const was = p.nova; p.nova -= dt; p.novaT = (p.novaT || 0) + dt;
    if (!p.alive || p.hp <= 0 || p.crabs[p.cur] !== 'lumen') { p.nova = 0; return; }
    for (const q of CC.targets()) if (!q.isRemote && !q.boss && q !== p && q.alive && !CC.ally(p.id, q) && (q.isHuman ? q.side : q.id) !== p.id && inCone(p, q.pos.x, q.pos.z, 0)) q.slowT = Math.max(q.slowT || 0, 0.15); // the light is heavy
    if (p.nova > NOVA.fire) {
      const m = p.muzzle, g = 1 - (p.nova - NOVA.fire) / NOVA.charge; CC.fx.shake(0.04 + g * g * 0.3); if (Math.floor(p.novaT * (1 + g * 3)) !== Math.floor((p.novaT - dt) * (1 + g * 3))) { snd('wave', p.pos.x, p.pos.y, p.pos.z, 0.5 + g * 0.5, 0.5 + g * 1.5); CC.post.shock(p.pos.x, p.pos.y + 1.5, p.pos.z, 3 + g * 5); }
      if (Math.random() < 0.25 + g * 0.5) { const a = rnd(0, 6.28), R = 3 + g * 3; CC.fx.flame(v.set(m.x + Math.cos(a) * R, m.y + rnd(-0.5, 3), m.z + Math.sin(a) * R), w.set(-Math.cos(a) * R * 2.2, 1.5, -Math.sin(a) * R * 2.2), 0.7); } if (Math.random() < 0.8) CC.fx.sparks(m.x + rnd(-3, 3), m.y + rnd(0, 4), m.z + rnd(-3, 3), 3, g > 0.5 ? 0xff7a2a : 0xfff0b0); return;
    }
    if (was > NOVA.fire) { snd('bigboom', p.pos.x, p.pos.y, p.pos.z, 1, 0.5); snd('thunder', p.pos.x, p.pos.y, p.pos.z, 1, 0.5); CC.post.shock(p.pos.x, p.pos.y + 0.7, p.pos.z, 14); CC.fx.shake(1); CC.world.melt(p.pos.x, p.pos.z, 2, 0.1); }
    p.altGlow = 1; if (p.isRemote || p.novaN >= NOVA.pulses || NOVA.fire - p.nova < p.novaN * NOVA.fire / NOVA.pulses) return;
    p.novaN++; CC.eye(p, eye); const r = n => +n.toFixed(3), d = p.novaD; CC.withPower(p.novaPw, () => K.act(p, 'ray', { o: [r(eye.x + d[0] * 0.9), r(eye.y + d[1] * 0.9), r(eye.z + d[2] * 0.9)], d: d.map(r), k: p.novaN === NOVA.pulses ? 1 : 0 }));
  }

  // Light bounces off steel and ice, and each bounce leans towards a rival it can see
  const mirror = h => { const k = h.body || h.block; return k && (k.mat === 'steel' || k.mat === 'ice') ? k : null; };
  function beam(p, dt) {
    CC.eye(p, eye); CC.aim(p, dir); const at = eye.clone(), d = dir.clone(); let from = p.muzzle.clone(), h, k, n = 0;
    p.tick = (p.tick || 0) + dt; const pulse = p.tick > 0.12; if (pulse) p.tick = 0;
    for (; n < 5; n++) {
      h = trace(at, d, n ? 18 : 28, p, 0.12, true); const end = new THREE.Vector3(h.x, h.y, h.z); beams.push({ a: from, b: end, t: 0.05, w: 0.09 });
      for (const m of mob()) if (m.p && m.p !== p) { w.set(m.x, m.y + 0.3, m.z).sub(at); const t = CC.clamp(w.dot(d), 0, at.distanceTo(end)); if (w.addScaledVector(d, -t).length() < 0.5 + (m.w || 0)) hurt(m, 8 * dt, p.id); }
      if (h.kind === 'player') { CC.damage(h.player, D('lumen', 0) * dt * (n ? 1.35 : 1), { owner: p.id, kind: 'light', x: from.x, y: from.y, z: from.z }); if (n && pulse) CC.foam.react(p.id, 'mirror', 'Trick shot!', '#ffe48a'); }
      if (!(k = mirror(h))) break;
      const c = k.pos || k; v.set(h.x - c.x, h.y - c.y, h.z - c.z); if (k.shape !== 'sphere') { const X = Math.abs(v.x), Y = Math.abs(v.y), Z = Math.abs(v.z); v.set(X > Y && X > Z ? Math.sign(v.x) : 0, Y >= X && Y > Z ? Math.sign(v.y) : 0, Z >= X && Z >= Y ? Math.sign(v.z) : 0); }
      v.normalize(); d.addScaledVector(v, -2 * d.dot(v)).normalize(); at.copy(end).addScaledVector(v, 0.12); from = end;
      for (const f of CC.foes(p)) { if (!f.alive || f.hp <= 0) continue; w.set(f.pos.x, f.pos.y + f.height * 0.5, f.pos.z).sub(at); const l = w.length(); if (l > 16 || l < 0.2) continue; w.multiplyScalar(1 / l); if (w.dot(v) < 0.05) continue; const s = trace(at, w.clone(), l + 0.4, p, 0.1); if (s.kind === 'player') { d.copy(w); break; } }
      if (Math.random() < 0.3) CC.fx.sparks(h.x, h.y, h.z, 1, 0xffffff);
    }
    if (!pulse) return; CC.fx.sparks(h.x, h.y, h.z, 2, 0xfff0b0); if (Math.random() < 0.25) snd('zap', p.pos.x, p.pos.y, p.pos.z, 0.25, 2.2);
    if (h.kind === 'ground' && Math.random() < 0.4) CC.world.addFire(h.x, h.z, 0.5, 2, p.id); if (h.kind === 'water') CC.world.boil(h.x, h.z, 0.8, 0.12); CC.foam.light(h.x, h.y, h.z, 0.6, p.id);
    if (h.body && h.body.mat === 'wood') CC.bodies.ignite(h.body); if (h.block && (h.block.mat === 'wood' || h.block.prop)) CC.bodies.hitBlock(h.block, 7, dir, p.id);
  }

  function step(dt) {
    for (const p of CC.players) charge(p, dt);
    novas = novas.filter(q => (q.t -= dt) > 0); whips = whips.filter(q => (q.t += dt) < 0.2);
    if (!settled) { settled = true; people(); } cheer = Math.max(0, cheer - dt);
    size = CC.players.map(army);
    if (size.some(n => n)) for (const b of CC.bodies.list) { // anything thrown or rolling fast bowls them over
      if (!b.alive || b.vel.lengthSq() < 80) continue; for (const m of minis) if (m.p && m.p.id !== b.owner && Math.abs(m.x - b.pos.x) < 0.65 && Math.abs(m.z - b.pos.z) < 0.65 && Math.abs(m.y + 0.3 - b.pos.y) < 0.8) hurt(m, 2, b.owner);
    }
    sort(); minis = minis.filter(m => !stepMini(m, dt)); for (const g of giants) stepGiant(g, dt); flying = flying.filter(f => f.s.alive && !f.s.done);
    beams = beams.filter(b => (b.t -= dt) > 0);
    brambles = brambles.filter(b => {
      b.t += dt; const g = Math.min(1, b.t * 2.2), R = b.R * g, id = b.p.id;
      for (const f of CC.marks(b.p)) if (f.alive && f.hp > 0 && Math.hypot(f.pos.x - b.x, f.pos.z - b.z) < R && f.pos.y < CC.world.surface(f.pos.x, f.pos.z) + 1.1) { CC.damage(f, D('bloom', 1) / 3 * dt, { pw: b.pw, owner: id, kind: 'plant', x: b.x, y: 0, z: b.z }); if (!f.isRemote) { f.slowT = Math.max(f.slowT || 0, 0.3); f.vel.x *= 1 - 2.5 * dt; f.vel.z *= 1 - 2.5 * dt; } }
      if (!b.fire) { for (let i = 0; i < 3; i++) { const a = Math.random() * 6.28, l = Math.random() * R; if (CC.world.fireAt(b.x + Math.cos(a) * l, b.z + Math.sin(a) * l) > 0.2) { b.fire = 1; b.t = Math.max(b.t, 6.4); CC.foam.react(id, 'bush', 'Burning brambles!', '#ff5a2c'); break; } } }
      else if ((b.f = (b.f || 0) - dt) < 0) { b.f = 0.3; CC.world.addFire(b.x, b.z, b.R, 4, id); }
      return b.t < 8.5;
    });
  }

  /* ---------- drawing: everything is made of little cubes ---------- */
  function box(m, x, y, z, sx, sy, sz, c, ry, rz) { const g = m === glow, n = g ? nG : nS; if (n >= m.max) return; o.position.set(x, y, z); o.rotation.set(0, ry || 0, rz || 0); o.scale.set(sx, sy, sz); o.updateMatrix(); m.setMatrixAt(n, o.matrix); m.setColorAt(n, lin(c)); if (g) nG++; else nS++; }
  function inst(g, mat, max) { const m = new THREE.InstancedMesh(g, mat, max); m.max = max; m.frustumCulled = false; m.setColorAt(0, col); CC.scene.add(m); return m; }
  function put(n, x, y, z, s, yaw, roll, hop, c) { o.position.set(x, y, z); o.rotation.set(roll, yaw, hop, 'YXZ'); o.scale.setScalar(s); o.updateMatrix(); mini.setMatrixAt(n, o.matrix); mini.setColorAt(n, lin(c)); }
  function sync() {
    if (!mini) { const cube = new THREE.BoxGeometry(1, 1, 1); mini = inst(tiny(), tinyMat(), MAX + 20); glow = inst(cube, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9 }), 1200); solid = inst(cube, new THREE.MeshStandardMaterial({ roughness: 0.9 }), 1100); mini.castShadow = solid.castShadow = mini.receiveShadow = solid.receiveShadow = true; }
    let n = 0; nG = nS = 0; const T = CC.time;
    for (const m of minis) { const st = Math.sin(T * 22 + m.ph) * m.walk; put(n++, m.x, m.y + Math.abs(st) * 0.07, m.z, m.s * Math.min(1, m.life * 2), m.yaw, m.roll || 0, st * 0.14 + (m.stun > 0 && !m.air ? Math.sin(T * 9 + m.ph) * 0.35 : 0), m.burn > 0 ? '#8a4a34' : m.c); }
    for (const g of giants) { const st = Math.sin(g.step * Math.PI) * g.walk, k = g.dizzy > 0 ? Math.min(1, (CC.GIANT.nap - g.dizzy) * 4, g.dizzy * 3) : 0, up = g.wind > 0 ? Math.sin(g.wind / 0.45 * Math.PI) * g.H * 0.3 : 0; put(n++, g.x + Math.sin(T * 50) * g.shake * 0.06, g.y + Math.abs(st) * g.H * 0.05 + up + k * g.H * 0.2, g.z, g.H / 0.45 * (1 + g.pop * 0.15 * Math.sin(T * 20)), g.yaw, -up / g.H * 0.8 - k * 1.45, st * 0.09, g.shake > 0.3 ? '#ffd9c8' : g.p.id ? '#6a9bcc' : '#d97757');
      if (g.t < 0.7) for (const f of g.from) { if (n >= MAX + 16) break; const u = g.t / 0.7, e = u * u; put(n++, f.x + (g.x - f.x) * e, f.y + (g.y + g.H * 0.5 - f.y) * e + Math.sin(u * 3.14) * 2, f.z + (g.z - f.z) * e, 1, T * 9, T * 12, 0, f.c); } if (g.dizzy > 0) for (let i = 0; i < 5; i++) { const a = T * 4 + i * 1.257; box(glow, g.x + Math.cos(a) * g.w, g.y + g.H * 0.8, g.z + Math.sin(a) * g.w, 0.2, 0.2, 0.2, '#ffe48a', a); } }
    for (const f of flying) { const s = f.s.pos; if (f.tag === 'bop' && n < mini.max) put(n++, s.x, s.y - 0.2, s.z, 1.15, T * 9, T * 14, 0, f.c);  }
    for (const b of brambles) { const g = Math.min(1, b.t * 2.2) * Math.min(1, (8.5 - b.t) * 1.5), N = b.R > 5 ? 44 : 28; for (let i = 0; i < N; i++) { const a = i * 2.4 + b.k, r = b.R * Math.sqrt((i + 0.5) / N), tall = (0.6 + H(i + b.k) * 0.9) * g, ln = H(i * 3 + b.k) * 6.28; let x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r, y = CC.world.surface(x, z);
      for (let j = 0; j < 4; j++) { box(solid, x, y + tall * 0.125, z, 0.2 - j * 0.03, tall * 0.3, 0.2 - j * 0.03, b.fire ? (j & 1 ? '#3a2a22' : '#5a3a28') : j & 1 ? '#4f8f5c' : '#6fb27c', ln); y += tall * 0.25; x += Math.cos(ln + Math.sin(T * 2 + i) * 0.4) * 0.13 * j; z += Math.sin(ln + Math.sin(T * 2 + i) * 0.4) * 0.13 * j; }
      if (i % 3 === 0 && !b.fire) { box(solid, x, y, z, 0.34 * g, 0.12, 0.34 * g, '#f58fb0', ln); box(solid, x, y + 0.07, z, 0.14 * g, 0.12, 0.14 * g, '#ffe48a', ln); } } }
    for (const q of whips) { // a sweeping vine with a flower on the end
      const k = q.t / 0.2, yaw = Math.atan2(q.d[0], q.d[2]), m = q.p.muzzle; for (let i = 1; i <= 9; i++) { const r = i * 0.46, arch = Math.sin(i / 9 * Math.PI), a = yaw + q.s * (q.bow ? q.bow * arch * (1 - k * 0.5) : (k - 0.5) * 2.2 - i * 0.06), x = m.x + Math.sin(a) * r, z = m.z + Math.cos(a) * r, y = m.y + q.d[1] * r + Math.sin(i * 0.7) * 0.15 + (q.bow ? arch * (q.u * 2.4 - 0.4) : 0); if (i < 9) box(solid, x, y, z, 0.17, 0.17, 0.5, i & 1 ? '#4f8f5c' : '#6fb27c', a); else { box(solid, x, y, z, 0.62, 0.2, 0.62, '#f58fb0', a); box(glow, x, y, z, 0.26, 0.3, 0.26, '#ffe48a', a); } }
    }
    for (const p of CC.players) if (p.nova > 0 && p.alive && p.novaD) {
      const c = CC.clamp((NOVA.charge + NOVA.fire - p.nova) / NOVA.charge, 0, 1), m = p.muzzle, k = 0.3 + c * c * 2.9 + Math.sin(T * 40) * 0.08 * (1 + c), up = 0.4 + c * 4.2; for (let i = 0; i < 4; i++) box(glow, m.x, m.y + up, m.z, k * (1 - i * 0.2), k * (1 - i * 0.2), k * (1 - i * 0.2), ['#ffb648', '#ffe6a8', '#fffaf0', '#ffffff'][i], T * (2 + i * 2) * (1 + c), T * 2 + i); // a small sun
      if (p.nova < NOVA.fire * 0.4) continue; const W = CC.world, l = Math.hypot(p.novaD[0], p.novaD[2]) || 1, fx = p.novaD[0] / l, fz = p.novaD[2] / l, yaw = Math.atan2(fx, fz), hot = 0.5 + 0.5 * Math.sin(T * (5 + c * 16)); // the ground it is about to burn, on both screens
      const spot = (s, a, w1, l1, h, col) => { const x = p.pos.x + fx * s + fz * a, z = p.pos.z + fz * s - fx * a; if (CC.inside(x, z, 0)) box(glow, x, W.surface(x, z) + h * 0.5 + 0.08, z, w1, h, l1, col, yaw); };
      for (let s = 1.5; s < NOVA.range; s += 1.7) for (const e of [-1, 1]) spot(s, e * wide(s), 0.3, 1.3, 0.18 + c * 0.9 * (0.6 + 0.4 * Math.sin(T * 9 - s * 0.6)), hot > 0.5 ? '#ff3a1e' : '#ff8a3a');
      for (let i = 0; i < 4; i++) { const s = ((T * (7 + c * 14) + i * NOVA.range / 4) % NOVA.range) + 1, R = wide(s); for (let a = -R + 0.6; a < R; a += 1.5) spot(s, a, 1.1, 0.35, 0.1, '#ff5a2c'); }
    }
    for (const q of novas) { const k = Math.min(1, q.t * 6); // a widening cone of boxes
      for (let s = 0.6; s < q.far; ) { const step = Math.max(1.6, wide(s) * 0.8), mid = s + step / 2, R = wide(mid) * (1 + Math.sin(T * 50 - mid) * 0.07) * k; if (nG + 6 >= glow.max) break;
        for (const [e, c, u] of [[1, '#ffd27a', 0], [1, '#ffe3a6', 0.785], [0.86, '#fff6dc', 0.4], [0.7, '#ffffff', 0], [0.45, '#ffffff', 0.4]]) { o.position.copy(q.a).addScaledVector(q.f, mid); o.up.set(0, 1, 0); o.lookAt(v.copy(q.a).addScaledVector(q.f, q.far + 9)); o.rotateZ(T * (6 - e * 3) + mid * 0.25 + u); const S = R * 1.55 * e; o.scale.set(S, S, step * 1.06); o.updateMatrix(); glow.setMatrixAt(nG, o.matrix); glow.setColorAt(nG++, lin(c)); } s += step; } }
    for (const b of beams) { if (nG >= glow.max) break; v.copy(b.b).sub(b.a); const l = v.length(); if (l < 0.05) continue; o.position.copy(b.a).addScaledVector(v, 0.5); o.up.set(0, 1, 0); o.lookAt(b.b); const q = b.w * (1 + Math.sin(T * 60) * 0.25); o.scale.set(q, q, l); o.updateMatrix(); glow.setMatrixAt(nG, o.matrix); glow.setColorAt(nG++, lin('#fff6cf')); }
    mini.count = n; glow.count = nG; solid.count = nS; for (const m of [mini, glow, solid]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  function reset() { minis = []; giants = []; offT = null; flying = []; brambles = []; whips = []; novas = []; beams = []; doom = 0; settled = false; cheer = 0; }
  // While one is charging or firing, the whole sky goes dark and red
  let white = 0, flare = null, sky = null, night = null, warn = null, said = '';
  CC.glare = () => white;
  CC.doom = dt => {
    let blaze = 0; for (const p of CC.players) if (p.nova > 0 && p.nova < NOVA.fire && p.alive) blaze = Math.max(blaze, p.nova > NOVA.fire - 0.25 ? 1 : 0.42);
    white += (blaze - white) * Math.min(1, dt * (blaze > white ? 14 : 2.2)); if (!flare) { flare = document.createElement('div'); flare.id = 'flare'; flare.setAttribute('aria-hidden', 'true'); document.body.insertBefore(flare, document.getElementById('hud')); } flare.style.opacity = white < 0.01 ? 0 : white.toFixed(3); // one long white-out, never a strobe
    let want = 0; for (const p of CC.players) if (p.nova > 0 && p.alive) want = Math.max(want, p.nova > NOVA.fire ? 0.75 * (1 - (p.nova - NOVA.fire) / NOVA.charge) : 0.25);
    doom += (want - doom) * Math.min(1, dt * (want > doom ? 6 : 1.3)); if (!sky) { sky = document.createElement('div'); sky.id = 'doom'; sky.setAttribute('aria-hidden', 'true'); document.body.insertBefore(sky, document.getElementById('hud')); }
    sky.style.opacity = doom < 0.01 ? 0 : doom.toFixed(3);
    if (!night) { night = document.createElement('div'); night.id = 'blackout'; night.setAttribute('aria-hidden', 'true'); document.body.insertBefore(night, document.getElementById('hud')); }
    night.style.opacity = CC.me && CC.me.dizzy > 0 && CC.state === 'play' ? Math.min(1, CC.me.dizzy * 2).toFixed(2) : 0; if (!warn) { warn = document.createElement('div'); warn.id = 'zone'; warn.setAttribute('role', 'alert'); document.body.appendChild(warn); }
    const me = CC.me, by = me && CC.state === 'play' ? CC.players.find(p => p !== me && p.nova > 0 && !CC.ally(p.id, me)) : null, you = by && !me.out && me.hp > 0 && inCone(by, me.pos.x, me.pos.z, me.radius), them = by && me.human && me.human.alive && inCone(by, me.human.pos.x, me.human.pos.z, 0.7);
    const say = you ? 'BLAST ZONE. RUN!' : them ? 'YOUR TRAINER IS IN THE BLAST ZONE!' : ''; if (say !== said) { said = say; warn.textContent = say; warn.className = say ? 'on' : ''; } return doom;
  };
  CC.pals = { step, sync, reset, beam, cook, fry, match, tiny, tinyMat, TINTS, lin, launch, giant, ease, count: () => minis.length, army };
})();
