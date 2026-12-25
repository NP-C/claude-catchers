// Fire meets water: rising steam, steam tornadoes, hurricanes, and in the end weather that never stops.
window.CC = window.CC || {};
(() => {
  const CC = window.CC, { DO, act, trace, delayed, snd, twisters } = CC.weapons.kit;
  const NEED = 5, SOAK = 1.2, GROW = 0.03, MOST = 30, WILD = 45; // seconds of steady fire for a steam tornado, seconds of water to drown a fire tornado, share of the full size a second, storms at once
  const v = new THREE.Vector3(), w = new THREE.Vector3(), eye = new THREE.Vector3(), dir = new THREE.Vector3(), o3 = new THREE.Object3D();
  let clouds = [], storms = [], sky = null, pulse = 0, eaten = new Set();
  const rnd = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5; return s - Math.floor(s); }; // the same on both screens
  const react = (o, k, t, c) => CC.foam.react(o, k, t, c), full = () => CC.ARENA * 0.5;
  // How far a player's aim passes from a spot, or 99 when it is behind them or too far
  function miss(p, x, y, z, range) { CC.eye(p, eye); CC.aim(p, dir); w.set(x, y, z).sub(eye); const t = w.dot(dir); return t < 0 || t > range ? 99 : w.addScaledVector(dir, -t).length(); }

  function make(p, k, x, z, R, name, steam, free) {
    clouds = clouds.filter(c => Math.hypot(c.x - x, c.z - z) > 9); const near = storms.find(s => s.k === k || !free && !s.free && !sky && s.t < 1.5 && Math.hypot(s.x - x, s.z - z) < 7); if (near) { near.want = Math.max(near.want, R); return; }
    if (storms.length >= (sky ? WILD : MOST)) storms.shift(); storms.push({ p, k, x, z, steam, R: 1, want: R, t: 0, beat: 0, hit: 0, sent: R });
    react(p.id, 'storm', name, '#9fdcff'); const y = CC.world.surface(x, z); snd('bigboom', x, y, z, 1, 0.4); snd('thunder', x, y, z, 1, 0.6); CC.fx.shake(0.6); CC.post.shock(x, y + 2, z, 12); for (let i = 0; i < 12; i++) CC.fx.steam(x + Math.cos(i) * 3, y + i % 4, z + Math.sin(i) * 3, 2);
  }
  // The attacker's screen decides, then tells the other one
  DO.storm = (p, m) => { // m.k is the fire tornado it grew out of, if there was one
    const i = twisters.findIndex(t => t.k === m.k); if (i >= 0) { CC.scene.remove(twisters[i].mesh); twisters.splice(i, 1); }
    const hot = m.at[1] > 0; make(p, m.k, m.at[0], m.at[2], hot ? CC.clamp(m.at[1], 6, full()) : 3.6, hot ? (m.s ? 'TYPHOON!' : 'HURRICANE!') : 'Steam tornado!', !hot, !!m.s); const s = m.s && storms.find(s => s.k === m.k); if (s) s.free = true; // free: a typhoon never merges, so there can be many
  };
  DO.grow = (p, m) => { let s = storms.find(q => q.k === m.k); if (!s) { if (eaten.has(m.k)) return; storms.push(s = { p, k: m.k, steam: !!m.s, x: m.at[0], z: m.at[2], R: 1, want: 1, t: 2, beat: 0, hit: 0, sent: 1 }); } s.want = Math.max(s.want, m.at[1]); if (p.isRemote) { s.tx = m.at[0]; s.tz = m.at[2]; } };
  DO.weather = (p, m) => {
    if (eaten.has(m.k)) return; eaten.add(m.k); storms = storms.filter(s => s.k !== m.k); if (sky) return hellstorm(p, m); sky = { p, k: m.k % 9973, t: 0, n: 0, look: 0 }; react(p.id, 'weather', 'THE STORM IS HERE TO STAY', '#9fdcff');
    if (CC.state === 'play') CC.ui.toast('The hurricane has swallowed the sky', '#9fdcff'); snd('thunder', m.at[0], 10, m.at[2], 1, 0.4); snd('bigboom', m.at[0], 5, m.at[2], 1, 0.3); CC.fx.shake(1); CC.post.shock(m.at[0], 4, m.at[2], 14);
  };
  // A storm on top of a storm. Each one more makes the waves higher and the sea hotter
  function hellstorm(p, m) {
    sky.hell = (sky.hell || 0) + 1; sky.hp = p; sky.ht = sky.ht || 0; CC.world.scorch(true); react(p.id, 'hell', sky.hell > 1 ? 'IT GETS WORSE' : 'HELLSTORM!', '#ff5a2c'); if (CC.state === 'play') CC.ui.toast(sky.hell > 1 ? 'The sea rises higher' : 'The sea is on fire. Dive and you drown', '#ff5a2c');
    snd('bigboom', m.at[0], 5, m.at[2], 1, 0.25); snd('thunder', m.at[0], 10, m.at[2], 1, 0.3); CC.fx.shake(1); CC.post.shock(m.at[0], 4, m.at[2], 14); CC.fx.flashLight(m.at[0], 8, m.at[2], 0xff5a2c, 24, 0.8);
  }
  const heat = (x, z, t) => Math.sin(x * 0.31 + t * 0.5) * Math.cos(z * 0.27 - t * 0.37) + 0.5 * Math.sin((x - z) * 0.19 + t * 0.8); // above 0.1 the sea burns, below -0.55 it drags you under
  function stepHell(dt) {
    const W = CC.world, s = sky, L = s.hell, t = (s.ht += dt), lava = CC.map === 'hell'; if (!lava && W.rained() < 5 + L * 2) W.rain(1.1 * dt); W.heave(t, Math.min(1, t / 6) * (0.9 + L * 0.45));
    for (const q of CC.targets()) {
      if (!q.alive || q.hp <= 0 || q.boss || !(W.waterDepth(q.pos.x, q.pos.z) > 0.4)) { q.gasp = 0; continue; } const x = q.pos.x, z = q.pos.z, y = W.surface(x, z), h = heat(x, z, t), head = q.pos.y + q.height * 0.8, m = q.isHuman ? 0.6 : 1, by = s.hp.id;
      if (!q.isRemote && !q.isHuman) { q.wet = Math.min(q.wet, 0.5); if (h < -0.55 && q.pos.y < y + 0.5) q.vel.y -= 46 * dt; const a = t * 0.9; q.vel.x += Math.cos(a) * 7 * L * 0.6 * dt; q.vel.z += Math.sin(a * 1.3) * 7 * L * 0.6 * dt; }
      if (head < y - 0.1) { q.gasp = (q.gasp || 0) + dt; if (!q.isRemote) q.burn = 0; if (q.gasp > 1) { CC.damage(q, (5 + L) * m * dt, { owner: by, kind: 'water', x, y, z }); if (q === CC.me && !(q.gaspAt > CC.time)) { q.gaspAt = CC.time + 6; CC.ui.toast('Drowning! Hold jump', '#4aa8f0'); } if (Math.random() < 0.3) CC.fx.splash(x, y, z, 0.4); } }
      else { q.gasp = Math.max(0, (q.gasp || 0) - dt * 2); if (h > 0.1 && q.pos.y < y + 0.7) { CC.damage(q, (2.5 + L) * m * dt, { owner: by, kind: 'fire', x, y, z }); if (!q.isRemote) { q.burn = Math.max(q.burn, 2.5); q.burnOwner = by; } } }
    }
    const c = CC.camera && CC.camera.position; if (c) for (let i = 0; i < 9; i++) { const x = c.x + (Math.random() - 0.5) * 34, z = c.z + (Math.random() - 0.5) * 34; if (heat(x, z, t) > 0.1 && CC.inside(x, z, 0) && W.waterDepth(x, z) > 0.3) CC.fx.flame(v.set(x, W.surface(x, z) + 0.2, z), w.set(0, 5 + Math.random() * 6, 0), 1.6 + Math.random() * 1.6); }
    if (Math.floor(t / 3) !== Math.floor((t - dt) / 3)) { snd('wave', 0, 5, 0, 1, 0.3); if (CC.me && CC.me.pos) CC.fx.shake(0.15); }
  }
  // The weather makes typhoons of its own, in the same places on both screens
  function brew(dt) {
    const s = sky, gap = s.hell ? Math.max(0.8, 2.5 - s.hell * 0.4) : 4; s.bt = (s.bt === undefined ? gap - 2 : s.bt) + dt; if (s.bt < gap) return; s.bt = 0; const n = s.bn = (s.bn || 0) + 1; if (storms.length >= WILD) return; // only what a computer can draw stops them
    const r = CC.ARENA * 0.8 * Math.sqrt(rnd(n, s.k + 5)), u = rnd(s.k + 9, n) * 6.28; storms.push({ p: s.p, k: 5e8 + n * 101, x: Math.cos(u) * r, z: Math.sin(u) * r, R: 1, want: 4 + rnd(n, 7) * (s.hell ? 5 : 2.5), t: 0, beat: 0, hit: 0, sent: 99, wild: 24 }); snd('wave', 0, 6, 0, 0.6, 0.4);
  }
  const spot = (x, y, z) => [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)];
  const begin = (p, k, x, z, hot) => act(p, 'storm', { at: spot(x, hot, z), k });
  function soak(p, t, n) { t.soak = (t.soak || 0) + n; CC.fx.steam(t.x + Math.random() * 4 - 2, CC.world.surface(t.x, t.z) + Math.random() * 6, t.z + Math.random() * 4 - 2, 1.4); if (t.soak >= SOAK && !p.isRemote && !p.boss && !t.gone) { t.gone = true; begin(p, t.k, t.x, t.z, Math.max(1, t.R || 1)); } }
  const wave = DO.wave; DO.wave = (p, m) => { wave(p, m); for (const t of twisters.slice()) { const x = t.x - m.o[0], z = t.z - m.o[2], s = x * m.d[0] + z * m.d[2]; if (s > 0 && s < 15 && Math.abs(x * m.d[2] - z * m.d[0]) < 5) delayed.push({ t: s / 14, fn: () => { if (twisters.includes(t)) t.forever ? soak(p, t, SOAK) : drench(p, t, 1); } }); } };

  // Flames on water, water on flames, or two jets crossing
  function meet(p) {
    CC.eye(p, eye); CC.aim(p, dir); const W = CC.world, h = trace(eye.clone(), dir.clone(), p.jetting ? 17 : 10, p, 0.1, true), hell = CC.map === 'hell';
    if (p.flaming && !hell && W.waterDepth(h.x, h.z) > 0.03) return h; if (p.jetting && hell && W.waterDepth(h.x, h.z) > 0.03) return h;
    if (p.jetting && [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(e => W.fireAt(h.x + e[0], h.z + e[1]) > 0.1)) return h;
    if (p.jetting) for (const q of CC.players) if (q !== p && q.flaming && q.alive) { const a = eye.clone(), d = dir.clone(); CC.eye(q, eye); CC.aim(q, dir); for (let t = 2; t < 16; t += 1.5) for (let s = 1.5; s < 10; s += 1.5) if (v.copy(a).addScaledVector(d, t).distanceTo(w.copy(eye).addScaledVector(dir, s)) < 1.4) return { x: v.x, z: v.z }; }
    return null;
  }
  function steam(p, dt) {
    if (!p.flaming && !p.jetting) return; const W = CC.world;
    if (p.jetting) for (const t of twisters.slice()) if (t.forever && !t.gone && miss(p, t.x, W.surface(t.x, t.z) + 2, t.z, 15) < 4.5) { soak(p, t, dt * CC.haste(p)); return; }
    let c = clouds.find(c => miss(p, c.x, W.surface(c.x, c.z) + 1, c.z, 18) < 3.2); // once it is rising, keep firing into it
    if (!c) { p.meetT = (p.meetT || 0) - dt; if (p.meetT > 0) return; p.meetT = 0.08; const h = meet(p); if (!h) return; c = clouds.find(c => Math.hypot(c.x - h.x, c.z - h.z) < 4.5); if (!c) clouds.push(c = { x: h.x, z: h.z, n: 0, k: 0 }); }
    c.p = p; c.n = Math.min(NEED, c.n + dt * CC.haste(p)); c.fed = 0.4; if (c.n >= NEED && !p.isRemote && !p.boss) { clouds.splice(clouds.indexOf(c), 1); begin(p, 1 + Math.floor(Math.random() * 1e9), c.x, c.z, 0); }
  }
  function feed(p, dt) { // any attack aimed at a storm makes it bigger
    if (p.isRemote || p.boss || !p.input || !(p.input.fire || p.input.alt) || p.hold || p.energy < 3) return;
    for (const s of storms) if (s.t > 1 && miss(p, s.x, CC.world.surface(s.x, s.z) + 3, s.z, 30 + s.R) < s.R + 1) {
      if (s.wild) { s.wild = 0; s.sent = 0; } s.want = Math.max(s.want, Math.min(full(), s.want + GROW * (sky ? 2 : 1) * full() * dt * CC.haste(p) * (p.flaming || p.jetting ? 1.35 : 1))); if (Math.random() < 0.3) CC.fx.steam(s.x + (Math.random() - 0.5) * s.R, CC.world.surface(s.x, s.z) + Math.random() * 5, s.z + (Math.random() - 0.5) * s.R, 1.5);
      if (s.want - s.sent > 0.35) { s.sent = s.want; act(p, 'grow', { at: spot(s.x, Math.min(50, s.want), s.z), k: s.k, s: s.steam ? 1 : 0 }); }
      if (s.want >= full() && !s.done) { s.done = true; delayed.push({ t: s.R > full() * 0.85 ? 0 : 1.2, fn: () => { if (storms.includes(s)) act(p, 'weather', { at: spot(s.x, 0, s.z), k: s.k }); } }); } // fed very fast, it still gets to be seen at full size first
    }
  }
  // Water somebody poured on purpose, as opposed to the sea or a pond, by 2 m square. The ground stays wet for 40 s even if the water runs off
  const wet = new Map(), cell = (x, z) => Math.floor(x / 2) * 1000 + Math.floor(z / 2);
  function poured(x, z) { wet.set(cell(x, z), CC.time + 40); }
  function puddle(x, z) { return [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].some(o => wet.get(cell(x + o[0], z + o[1])) > CC.time && !(CC.world.fireAt(x + o[0], z + o[1]) > 0.2)); }
  // Water does to Gale's tornado what fire does: a jet for a moment, a wave, or crossing a puddle Tide left, and it is a typhoon that never ends. Once the sky storm is here, any water will do
  function drench(p, t, dt) { if (p.isRemote || p.boss || t.gone || t.forever || t.cold > 0 || CC.map === 'hell') return false; t.drip = (t.drip || 0) + dt; if (t.drip < 0.5) return false; t.gone = true; delayed.push({ t: 0, fn: () => act(p, 'storm', { at: spot(t.x, Math.max(1, t.R || 1), t.z), k: t.k, s: 1 }) }); return true; }
  // Fire, water or air shot into a tornado makes it bigger, until it is half as wide as the map
  function swell(p, dt) {
    const id = p.crabs[p.cur], shot = p.altGlow === 1 && (id === 'ember' || id === 'tide'); if (p.isRemote || p.boss || p.hold || !(p.flaming || p.jetting || p.gusting || shot)) return;
    for (const t of twisters) {
      if (t.gone || t.cold > 0 || p.jetting && t.forever || miss(p, t.x, CC.world.surface(t.x, t.z) + 2.5, t.z, 24 + (t.R || 3.4)) > (t.R || 3.4) + 0.6) continue;
      if (p.jetting && drench(p, t, dt * CC.haste(p))) continue;
      const now = Math.max(t.want || 0, t.R || 3.4); t.want = Math.min(full(), now + GROW * full() * 1.6 * dt * CC.haste(p) + (shot ? 1.2 : 0)); t.keep = 12;
      if (t.sentR === undefined || t.want - t.sentR > 0.35 || !(t.sentT > CC.time - 3)) { t.sentR = t.want; t.sentT = CC.time; act(p, 'swell', { at: spot(t.x, t.want, t.z), d: [+t.dx.toFixed(3), 0, +t.dz.toFixed(3)], k: t.k }); }
      if (p.flaming && t.p === p && !t.forever && (t.heat = (t.heat || 0) + dt * CC.haste(p)) > 0.7) act(p, 'blaze', { o: spot(t.x, 0, t.z), d: [+t.dx.toFixed(3), 0, +t.dz.toFixed(3)], k: t.k });
    }
  }
  function stepStorm(s, dt) {
    const W = CC.world, id = s.p.id; s.t += dt; s.R += (s.want - s.R) * Math.min(1, dt * 1.6); const R = s.R, a = s.k % 628 / 100, t = s.t * 0.4;
    s.x += (Math.cos(a + t) * 3 + Math.sin(t * 2.3 + a) * 1.5 - s.x * 0.09) * dt; s.z += (Math.sin(a * 2 + t * 1.2) * 3 + Math.cos(t * 1.7 + a) * 1.5 - s.z * 0.09) * dt;
    if (s.tx !== undefined) { const k = Math.min(1, dt * 2), x = (s.tx - s.x) * k, z = (s.tz - s.z) * k; s.x += x; s.z += z; if (Math.hypot(s.tx - s.x, s.tz - s.z) < 0.3) s.tx = undefined; } CC.keepIn(s, 1);
    if (!s.p.isRemote && CC.mode === 'online' && !(s.wild > 0) && (s.beat += dt) > Math.max(2.5, storms.length * 0.3)) { s.beat = 0; act(s.p, 'grow', { at: spot(s.x, Math.min(50, s.want), s.z), k: s.k, s: s.steam ? 1 : 0 }); } // keeps both screens together
    const y = W.surface(s.x, s.z), top = y + 6 + R;
    // it lifts everything, whoever made it. The eye in the middle is calm
    for (const q of CC.targets()) { if (!q.alive || q.hp <= 0) continue; const x = q.pos.x - s.x, z = q.pos.z - s.z, l = Math.hypot(x, z) || 1; if (l > R || q.pos.y > top || q.stormT === CC.time) continue; q.stormT = CC.time; const calm = R > 5 && l < R * 0.24; if (!q.isRemote) q.wet = 1; if (calm) continue; const k = 1 - l / R * 0.6;
      const foe = s.steam && (q.isHuman ? q.side : q.id) !== id; CC.damage(q, (3.2 + Math.min(5, R * 0.35)) * (foe ? 2.4 : 1) * k * dt, { owner: id, kind: s.steam ? 'steam' : 'water', x: s.x, y, z: s.z }); if (q.isRemote || q.boss || s.steam) continue; const m = q.isHuman ? 0.3 : 0.9; q.vel.x += (-z / l * 34 - x / l * 15) * k * m * dt; q.vel.z += (x / l * 34 - z / l * 15) * k * m * dt; if (!q.isHuman) { q.vel.y += 26 * k * dt; q.onGround = false; q.jumped = 0.2; } }
    for (const b of CC.bodies.list) if (b.alive && b.mass < 200 && !(b.onHit && !b.hitDone)) { const x = b.pos.x - s.x, z = b.pos.z - s.z, l = Math.hypot(x, z) || 1; if (l > R || b.pos.y > top) continue; CC.bodies.wake(b); const k = 1 - l / R * 0.5; b.vel.x += (-z / l * 36 - x / l * 20) * k * dt; b.vel.z += (x / l * 36 - z / l * 20) * k * dt; b.vel.y += 30 * k * dt; b.hurt = true; b.owner = id; }
    CC.foam.pull(s.x, s.z, R + 1, 14 * dt);
    if ((s.hit += dt) > 0.3) { s.hit = 0; let n = 3; for (const b of CC.bodies.blocks.slice()) if (n && b.alive && Math.hypot(b.x - s.x, b.z - s.z) < R * 0.7) { n--; CC.bodies.hitBlock(b, 14, v.set(-(b.z - s.z), 0, b.x - s.x).normalize(), id); }
      const i = Math.floor(s.t / 0.3), u = rnd(s.k % 997, i) * 6.28, l = R * rnd(i, s.k % 997); const x = s.x + Math.cos(u) * l, z = s.z + Math.sin(u) * l; W.douse(x, z, 2.2); if (CC.map !== 'hell' && CC.inside(x, z, 1) && W.waterDepth(x, z) < 0.35) W.addWater(x, z, 1.4, 0.16);
      if (i % 11 === 0 && R > 5) bolt(s.p, x, z); }
    for (let i = 0; i < (2 + R * 0.25) * Math.min(1, 5 / storms.length); i++) { const u = Math.random() * 6.28, l = R * (0.3 + Math.random() * 0.7); if (Math.random() < 0.5) CC.fx.dust(s.x + Math.cos(u) * l, y + 0.3, s.z + Math.sin(u) * l, 1, 0xd6e6ee); else CC.fx.spray(v.set(s.x + Math.cos(u) * l, y + Math.random() * 5, s.z + Math.sin(u) * l), w.set(-Math.sin(u) * 14, 3, Math.cos(u) * 14), 0.25); }
  }
  function bolt(p, x, z) { if (CC.inside(x, z, 0.5)) DO.strike(p, { o: [x, 0, z], d: [0, 0, 1], at: [x, 0, z], wild: true }); }

  // The permanent storm: rain, wind, floods and lightning until the match ends
  function stepSky(dt) {
    const W = CC.world, s = sky; s.t += dt; const hell = CC.map === 'hell', a = s.k + s.t * 0.12, gust = 0.55 + 0.45 * Math.sin(s.t * 0.7 + s.k), x = Math.cos(a) * gust, z = Math.sin(a) * gust; s.wx = x; s.wz = z;
    if (!hell) { W.rain((0.022 + s.t * 0.0007) * dt); const l = W.rained(), k = l > 12 ? 3 : l > 4 ? 2 : l > 1 ? 1 : 0; if (k > (s.mark || 0)) { s.mark = k; CC.ui.toast(['', 'The arena is flooding', 'Everything is going under', 'Nothing but sea'][k], '#4aa8f0'); } } // it pours harder and harder, and there is no upper limit
    for (const q of CC.targets()) if (!q.isRemote && q.alive && !q.boss) { q.wet = Math.max(q.wet, 0.55); if (!q.isHuman) { q.vel.x += x * (q.onGround ? 9 : 5) * dt; q.vel.z += z * (q.onGround ? 9 : 5) * dt; } }
    for (const b of CC.bodies.list) if (b.alive && b.mass < 120 && b.vel.lengthSq() > 0.4) { b.vel.x += x * 5 * dt; b.vel.z += z * 5 * dt; }
    const n = Math.floor(s.t / 0.5); if (n !== s.n) { s.n = n;       for (let i = 0; i < 5; i++) { const e = { x: (rnd(s.k + n, i) - 0.5) * 2 * CC.ARENA, z: (rnd(i, s.k + n) - 0.5) * 2 * CC.ARENA }; if (!CC.inside(e.x, e.z, 1)) continue; W.douse(e.x, e.z, 2.6); }
      if (n % 9 === 0) { const r = CC.ARENA * 0.85 * Math.sqrt(rnd(n, s.k)), u = rnd(s.k, n) * 6.28; bolt(s.p, Math.cos(u) * r, Math.sin(u) * r); }
      if (n % 8 === 3) snd('wave', 0, 6, 0, 0.7, 0.35); }
  }
  function step(dt) {
    if (CC.state !== 'play') return;
    for (const p of CC.players) if (p.alive && p.hp > 0) { steam(p, dt); swell(p, dt); feed(p, dt); }
    for (const c of clouds) if (c.p && c.n > 0.4) { const y = CC.world.surface(c.x, c.z); for (const q of CC.foes(c.p)) if (q.alive && q.hp > 0 && Math.hypot(q.pos.x - c.x, q.pos.z - c.z) < 2.2 + c.n * 0.4 && q.pos.y < y + 3 + c.n) CC.damage(q, (4 + c.n * 2) * dt, { owner: c.p.id, kind: 'steam', x: c.x, y, z: c.z }); } // scalding
    clouds = clouds.filter(c => { c.fed -= dt; if (c.fed < 0) c.n -= dt * 0.35; const y = CC.world.surface(c.x, c.z); if (Math.random() < 0.25 + c.n * 0.15) CC.fx.steam(c.x + (Math.random() - 0.5) * (1 + c.n * 0.5), y + 0.3 + Math.random() * c.n, c.z + (Math.random() - 0.5) * (1 + c.n * 0.5), 0.6 + c.n * 0.35); if (Math.floor(c.n) > c.k) { c.k = Math.floor(c.n); snd('steam', c.x, y, c.z, 0.5 + c.k * 0.1, 1.2 - c.k * 0.12); } return c.n > 0; });
    if (!sky) for (let i = 0; i < storms.length; i++) for (let j = storms.length - 1; j > i; j--) { const a = storms[i], b = storms[j]; if (a.free || b.free) continue; if (Math.hypot(a.x - b.x, a.z - b.z) < Math.max(a.R, b.R) * 0.8 && a.t > 2 && b.t > 2) { const big = a.R >= b.R ? a : b, sm = big === a ? b : a; big.want = Math.min(full() - 0.1, Math.hypot(big.want, sm.want)); storms.splice(storms.indexOf(sm), 1); react(big.p.id, 'merge', 'The storms merge!', '#9fdcff'); break; } }
    for (const s of storms.slice()) stepStorm(s, dt); if (sky) { stepSky(dt); brew(dt); if (sky.hell) stepHell(dt); } storms = storms.filter(s => !(s.wild > 0) || (s.wild -= dt) > 0 || (s.wild = 0));
  }
  // 1 inside a storm, 0 far away: trainers and computer players keep clear
  const at = (x, z) => { let k = 0; for (const s of storms) k = Math.max(k, Math.min(1, (s.R + 3.5 - Math.hypot(s.x - x, s.z - z)) / 4)); return k; };

  // ---------------------------------------------------------------- drawing
  const time = { value: 0 }, pool = []; let sea = null, level = 0, blaze = null, cubes = null, rain = null, veil = null, shade = 0;
  const lin = c => new THREE.Color(c).convertSRGBToLinear(), GREY = ['#eef4f6', '#c4d3da', '#9fb4c0', '#7f96a6'].map(lin), DARK = ['#59656f', '#46515b', '#6c7882'].map(lin), EMBER = ['#5a2018', '#3a1412', '#8a2f16'].map(lin), FIRE = ['#ff5a1c', '#ff9a2e', '#ffd45a', '#e8380f'].map(lin);
  function funnel() {
    const pts = []; for (let i = 0; i <= 18; i++) { const y = i / 18; pts.push(new THREE.Vector2(0.32 + 0.68 * Math.pow(y, 1.5), y)); } const geo = new THREE.LatheGeometry(pts, 40), g = new THREE.Group();
    for (const k of [1, 0.6]) { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { uT: time, uK: { value: 0 }, uS: { value: k * 9 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'uniform float uT, uS; varying vec3 vP; varying float vD; void main(){ vec3 p = position; vP = p; p.x += sin(uT * 1.7 + p.y * 5.0 + uS) * 0.1 * p.y; p.z += cos(uT * 1.4 + p.y * 5.5 + uS) * 0.1 * p.y; vec4 mv = modelViewMatrix * vec4(p, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform float uT, uK, uS; varying vec3 vP; varying float vD; float h(vec3 p){ p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); } float n(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
        void main(){ float a = atan(vP.z, vP.x) + uT * 4.5 - vP.y * 5.0; vec3 q = vec3(cos(a) * 2.2, vP.y * 7.0 - uT * 1.6, sin(a) * 2.2 + uS); float c = n(q) * 0.6 + n(q * 2.4) * 0.4 + 0.22 * sin(a * 3.0 + vP.y * 14.0); float al = smoothstep(0.24, 0.6, c) * (1.0 - smoothstep(0.86, 1.0, vP.y)) * uK * (0.15 + 0.85 * smoothstep(2.0, 9.0, vD)); gl_FragColor = vec4(mix(vec3(0.16, 0.24, 0.31), vec3(0.8, 0.9, 0.95), smoothstep(0.25, 0.85, c)), al * 0.86); }` })); m.scale.set(k, 1, k); m.renderOrder = 5; m.frustumCulled = false; g.add(m); }
    g.name = 'storm'; CC.scene.add(g); return g;
  }
  const inst = (m, n) => { const q = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), m, n); q.frustumCulled = false; q.setColorAt(0, GREY[0]); CC.scene.add(q); return q; };
  function sync(dt) {
    if (!CC.scene) return; time.value += dt; const T = time.value, W = CC.world; let n = 0;
    if (!cubes) { if (!storms.length && !sky && !clouds.length) return; cubes = inst(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.94 }), 2600); blaze = inst(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }), 420); blaze.count = 0; rain = inst(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, depthWrite: false }), 520); rain.count = 0; }
    const put = (x, y, z, sx, sy, sz, r, c) => { if (n >= 2600) return; o3.position.set(x, y, z); o3.rotation.set(0, r, 0); o3.scale.set(sx, sy, sz); o3.updateMatrix(); cubes.setMatrixAt(n, o3.matrix); cubes.setColorAt(n++, c); };
    storms.forEach((s, i) => { const g = pool[i] || (pool[i] = funnel()), y = W.surface(s.x, s.z) - 0.2, H = 9 + s.R * 1.1; g.visible = true; g.position.set(s.x, y, s.z); g.scale.set(s.R, H, s.R); g.children.forEach(c => { c.material.uniforms.uK.value = Math.min(1, s.t); });
      for (let j = 0, J = storms.length > 5 ? 42 : 90; j < J; j++) { const arm = j % 3, u = j / J, l = s.R * (0.7 + u * 1.25), a = arm * 2.094 + u * 5 - T * (1.5 / (1 + s.R * 0.07)), b = 0.7 + s.R * 0.13 * (1.2 - u * 0.5); put(s.x + Math.cos(a) * l, y + H * 0.96 + Math.sin(j * 5.1) * 0.8, s.z + Math.sin(a) * l, b * 1.5, b * 0.6, b, -a, GREY[(j + arm) % 4]); } // cloud arms
      for (let j = 0; j < 26; j++) { const k = (j / 26 + T * 0.13) % 1, a = j * 2.4 - T * 5, l = s.R * (0.4 + k * 0.6); put(s.x + Math.cos(a) * l, y + k * H * 0.8, s.z + Math.sin(a) * l, 0.35, 0.35, 0.35, a, DARK[j % 3]); } });
    for (let i = storms.length; i < pool.length; i++) pool[i].visible = false;
    if (sky) for (let j = 0; j < 150; j++) { const arm = j % 4, u = j / 150, l = 6 + u * 44, a = arm * 1.571 + u * 4.2 - T * 0.09, k = Math.min(1, sky.t * 0.5), b = (4 + u * 6) * k; put(Math.cos(a) * l, 27 + W.rained() + Math.sin(j * 3.7) * 1.8 - u * 3, Math.sin(a) * l, b * 1.5, b * 0.38, b, -a, sky.hell ? EMBER[j % 3] : DARK[j % 3]); } // the whole sky turns
    { let k = 0; if (sky && sky.hell) for (let j = 0; j < 420; j++) { const a = j * 2.3999, l = CC.ARENA * 1.05 * Math.sqrt((j + 0.5) / 420), x = Math.cos(a) * l, z = Math.sin(a) * l, e = heat(x, z, sky.ht) - 0.1; if (e < 0 || W.waterDepth(x, z) < 0.3) continue; const f = 0.6 + 0.4 * Math.sin(T * 11 + j * 3), h = (0.7 + Math.min(1, e) * 2.6) * f; o3.position.set(x, W.surface(x, z) + h * 0.4, z); o3.rotation.set(0, j + T, 0); o3.scale.set(0.5 + e * 0.4, h, 0.5 + e * 0.4); o3.updateMatrix(); blaze.setMatrixAt(k, o3.matrix); blaze.setColorAt(k++, FIRE[j % 4]); } blaze.count = k; blaze.visible = k > 0; blaze.instanceMatrix.needsUpdate = true; if (blaze.instanceColor) blaze.instanceColor.needsUpdate = true; }
    cubes.count = n; cubes.visible = n > 0; cubes.instanceMatrix.needsUpdate = true; if (cubes.instanceColor) cubes.instanceColor.needsUpdate = true;
    const cam = CC.camera && CC.camera.position, big = storms.reduce((m, s) => Math.max(m, s.R / full()), 0), hard = sky ? Math.min(1, sky.t * 0.4) : big * 0.6, num = cam ? Math.floor(520 * (sky ? 1 : hard) * (CC.settings.quality === 'low' ? 0.4 : 1)) : 0, snow = CC.map === 'snow', wx = sky ? sky.wx : 0.4, wz = sky ? sky.wz : 0.2;
    for (let i = 0; i < num; i++) { const f = snow ? 5 : 26, y = 16 - (T * f + rnd(i, 3) * 20) % 20, d = y / f * 9; const x = cam.x + (rnd(i, 1) - 0.5) * 34 - wx * d, z = cam.z + (rnd(i, 2) - 0.5) * 34 - wz * d; o3.position.set(x, cam.y + y - 6, z); o3.rotation.set(-wz * 0.3, 0, wx * 0.3); if (snow) o3.scale.set(0.09, 0.09, 0.09); else o3.scale.set(0.025, 0.75, 0.025); o3.updateMatrix(); rain.setMatrixAt(i, o3.matrix); rain.setColorAt(i, sky && sky.hell ? FIRE[i % 4] : CC.map === 'hell' ? DARK[2] : GREY[i % 2]); }
    if (sky && W.rained() > 0.8 && !sea) { sea = new THREE.Mesh(new THREE.RingGeometry(31, 260, 64), new THREE.MeshStandardMaterial({ color: 0x2f7f93, roughness: 0.25, transparent: true, opacity: 0.9 })); sea.rotation.x = -Math.PI / 2; CC.scene.add(sea); } // the flood reaches past the edge of the arena
    if (sea) { sea.visible = !!sky && W.rained() > 0.8; sea.material.color.setHex(sky && sky.hell ? 0xa8330c : 0x2f7f93); sea.material.emissive.setHex(sky && sky.hell ? 0x6a1804 : 0); if (sea.visible) { let s = 0; for (let i = 0; i < 8; i++) s += W.surface(Math.cos(i * 0.785) * 30, Math.sin(i * 0.785) * 30); level += (s / 8 - level) * Math.min(1, dt * 3); sea.position.y = Math.min(level, W.rained() * 1.4) - 0.06; } else level = 0; }
    rain.count = num; rain.visible = num > 0; rain.instanceMatrix.needsUpdate = true; if (rain.instanceColor) rain.instanceColor.needsUpdate = true;
    if (!veil) { veil = document.createElement('div'); veil.id = 'storm'; veil.setAttribute('aria-hidden', 'true'); document.body.insertBefore(veil, document.getElementById('hud')); }
    shade += ((CC.state === 'menu' ? 0 : sky && sky.hell ? 0.15 : hard) - shade) * Math.min(1, dt * 1.5); veil.style.opacity = shade < 0.01 ? 0 : shade.toFixed(3);
  }
  function reset() { wet.clear(); CC.world.scorch(false); eaten.clear(); for (const q of CC.targets()) q.gasp = q.gaspAt = 0; if (blaze) blaze.count = 0; clouds = []; storms = []; sky = null; shade = 0; for (const g of pool) g.visible = false; level = 0; if (sea) sea.visible = false; if (cubes) cubes.count = rain.count = 0; if (veil) veil.style.opacity = 0; for (const p of CC.players) p.meetT = 0; }
  CC.storm = { hell: () => sky && sky.hell || 0, step, sync, reset, at, drench, poured, puddle, dark: () => shade, get state() { return { clouds, storms, sky }; } };
})();
