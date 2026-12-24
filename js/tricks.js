// Four crabs that change how everything else behaves: Slick (oil), Jelly (trampolines), Shade (dashes and shadow twins) and Comet (meteors).
(() => {
  'use strict';
  const CC = window.CC, { DO, TYPES, act, trace, D, shove, delayed, snd, twisters, wells } = CC.weapons.kit;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), o3 = new THREE.Object3D();
  const COL = { tar: ['#2a2530', '#6b5a78'], ball: ['#ff8fc0', '#ffd6e8'], shadow: ['#3b3357', '#b69cff'], star: ['#ffe9a8', '#8fb4ff'] };
  const OILS = 2000, PADS = 200, BALLS = 350, LIT = 5, JET = 1.3;
  let flying = [], oils = [], pads = [], geysers = [], falls = [], mesh = null, look = 0, boltN = 0;
  const react = (o, k, t, c) => CC.foam.react(o, k, t, c);
  const mine = (q, id) => (q.isHuman ? q.side : q.id) === id;
  const up = q => q.alive && q.hp > 0;
  const rnd = (x, z, n) => { const s = Math.sin(x * 127.1 + z * 311.7 + n * 74.7) * 43758.5; return s - Math.floor(s); }; // the same on both screens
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
    // ---- Slick
    glob(p, m) {
      snd('splash', m.o[0], m.o[1], m.o[2], 0.6, 0.6);
      toss(p, m, 'tar', 25, 0.26, (h, q) => { CC.fx.dust(h.x, h.y, h.z, 7, 0x3a3340); if (q) { strike(p, q, 'slick', 1, h, m, 'tar'); if (!q.isRemote && !q.boss) q.slowT = Math.max(q.slowT || 0, 1.1); q.tar = 6; } spill(h.x, h.z, 1.25, p.id); });
    },
    gusher(p, m) { geysers.push({ p, pw: CC.mint(p.id), x: m.at[0], z: m.at[2], t: 0, n: 0, lit: false }); snd('rock', m.at[0], m.at[1], m.at[2], 0.8, 0.6); },
    // ---- Jelly
    bouncer(p, m) {
      let left = 5, k = 1, turn = 0; const seen = new Map(); snd('throw', m.o[0], m.o[1], m.o[2], 0.8, 1.3);
      const own = flying.filter(f => f.kind === 'ball' && f.s.alive); if (own.length >= BALLS) CC.bodies.remove(own[0].s);
      toss(p, m, 'ball', 27, 0.27, (h, q, s) => { // it never stops: after five bounces it is just a loose ball that nips whoever it meets
        const old = left <= 0; if (!old || Math.random() < 0.2) { snd('thud', h.x, h.y, h.z, old ? 0.25 : 0.7, 1.7 + Math.min(k, 2.5) * 0.15); CC.fx.dust(h.x, h.y, h.z, old ? 1 : 4, 0xffa9cf); }
        if (q && old) { if (!mine(q, p.id) && !CC.ally(p.id, q) && !(q.ballAt > CC.time)) { q.ballAt = CC.time + 0.6; strike(p, q, 'jelly', 0.12, h, m, 'bounce'); shove(q, [h.nx * -1, 0, h.nz * -1], 2, 1); } }
        else if (q && !(seen.get(q) > CC.time - 0.4)) { seen.set(q, CC.time); strike(p, q, 'jelly', Math.min(1.4, k), h, m, 'bounce'); shove(q, m.d, q.zorb > 0 ? 9 : 4, 2); left -= 1;
          if (!p.isRemote && !q.isHuman && !q.boss && !mine(q, p.id) && !(q.zorbAt > CC.time) && (p.ballN = (p.ballN || 0) + 1) % 5 === 0) { const l = Math.hypot(m.d[0], m.d[2]) || 1; act(p, 'zorb', { o: [+q.pos.x.toFixed(2), 0, +q.pos.z.toFixed(2)], d: [+(m.d[0] / l).toFixed(3), 0, +(m.d[2] / l).toFixed(3)] }); } }
        left--; k += 0.25; // each bounce hits harder
        const sp = left > 0 ? Math.max(17, s.vel.length() * 0.95) : 12, x = h.x + h.nx * 0.35, y = h.y + h.ny * 0.35, z = h.z + h.nz * 0.35;
        v.copy(s.vel); const n = v.x * h.nx + v.y * h.ny + v.z * h.nz; if (n < 0) { v.x -= 2 * n * h.nx; v.y -= 2 * n * h.ny; v.z -= 2 * n * h.nz; } if (v.lengthSq() < 1) v.set(h.nx, h.ny + 0.4, h.nz); v.normalize().multiplyScalar(sp); const vx = v.x, vy = Math.max(v.y, h.ny > 0.5 ? 4 : v.y), vz = v.z;
        delayed.push({ t: 0, fn: () => { if (!s.alive) return; s.pos.set(x, y, z); s.vel.set(vx, vy, vz); if (!q && (left > 0 || ++turn % 4 === 0)) aimAt(s, p.id, x, y, z); s.hitDone = false; CC.bodies.wake(s); } }); return true;
      }, Infinity);
    },
    zorb(p, m) { // every fifth hit wraps your rival in a jelly ball, and off they bounce
      const q = CC.foeOf(p); if (!q || q.boss) return; q.zorb = ZORB; q.zorbAt = CC.time + ZORB + 10; q.zorbD = { x: m.d[0], z: m.d[2] }; q.slam = 0; snd('splash', q.pos.x, q.pos.y, q.pos.z, 1, 1.8); CC.fx.dust(q.pos.x, q.pos.y + 0.8, q.pos.z, 18, 0xffa9cf); react(p.id, 'zorb', 'Jelly ball!', '#ff8fc0'); if (q === CC.me) CC.ui.toast('Stuck in a jelly ball!', '#ff8fc0');
    },
    pad(p, m) { // on top of another of yours, it makes that one bigger instead
      const old = pads.find(b => b.id === p.id && Math.hypot(b.x - m.at[0], b.z - m.at[2]) < b.R + 0.8);
      if (old) { old.R = Math.min(WIDEST, old.R + 0.85); old.sq = 0.3; const y = CC.world.surface(old.x, old.z); snd('splash', old.x, y, old.z, 0.9, 1.2); CC.fx.catchRing(old.x, y + 0.4, old.z, 0xff8fc0); react(p.id, 'big', old.R >= WIDEST ? 'Mega trampoline!' : 'Bigger trampoline!', '#ff8fc0'); splat(p, old.x, old.z, old.R + 0.4); return; }
      const own = pads.filter(b => b.id === p.id); if (own.length >= PADS) pads.splice(pads.indexOf(own[0]), 1);
      const b = { x: m.at[0], z: m.at[2], id: p.id, t: 0, heat: 0, sq: 1, zap: 0, R: 1.75 }; pads.push(b); const y = CC.world.surface(b.x, b.z); snd('splash', b.x, y, b.z, 0.7, 1.6); CC.fx.catchRing(b.x, y + 0.3, b.z, 0xff8fc0);
      splat(p, b.x, b.z, 2.2);
    },
    // ---- Shade
    dark(p, m) {
      twins.filter(t => t.id === p.id && t.t > 0.4).forEach((t, i) => delayed.push({ t: 0.09 * (i + 1), fn: () => { // every twin copies the shot, from where it stands
        if (!twins.includes(t)) return; const y = CC.world.surface(t.x, t.z) + 1, q = prey(p.id, t.x, t.z, 26); if (!q) return; const d = new THREE.Vector3(q.pos.x - t.x, q.pos.y + q.height * 0.5 - y, q.pos.z - t.z).normalize(); t.yaw = Math.atan2(-d.x, -d.z); t.kick = 1;
        const k = { o: [t.x + d.x * 0.9, y, t.z + d.z * 0.9], d: [d.x, d.y + 0.03, d.z] }; toss(p, k, 'shadow', 32, 0.18, (h, r) => { CC.fx.dust(h.x, h.y, h.z, 4, 0x4b4270); if (r && !mine(r, p.id)) strike(p, r, 'shade', 0.4, h, k, 'shadow'); }); } }));
      snd('wave', m.o[0], m.o[1], m.o[2], 0.4, 1.9);
      toss(p, m, 'shadow', 32, 0.24, (h, q) => { CC.fx.dust(h.x, h.y, h.z, 7, 0x4b4270); if (!q) return; strike(p, q, 'shade', 1, h, m, 'shadow'); if (!q.isHuman && !q.isRemote && !q.boss && !(q.boost > 0)) q.energy = Math.max(0, q.energy - 9 * CC.might(p.id)); if (!p.isRemote && !mine(q, p.id)) p.energy = Math.min(100, p.energy + 5 * CC.might(p.id)); });
    },
    dash(p, m) { // goes the way you are running, or straight ahead if you stand still. Every third one leaves a twin behind
      if (p.isRemote) return; const I = p.input, l = Math.hypot(I.mx, I.mz); let x = m.d[0], y = m.d[1], z = m.d[2];
      if (p === CC.me && l > 0.2) { const c = Math.cos(p.yaw), k = Math.sin(p.yaw), f = Math.hypot(x, z), a = I.mx / l, b = I.mz / l; x = c * a - k * b * f; z = -k * a - c * b * f; if (b < 0) y = Math.max(0, y); } if (p.onGround && y < 0) y = 0; const n = Math.hypot(x, y, z) || 1; // up is up: it follows your eyes
      p.dashN = (p.dashN || 0) + 1; act(p, 'slip', { o: [p.pos.x, p.pos.y, p.pos.z].map(e => +e.toFixed(2)), d: [x / n, y / n, z / n].map(e => +e.toFixed(3)), k: p.dashN % 3 === 0 ? 1 : 0 });
    },
    slip(p, m) {
      const a = new THREE.Vector3().fromArray(m.o), d = new THREE.Vector3().fromArray(m.d); snd('wave', a.x, a.y, a.z, 0.7, 2); for (let i = 0; i < 9; i++) CC.fx.dust(a.x + d.x * i * 0.8, a.y + 0.6 + d.y * i * 0.8, a.z + d.z * i * 0.8, 3, i % 2 ? 0x4b4270 : 0xb69cff);
      if (!p.isRemote) { p.dash = 0.17; p.dashD = d; if (!(p.dodgeAt > CC.time)) { p.safe = Math.max(p.safe, 0.2); p.dodgeAt = CC.time + 0.45; } if (p === CC.me) CC.fx.shake(0.12); } if (m.k === 1) twin(p, a.x, a.z);
      delayed.push({ t: 0.08, fn: () => { let hit = false;
        for (const q of CC.marks(p)) { if (!up(q) || mine(q, p.id)) continue; const x = q.pos.x - a.x, y = q.pos.y - a.y, z = q.pos.z - a.z, s = CC.clamp(x * d.x + y * d.y + z * d.z, 0, 7.5); if (Math.hypot(x - d.x * s, y - d.y * s, z - d.z * s) > 1 + q.radius) continue; hit = true;
          CC.damage(q, D('shade', 1), { owner: p.id, kind: 'shadow', atk: 'shade', x: a.x, y: a.y, z: a.z }); shove(q, [d.z, 0, -d.x], 4, 2); CC.fx.sparks(q.pos.x, q.pos.y + 0.7, q.pos.z, 12, 0xb69cff); snd('zap', q.pos.x, q.pos.y, q.pos.z, 0.6, 1.6);
          if (!q.isHuman && !q.boss && !(q.darkAt > CC.time)) { q.darkAt = CC.time + 6; q.dizzy = 1.3; react(p.id, 'dark', 'Blackout!', '#b69cff'); if (q === CC.me) CC.ui.toast('Blackout! Your controls are flipped', '#b69cff'); } }
        if (hit && p === CC.me) CC.fx.shake(0.2); } });
    },
    // ---- Comet
    star(p, m) {
      snd('zap', m.o[0], m.o[1], m.o[2], 0.35, 2.2);
      toss(p, m, 'star', 38, 0.2, (h, q) => { CC.fx.sparks(h.x, h.y, h.z, 12, 0xffe9a8); if (!q) return; strike(p, q, 'comet', 1, h, m, 'star'); shove(q, m.d, 2, 1); if (!mine(q, p.id)) { q.starT = 7; if (!p.isRemote && (p.starN = (p.starN || 0) + 1) % 3 === 0) act(p, 'meteor', { at: [+q.pos.x.toFixed(2), 0, +q.pos.z.toFixed(2)], k: 2 }); } });
    },
    call(p, m) { // the thrower's screen picks the spot: a gravity well bends it, a target hit by stardust draws it in
      if (p.isRemote) return; let x = m.at[0], z = m.at[2], k = 0;
      const well = wells.find(g => Math.hypot(g.x - x, g.z - z) < 11); if (well) { x = well.x; z = well.z; k = 1; }
      else { let bd = 8; for (const q of CC.foes(p)) if (up(q) && q.starT > 0) { const l = Math.hypot(q.pos.x - x, q.pos.z - z); if (l < bd) { bd = l; x = q.pos.x + q.vel.x * 0.5; z = q.pos.z + q.vel.z * 0.5; } } }
      const e = { x, z }; CC.keepIn(e, 1); act(p, 'meteor', { at: [+e.x.toFixed(2), 0, +e.z.toFixed(2)], k });
    },
    meteor(p, m) {
      const x = m.at[0], z = m.at[2], end = m.k === 1, n = m.k === 2 ? 1 : end ? 19 : 9, big = m.k === 2 ? 0.75 : end ? 2.7 : 1.9; if (n > 1) react(p.id, 'shower', end ? 'EXTINCTION EVENT!' : 'Meteor storm!', '#8fb4ff'); snd('wave', x, CC.world.surface(x, z), z, 1, 0.3); if (n > 1) snd('thunder', x, 10, z, 1, 0.5);
      for (let i = 0; i < n; i++) { const a = rnd(x, z, i) * 6.28, R = i ? 4 + rnd(z, x, i) * (end ? 13 : 7) : 0, e = { x: x + Math.cos(a) * R, z: z + Math.sin(a) * R }; CC.keepIn(e, 1); falls.push({ p, pw: CC.mint(p.id), x: e.x, z: e.z, t: i ? -0.5 - i * (end ? 0.22 : 0.26) : 0, s: i ? 0.65 + rnd(x, z, i + 40) * 0.35 : big, hit: i ? 0.22 : m.k === 2 ? (m.weak ? 0.14 : 0.3) : end ? 1.3 : 1, fall: i || m.k === 2 ? 1.1 : 1.8 }); }
    },
  });
  // ---------------------------------------------------------------- shadow twins
  const TWINS = 60; let twins = [];
  function twin(p, x, z) {
    const e = { x, z }; CC.keepIn(e, 1); const own = twins.filter(t => t.id === p.id); if (own.length >= TWINS) burst(own[0]);
    twins.push({ pw: CC.mint(p.id), x: e.x, z: e.z, id: p.id, t: 0, yaw: p.yaw, kick: 0 }); if (own.length === 1) react(p.id, 'twins', 'Shadow army!', '#b69cff');
  }
  function burst(t) { // touch one and it goes off in your face
    const p = CC.players[t.id], y = CC.world.surface(t.x, t.z); twins.splice(twins.indexOf(t), 1); CC.fx.dust(t.x, y + 0.6, t.z, 18, 0x4b4270); CC.fx.catchRing(t.x, y + 0.6, t.z, 0xb69cff); CC.post.shock(t.x, y + 0.6, t.z, 4); snd('boom', t.x, y, t.z, 0.6, 1.7);
    for (const q of CC.marks(p)) if (up(q) && !mine(q, t.id) && Math.hypot(q.pos.x - t.x, q.pos.z - t.z) < 2.6 + q.radius && Math.abs(q.pos.y - y) < 2.5) { CC.damage(q, D('shade', 1) * 0.8, { pw: t.pw, owner: t.id, kind: 'shadow', atk: 'shade', x: t.x, y, z: t.z }); if (!q.isHuman && !q.boss) q.dizzy = Math.max(q.dizzy || 0, 1); }
  }
  function stepTwins(dt, now) {
    for (const t of twins.slice()) {
      t.t += dt; t.kick = Math.max(0, t.kick - dt * 4); const y = CC.world.surface(t.x, t.z), p = CC.players[t.id]; if (!p) continue;
      if (t.t > 0.8 && CC.marks(p).some(q => up(q) && !mine(q, t.id) && Math.hypot(q.pos.x - t.x, q.pos.z - t.z) < 0.9 + q.radius && Math.abs(q.pos.y - y) < 1.6)) { burst(t); continue; }
      if (now && (CC.world.fireAt(t.x, t.z) > 0.2 || CC.world.moltenAt(t.x, t.z) > 0.3)) { twins.splice(twins.indexOf(t), 1); CC.fx.steam(t.x, y + 0.6, t.z, 1); } // fire is light, and shadows cannot stand it
    }
  }
  const bang = CC.explode; CC.explode = e => { bang(e); for (const t of twins.slice()) if (Math.hypot(t.x - e.x, t.z - e.z) < e.radius * 0.8) { twins.splice(twins.indexOf(t), 1); CC.fx.dust(t.x, e.y + 0.5, t.z, 8, 0x4b4270); } };
  Object.assign(TYPES, { slick: ['glob', 'gusher'], jelly: ['bouncer', 'pad'], shade: ['dark', 'dash'], comet: ['star', 'call'] });

  // ---------------------------------------------------------------- oil
  function spill(x, z, r, id, k) { // k: a number both screens share, so new puddles land in the same places even when old ones have drifted
    if (!CC.inside(x, z, 0.3)) return; const o = oils.find(o => !o.lit && Math.hypot(o.x - x, o.z - z) < 0.7); if (o) { o.r = Math.min(2.6, o.r + r * 0.25); o.t = Math.min(o.t, 1); return; }
    if (oils.length >= OILS) oils.shift(); oils.push({ x, z, r, id, k: k === undefined ? rnd(Math.round(x * 5), Math.round(z * 5), 5) : k, n: 0, t: 0, lit: 0, fuse: 0, by: id });
  }
  // Every puddle that gushes throws a new one beside it, so each gusher doubles the oil on the map
  function breed(o) { // picked for every puddle at once, before any of them gushes
    const s = o.k * 97 + o.n++ * 13.7; o.kid = null; if (oils.length + kids.length >= OILS) return;
    for (let k = 0; k < 24; k++) { const a = rnd(s, 1, k) * 6.28, d = 1.5 + rnd(s, 2, k) * 2 + k * 0.6, x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d, at = spotOf(x, z); if (!CC.inside(x, z, 0.5) || taken.has(at)) continue; taken.add(at); kids.push(o.kid = { x, z, k: rnd(s, 3, k) }); return; }
  }
  function light(x, z, r, by) { for (const o of oils) if (!o.lit && !o.fuse && Math.hypot(o.x - x, o.z - z) < o.r + r) { o.fuse = 0.05; o.by = by; } for (const g of geysers) if (Math.hypot(g.x - x, g.z - z) < 1.5 + r) flare(g, by); }
  function flare(g, by) { if (g.lit || g.t < 0.5) return; g.lit = true; g.by = by; react(by != null ? by : g.p.id, 'fountain', 'Fire fountain!', '#ff7a2a'); const y = CC.world.surface(g.x, g.z); CC.explode({ x: g.x, y: y + 0.6, z: g.z, radius: 3.6, dmg: 12, impulse: 8, kind: 'fire', owner: g.p.id }); }
  const flash = CC.foam.light; CC.foam.light = (x, y, z, r, by) => { light(x, z, r, by); return flash(x, y, z, r, by); }; // whatever sets foam off lights oil too: bolts, blasts, crushed wells
  // A gusher wakes every puddle on the map, nearest first. Burning ones throw fire instead of oil
  let kids = [], taken = new Set(); const spotOf = (x, z) => Math.round(x / 1.1) * 1000 + Math.round(z / 1.1);
  function wake(g) { kids = []; taken = new Set(oils.map(o => spotOf(o.x, o.z))); for (const o of oils) if (!(o.gush > 0) && !(o.jet > 0)) { breed(o); o.gush = 0.15 + Math.hypot(o.x - g.x, o.z - g.z) * 0.05; o.gp = g.p; o.gpw = g.pw; } if (oils.length > 2) react(g.p.id, 'gush', 'Everything gushes!', '#8a7a9a'); }
  function jet(o) {
    const W = CC.world, y = W.surface(o.x, o.z), hot = o.lit > 0; o.jet = JET; if (o.kid) { if (!hot) spill(o.kid.x, o.kid.z, 1.25, o.gp.id, o.kid.k); o.kid = null; } if (oils.length < 40 || Math.random() < 0.12) snd('splash', o.x, y, o.z, 0.5, 0.5);
    if (hot) { o.lit = Math.max(0.01, o.lit - 1.5); for (let k = 0; k < 6; k++) CC.fx.flame(v.set(o.x, y + 0.3, o.z), w.set((Math.random() - 0.5) * 3, 6 + k * 2, (Math.random() - 0.5) * 3), 1.2); }
    for (const q of CC.marks(o.gp)) if (up(q) && !(q.gushT > CC.time) && Math.hypot(q.pos.x - o.x, q.pos.z - o.z) < o.r + 0.3 + q.radius * 0.5 && Math.abs(q.pos.y - y) < 1.8) {
      q.gushT = CC.time + 0.6; CC.damage(q, D('slick', 1) * 0.35, { pw: o.gpw, owner: o.gp.id, kind: hot ? 'fire' : 'tar', atk: 'slick', x: o.x, y, z: o.z }); shove(q, [0, 0, 0], 0, q.isHuman ? 4 : 8); if (hot) { if (!q.isRemote && !q.boss) { q.burn = Math.max(q.burn, 3); q.burnOwner = o.gp.id; } } else q.tar = 5; }
  }
  // Slick on its own oil: no friction, no drag, no top speed. See stepPlayer. Whoever it hits at that speed goes flying
  CC.surfer = p => !p.isHuman && !p.boss && CC.crabOf(p) === 'slick';
  function ram(p) {
    if (p.isHuman || !(p.grease > 0) || !p.alive || p.hp <= 0 || !CC.surfer(p)) return; const sp = Math.hypot(p.vel.x, p.vel.z); if (sp < 14) return;
    if (Math.random() < 0.6) CC.fx.dust(p.pos.x, p.pos.y + 0.2, p.pos.z, 2, 0x3a3340);
    for (const q of CC.foes(p)) if (up(q) && !(q.ramT > CC.time) && Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < p.radius + q.radius + 0.5 + Math.min(1, sp / 60) && Math.abs(q.pos.y - p.pos.y) < 1.8) {
      q.ramT = CC.time + 1; CC.damage(q, Math.min(20, sp * 0.32), { owner: p.id, kind: 'tar', atk: 'slick', x: p.pos.x, y: p.pos.y, z: p.pos.z }); shove(q, [p.vel.x / sp, 0, p.vel.z / sp], Math.min(16, sp * 0.4), 5); react(p.id, 'ram', 'Rammed at ' + Math.round(sp * 3.6) + ' km/h!', '#e8b04a'); snd('bigboom', q.pos.x, q.pos.y, q.pos.z, 0.7, 1.4); if (p === CC.me || q === CC.me) CC.fx.shake(0.4);
    }
  }
  function stepOil(dt, now) {
    const W = CC.world;
    for (let i = oils.length - 1; i >= 0; i--) {
      const o = oils[i]; o.t += dt; if (o.jet > 0) o.jet -= dt; if (o.gush > 0 && (o.gush -= dt) <= 0) jet(o);
      if (o.fuse > 0 && (o.fuse -= dt) <= 0) { // the whole slick goes up, puddle by puddle
        o.fuse = 0; o.lit = 0.01; W.addFire(o.x, o.z, o.r * 0.85, LIT, o.by); react(o.by, 'oil', 'Oil fire!', '#ff7a2a'); if (i % 2 === 0) snd('steam', o.x, W.height(o.x, o.z), o.z, 0.6, 0.6);
        const y = W.surface(o.x, o.z); for (let k = 0; k < (oils.length > 90 ? 1 : 5); k++) CC.fx.flame(v.set(o.x + Math.cos(k * 1.26) * o.r * 0.6, y + 0.3, o.z + Math.sin(k * 1.26) * o.r * 0.6), w.set(0, 4, 0), 1);
        for (const q of CC.targets()) if (up(q) && !(q.oilT > CC.time) && Math.hypot(q.pos.x - o.x, q.pos.z - o.z) < o.r + 0.4 && q.pos.y < y + 1.2) { q.oilT = CC.time + 0.4; CC.damage(q, 4, { owner: o.by, kind: 'fire', x: o.x, y, z: o.z }); if (!q.isRemote) { q.burn = Math.max(q.burn, 4); q.burnOwner = o.by; } }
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
      for (const q of CC.targets()) { if (!up(q) || Math.hypot(q.pos.x - o.x, q.pos.z - o.z) > o.r + q.radius * 0.5 || q.pos.y > W.surface(o.x, o.z) + 0.8) continue; if (q.burn > 0) { o.fuse = 0.05; o.by = q.burnOwner; break; } if (mine(q, o.id) || CC.ally(o.id, q)) q.grease = CC.surfer(q) ? 2.5 : 0.9; /* your own oil makes you fast */ else { q.tar = 5; q.slip = 0.5; if (Math.random() < 0.2 && q === CC.me) react(o.id === q.id ? -1 : q.id, 'slip', 'Slipping on oil!', '#8a7a9a'); if (!q.isRemote && !q.boss) q.slowT = Math.max(q.slowT || 0, 0.3); } }
    }
    for (const q of CC.targets()) if (q.slip > 0) q.slip -= dt; for (const q of CC.players) ram(q); for (const q of CC.targets()) if (q.grease > 0) { q.grease -= dt; if (q.onGround && Math.random() < 0.15) CC.fx.dust(q.pos.x, q.pos.y + 0.1, q.pos.z, 1, 0x3a3340); }
    for (const q of CC.targets()) if (q.tar > 0) { q.tar -= dt; if (q.burn > 0 && !q.isRemote && !q.boss) { q.burn = Math.max(q.burn, 5); q.tar = 0; react(q.burnOwner, 'tarred', 'Tar and fire!', '#ff7a2a'); } }
    geysers = geysers.filter(g => {
      g.t += dt; const y = W.surface(g.x, g.z); if (g.t < 0.5) { if (Math.random() < 0.5) CC.fx.dust(g.x, y + 0.1, g.z, 1, 0x3a3340); return true; }
      if (!g.up) { g.up = true; wake(g); snd('bigboom', g.x, y, g.z, 0.6, 1.5); CC.fx.shake(0.2); W.dig(g.x, g.z, 1, 0.3);
        for (const q of CC.marks(g.p)) if (up(q) && Math.hypot(q.pos.x - g.x, q.pos.z - g.z) < 2.5 + q.radius && Math.abs(q.pos.y - y) < 2.5) { CC.damage(q, D('slick', 1), { pw: g.pw, owner: g.p.id, kind: 'tar', atk: 'slick', x: g.x, y, z: g.z }); shove(q, [0, 0, 0], 0, q.isHuman ? 6 : 11); q.tar = 6; } }
      if (g.t > 0.5 + g.n * 0.45 && g.n < 11) { const a = g.n * 2.4 + rnd(g.x, g.z, 1) * 6, d = 0.8 + (g.n % 5) * 0.75 + Math.min(9, oils.length * 0.03); g.n++; if (!g.lit) spill(g.x + Math.cos(a) * d, g.z + Math.sin(a) * d, 1.15, g.p.id); }
      if (now && !g.lit && (W.fireAt(g.x, g.z) > 0.2 || W.chargeAt(g.x, g.z) > 0.1)) flare(g, W.fireOwner(g.x, g.z));
      if (g.lit) { for (let i = 0; i < 2; i++) CC.fx.flame(v.set(g.x, y + 0.3, g.z), w.set((Math.random() - 0.5) * 3, 13, (Math.random() - 0.5) * 3), 1.2); if (now) W.addFire(g.x, g.z, 1.4, 1.5, g.p.id); for (const q of CC.targets()) if (up(q) && Math.hypot(q.pos.x - g.x, q.pos.z - g.z) < 2.3 && q.pos.y < y + 6) CC.damage(q, 9 * dt, { owner: g.p.id, kind: 'fire', x: g.x, y, z: g.z }); }
      return g.t < 6;
    });
  }

  // ---------------------------------------------------------------- trampolines
  const ZORB = 2, WIDEST = 40; let shells = null;
  function splat(p, x, z, R) { const y = CC.world.surface(x, z); for (const q of CC.marks(p)) if (up(q) && Math.hypot(q.pos.x - x, q.pos.z - z) < R + q.radius && Math.abs(q.pos.y - y) < 2) CC.damage(q, D('jelly', 1), { owner: p.id, kind: 'bounce', atk: 'jelly', x, y, z }); }
  // Bounce, bounce higher, then come down on somebody. The further the fall, the bigger the slam
  function slam(q, fall) {
    const p = q, f = fall / 26, k = Math.min(1, f), R = 3 + 6 * (f > 1 ? Math.sqrt(f) : f), x = q.pos.x, y = q.pos.y, z = q.pos.z; CC.fx.catchRing(x, y + 0.3, z, 0xff8fc0); CC.post.shock(x, y + 0.4, z, R); CC.fx.shake(0.2 + k * 0.6); snd('bigboom', x, y, z, 0.6 + k * 0.4, 1.5 - k * 0.7); for (let i = 0; i < 16; i++) { const a = i * 0.393; CC.fx.dust(x + Math.cos(a) * R * 0.6, y + 0.3, z + Math.sin(a) * R * 0.6, 2, 0xffa9cf); } CC.pals.launch(x, y, z, R, 8, p.id, 3, p.id);
    for (const t of CC.foes(p)) { const l = Math.hypot(t.pos.x - x, t.pos.z - z); if (!up(t) || l > R + t.radius || Math.abs(t.pos.y - y) > 3) continue; CC.damage(t, D('jelly', 1) * (0.4 + 0.55 * f) * (1.1 - 0.5 * l / R), { owner: p.id, kind: 'bounce', atk: 'jelly', x, y, z }); shove(t, [(t.pos.x - x) / (l || 1), 0, (t.pos.z - z) / (l || 1)], 5 + f * 7, 5); }
    react(p.id, 'slam', k > 0.6 ? 'MEGA SLAM!' : 'Slam!', '#ff8fc0');
  }
  function stepZorbs(dt) {
    for (const q of CC.players) {
      if (q.slam > 0 && up(q)) { q.top = Math.max(q.top, q.pos.y); if (q.vel.y < 1 && (q.onGround || q.pos.y - CC.world.height(q.pos.x, q.pos.z) < 0.2) && !pads.some(b => Math.hypot(b.x - q.pos.x, b.z - q.pos.z) < b.R)) { const fall = q.top - q.pos.y; q.slam = 0; if (fall > 3) slam(q, fall); } } else if (!up(q)) q.slam = q.zorb = 0;
      if (!(q.zorb > 0)) continue; q.zorb -= dt; if (q.zorb <= 0) { CC.fx.dust(q.pos.x, q.pos.y + 0.8, q.pos.z, 20, 0xffa9cf); snd('splash', q.pos.x, q.pos.y, q.pos.z, 0.8, 2); continue; }
      if (q.isRemote) continue; const d = q.zorbD, x = q.pos.x, z = q.pos.z, sp = Math.hypot(q.vel.x, q.vel.z); q.soft = CC.time + 1; if (sp > 12) { d.x = q.vel.x / sp; d.z = q.vel.z / sp; }
      if (!CC.inside(x + d.x, z + d.z, 0.9)) { const l = Math.hypot(x, z) || 1; d.x = -x / l * 0.9 + d.z * 0.4; d.z = -z / l * 0.9 - d.x * 0.4; CC.damage(q, 2, { owner: CC.foeOf(q).id, kind: 'bounce', atk: 'jelly', x, y: q.pos.y, z }); snd('thud', x, q.pos.y, z, 1, 1.4); }
      const go = Math.max(11, sp * 0.985); q.vel.x = d.x * go; q.vel.z = d.z * go; if (q.onGround) { q.vel.y = 8; q.onGround = false; q.jumped = 0.3; snd('thud', x, q.pos.y, z, 0.6, 1.8); }
    }
  }
  function stepPads(dt, now) {
    stepZorbs(dt);
    const W = CC.world;
    for (let i = pads.length - 1; i >= 0; i--) {
      const b = pads[i], y = W.surface(b.x, b.z), R = b.R; b.t += dt; b.sq += (1 - b.sq) * Math.min(1, dt * 8); b.zap = Math.max(0, b.zap - dt);
      for (const q of CC.targets()) if (q.alive && !q.boss && Math.hypot(q.pos.x - b.x, q.pos.z - b.z) < R && q.pos.y < y + 0.75 && q.pos.y > y - 1 && q.vel.y <= 0.5 && !(q.padAt > CC.time)) {
        q.padAt = CC.time + 0.35; b.sq = 0.3; snd('thud', b.x, y, b.z, 0.8, 1.9); CC.fx.dust(b.x, y + 0.4, b.z, 4, 0xffa9cf); if (b.heat > 0 && !mine(q, b.id) && !q.isRemote) { q.burn = Math.max(q.burn, 3); q.burnOwner = b.id; } if (b.zap > 0 && !mine(q, b.id)) { CC.damage(q, 6, { owner: b.id, kind: 'electric', x: b.x, y, z: b.z }); CC.fx.sparks(q.pos.x, q.pos.y + 0.5, q.pos.z, 8, 0xbfd8ff); }
        const ours = !q.isHuman && (mine(q, b.id) || CC.ally(b.id, q)); if (ours) { q.hops = q.hopAt > CC.time ? (q.hops || 0) + 1 : 0; q.hopAt = CC.time + 6; q.slam = 1; q.top = q.pos.y; }
        if (!q.isRemote) { q.vel.y = ours ? Math.min(95, 13 + q.hops * 3.2 + (R - 1.75) * 1.6) : CC.clamp(-q.vel.y * 0.9, 11, 18); q.vel.x *= 1.35; q.vel.z *= 1.35; q.onGround = false; q.jumped = 0.35; q.soft = CC.time + 6; }
      }
      for (const s of CC.bodies.list) if (s.alive && s.vel.y < 0 && s.mass < 900 && !(s.padAt > CC.time) && Math.hypot(s.pos.x - b.x, s.pos.z - b.z) < R + 0.2 && s.pos.y < y + 1.15) { // bounces any shot back at whoever is not on the pad's side
        s.padAt = CC.time + 0.3; b.sq = 0.4; const shot = s.onHit && !s.hitDone; if (shot && s.owner !== b.id) react(b.id, 'return', 'Returned!', '#ff8fc0'); if (shot) { s.pw = { id: b.id, k: s.pw ? s.pw.k : 1, b: 'jelly' }; s.owner = b.id; } s.pos.y = Math.max(s.pos.y, y + 0.6); if (!(shot && aimAt(s, b.id, s.pos.x, s.pos.y, s.pos.z))) s.vel.y = Math.max(6, -s.vel.y); CC.bodies.wake(s); snd('thud', b.x, y, b.z, 0.5, 2.1); }
      if (!now) continue;
      if (W.chargeAt(b.x, b.z) > 0.1) b.zap = 8;
      b.heat = W.fireAt(b.x, b.z) > 0.2 ? 5 : Math.max(0, b.heat - 0.2); if (b.heat > 0) CC.fx.flame(v.set(b.x + Math.random() * 2 - 1, y + 0.6, b.z + Math.random() * 2 - 1), w.set(0, 2, 0), 0.7); // it soaks up fire and passes it on
    }
  }

  // ---------------------------------------------------------------- meteors
    function stepFalls(dt) {
    const W = CC.world;
    falls = falls.filter(f => {
      const was = f.t; f.t += dt; if (f.t < 0) return true; const y = W.surface(f.x, f.z), k = f.t / f.fall;
      if (was <= 0) CC.fx.catchRing(f.x, y + 0.2, f.z, 0xffb070);
      if (k < 1) { const p = place(f); CC.fx.flame(v.set(p.x, p.y, p.z), w.set(2, 5, 1), 1.6 * f.s); if (f.s > 1.5) { for (let i = 0; i < 3; i++) CC.fx.flame(v.set(p.x + rnd(f.t, i, 1) * 3 - 1.5, p.y + rnd(f.t, i, 2) * 3, p.z + rnd(f.t, i, 3) * 3 - 1.5), w.set(5, 11, 2), 2.2); CC.fx.shake(0.08 + k * 0.2); } if (Math.random() < 0.6) CC.fx.smoke(v.set(p.x, p.y, p.z), w.set(1, 3, 0), 1.4 * f.s, true); return true; }
      const id = f.p.id, wet = W.waterDepth(f.x, f.z) > 0.1 && CC.map !== 'hell';
      CC.withPower(f.pw, () => CC.explode({ x: f.x, y: y + 0.3, z: f.z, radius: 4.4 * f.s, dmg: D('comet', 1) * f.hit, impulse: 10 * f.s, kind: 'fire', atk: f.atk || 'comet', owner: id })); CC.fx.shake(0.6 * f.s); CC.post.shock(f.x, y + 1, f.z, 9 * f.s); snd('bigboom', f.x, y, f.z, 1, 0.7);
      CC.volcano.light(f.p, f.x, f.z); W.dig(f.x, f.z, 2.6 * f.s, 1.7 * f.s); if (f.s > 1.5) { CC.bodies.blast(f.x, y, f.z, 5 * f.s, 260); CC.combos.shatter(f.x, f.z, 4 * f.s); CC.fx.shake(1); CC.fx.flashLight(f.x, y + 3, f.z, 0xffb070, 16, 0.5); for (let i = 0; i < 26; i++) { const a = i * 0.242; CC.fx.flame(v.set(f.x + Math.cos(a) * 2, y + 0.5, f.z + Math.sin(a) * 2), w.set(Math.cos(a) * 12, 5 + i % 4 * 3, Math.sin(a) * 12), 1.8); CC.fx.smoke(v.set(f.x + Math.cos(a) * 3, y + 1, f.z + Math.sin(a) * 3), w.set(Math.cos(a) * 5, 6, Math.sin(a) * 5), 3, true); } } CC.pals.fry(f.x, f.z, 3.4 * f.s, id);
      if (wet) { W.boil(f.x, f.z, 2.4, 2); for (let i = 0; i < 10; i++) { const a = i * 0.628; W.pushWater(f.x + Math.cos(a) * 1.8, f.z + Math.sin(a) * 1.8, 1.3, Math.cos(a), Math.sin(a), 9); } CC.fx.steam(f.x, y + 1, f.z, 2.5); react(id, 'splash', 'Splashdown!', '#5b93c9'); for (const q of CC.targets()) if (!q.isRemote && up(q) && Math.hypot(q.pos.x - f.x, q.pos.z - f.z) < 7) { q.wet = 1; q.burn = 0; } }
      else { W.melt(f.x, f.z, 2 * f.s, 0.25 * f.s); W.addFire(f.x, f.z, 2.2 * f.s, 5, id); }
      if (f.s > 1.5) for (let i = 0; i < 5; i++) { const a = i * 1.257 + rnd(f.x, f.z, 9) * 6; const s = CC.bodies.spawn({ shape: 'sphere', size: 0.28, pos: v.set(f.x + Math.cos(a), y + 1, f.z + Math.sin(a)), vel: w.set(Math.cos(a) * 5, 8, Math.sin(a) * 5), mat: 'steel', owner: id, tag: 'slug' }); if (s) { s.hot = 1; s.hitDone = true; } } // star metal, for Magna and Volt
      return false;
    });
  }
  function place(f) { const k = Math.max(0, 1 - f.t / f.fall); if (f.from) return { x: f.x + (f.from[0] - f.x) * k, y: CC.world.surface(f.x, f.z) * (1 - k * k) + f.from[1] * k * k + 0.4, z: f.z + (f.from[2] - f.z) * k }; return { x: f.x + 16 * k, y: CC.world.surface(f.x, f.z) + 34 * k + 0.4, z: f.z + 7 * k }; }

  function step(dt) {
    const now = (look += dt) > 0.2; if (now) look = 0;
    for (const q of CC.targets()) { if (q.dash > 0) { q.dash -= dt; const go = q.dash > 0 ? 44 : 9; q.vel.set(q.dashD.x * go, q.dashD.y * go + 1, q.dashD.z * go); q.jumped = 0.1; q.soft = CC.time + 3; } if (q.dizzy > 0) { q.dizzy -= dt; if (Math.random() < 0.4) CC.fx.dust(q.pos.x, q.pos.y + q.height + 0.2, q.pos.z, 1, 0x4b4270); } if (q.starT > 0) { q.starT -= dt; if (Math.random() < 0.25) CC.fx.sparks(q.pos.x, q.pos.y + q.height + 0.2, q.pos.z, 1, 0xffe9a8); } }
    stepOil(dt, now); stepPads(dt, now); stepTwins(dt, now); stepFalls(dt); flying = flying.filter(f => f.s.alive);
    for (const f of flying) if (f.kind === 'ball') { const s = f.s; f.idle = s.vel.lengthSq() < 30 ? (f.idle || 0) + dt : 0; if (f.idle > 0.25) { f.idle = 0; const a = Math.random() * 6.28; s.pos.y += 0.05; s.vel.set(Math.cos(a) * 8, 8, Math.sin(a) * 8); s.hitDone = false; CC.bodies.wake(s); } } // no ball ever rests
  }
  function reset() { flying = []; twins = []; oils = []; pads = []; geysers = []; falls = []; for (const q of CC.players) for (const t of [q, q.human]) if (t) t.dodgeAt = t.starT = t.tar = t.padAt = t.soft = t.gushT = t.grease = t.ballAt = t.dizzy = t.dash = t.darkAt = t.zorb = t.zorbAt = t.slam = t.hops = t.hopAt = t.slip = t.ramT = t.oilT = 0; }

  // ---------------------------------------------------------------- drawing: little cubes, puddles and pads
  const lin = c => new THREE.Color(c).convertSRGBToLinear(), inst = (g, m, n) => { const q = new THREE.InstancedMesh(g, m, n); q.frustumCulled = false; q.setColorAt(0, lin('#fff')); CC.scene.add(q); return q; };
  const hue = {}, hot0 = lin('#5a2414'), oil0 = lin('#1b1722');
  function build() {
    mesh = { cube: inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), 6000), oil: inst(new THREE.CylinderGeometry(1, 1.04, 0.07, 14), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0.35 }), OILS + 2), pad: inst(new THREE.CylinderGeometry(1, 1.08, 1, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, emissive: lin('#5a1c38') }), 824) }; mesh.pad.castShadow = mesh.oil.receiveShadow = true;
  }
  function sync() {
    if (!CC.scene) return; if (!mesh) build(); shell(); let n = 0; const W = CC.world, t = CC.time, glass = CC.settings.quality !== 'low';
    const put = (x, y, z, s, c, r, yaw) => { if (n >= 6000) return; o3.position.set(x, y, z); o3.rotation.set(r, yaw === undefined ? r * 1.3 : yaw, r * 0.4); o3.scale.setScalar(s); o3.updateMatrix(); mesh.cube.setMatrixAt(n, o3.matrix); mesh.cube.setColorAt(n++, hue[c] || (hue[c] = lin(c))); };
    for (const f of flying) { const p = f.s.pos, c = COL[f.kind], a = t * 9 + f.n; put(p.x, p.y, p.z, f.r * 1.7, c[0], a); for (let i = 0; i < 3; i++) { const k = a + i * 2.09; put(p.x + Math.cos(k) * f.r * 1.3, p.y + Math.sin(k * 1.3) * f.r, p.z + Math.sin(k) * f.r * 1.3, f.r * 0.7, c[1], -a); } }
    for (const f of falls) if (f.t > 0) { const p = place(f); if (f.s > 1.5) { const u = f.t / f.fall, y = W.surface(f.x, f.z), R = 4.4 * f.s * (1.6 - u * 0.6); for (let i = 0; i < 36; i++) { const a = i / 36 * 6.283 + t; put(f.x + Math.cos(a) * R, W.surface(f.x + Math.cos(a) * R, f.z + Math.sin(a) * R) + 0.2, f.z + Math.sin(a) * R, 0.35, i % 2 ? '#ff5a2c' : '#ffd04a', a); } } // where it will land, on both screens
      for (let i = 0; i < 9; i++) { const a = i * 2.4; put(p.x + Math.cos(a) * 0.5 * f.s * (i ? 1 : 0), p.y + (i / 9 - 0.5) * 1.2 * f.s, p.z + Math.sin(a) * 0.5 * f.s * (i ? 1 : 0), (i ? 0.8 : 1.3) * f.s, ['#5a3a34', '#ff9a3c', '#3a2622'][i % 3], t * 5 + i); } }
    for (const g of geysers) if (g.t > 0.5 && !g.lit) { const y = W.surface(g.x, g.z); for (let i = 0; i < 16; i++) { const k = (t * 1.4 + i / 16) % 1, a = i * 2.4; put(g.x + Math.cos(a) * k * 1.6, y + 5 * Math.sin(k * 3.14), g.z + Math.sin(a) * k * 1.6, 0.42 - k * 0.2, i % 3 ? '#2a2530' : '#5a4a68', t * 6 + i); } }
    for (const o of oils) if (o.jet > 0) { const y = W.surface(o.x, o.z), h = 3.4 * Math.sin(Math.min(1, o.jet / JET) * 3.14); for (let i = 0; i < 5; i++) { const k = (t * 1.8 + i / 5 + o.x) % 1, a = i * 2.4 + o.z; put(o.x + Math.cos(a) * k, y + h * Math.sin(k * 3.14), o.z + Math.sin(a) * k, 0.36 - k * 0.16, o.lit ? (i % 2 ? '#ff7a1e' : '#ffd04a') : i % 3 ? '#2a2530' : '#5a4a68', t * 6 + i); } }
    for (const b of twins) { const s = Math.min(1, b.t * 4), y = W.surface(b.x, b.z) + Math.sin(t * 3 + b.x) * 0.04, c = Math.cos(b.yaw), k = Math.sin(b.yaw), far = b.kick * 0.25; // a little crab made of shadow
      const at = (x, h, z, e, col) => put(b.x + (x * c + (z + far) * k) * s, y + h * s, b.z + (-x * k + (z + far) * c) * s, e * s, col, 0, b.yaw);
      for (let i = -1; i <= 1; i++) for (let j = 0; j < 2; j++) at(i * 0.36, 0.5 + j * 0.34, 0, 0.37, j ? '#3b3357' : '#2c2644'); for (const e of [-1, 1]) { at(e * 0.72, 0.62, -0.1, 0.27, '#3b3357'); at(e * 0.82, 0.9, -0.2 - far, 0.3, '#574b85'); at(e * 0.26, 0.84, -0.2, 0.12, '#e6d8ff'); for (const l of [0.2, 0.5]) at(e * l, 0.16, 0, 0.17, '#2c2644'); }
      for (let i = 0; i < 4; i++) { const u = (t * 0.6 + i / 4) % 1, a = i * 1.7 + t; put(b.x + Math.cos(a) * 0.7, y + u * 1.8, b.z + Math.sin(a) * 0.7, 0.14 * (1 - u), '#b69cff', a); } }
    for (const b of pads) if (b.zap > 0) for (let i = 0; i < 5; i++) { const a = i * 1.26 + t * 5; put(b.x + Math.cos(a) * 1.5, W.surface(b.x, b.z) + 0.7, b.z + Math.sin(a) * 1.5, 0.13, '#d8fbff', a); }
    mesh.cube.count = n; let k = 0;
    for (const o of oils) { const s = Math.min(1, o.t * 5) * (o.lit ? Math.max(0.15, 1 - o.lit / LIT) : 1) * o.r; W.normal(o.x, o.z, v); o3.position.set(o.x, W.surface(o.x, o.z) + 0.06, o.z); o3.quaternion.setFromUnitVectors(w.set(0, 1, 0), v.normalize()); o3.scale.set(s, 1, s); o3.updateMatrix(); mesh.oil.setMatrixAt(k, o3.matrix); mesh.oil.setColorAt(k++, o.lit ? hot0 : oil0); }
    mesh.oil.count = k; k = 0;
    for (const b of pads) for (const [r, h, c] of [[1.7, 0.45, b.id ? '#f59ac4' : '#ff8fc0'], [1.25, 0.6, '#ffd6e8']]) { const s = Math.min(1, b.t * 6), wob = 1 + Math.sin(t * 5 + b.x) * 0.02; o3.position.set(b.x, W.surface(b.x, b.z) + h * b.sq * 0.5, b.z); o3.rotation.set(0, 0, 0); { const g = b.R / 1.75 * r * s * wob * (1.25 - b.sq * 0.25); o3.scale.set(g, h * b.sq * s, g); } o3.updateMatrix(); if (k < 824) { mesh.pad.setMatrixAt(k, o3.matrix); mesh.pad.setColorAt(k++, lin(c)); } }
    mesh.pad.count = k; for (const i in mesh) { mesh[i].visible = mesh[i].count > 0; mesh[i].instanceMatrix.needsUpdate = true; if (mesh[i].instanceColor) mesh[i].instanceColor.needsUpdate = true; }
  }
  function shell() { // the jelly balls people are stuck in
    if (!shells) { if (!CC.players.some(q => q.zorb > 0)) return; shells = [0, 1].map(() => { const q = new THREE.Mesh(new THREE.SphereGeometry(1.25, 14, 10), new THREE.MeshStandardMaterial({ color: lin('#ff8fc0'), transparent: true, opacity: 0.36, roughness: 0.15, emissive: lin('#7a2c50'), side: THREE.DoubleSide, depthWrite: false })); CC.scene.add(q); return q; }); }
    shells.forEach((m, i) => { const q = CC.players[i]; m.visible = !!q && q.zorb > 0; if (m.visible) { m.position.set(q.pos.x, q.pos.y + 0.75, q.pos.z); const s = 1 + Math.sin(CC.time * 14) * 0.06; m.scale.set(s, 2 - s, s); } });
  }
  CC.tricks = { step, sync, reset, get state() { return { twins, oils, pads, geysers, falls, flying }; } };
})();
