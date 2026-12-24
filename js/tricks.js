// Five crabs that change how everything else behaves: Warp (portals), Slick (oil), Jelly (trampolines), Shade (trading places) and Comet (meteors).
(() => {
  'use strict';
  const CC = window.CC, { DO, TYPES, act, trace, D, shove, delayed, snd, twisters, wells } = CC.weapons.kit;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), o3 = new THREE.Object3D();
  const COL = { bolt: ['#5ee0d0', '#f7b267'], tar: ['#2a2530', '#6b5a78'], ball: ['#ff8fc0', '#ffd6e8'], shadow: ['#3b3357', '#b69cff'], star: ['#ffe9a8', '#8fb4ff'] };
  const OILS = 70, PADS = 5, LIT = 9;
  let flying = [], portals = {}, oils = [], pads = [], geysers = [], falls = [], mesh = null, leak = 0, look = 0, boltN = 0;
  const react = (o, k, t, c) => CC.foam.react(o, k, t, c);
  const mine = (q, id) => (q.isHuman ? q.side : q.id) === id;
  const up = q => q.alive && q.hp > 0;
  const rnd = (x, z, n) => { const s = Math.sin(x * 127.1 + z * 311.7 + n * 74.7) * 43758.5; return s - Math.floor(s); }; // the same on both screens
  const hidden = (q, x, y, z) => { if (q.isRemote) return; q.pos.set(x, Math.max(y, CC.world.height(x, z)) + 0.05, z); q.onGround = false; q.jumped = 0.2; };
  // The closest rival a shot could be aimed at
  function prey(id, x, z, R) { const p = CC.players[id]; let b = null, bd = R; if (p) for (const q of CC.foes(p)) if (up(q)) { const l = Math.hypot(q.pos.x - x, q.pos.z - z); if (l < bd) { bd = l; b = q; } } return b; }
  function aimAt(s, id, x, y, z) { const q = prey(id, x, z, 20), sp = s.vel.length(); if (!q) return false; w.set(q.pos.x - x, q.pos.y + q.height * 0.55 - y, q.pos.z - z); const l = w.length() || 1; w.y += 0.5 * CC.G * (l / (sp || 1)) * (l / (sp || 1)); s.vel.copy(w.normalize()).multiplyScalar(sp); return true; }

  // ---------------------------------------------------------------- thrown things
  function toss(p, m, kind, speed, size, hit, life) {
    const s = CC.bodies.spawn({ shape: 'sphere', size, pos: v.fromArray(m.o), vel: w.fromArray(m.d).multiplyScalar(speed), mat: 'stone', life: life || 4, owner: p.id, tag: kind }); if (!s) return null; s.hidden = true;
    s.onHit = (body, h) => {
      if (body.done) return; const q = h.other && h.other.input ? h.other : null; if (hit(h, q, body) === true) return; body.done = true;
      if (h.other && h.other.half) CC.bodies.hitBlock(h.other, 25, w.fromArray(m.d), p.id); delayed.push({ t: 0, fn: () => CC.bodies.remove(body) });
    };
    flying.push({ s, kind, r: size, n: boltN++ }); return s;
  }
  const strike = (p, q, id, k, h, m, kind) => CC.damage(q, D(id, 0) * k, { owner: p.id, kind, atk: id, x: m.o[0], y: h.y, z: m.o[2] });

  Object.assign(DO, {
    // ---- Warp
    bolt(p, m) {
      snd('zap', m.o[0], m.o[1], m.o[2], 0.5, 1.8);
      toss(p, m, 'bolt', 34, 0.22, (h, q) => { CC.fx.sparks(h.x, h.y, h.z, 9, 0x7ff0e0); if (!q) return; strike(p, q, 'warp', 1, h, m, 'rift');
        let near = null, bd = 9; for (const i in portals) for (const g of portals[i]) { const l = Math.hypot(g.x - q.pos.x, g.z - q.pos.z); if (l < bd && l > 1) { bd = l; near = g; } } // knocks them towards an open portal
        if (near && !mine(q, p.id)) shove(q, [(near.x - q.pos.x) / bd, 0, (near.z - q.pos.z) / bd], q.isHuman ? 5 : 9, 3); else shove(q, m.d, 3, 1); });
    },
    portal(p, m) {
      const L = portals[p.id] || (portals[p.id] = []), g = { x: m.at[0], z: m.at[2], id: p.id, t: 0, n: boltN++ }; L.push(g); if (L.length > 2) L.shift();
      const y = CC.world.surface(g.x, g.z); snd('catch', g.x, y, g.z, 1, 0.6); CC.fx.catchRing(g.x, y + 1, g.z, 0x5ee0d0); CC.post.shock(g.x, y + 1, g.z, 4);
      for (const q of CC.marks(p)) { const l = Math.hypot(q.pos.x - g.x, q.pos.z - g.z); if (up(q) && l < 2.4 + q.radius && Math.abs(q.pos.y - y) < 2.5) { CC.damage(q, D('warp', 1), { owner: p.id, kind: 'rift', atk: 'warp', x: g.x, y, z: g.z }); shove(q, [0, 0, 0], 0, 5); q.warpT = 0.35; } }
      if (L.length === 1 && p === CC.me) CC.ui.toast('One portal open. Place another to link them', '#5ee0d0');
      if (L.length === 2) react(p.id, 'portal', 'Portals linked!', '#5ee0d0');
    },
    // ---- Slick
    glob(p, m) {
      snd('splash', m.o[0], m.o[1], m.o[2], 0.6, 0.6);
      toss(p, m, 'tar', 25, 0.26, (h, q) => { CC.fx.dust(h.x, h.y, h.z, 7, 0x3a3340); if (q) { strike(p, q, 'slick', 1, h, m, 'tar'); if (!q.isRemote && !q.boss) q.slowT = Math.max(q.slowT || 0, 1.1); q.tar = 6; } spill(h.x, h.z, 1.25, p.id); });
    },
    gusher(p, m) { geysers.push({ p, x: m.at[0], z: m.at[2], t: 0, n: 0, lit: false }); snd('rock', m.at[0], m.at[1], m.at[2], 0.8, 0.6); },
    // ---- Jelly
    bouncer(p, m) {
      let left = 5, k = 1; const seen = new Map(); snd('throw', m.o[0], m.o[1], m.o[2], 0.8, 1.3);
      toss(p, m, 'ball', 27, 0.27, (h, q, s) => {
        snd('thud', h.x, h.y, h.z, 0.7, 1.7 + k * 0.15); CC.fx.dust(h.x, h.y, h.z, 4, 0xffa9cf);
        if (q && !(seen.get(q) > CC.time - 0.4)) { seen.set(q, CC.time); strike(p, q, 'jelly', Math.min(1.75, k), h, m, 'bounce'); shove(q, m.d, 4, 2); left -= 1; }
        if (--left <= 0) return false; k += 0.25; // each bounce hits harder
        const sp = Math.max(17, s.vel.length() * 0.95), x = h.x + h.nx * 0.35, y = h.y + h.ny * 0.35, z = h.z + h.nz * 0.35;
        v.copy(s.vel); const n = v.x * h.nx + v.y * h.ny + v.z * h.nz; if (n < 0) { v.x -= 2 * n * h.nx; v.y -= 2 * n * h.ny; v.z -= 2 * n * h.nz; } if (v.lengthSq() < 1) v.set(h.nx, h.ny + 0.4, h.nz); v.normalize().multiplyScalar(sp); const vx = v.x, vy = Math.max(v.y, h.ny > 0.5 ? 4 : v.y), vz = v.z;
        delayed.push({ t: 0, fn: () => { if (!s.alive) return; s.pos.set(x, y, z); s.vel.set(vx, vy, vz); if (!q) aimAt(s, p.id, x, y, z); s.hitDone = false; CC.bodies.wake(s); } }); return true;
      }, 7);
    },
    pad(p, m) {
      const own = pads.filter(b => b.id === p.id); if (own.length >= PADS) pads.splice(pads.indexOf(own[0]), 1);
      const b = { x: m.at[0], z: m.at[2], id: p.id, t: 0, heat: 0, sq: 1, zap: 0 }; pads.push(b); const y = CC.world.surface(b.x, b.z); snd('splash', b.x, y, b.z, 0.7, 1.6); CC.fx.catchRing(b.x, y + 0.3, b.z, 0xff8fc0);
      for (const q of CC.marks(p)) if (up(q) && Math.hypot(q.pos.x - b.x, q.pos.z - b.z) < 2.2 + q.radius && Math.abs(q.pos.y - y) < 2) { CC.damage(q, D('jelly', 1), { owner: p.id, kind: 'bounce', atk: 'jelly', x: b.x, y, z: b.z }); }
    },
    // ---- Shade
    dark(p, m) {
      snd('wave', m.o[0], m.o[1], m.o[2], 0.4, 1.9);
      toss(p, m, 'shadow', 32, 0.24, (h, q) => { CC.fx.dust(h.x, h.y, h.z, 7, 0x4b4270); if (!q) return; strike(p, q, 'shade', 1, h, m, 'shadow'); if (!q.isHuman && !q.isRemote && !q.boss && !(q.boost > 0)) q.energy = Math.max(0, q.energy - 9); if (!p.isRemote && !mine(q, p.id)) p.energy = Math.min(100, p.energy + 5); });
    },
    swap(p, m) { // only the thrower's screen decides whom it caught
      if (p.isRemote) return; const h = trace(v.fromArray(m.o).clone(), w.fromArray(m.d).clone(), 26, p, 0.75), q = h.kind === 'player' && !h.player.boss && !mine(h.player, p.id) ? h.player : null, at = [p.pos.x, p.pos.y, p.pos.z].map(n => +n.toFixed(2));
      if (q) return act(p, 'trade', { o: [q.pos.x, q.pos.y, q.pos.z].map(n => +n.toFixed(2)), d: [0, 0, 1], at, k: q.isHuman ? 1 : 0 });
      const far = h.kind === 'player' && h.player.boss ? h.t + h.player.radius * 2 + 1.5 : Math.max(0, Math.min(h.t - 0.8, 9)), e = { x: p.pos.x + m.d[0] * far, z: p.pos.z + m.d[2] * far }; CC.keepIn(e, 0.8); // nobody there: a short step through the shadows, right behind a boss
      act(p, 'trade', { o: [e.x, Math.max(CC.world.height(e.x, e.z), p.pos.y + m.d[1] * far), e.z].map(n => +n.toFixed(2)), d: [0, 0, 1], at, k: 2 });
    },
    trade(p, m) {
      if (!Array.isArray(m.at)) return; const f = CC.foeOf(p), q = m.k === 2 || !f || f.boss ? null : m.k === 1 ? f.human : f, W = CC.world, a = m.at, b = m.o;
      for (const s of [a, b]) { CC.fx.dust(s[0], s[1] + 0.6, s[2], 14, 0x4b4270); CC.fx.catchRing(s[0], s[1] + 0.6, s[2], 0xb69cff); snd('wave', s[0], s[1], s[2], 0.7, 1.4); }
      hidden(p, b[0], b[1], b[2]); if (!p.isRemote) { p.vel.y = Math.max(p.vel.y, 1); if (q && p === CC.me) CC.debug.cam.yaw += Math.PI; } if (!q || !up(q)) return;
      hidden(q, a[0], a[1], a[2]); if (!q.isRemote) { q.vel.set(0, 0, 0); q.slowT = Math.max(q.slowT || 0, 0.6); }
      CC.damage(q, D('shade', 1), { owner: p.id, kind: 'shadow', atk: 'shade', x: b[0], y: b[1], z: b[2] });
      const bad = W.fireAt(a[0], a[2]) > 0.15 || W.chargeAt(a[0], a[2]) > 0.1 || CC.foam.at(a[0], a[2], -1) || falls.some(k => Math.hypot(k.x - a[0], k.z - a[2]) < 4) || W.moltenAt(a[0], a[2]) > 0.2;
      react(p.id, bad ? 'trap' : 'trade', bad ? 'Right into the trap!' : 'Traded places!', '#b69cff');
    },
    // ---- Comet
    star(p, m) {
      snd('zap', m.o[0], m.o[1], m.o[2], 0.35, 2.2);
      toss(p, m, 'star', 38, 0.2, (h, q) => { CC.fx.sparks(h.x, h.y, h.z, 12, 0xffe9a8); if (!q) return; strike(p, q, 'comet', 1, h, m, 'star'); shove(q, m.d, 2, 1); if (!mine(q, p.id)) q.starT = 7; });
    },
    call(p, m) { // the thrower's screen picks the spot: a gravity well bends it, a target hit by stardust draws it in
      if (p.isRemote) return; let x = m.at[0], z = m.at[2], k = 0;
      const well = wells.find(g => Math.hypot(g.x - x, g.z - z) < 11); if (well) { x = well.x; z = well.z; k = 1; }
      else { let bd = 8; for (const q of CC.foes(p)) if (up(q) && q.starT > 0) { const l = Math.hypot(q.pos.x - x, q.pos.z - z); if (l < bd) { bd = l; x = q.pos.x + q.vel.x * 0.5; z = q.pos.z + q.vel.z * 0.5; } } }
      const e = { x, z }; CC.keepIn(e, 1); act(p, 'meteor', { at: [+e.x.toFixed(2), 0, +e.z.toFixed(2)], k });
    },
    meteor(p, m) {
      const x = m.at[0], z = m.at[2], n = m.k === 1 ? 4 : 1; if (n > 1) react(p.id, 'shower', 'Meteor shower!', '#8fb4ff'); snd('wave', x, CC.world.surface(x, z), z, 1, 0.4);
      for (let i = 0; i < n; i++) { const a = rnd(x, z, i) * 6.28, e = { x: x + (i ? Math.cos(a) * 4 : 0), z: z + (i ? Math.sin(a) * 4 : 0) }; CC.keepIn(e, 1); falls.push({ p, x: e.x, z: e.z, t: -i * 0.28, s: i ? 0.6 : 1 }); }
    },
  });
  Object.assign(TYPES, { warp: ['bolt', 'portal'], slick: ['glob', 'gusher'], jelly: ['bouncer', 'pad'], shade: ['dark', 'swap'], comet: ['star', 'call'] });

  // ---------------------------------------------------------------- oil
  function spill(x, z, r, id) {
    if (!CC.inside(x, z, 0.3)) return; const o = oils.find(o => !o.lit && Math.hypot(o.x - x, o.z - z) < 0.7); if (o) { o.r = Math.min(2.6, o.r + r * 0.25); o.t = Math.min(o.t, 1); return; }
    if (oils.length >= OILS) oils.shift(); oils.push({ x, z, r, id, t: 0, lit: 0, fuse: 0, by: id });
  }
  function light(x, z, r, by) { for (const o of oils) if (!o.lit && !o.fuse && Math.hypot(o.x - x, o.z - z) < o.r + r) { o.fuse = 0.05; o.by = by; } for (const g of geysers) if (Math.hypot(g.x - x, g.z - z) < 1.5 + r) flare(g, by); }
  function flare(g, by) { if (g.lit || g.t < 0.5) return; g.lit = true; g.by = by; react(by != null ? by : g.p.id, 'fountain', 'Fire fountain!', '#ff7a2a'); const y = CC.world.surface(g.x, g.z); CC.explode({ x: g.x, y: y + 0.6, z: g.z, radius: 3.6, dmg: 12, impulse: 8, kind: 'fire', owner: g.p.id }); }
  const flash = CC.foam.light; CC.foam.light = (x, y, z, r, by) => { light(x, z, r, by); return flash(x, y, z, r, by); }; // whatever sets foam off lights oil too: bolts, blasts, crushed wells
  function stepOil(dt, now) {
    const W = CC.world;
    for (let i = oils.length - 1; i >= 0; i--) {
      const o = oils[i]; o.t += dt;
      if (o.fuse > 0 && (o.fuse -= dt) <= 0) { // the whole slick goes up, puddle by puddle
        o.fuse = 0; o.lit = 0.01; W.addFire(o.x, o.z, o.r * 0.85, LIT, o.by); react(o.by, 'oil', 'Oil fire!', '#ff7a2a'); if (i % 2 === 0) snd('steam', o.x, W.height(o.x, o.z), o.z, 0.6, 0.6);
        const y = W.surface(o.x, o.z); for (let k = 0; k < 5; k++) CC.fx.flame(v.set(o.x + Math.cos(k * 1.26) * o.r * 0.6, y + 0.3, o.z + Math.sin(k * 1.26) * o.r * 0.6), w.set(0, 4, 0), 1);
        for (const q of CC.targets()) if (up(q) && Math.hypot(q.pos.x - o.x, q.pos.z - o.z) < o.r + 0.4 && q.pos.y < y + 1.2) { CC.damage(q, 4, { owner: o.by, kind: 'fire', x: o.x, y, z: o.z }); if (!q.isRemote) { q.burn = Math.max(q.burn, 4); q.burnOwner = o.by; } }
        for (const n of oils) if (!n.lit && !n.fuse && Math.hypot(n.x - o.x, n.z - o.z) < n.r + o.r + 0.5) { n.fuse = 0.12; n.by = o.by; }
      }
      if (o.lit > 0 && (o.lit += dt) > LIT) { oils.splice(i, 1); continue; }
      if (o.lit) continue;
      if (W.waterDepth(o.x, o.z) > 0.05) { W.waterVel(o.x, o.z, w); o.x += (w.x || 0) * dt * 0.8; o.z += (w.z || 0) * dt * 0.8; CC.keepIn(o, 0.4); o.r = Math.min(3, o.r + dt * 0.12); } // floats and spreads
      for (const g of twisters) if (Math.hypot(g.x - o.x, g.z - o.z) < o.r + 0.8 && !(g.oilT > CC.time)) { g.oilT = CC.time + 0.5; const a = rnd(o.x, o.z, 3) * 6.28; o.x += Math.cos(a) * 2.5; o.z += Math.sin(a) * 2.5; CC.keepIn(o, 0.4); } // a twister flings it about
      if (!now) continue;
      if (W.fireAt(o.x, o.z) > 0.2 || W.moltenAt(o.x, o.z) > 0.3) { o.fuse = 0.05; o.by = W.fireAt(o.x, o.z) > 0.2 ? W.fireOwner(o.x, o.z) : o.id; continue; }
      if (W.chargeAt(o.x, o.z) > 0.1) { o.fuse = 0.05; o.by = W.chargeOwner(o.x, o.z); continue; }
      if (CC.combos.iceAt(o.x, o.z)) { oils.splice(i, 1); CC.fx.dust(o.x, W.height(o.x, o.z) + 0.2, o.z, 5, 0x5b5570); continue; } // frozen stiff
      for (const q of CC.targets()) { if (!up(q) || Math.hypot(q.pos.x - o.x, q.pos.z - o.z) > o.r + q.radius * 0.5 || q.pos.y > W.surface(o.x, o.z) + 0.8) continue; if (q.burn > 0) { o.fuse = 0.05; o.by = q.burnOwner; break; } if (!mine(q, o.id)) { q.tar = 5; if (!q.isRemote && !q.boss) q.slowT = Math.max(q.slowT || 0, 0.3); } }
    }
    for (const q of CC.targets()) if (q.tar > 0) { q.tar -= dt; if (q.burn > 0 && !q.isRemote && !q.boss) { q.burn = Math.max(q.burn, 5); q.tar = 0; react(q.burnOwner, 'tarred', 'Tar and fire!', '#ff7a2a'); } }
    geysers = geysers.filter(g => {
      g.t += dt; const y = W.surface(g.x, g.z); if (g.t < 0.5) { if (Math.random() < 0.5) CC.fx.dust(g.x, y + 0.1, g.z, 1, 0x3a3340); return true; }
      if (!g.up) { g.up = true; snd('bigboom', g.x, y, g.z, 0.6, 1.5); CC.fx.shake(0.2); W.dig(g.x, g.z, 1, 0.3);
        for (const q of CC.marks(g.p)) if (up(q) && Math.hypot(q.pos.x - g.x, q.pos.z - g.z) < 2.5 + q.radius && Math.abs(q.pos.y - y) < 2.5) { CC.damage(q, D('slick', 1), { owner: g.p.id, kind: 'tar', atk: 'slick', x: g.x, y, z: g.z }); shove(q, [0, 0, 0], 0, q.isHuman ? 6 : 11); q.tar = 6; } }
      if (g.t > 0.5 + g.n * 0.45 && g.n < 11) { const a = g.n * 2.4 + rnd(g.x, g.z, 1) * 6, d = 0.8 + (g.n % 5) * 0.75; g.n++; if (!g.lit) spill(g.x + Math.cos(a) * d, g.z + Math.sin(a) * d, 1.15, g.p.id); }
      if (now && !g.lit && (W.fireAt(g.x, g.z) > 0.2 || W.chargeAt(g.x, g.z) > 0.1)) flare(g, W.fireOwner(g.x, g.z));
      if (g.lit) { for (let i = 0; i < 2; i++) CC.fx.flame(v.set(g.x, y + 0.3, g.z), w.set((Math.random() - 0.5) * 3, 13, (Math.random() - 0.5) * 3), 1.2); if (now) W.addFire(g.x, g.z, 1.4, 1.5, g.p.id); for (const q of CC.targets()) if (up(q) && Math.hypot(q.pos.x - g.x, q.pos.z - g.z) < 2.3 && q.pos.y < y + 6) CC.damage(q, 9 * dt, { owner: g.p.id, kind: 'fire', x: g.x, y, z: g.z }); }
      return g.t < 6;
    });
  }

  // ---------------------------------------------------------------- portals
  function through(g, o) { // whatever touches one comes out of the other
    const W = CC.world, y = W.surface(g.x, g.z), oy = W.surface(o.x, o.z);
    for (const q of CC.targets()) {
      if (!q.alive || q.isRemote || q.boss || q.warpT > 0 || Math.hypot(q.pos.x - g.x, q.pos.z - g.z) > 0.95 || q.pos.y > y + 2.2 || q.pos.y < y - 1) continue; const l = Math.hypot(q.vel.x, q.vel.z), dx = l > 1 ? q.vel.x / l : -Math.sin(q.yaw), dz = l > 1 ? q.vel.z / l : -Math.cos(q.yaw);
      const h = !q.isHuman && q.human, bring = h && h.alive && !h.isRemote && Math.hypot(h.pos.x - q.pos.x, h.pos.z - q.pos.z) < 6; // your trainer jumps in after you
      for (const t of bring ? [q, h] : [q]) { t.warpT = 1.2; const e = { x: o.x + dx * (t === q ? 1.3 : 0.4), z: o.z + dz * (t === q ? 1.3 : 0.4) }; CC.keepIn(e, 0.8); hidden(t, e.x, oy + 0.2, e.z); if (t.isHuman) { t.gx = e.x; t.gz = e.z; t.think = 0; } }
      snd('catch', o.x, oy, o.z, 0.8, 1.2); CC.fx.catchRing(o.x, oy + 1, o.z, 0x5ee0d0); if (q === CC.me) CC.fx.shake(0.1);
    }
    for (const s of CC.bodies.list) {
      if (!s.alive || s.mass > 900 || s.held != null || s.warpAt > CC.time || Math.hypot(s.pos.x - g.x, s.pos.z - g.z) > 1.25 || Math.abs(s.pos.y - y - 1) > 1.5) continue;
      if (!s.onHit && s.vel.lengthSq() < 2) continue; s.warpAt = CC.time + 0.7; const shot = s.onHit && !s.hitDone; s.pos.set(o.x, oy + 1.2, o.z); if (shot && aimAt(s, s.owner, o.x, oy + 1.2, o.z)) react(s.owner, 'trick', 'Portal shot!', '#5ee0d0'); // shots come out aimed at a rival
      w.copy(s.vel).normalize(); s.pos.addScaledVector(w, 0.8); CC.bodies.wake(s); snd('catch', o.x, oy, o.z, 0.4, 1.9);
    }
    for (const t of twisters) if (!(t.warpT > CC.time) && Math.hypot(t.x - g.x, t.z - g.z) < 1.3) { t.warpT = CC.time + 3; t.x = o.x + t.dx * 1.6; t.z = o.z + t.dz * 1.6; react(g.id, 'tornado', 'Tornado through the portal!', '#5ee0d0'); }
  }
  function seep(g, o) { // fire, lava, water and lightning leak through as well
    const W = CC.world, f = W.fireAt(g.x, g.z), a = W.waterDepth(g.x, g.z), b = W.waterDepth(o.x, o.z);
    if ((f > 0.2 || W.moltenAt(g.x, g.z) > 0.3) && b < 0.05 && W.fireAt(o.x, o.z) < 0.1) W.addFire(o.x, o.z, 1.3, 1.5, f > 0.2 ? W.fireOwner(g.x, g.z) : g.id);
    if (W.chargeAt(g.x, g.z) > 0.1 && b > 0.04) W.electrify(o.x, o.z, 1, W.chargeOwner(g.x, g.z));
    if (a - b > 0.12) { W.boil(g.x, g.z, 1.2, 0.35); W.addWater(o.x, o.z, 1.2, 0.35); }
  }

  // ---------------------------------------------------------------- trampolines
  function stepPads(dt, now) {
    const W = CC.world;
    for (let i = pads.length - 1; i >= 0; i--) {
      const b = pads[i], y = W.surface(b.x, b.z), R = 1.75; b.t += dt; b.sq += (1 - b.sq) * Math.min(1, dt * 8); b.zap = Math.max(0, b.zap - dt);
      for (const q of CC.targets()) if (q.alive && !q.boss && Math.hypot(q.pos.x - b.x, q.pos.z - b.z) < R && q.pos.y < y + 0.75 && q.pos.y > y - 1 && q.vel.y <= 0.5 && !(q.padAt > CC.time)) {
        q.padAt = CC.time + 0.35; b.sq = 0.3; snd('thud', b.x, y, b.z, 0.8, 1.9); CC.fx.dust(b.x, y + 0.4, b.z, 4, 0xffa9cf); if (b.zap > 0 && !mine(q, b.id)) { CC.damage(q, 6, { owner: b.id, kind: 'electric', x: b.x, y, z: b.z }); CC.fx.sparks(q.pos.x, q.pos.y + 0.5, q.pos.z, 8, 0xbfd8ff); }
        if (!q.isRemote) { q.vel.y = CC.clamp(-q.vel.y * 0.9, 11, 18); q.vel.x *= 1.35; q.vel.z *= 1.35; q.onGround = false; q.jumped = 0.35; q.soft = CC.time + 3; }
      }
      for (const s of CC.bodies.list) if (s.alive && s.vel.y < 0 && s.mass < 900 && !(s.padAt > CC.time) && Math.hypot(s.pos.x - b.x, s.pos.z - b.z) < R + 0.2 && s.pos.y < y + 1.15) { // bounces any shot back at whoever is not on the pad's side
        s.padAt = CC.time + 0.3; b.sq = 0.4; const shot = s.onHit && !s.hitDone; if (shot && s.owner !== b.id) react(b.id, 'return', 'Returned!', '#ff8fc0'); if (shot) s.owner = b.id; s.pos.y = Math.max(s.pos.y, y + 0.6); if (!(shot && aimAt(s, b.id, s.pos.x, s.pos.y, s.pos.z))) s.vel.y = Math.max(6, -s.vel.y); CC.bodies.wake(s); snd('thud', b.x, y, b.z, 0.5, 2.1); }
      if (!now) continue;
      if (W.chargeAt(b.x, b.z) > 0.1) b.zap = 8;
      if (W.fireAt(b.x, b.z) > 0.2) { if ((b.heat += 0.2) > 3) { pads.splice(i, 1); CC.fx.dust(b.x, y + 0.3, b.z, 12, 0xffa9cf); snd('steam', b.x, y, b.z, 0.6); } } else b.heat = Math.max(0, b.heat - 0.05); // melts in a fire
    }
  }

  // ---------------------------------------------------------------- meteors
  const FALL = 1.25;
  function stepFalls(dt) {
    const W = CC.world;
    falls = falls.filter(f => {
      const was = f.t; f.t += dt; if (f.t < 0) return true; const y = W.surface(f.x, f.z), k = f.t / FALL;
      if (was <= 0) CC.fx.catchRing(f.x, y + 0.2, f.z, 0xffb070);
      if (k < 1) { const p = place(f); CC.fx.flame(v.set(p.x, p.y, p.z), w.set(2, 5, 1), 1.6 * f.s); if (Math.random() < 0.6) CC.fx.smoke(v.set(p.x, p.y, p.z), w.set(1, 3, 0), 1.4 * f.s, true); return true; }
      const id = f.p.id, wet = W.waterDepth(f.x, f.z) > 0.1 && CC.map !== 'hell';
      CC.explode({ x: f.x, y: y + 0.3, z: f.z, radius: 4.4 * f.s, dmg: D('comet', 1) * f.s, impulse: 10 * f.s, kind: 'fire', atk: 'comet', owner: id }); CC.fx.shake(0.6 * f.s); CC.post.shock(f.x, y + 1, f.z, 9 * f.s); snd('bigboom', f.x, y, f.z, 1, 0.7);
      CC.volcano.light(f.p, f.x, f.z); W.dig(f.x, f.z, 2.6 * f.s, 1.7 * f.s); CC.pals.fry(f.x, f.z, 3.4 * f.s, id);
      if (wet) { W.boil(f.x, f.z, 2.4, 2); for (let i = 0; i < 10; i++) { const a = i * 0.628; W.pushWater(f.x + Math.cos(a) * 1.8, f.z + Math.sin(a) * 1.8, 1.3, Math.cos(a), Math.sin(a), 9); } CC.fx.steam(f.x, y + 1, f.z, 2.5); react(id, 'splash', 'Splashdown!', '#5b93c9'); for (const q of CC.targets()) if (!q.isRemote && up(q) && Math.hypot(q.pos.x - f.x, q.pos.z - f.z) < 7) { q.wet = 1; q.burn = 0; } }
      else { W.melt(f.x, f.z, 2 * f.s, 0.25); W.addFire(f.x, f.z, 2.2 * f.s, 5, id); }
      if (f.s === 1) for (let i = 0; i < 3; i++) { const a = i * 2.09 + rnd(f.x, f.z, 9) * 6; const s = CC.bodies.spawn({ shape: 'sphere', size: 0.28, pos: v.set(f.x + Math.cos(a), y + 1, f.z + Math.sin(a)), vel: w.set(Math.cos(a) * 5, 8, Math.sin(a) * 5), mat: 'steel', owner: id, tag: 'slug' }); if (s) { s.hot = 1; s.hitDone = true; } } // star metal, for Magna and Volt
      return false;
    });
  }
  function place(f) { const k = Math.max(0, 1 - f.t / FALL); return { x: f.x + 16 * k, y: CC.world.surface(f.x, f.z) + 34 * k + 0.4, z: f.z + 7 * k }; }

  function step(dt) {
    const now = (look += dt) > 0.2; if (now) look = 0;
    for (const q of CC.targets()) { if (q.warpT > 0) q.warpT -= dt; if (q.starT > 0) { q.starT -= dt; if (Math.random() < 0.25) CC.fx.sparks(q.pos.x, q.pos.y + q.height + 0.2, q.pos.z, 1, 0xffe9a8); } }
    for (const i in portals) { const L = portals[i]; for (const g of L) g.t += dt; if (L.length === 2) { through(L[0], L[1]); through(L[1], L[0]); } }
    if ((leak += dt) > 0.5) { leak = 0; for (const i in portals) if (portals[i].length === 2) { seep(portals[i][0], portals[i][1]); seep(portals[i][1], portals[i][0]); } }
    stepOil(dt, now); stepPads(dt, now); stepFalls(dt); flying = flying.filter(f => f.s.alive);
  }
  function reset() { flying = []; portals = {}; oils = []; pads = []; geysers = []; falls = []; for (const q of CC.players) for (const t of [q, q.human]) if (t) t.warpT = t.starT = t.tar = t.padAt = t.soft = 0; }

  // ---------------------------------------------------------------- drawing: little cubes, puddles, pads and portals
  const lin = c => new THREE.Color(c).convertSRGBToLinear(), inst = (g, m, n) => { const q = new THREE.InstancedMesh(g, m, n); q.frustumCulled = false; q.setColorAt(0, lin('#fff')); CC.scene.add(q); return q; };
  function build() {
    mesh = { cube: inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), 420), oil: inst(new THREE.CylinderGeometry(1, 1.04, 0.07, 14), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0.35 }), OILS + 2), pad: inst(new THREE.CylinderGeometry(1, 1.08, 1, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, emissive: lin('#5a1c38') }), 24) }; mesh.pad.castShadow = mesh.oil.receiveShadow = true;
  }
  function sync() {
    if (!CC.scene) return; if (!mesh) build(); let n = 0; const W = CC.world, t = CC.time;
    const put = (x, y, z, s, c, r) => { if (n >= 420) return; o3.position.set(x, y, z); o3.rotation.set(r, r * 1.3, r * 0.4); o3.scale.setScalar(s); o3.updateMatrix(); mesh.cube.setMatrixAt(n, o3.matrix); mesh.cube.setColorAt(n++, lin(c)); };
    for (const f of flying) { const p = f.s.pos, c = COL[f.kind], a = t * 9 + f.n; put(p.x, p.y, p.z, f.r * 1.7, c[0], a); for (let i = 0; i < 3; i++) { const k = a + i * 2.09; put(p.x + Math.cos(k) * f.r * 1.3, p.y + Math.sin(k * 1.3) * f.r, p.z + Math.sin(k) * f.r * 1.3, f.r * 0.7, c[1], -a); } }
    for (const f of falls) if (f.t > 0) { const p = place(f); for (let i = 0; i < 9; i++) { const a = i * 2.4; put(p.x + Math.cos(a) * 0.5 * f.s * (i ? 1 : 0), p.y + (i / 9 - 0.5) * 1.2 * f.s, p.z + Math.sin(a) * 0.5 * f.s * (i ? 1 : 0), (i ? 0.8 : 1.3) * f.s, ['#5a3a34', '#ff9a3c', '#3a2622'][i % 3], t * 5 + i); } }
    for (const g of geysers) if (g.t > 0.5 && !g.lit) { const y = W.surface(g.x, g.z); for (let i = 0; i < 16; i++) { const k = (t * 1.4 + i / 16) % 1, a = i * 2.4; put(g.x + Math.cos(a) * k * 1.6, y + 5 * Math.sin(k * 3.14), g.z + Math.sin(a) * k * 1.6, 0.42 - k * 0.2, i % 3 ? '#2a2530' : '#5a4a68', t * 6 + i); } }
    for (const id in portals) for (const g of portals[id]) { const y = W.surface(g.x, g.z) + 1.25, s = Math.min(1, g.t * 4), two = portals[id].length === 2, yaw = Math.atan2(CC.camera.position.x - g.x, CC.camera.position.z - g.z), cx = Math.cos(yaw), cz = -Math.sin(yaw); // a ring of cubes with a swirl inside, always facing you
      for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283 + t * 0.7, r = 1.25 * s; put(g.x + cx * Math.cos(a) * r, y + Math.sin(a) * r, g.z + cz * Math.cos(a) * r, 0.26 + Math.sin(t * 4 + i) * 0.05, i % 2 ? COL.bolt[g.id % 2 ? 1 : 0] : '#eafffb', a); }
      if (two) for (let i = 0; i < 26; i++) { const k = (i / 26 + t * 0.35) % 1, a = i * 2.4 + t * 3, r = 1.05 * (1 - k) * s; put(g.x + cx * Math.cos(a) * r, y + Math.sin(a) * r, g.z + cz * Math.cos(a) * r, 0.2 * (1 - k * 0.5), i % 3 ? (g.id % 2 ? '#8a4f1f' : '#1f6f78') : '#bff8ee', a); } }
    for (const b of pads) if (b.zap > 0) for (let i = 0; i < 5; i++) { const a = i * 1.26 + t * 5; put(b.x + Math.cos(a) * 1.5, W.surface(b.x, b.z) + 0.7, b.z + Math.sin(a) * 1.5, 0.13, '#d8fbff', a); }
    mesh.cube.count = n; let k = 0;
    for (const o of oils) { const s = Math.min(1, o.t * 5) * (o.lit ? Math.max(0.15, 1 - o.lit / LIT) : 1) * o.r; W.normal(o.x, o.z, v); o3.position.set(o.x, W.surface(o.x, o.z) + 0.06, o.z); o3.quaternion.setFromUnitVectors(w.set(0, 1, 0), v.normalize()); o3.scale.set(s, 1, s); o3.updateMatrix(); mesh.oil.setMatrixAt(k, o3.matrix); mesh.oil.setColorAt(k++, lin(o.lit ? '#5a2414' : '#1b1722')); }
    mesh.oil.count = k; k = 0;
    for (const b of pads) for (const [r, h, c] of [[1.7, 0.45, b.id ? '#f59ac4' : '#ff8fc0'], [1.25, 0.6, '#ffd6e8']]) { const s = Math.min(1, b.t * 6), wob = 1 + Math.sin(t * 5 + b.x) * 0.02; o3.position.set(b.x, W.surface(b.x, b.z) + h * b.sq * 0.5, b.z); o3.rotation.set(0, 0, 0); o3.scale.set(r * s * wob * (1.25 - b.sq * 0.25), h * b.sq * s, r * s * wob * (1.25 - b.sq * 0.25)); o3.updateMatrix(); if (k < 24) { mesh.pad.setMatrixAt(k, o3.matrix); mesh.pad.setColorAt(k++, lin(c)); } }
    mesh.pad.count = k; for (const i in mesh) { mesh[i].visible = mesh[i].count > 0; mesh[i].instanceMatrix.needsUpdate = true; if (mesh[i].instanceColor) mesh[i].instanceColor.needsUpdate = true; }
  }
  CC.tricks = { step, sync, reset, get state() { return { portals, oils, pads, geysers, falls, flying }; } };
})();
