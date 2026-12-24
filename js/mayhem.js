// Things that happen between crabs, and things the map does by itself.
// Combos: shredder tornado (Magna + Gale, and Volt powers it), falling firerocks (Orbit + Ember), frozen waves (Rime + Tide), berserk giant Clawd (Haiku + Tempo).
// Disasters: every couple of minutes the map turns on everybody. Online the host's screen picks one and tells the other, so both get the same.
(() => {
  'use strict';
  const CC = window.CC, { DO, act, D, shove, delayed, snd, twisters, waves, shots, conduct } = CC.weapons.kit;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), o3 = new THREE.Object3D(), react = (o, k, t, c) => CC.foam.react(o, k, t, c);
  const up = q => q.alive && q.hp > 0, r2 = n => +n.toFixed(2), dice = s => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const NOBODY = { id: null, boss: 'map', isRemote: true, isHuman: false }; // what the map itself does belongs to no one

  // ---------------------------------------------------------------- the shredder: a tornado full of steel
  const NEED = 5; // pieces of steel before a tornado turns into one
  function shred(g, dt) { // called for every tornado, every step
    g.shredT = (g.shredT || 0) + dt; const y = CC.world.surface(g.x, g.z), R = g.R || 3.4;
    if (!g.shred) {
      if (g.shredT < 0.25 || g.p.isRemote || g.cold > 0) return; g.shredT = 0; let n = 0; for (const s of CC.bodies.list) if (s.alive && s.mat === 'steel' && s.held == null && Math.hypot(s.pos.x - g.x, s.pos.z - g.z) < R + 3) n++;
      if (n >= NEED) act(g.p, 'shred', { o: [r2(g.x), 0, r2(g.z)], d: [g.dx, 0, g.dz], k: g.k }); return;
    }
    if (g.cold > 0.5) { g.shred = false; g.keep = 0; free(g); return; }
    g.keep = 1; g.want = Math.max(g.want || 0, 5.4); let n = 0; const tall = 2.6 * R;
    for (const s of CC.bodies.list) { // steel from the whole map flies in and rides round and round
      if (!s.alive || s.mat !== 'steel' || s.held != null && s.held !== 'shred' || s.held === 'shred' && s.rider !== g || s.onHit && !s.hitDone && s.age < 0.4) continue;
      s.held = 'shred'; s.rider = g; s.owner = g.p.id; if (g.fire > 0.1) s.hot = 1; n++; const h = (n * 0.7549) % 1, a = n * 2.4 - g.t * (7 - h * 3), r = R * (0.35 + h * 0.75), x = g.x + Math.cos(a) * r, z = g.z + Math.sin(a) * r, far = Math.hypot(s.pos.x - g.x, s.pos.z - g.z);
      if (far > R + 2.5) { const k = Math.min(40, 14 + far) / far, high = CC.world.surface(s.pos.x, s.pos.z) + 3; s.vel.set((g.x - s.pos.x) * k, CC.clamp((high - s.pos.y) * 4, -12, 12), (g.z - s.pos.z) * k); } // on its way over the hills
      else { s.vel.set((x - s.pos.x) * 9, (y + 0.4 + h * tall - s.pos.y) * 5, (z - s.pos.z) * 9); const l = s.vel.length(); if (l > 48) s.vel.multiplyScalar(48 / l); }
      CC.bodies.wake(s);
    }
    g.steel = n; if (!n && g.shredT > 3) { g.shred = false; g.keep = 0; return; }
    const cut = 5 + Math.min(16, n * 0.12), own = g.t > 6; // the blades. They do not care whose they are once it has been going for a while
    for (const q of own ? CC.targets() : CC.foes(g.p)) { if (!up(q) || CC.ally(g.p.id, q)) continue; const l = Math.hypot(q.pos.x - g.x, q.pos.z - g.z); if (l > R + 0.8 || q.pos.y > y + tall) continue; CC.damage(q, cut * dt, { owner: g.p.id, kind: 'impact', atk: 'magna', reckless: own }); if (Math.random() < 0.3) CC.fx.sparks(q.pos.x, q.pos.y + 0.7, q.pos.z, 3, 0xffd9a0); }
    if (Math.random() < 0.3) { const a = Math.random() * 6.28; CC.fx.sparks(g.x + Math.cos(a) * R, y + Math.random() * tall, g.z + Math.sin(a) * R, 1, 0xffd9a0); }
    if ((g.grind = (g.grind || 0) - dt) <= 0) { g.grind = 0.45; snd('clang', g.x, y, g.z, 0.4, 0.6 + Math.random() * 0.5); for (const k of CC.bodies.blocks.slice()) if (k.alive && !k.float && Math.hypot(k.x - g.x, k.z - g.z) < R) CC.bodies.hitBlock(k, 60, v.set(g.dx, 0, g.dz), g.p.id); }
    if (g.live > 0) { g.live -= dt; if ((g.spark = (g.spark || 0) - dt) <= 0) { g.spark = 0.7; wired = true; conduct(g.liveBy || g.p, new THREE.Vector3(g.x, y + 1.5, g.z), D('volt', 0) * 0.45, [], R); wired = false; } } // Volt lit it up
  }
  let wired = false;
  const free = g => { for (const s of CC.bodies.list) if (s.held === 'shred' && (s.rider === g || !twisters.includes(s.rider))) { s.held = null; s.rider = null; s.hurt = true; s.flung = CC.time; CC.bodies.wake(s); } };
  DO.shred = (p, m) => {
    let g = twisters.find(q => q.p === p && q.k === m.k); if (!g) { DO.twister(p, { o: m.o, d: m.d, k: m.k }); g = twisters[twisters.length - 1]; g.t = 3.6; } if (g.shred) return;
    g.shred = true; g.shredT = 0; g.keep = 1; g.turns = g.turns || 0; if (p.isRemote) { g.x = m.o[0]; g.z = m.o[2]; } react(p.id, 'shred', 'METAL SHREDDER!', '#c9d2dc'); if (p.isRemote) CC.ui.toast('A metal shredder is loose!', '#c8503f'); CC.fx.shake(0.4); snd('clang', g.x, CC.world.surface(g.x, g.z), g.z, 1, 0.4);
  };
  CC.live = (p, lit) => { if (wired) return; for (const g of twisters) if (g.shred && !(g.live > 7) && lit.some(a => Math.hypot(a.x - g.x, a.z - g.z) < (g.R || 4) + 1.5)) { if (!(g.live > 0)) { react(p.id, 'live', 'ELECTRIC SHREDDER!', '#9fc4ff'); CC.fx.flashLight(g.x, CC.world.surface(g.x, g.z) + 3, g.z, 0x8fb4ff, 10, 0.4); } g.live = 8; g.liveBy = p; } };

  // ---------------------------------------------------------------- floating chunks on fire
  const BURN = 2.4, SPREAD = 6.5; let torched = [];
  const closest = (x, y, z, R) => { let b = null, bd = R; for (const i of CC.isles.list()) { if (i.torch) continue; const l = Math.hypot(i.x - x, i.y - 1 - y, i.z - z); if (l < bd) { bd = l; b = i; } } return b; };
  function torch(p, x, y, z) { // fire touched something up there. The shooter's screen says which chunk
    if (p.isRemote || p.boss) return; const i = closest(x, y, z, 3.2); if (i) act(p, 'torch', { o: [r2(i.x), r2(i.y), r2(i.z)], d: [0, 1, 0] });
  }
  DO.torch = (p, m) => { const i = closest(m.o[0], m.o[1], m.o[2], 4); if (!i) return; i.torch = true; torched.push({ p, i, t: 0 }); react(p.id, 'torch', 'The sky is on fire!', '#ff7a2a'); snd('steam', i.x, i.y, i.z, 0.7, 0.6); };
  DO.plunge = (p, m) => { // the chunk comes down as a meteor
    if (!Array.isArray(m.a) || m.a.length !== 3 || !m.a.every(n => Number.isFinite(n) && Math.abs(n) < 400) || !CC.inside(m.a[0], m.a[2], -1)) return; const e = torched.find(q => q.i && Math.hypot(q.i.x - m.a[0], q.i.y - m.a[1], q.i.z - m.a[2]) < 3);
    if (e) { for (const b of e.i.blocks) if (b.alive) { const s = CC.bodies.loosen(b); if (s) CC.bodies.remove(s); } torched.splice(torched.indexOf(e), 1); } // it is all in the meteor now
    CC.tricks.state.falls.push({ p, x: m.o[0], z: m.o[2], t: 0, s: 1.15, hit: 0.34, fall: 1.15, from: m.a, atk: 'ember' }); snd('wave', m.a[0], m.a[1], m.a[2], 1, 0.4);
  };
  function stepTorched(dt) {
    for (const e of torched.slice()) {
      const i = e.i; e.t += dt; if (!i.blocks.some(b => b.alive)) { torched.splice(torched.indexOf(e), 1); continue; }
      for (let n = 0; n < (torched.length > 25 ? 1 : 3); n++) if (torched.length < 60 || Math.random() < 0.3) CC.fx.flame(v.set(i.x + (Math.random() - 0.5) * 2.4, i.y - 1.5 + Math.random() * 2, i.z + (Math.random() - 0.5) * 2.4), w.set(0, 4, 0), 1.1);
      if (!e.fed && e.t > 0.8) { e.fed = true; if (!e.p.isRemote) for (const j of CC.isles.list()) if (!j.torch && Math.hypot(j.x - i.x, j.y - i.y, j.z - i.z) < SPREAD) { const p = e.p; delayed.push({ t: Math.random() * 0.5, fn: () => { if (!j.torch) act(p, 'torch', { o: [r2(j.x), r2(j.y), r2(j.z)], d: [0, 1, 0] }); } }); } } // it jumps from chunk to chunk
      if (e.t > BURN && !e.sent) { e.sent = true; if (!e.p.isRemote) { const L = CC.foes(e.p).filter(up), q = L[Math.floor(Math.random() * L.length)], n = Math.random() < 0.45 ? 1.5 : 9, at = q ? { x: q.pos.x + q.vel.x * 0.7 + (Math.random() - 0.5) * n, z: q.pos.z + q.vel.z * 0.7 + (Math.random() - 0.5) * n } : { x: i.x, z: i.z }; CC.keepIn(at, 1); act(e.p, 'plunge', { o: [r2(at.x), 0, r2(at.z)], d: [0, 1, 0], a: [r2(i.x), r2(i.y), r2(i.z)] }); } }
    }
  }

  // ---------------------------------------------------------------- frozen waves
  const WAKE = 25; let wakes = []; // a wave can be frozen as it goes past, or for a while afterwards from the water it leaves
  function wall(p, x, z, R) { // ice landed here
    if (p.isRemote || p.boss) return false; let best = null, bd = R;
    for (const q of wakes) { const t = CC.clamp((x - q.x0) * q.dx + (z - q.z0) * q.dz, 0, q.len), l = Math.hypot(x - q.x0 - q.dx * t, z - q.z0 - q.dz * t); if (l < bd) { bd = l; best = q; } }
    if (!best) return false; wakes.splice(wakes.indexOf(best), 1); if (best.w) best.w.t = 9; const l = best.live ? best.len : CC.clamp((x - best.x0) * best.dx + (z - best.z0) * best.dz, 1, best.len), e = { x: best.x0 + best.dx * l, z: best.z0 + best.dz * l }; CC.keepIn(e, 1.5);
    act(p, 'icewall', { o: [r2(e.x), 0, r2(e.z)], d: [best.dx, 0, best.dz].map(n => +n.toFixed(3)) }); return true;
  }
  DO.icewall = (p, m) => { // steep on the side it was heading for, a ramp up its back
    const W = CC.world, l = Math.hypot(m.d[0], m.d[2]) || 1, dx = m.d[0] / l, dz = m.d[2] / l, x = m.o[0], z = m.o[2], y = W.surface(x, z); for (let i = waves.length - 1; i >= 0; i--) if (Math.hypot(waves[i].x - x, waves[i].z - z) < 4) waves[i].t = 9;
    react(p.id, 'icewall', 'FROZEN WAVE!', '#7fcdf0'); snd('glass', x, y, z, 1, 0.4); snd('crack', x, y, z, 1, 1.2); CC.fx.shake(0.5); CC.post.shock(x, y + 1, z, 9);
    for (let k = -6; k <= 6; k++) for (let b = 0; b < 5; b++) { const curl = k * k * 0.035, a = k * 0.95, px = x - dz * a - dx * (b * 1.25 + curl), pz = z + dx * a - dz * (b * 1.25 + curl); if (!CC.inside(px, pz, 0.6)) continue; const h = (1 - Math.abs(k) / 9) * (1 - b * 0.21) * 1.5;
      delayed.push({ t: 0.03 * (Math.abs(k) + (4 - b)), fn: () => { for (const q of CC.bodies.blocks.slice()) if (q.alive && !q.prop && !q.float && Math.hypot(q.x - px, q.z - pz) < 1 + q.half) CC.bodies.loosen(q); W.frostUp(px, pz, 1.7, h); CC.combos.skin(px, pz, 1, b === 0 && k % 2 === 0 ? 1.5 : 0, dx * 0.5, dz * 0.5); CC.bodies.wakeNear(px, W.height(px, pz), pz, 2); if (b < 2) CC.fx.dust(px, W.height(px, pz) + 0.5, pz, 4, 0xe9fbff); } }); }
    for (const q of CC.marks(p)) { const X = q.pos.x - x, Z = q.pos.z - z, s = X * dx + Z * dz, a = Math.abs(X * -dz + Z * dx); if (!up(q) || s > 2 || s < -6.5 || a > 6 || q.pos.y > y + 4) continue; CC.damage(q, D('rime', 1) * 0.8, { owner: p.id, kind: 'ice', atk: 'rime', x, y, z }); if (!q.isRemote) { q.wet = 1; CC.freeze(q, 3); if (!q.boss) { q.vel.y = Math.max(q.vel.y, 9); q.onGround = false; q.jumped = 0.3; } } }
  };
  function stepWakes(dt) {
    for (const g of waves) if (!g.wake) { g.wake = { x0: g.x, z0: g.z, dx: g.dx, dz: g.dz, len: 0, t: 0, w: g }; wakes.push(g.wake); if (wakes.length > 80) wakes.shift(); }
    for (const q of wakes) { q.live = waves.includes(q.w); if (q.live) q.len = Math.hypot(q.w.x - q.x0, q.w.z - q.z0); else q.t += dt; } wakes = wakes.filter(q => q.t < WAKE);
    if (waves.length) for (const s of shots) if (s.kind === 'ice' && s.s.alive && !s.s.done) { const b = s.s, p = CC.players[b.owner]; if (!p || p.isRemote || !waves.some(g => Math.hypot(g.x - b.pos.x, g.z - b.pos.z) < 2.8 && b.pos.y < CC.world.surface(g.x, g.z) + 3)) continue; if (wall(p, b.pos.x, b.pos.z, 3.5)) { b.done = true; delayed.push({ t: 0, fn: () => CC.bodies.remove(b) }); } }
  }

  // ---------------------------------------------------------------- the giant Clawd finds a potion
  const RAGE = 15; let thirst = 0;
  function stepThirst(dt) {
    for (const p of CC.players) { const g = CC.pals.giant(p); if (!g) continue; g.rage = (g.rage || []).map(t => t - dt).filter(t => t > 0); if (g.rage.length && Math.random() < 0.5) CC.fx.flame(v.set(g.x + (Math.random() - 0.5) * g.w * 2, g.y + g.H * (0.4 + Math.random() * 0.6), g.z + (Math.random() - 0.5) * g.w * 2), w.set(0, 3, 0), 0.5 + g.H * 0.12); }
    if ((thirst += dt) < 0.15) return; thirst = 0;
    for (const p of CC.players) { const g = !p.isRemote && CC.pals.giant(p); if (!g || g.dizzy > 0) continue; g.smell = null; let bd = 14; for (const f of CC.tonic.list()) { if (f.s || f.t < 0.4) continue; const l = Math.hypot(f.x - g.x, f.z - g.z); if (l < g.w + 0.9) { act(p, 'chug', { o: [r2(g.x), 0, r2(g.z)], d: [0, 0, 1], k: f.k }); g.smell = null; break; } if (l < bd) { bd = l; g.smell = f; } } }
  }
  DO.chug = (p, m) => { CC.tonic.drop(m.k); const g = CC.pals.giant(p); if (!g) return; (g.rage = g.rage || []).push(RAGE); g.dizzy = 0; g.sore = 0; g.pop = 1; react(p.id, 'berserk', 'BERSERK CLAWD!', '#ff5a2c'); if (p !== CC.me && CC.state === 'play' && g.rage.length < 3) CC.ui.toast('The giant Clawd drank a potion. RUN!', '#ff5a2c'); CC.fx.catchRing(g.x, g.y + g.H, g.z, 0xff5a2c); CC.fx.shake(0.4); snd('thunder', g.x, g.y, g.z, 0.8, 0.6); };

  // ---------------------------------------------------------------- disasters
  const FIRST = 60, GAP = [80, 115], WARN = 5;
  const NAMES = { quake: ['EARTHQUAKE!', 'The ground is shaking…', '#d9b36c'], shower: ['METEOR SHOWER!', 'Something is falling from the sky…', '#ff9a3c'], lava: ['THE LAVA IS RISING! CLIMB!', 'Lava is coming up. Get somewhere high!', '#ff5a2c'], tsunami: ['TSUNAMI!', 'The sea is pulling back…', '#5b93c9'], void: ['GRAVITY IS OFF!', 'Gravity feels wrong…', '#9a6bff'] };
  let next = FIRST, now = null, last = '', lavaMesh = null; const LAST = { quake: 9, shower: 13, lava: 21, tsunami: 7, void: 13 };
  function middle() { const L = []; for (let i = 0; i < 80; i++) { const a = i * 2.4, r = CC.ARENA * 0.9 * Math.sqrt(i / 80); L.push(CC.world.height(Math.cos(a) * r, Math.sin(a) * r)); } return L.sort((a, b) => a - b)[40]; }
  function pick() { let L = Object.keys(NAMES).filter(k => k !== last && !(k === 'tsunami' && (CC.map === 'hell' || CC.world.rained() > 1)) && !(k === 'lava' && CC.world.rained() > 1)); return L[Math.floor(Math.random() * L.length)]; }
  DO.fate = (p, m) => {
    if (!Object.prototype.hasOwnProperty.call(NAMES, m.m)) return; if (CC.mode === 'online' && p.id !== 0) return; // only the host decides
    last = m.m; now = { k: m.m, t: -WARN, rng: dice(m.k | 0), n: 0, y0: Number.isFinite(m.h) ? CC.clamp(m.h, -40, 40) : middle(), a: 0 }; now.a = now.rng() * 6.283; if (CC.state === 'play') CC.ui.toast(NAMES[m.m][1], NAMES[m.m][2]); snd('thunder', 0, 5, 0, 0.8, 0.4); CC.fx.shake(0.25);
    if (m.m === 'lava' && Array.isArray(m.c)) CC.isles.rip({ k: m.l | 0 || 1, c: m.c }, null); // something to climb
  };
  function start(kind) { // on the deciding screen
    const p = CC.players[0]; if (!p) return; const m = { o: [0, 0, 0], d: [0, 0, 1], m: kind, k: 1 + Math.floor(Math.random() * 1e9), h: r2(middle()) }; if (kind === 'lava') { const c = CC.isles.pick(); m.c = c.c.slice(0, 12); m.l = 1; for (const q of m.c) q[1] = r2(Math.max(q[1], m.h)); } act(p, 'fate', m);
  }
  const burnAll = (y, dt) => { for (const q of CC.targets()) { if (!up(q) || q.boss || q.isRemote || q.pos.y > y - 0.05) continue; if (q.isHuman) CC.damage(q, 3 * dt, { kind: 'fire', atk: 'map' }); else { CC.damage(q, 6 * dt, { kind: 'fire', atk: 'map' }); q.vel.y += 20 * dt; } q.burn = Math.max(q.burn, 0.8); q.burnOwner = null; if (Math.random() < 0.3) CC.fx.flame(v.copy(q.pos), w.set(0, 4, 0), 0.8); } };
  const RUN = {
    quake(e, dt) {
      if (Math.random() < 0.3) CC.fx.shake(0.35); if (e.t > e.n * 0.8 && e.n < 11) {
        e.n++; const g = dice(Math.floor(e.a * 1e6) + e.n * 7919), a = g() * 6.283, r = Math.sqrt(g()) * CC.ARENA * 0.75, /* its own dice each jolt: what happens to people and blocks below must not change where the next one lands */ x = Math.cos(a) * r, z = Math.sin(a) * r, b = g() * 6.283, hill = g() < 0.4, big = 1.2 + g() * 1.6; snd('rock', x, CC.world.height(x, z), z, 1, 0.4); CC.fx.shake(0.6);
        if (hill) { CC.world.raise(x, z, 3.4, big); CC.bodies.wakeNear(x, CC.world.height(x, z), z, 5); for (let i = 0; i < 8; i++) CC.fx.dust(x + Math.cos(i * 0.8) * 2, CC.world.height(x, z), z + Math.sin(i * 0.8) * 2, 4, 0xc9a070); } else CC.world.fissure(x, z, Math.cos(b), Math.sin(b), 16, null);
        for (const q of CC.targets()) if (up(q) && !q.isRemote && !q.boss && q.onGround) { q.vel.y = q.isHuman ? 3 : 6; q.vel.x += (g() - 0.5) * 7; q.vel.z += (g() - 0.5) * 7; q.onGround = false; q.jumped = 0.2; } else { g(); g(); }
        for (const s of CC.bodies.list) if (s.alive && s.held == null && s.mass < 600 && Math.random() < 0.5) { s.vel.y += 4 + Math.random() * 3; CC.bodies.wake(s); }
        const L = CC.bodies.blocks.filter(k => k.alive && !k.prop && !k.float); for (let i = 0; i < 6 && L.length; i++) CC.bodies.loosen(L.splice(Math.floor(g() * L.length), 1)[0]);
      }
    },
    shower(e) { while (e.t > e.n * 0.3 && e.n < 40) { e.n++; const g = e.rng, a = g() * 6.283, r = Math.sqrt(g()) * CC.ARENA * 0.95, q = { x: Math.cos(a) * r, z: Math.sin(a) * r }; CC.keepIn(q, 1); const big = e.n % 13 === 0; CC.tricks.state.falls.push({ p: NOBODY, x: q.x, z: q.z, t: 0, s: big ? 1.9 : 0.7 + g() * 0.5, hit: big ? 0.5 : 0.24, fall: big ? 1.8 : 1.2, atk: 'map' }); } },
    lava(e, dt) { // up for five seconds, holds, and drains away
      const k = e.t < 5 ? e.t / 5 : e.t < 15 ? 1 : 1 - (e.t - 15) / 6, y = e.y = e.y0 - 3 + 4.1 * Math.max(0, k * k * (3 - 2 * k)); burnAll(y, dt); if (Math.random() < 0.5) { const a = Math.random() * 6.28, r = Math.random() * CC.ARENA, x = Math.cos(a) * r, z = Math.sin(a) * r; if (CC.world.height(x, z) < y) { CC.fx.flame(v.set(x, y, z), w.set(0, 5, 0), 1.2); CC.fx.sparks(x, y + 0.2, z, 3, 0xffb03c); } }
      if (e.t > e.n * 0.35 && e.t < 15) { e.n++; const g = e.rng, a = g() * 6.283, r = g() * CC.ARENA, x = Math.cos(a) * r, z = Math.sin(a) * r; if (CC.world.height(x, z) < y) { CC.world.melt(x, z, 1.8, 0.12); CC.world.boil(x, z, 2.5, 1); } }
    },
    tsunami(e, dt) { // a wall of water from one side to the other
      const c = Math.cos(e.a), s = Math.sin(e.a), A = CC.ARENA, W = CC.world, at = -A * 1.1 + e.t * 9; e.at = at; if (at > A * 1.1) return; const soak = (e.soak = (e.soak || 0) + dt) > 0.05; const k = e.soak; if (soak) e.soak = 0;
      for (let i = -Math.ceil(A / 1.6); i <= A / 1.6; i++) { const x = c * at - s * i * 1.6, z = s * at + c * i * 1.6; if (!CC.inside(x, z)) continue; if (soak) { W.addWater(x, z, 1.4, 5.5 * k); W.pushWater(x, z, 1.8, c, s, 9); W.douse(x, z, 1.6); } const y = W.surface(x, z); for (let j = 0; j < 2; j++) CC.fx.spray(v.set(x, y + Math.random() * 2.6, z), w.set(c * 9, 2 + Math.random() * 3, s * 9), 0.55); }
      for (const q of CC.targets()) if (up(q) && !q.isRemote && !q.boss && Math.abs(q.pos.x * c + q.pos.z * s - at) < 1.3 && q.pos.y < W.height(q.pos.x, q.pos.z) + 2.4) { q.wet = 1; q.burn = 0; const f = q.isHuman ? 40 : 75; q.vel.x += c * f * dt; q.vel.z += s * f * dt; if (!(q.tideT > CC.time)) { q.tideT = CC.time + 2; CC.damage(q, 8, { kind: 'water', atk: 'map', x: q.pos.x - c, y: q.pos.y, z: q.pos.z - s }); q.vel.y = Math.max(q.vel.y, 5); q.onGround = false; q.jumped = 0.2; } }
      for (const b of CC.bodies.list) if (b.alive && b.held == null && b.mass < 700 && Math.abs(b.pos.x * c + b.pos.z * s - at) < 1.6) { CC.bodies.wake(b); b.vel.x += c * 40 * dt; b.vel.z += s * 40 * dt; b.vel.y += 14 * dt; }
      if (e.t > e.n * 0.5) { e.n++; snd('wave', c * at, 1, s * at, 1, 0.5); CC.fx.shake(0.3); }
    },
    void(e) { if (e.t >= e.n * 5 && e.n < 2) { e.n++; CC.combos.zeroG({ pos: { x: 0, y: 2, z: 0 } }); } },
  };
  function stepFate(dt) {
    if (CC.bossFight() || CC.state !== 'play') return; const decides = CC.mode !== 'online' || CC.me && CC.me.id === 0;
    if (decides && !now && CC.weapons.clock > next) start(pick()); if (!now) return;
    const was = now.t; now.t += dt; if (now.t < 0) { if (Math.random() < 0.25) CC.fx.shake(0.06 + 0.1 * (1 + now.t / WARN)); return; }
    if (was < 0) { CC.ui.toast(NAMES[now.k][0], NAMES[now.k][2]); CC.fx.shake(0.8); snd('bigboom', 0, 4, 0, 1, 0.5); }
    RUN[now.k](now, dt); if (now.t > LAST[now.k]) { now = null; next = CC.weapons.clock + GAP[0] + Math.random() * (GAP[1] - GAP[0]); }
  }
  // Computer players climb when the lava comes: to the nearest chunk, holding jump
  function climb() { const b = CC.bot; if (!b || b.climbs) return; const old = b.think; b.climbs = true; b.think = (p, q, dt) => { old(p, q, dt); if (!now || now.k !== 'lava' || now.t > 15) return; const y = Math.max(now.y || -99, now.y0 + 1); if (p.pos.y > y + 0.6 && p.onGround) { p.input.mx = p.input.mz = 0; p.input.jump = false; return; } let t = null, bd = 1e9; for (const i of CC.isles.list()) { const l = Math.hypot(i.x - p.pos.x, i.z - p.pos.z); if (i.y > y && l < bd) { bd = l; t = i; } } if (!t) return; const x = t.x - p.pos.x, z = t.z - p.pos.z, l = Math.hypot(x, z) || 1, s = Math.sin(p.yaw), c = Math.cos(p.yaw); p.input.mz = (x * -s + z * -c) / l; p.input.mx = (x * c + z * -s) / l; p.input.sprint = true; p.input.jump = l < 3.4; }; }

  function step(dt) { climb(); stepTorched(dt); stepWakes(dt); stepThirst(dt); stepFate(dt); for (const s of CC.bodies.list) if (s.held === 'shred' && !twisters.includes(s.rider)) { s.held = null; s.rider = null; s.hurt = true; CC.bodies.wake(s); } }
  function reset() { torched = []; wakes = []; now = null; last = ''; next = FIRST + Math.random() * 25; if (lavaMesh) lavaMesh.visible = false; for (const p of CC.players) for (const q of [p, p.human]) if (q) q.tideT = 0; }
  function sync() {
    const on = !!now && now.k === 'lava' && now.y != null && now.t > 0; if (!lavaMesh) { if (!on || !CC.scene) return; lavaMesh = new THREE.Mesh(new THREE.PlaneGeometry(64, 64, 48, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { t: { value: 0 } }, transparent: true, side: THREE.DoubleSide,
      vertexShader: 'uniform float t; varying vec3 p; void main(){ p = position; p.y += sin(p.x * 0.7 + t * 1.6) * 0.09 + cos(p.z * 0.9 - t * 1.3) * 0.09; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
      fragmentShader: 'uniform float t; varying vec3 p; float h(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); } float n(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); } void main(){ vec2 q = floor(p.xz * 4.0) / 4.0; float a = n(q * 0.5 + t * 0.18) * 0.65 + n(q * 1.3 - t * 0.25) * 0.35; vec3 c = mix(vec3(0.75, 0.07, 0.01), vec3(1.0, 0.42, 0.05), smoothstep(0.3, 0.55, a)); c = mix(c, vec3(1.0, 0.85, 0.35), smoothstep(0.62, 0.78, a)); gl_FragColor = vec4(c, 0.96); }' })); lavaMesh.frustumCulled = false; CC.scene.add(lavaMesh); }
    lavaMesh.visible = on; if (on) { lavaMesh.position.y = now.y; lavaMesh.material.uniforms.t.value = CC.time; }
  }
  CC.mayhem = { step, sync, reset, shred, free, torch, wall, start, get now() { return now; }, get state() { return { torched, wakes, next }; }, set next(t) { next = t; } };
})();
