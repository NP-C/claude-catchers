// The crabs' attacks, explosions, wild crabs and nets.
// One-off attacks go through act(), which also sends them to an online rival.
// Held attacks (flame, water jet, magnet) follow the fire/alt flags on both screens.
window.CC = window.CC || {};
(() => {
  const CC = window.CC;
  const V = () => new THREE.Vector3();
  const eye = V(), dir = V(), a = V(), b = V(), c = V(), d = V();
  const nets = [], waves = [], strikes = [], twisters = [], wells = [], shots = [], delayed = [];
  for (const L of [waves, strikes, wells, twisters]) L.push = function (e) { e.pw = CC.mint(e.p.id); return Array.prototype.push.call(this, e); };
  delayed.push = function (e) { const pw = CC.power, f = e.fn; if (pw) e.fn = () => CC.withPower(pw, f); return Array.prototype.push.call(this, e); };
  let sodium = [], seq = 0;
  const snd = (n, x, y, z, vol = 1, rate = 1) => CC.audio.play(n, { x, y, z, vol, rate });
  const arr = v => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];

  // Distance along a ray at which it passes within r of a standing player, or -1
  function rayPlayer(o, dr, max, q, r) {
    if (!q || !q.alive || q.hp <= 0) return -1;
    const px = q.pos.x - o.x, pz = q.pos.z - o.z, dh = dr.x * dr.x + dr.z * dr.z;
    let t = dh > 1e-4 ? (px * dr.x + pz * dr.z) / dh : 0;
    if (dh <= 1e-4) t = Math.max(0, (q.pos.y + 0.6 - o.y) / (dr.y || 1));
    if (t < 0 || t > max) return -1;
    const ex = o.x + dr.x * t - q.pos.x, ez = o.z + dr.z * t - q.pos.z, y = o.y + dr.y * t;
    const cy = CC.clamp(y, q.pos.y + 0.2, q.pos.y + q.height - 0.25), R = q.radius + r;
    return ex * ex + ez * ez + (y - cy) * (y - cy) < R * R ? Math.max(0, t - 0.2) : -1;
  }
  function trace(o, dr, max, p, fat = 0.05, water = false) {
    let best = { t: max, kind: 'none' };
    const g = water ? CC.world.raycastWater(o, dr, max) : CC.world.raycast(o, dr, max);
    if (g && g.t < best.t) best = { t: g.t, kind: g.water ? 'water' : 'ground' };
    const h = CC.bodies.raycast(o, dr, max);
    if (h && h.t < best.t) best = { t: h.t, kind: h.body ? 'body' : 'block', body: h.body, block: h.block };
    for (const q of CC.marks(p)) { const t = rayPlayer(o, dr, best.t, q, fat); if (t >= 0) best = { t, kind: 'player', player: q }; }
    best.x = o.x + dr.x * best.t; best.y = o.y + dr.y * best.t; best.z = o.z + dr.z * best.t;
    return best;
  }

  function igniteGas(x, y, z, r, owner) {
    CC.foam.light(x, y, z, r * 0.6, owner);
    const got = CC.world.takeGasNear(x, y, z, r);
    for (const g of got) {
      const amt = Math.min(g.amount * 2.2, 4);
      delayed.push({ t: 0.05 + Math.random() * 0.12, fn: () => CC.explode({ x: g.x, y: g.y, z: g.z, radius: 2.6 + amt * 0.9, dmg: 5 + amt * 2.5, impulse: 6 + amt * 1.5, kind: 'hydrogen', owner }) });
    }
  }

  CC.explode = ({ x, y, z, radius, dmg, impulse, kind, owner, atk, plain, share }) => { // plain: no fire, foam or chemistry left behind. share: many at once count as one
    const W = CC.world, gh = W.height(x, z), wd = W.waterDepth(x, z);
    const chem = !plain && (kind === 'nitro' || kind === 'sodium' || kind === 'foam');
    CC.fx.explosion(x, y, z, radius, kind === 'foam' ? 'sodium' : kind);
    snd(kind === 'hydrogen' ? 'hydrogen' : radius > 5 ? 'bigboom' : 'boom', x, y, z);
    CC.fx.flashLight(x, y + 1, z, kind === 'hydrogen' ? 0x9fdcff : 0xffb050, 6, 0.35);
    if (y - gh < radius * 0.6) mold(owner, 'dig', x, z, radius * 0.5, radius * 0.17);
    if (wd > 0.05) { CC.fx.splash(x, gh + wd, z, radius * 0.6); W.boil(x, z, radius * 0.4, Math.min(wd, 0.3) * radius); }
    else if (kind !== 'hydrogen' && !chem && !plain) W.addFire(x, z, radius * 0.35, 2.5, owner);
    if (radius > 2.4) CC.combos.shatter(x, z, radius * 0.7);
    CC.env.by(owner); CC.bodies.blast(x, y, z, radius * 1.35, impulse * 38); CC.env.by(null);
    for (const p of CC.targets()) {
      if (!p.alive) continue;
      const dx = p.pos.x - x, dy = CC.clamp(y, p.pos.y + 0.4, p.pos.y + p.height - 0.4) - y, dz = p.pos.z - z, r = Math.hypot(dx, dy, dz);
      if (r > radius * 1.25) continue;
      const f = CC.clamp(1.15 - r / (radius * 1.25), 0, 1), w = CC.power && p.id !== CC.power.id ? Math.min(1, CC.power.k) : 1, k = w * impulse * f / (r || 1);
      CC.damage(p, dmg * Math.min(1, f * 1.2), { owner, kind: 'blast', atk: atk || (chem ? 'alka' : 'ember'), chem, foam: kind === 'foam' || !!share, x, y, z });
      if (!p.isRemote) { p.vel.x += dx * k; p.vel.y += Math.max(1.5 * w, dy * k * 0.7 + w * impulse * f * 0.45); p.vel.z += dz * k; p.onGround = false; p.jumped = 0.25; }
      if (kind === 'fire' && f > 0.3 && p.wet < 0.6) { p.burn = Math.max(p.burn, 2.5); p.burnOwner = owner; }
    }
    igniteGas(x, y, z, radius, owner);
    for (const s of sodium) if (s.alive && s.pos.distanceTo(c.set(x, y, z)) < radius * 0.8) s.pop = true;
    if (kind === 'nitro' && !plain) delayed.push({ t: 0.3, fn: () => CC.foam.add(x, z, 1.5, owner) }); // after its own blast, so it takes something else to set it off
    if (kind === 'sodium' && radius > 5) delayed.push({ t: 0.5, fn: () => { for (let i = 0; i < 3; i++) CC.foam.add(x + Math.cos(i * 2.1) * 2.2, z + Math.sin(i * 2.1) * 2.2, 1.6, owner); } });
  };

  const blast = (radius, dmg, impulse, kind, owner) => (body, hit) => {
    if (body.done) return; body.done = true;
    const x = hit.x, y = hit.y, z = hit.z;
    CC.bodies.remove(body);
    delayed.push({ t: 0, fn: () => CC.explode({ x, y, z, radius, dmg, impulse, kind, owner }) });
  };

  // Lasting changes to the ground made by flying things. Online the thrower's screen says where they landed, in batches, so both screens keep the same map
  let molds = [], moldT = 0;
  const SHAPE = { dig: (x, z, r, k) => CC.world.dig(x, z, r, k), melt: (x, z, r, k) => CC.world.melt(x, z, r, k), pile: (x, z, r) => CC.world.pile(x, z, r) };
  function mold(owner, kind, x, z, r, k) {
    const p = CC.mode === 'online' && CC.players.find(q => q.id === owner && !q.boss);
    if (p && p.isRemote) return;
    if (!p) return SHAPE[kind](x, z, r, k);
    [x, z, r, k] = [x, z, r, k].map(n => +n.toFixed(2)); SHAPE[kind](x, z, r, k); molds.push([kind, x, z, r, k]);
  }
  function sendMolds(dt) { if ((moldT += dt) < 0.1 || !molds.length) return; moldT = 0; while (molds.length) CC.net.sendAction('mold', { at: [0, 0, 0], l: molds.splice(0, 24) }); }

  // What each networked action does. o = origin, d = direction, both arrays
  const DO = {
    mold(p, m) { if (Array.isArray(m.l)) for (const q of m.l) if (Array.isArray(q) && Object.prototype.hasOwnProperty.call(SHAPE, q[0]) && q.slice(1).length === 4 && q.slice(1).every(n => Number.isFinite(n) && Math.abs(n) < 40)) SHAPE[q[0]](q[1], q[2], CC.clamp(q[3], 0, 8), CC.clamp(q[4], 0, 3)); },
    fireball(p, m) {
      const s = CC.bodies.spawn({ shape: 'sphere', size: 0.2, pos: a.fromArray(m.o), vel: b.fromArray(m.d).multiplyScalar(24), spin: d.set(4, 1, 0), mat: 'stone', life: 5, owner: p.id, tag: 'fireball' });
      if (!s) return; s.hot = 1;
      const go = blast(3.4, D('ember', 1), 7, 'fire', p.id);
      s.onHit = (body, h) => { go(body, h); if (h.other && h.other.float) CC.mayhem.torch(p, h.other.x, h.other.y, h.other.z); CC.volcano.light(p, h.x, h.z); mold(p.id, 'melt', h.x, h.z, 2, 0.55); CC.world.addFire(h.x, h.z, 2.2, 6, p.id); };
      shots.push({ s, kind: 'fire' }); snd('throw', m.o[0], m.o[1], m.o[2]);
    },
    wave(p, m) { waves.push({ p, x: m.o[0], z: m.o[2], dx: m.d[0], dz: m.d[2], t: 0, hit: false }); snd('wave', m.o[0], m.o[1], m.o[2]); },
    boulder(p, m) {
      const s = CC.bodies.spawn({ shape: 'sphere', size: 0.36, pos: a.fromArray(m.o), vel: b.fromArray(m.d).multiplyScalar(30), spin: d.set(6, 2, 3), mat: 'stone', life: 14, owner: p.id, tag: 'boulder' });
      if (!s) return;
      s.onHit = (body, h) => {
        if (body.done) return; body.done = true;
        snd('rock', h.x, h.y, h.z); CC.fx.dust(h.x, h.y, h.z, 14, 0xc9a070);
        const o = h.other;
        if (o && o.hp != null && o.input) { CC.damage(o, D('fault', 0), { owner: p.id, kind: 'impact', atk: 'fault', x: m.o[0], y: h.y, z: m.o[2] }); shove(o, m.d, 6, 2); if (body.hot > 0.5 && !o.isRemote && o.wet < 0.6) { o.burn = Math.max(o.burn, 2.5); o.burnOwner = p.id; } }
        else if (o && o.half) CC.bodies.hitBlock(o, 65, b.fromArray(m.d), p.id);
        let dirt = !(o && o.half); if (dirt && o && o.input) { p.dirt = (p.dirt || 0) + CC.might(p.id); dirt = p.dirt > 0.999; if (dirt) p.dirt = 0; } // sped-up boulders would bury whoever they hit under a hill that protects them
        if (dirt) mold(p.id, 'pile', h.x, h.z, o === 'ground' ? 0.75 : 0.4, 0); // every boulder leaves its dirt behind
        if (body.hot > 0.5) CC.world.addFire(h.x, h.z, 1.8, 5, p.id);
        if (h.water && CC.map !== 'hell') { // a rock in the pool soaks everyone around it, ready for lightning or ice
          CC.fx.splash(h.x, h.y, h.z, 2.2); for (let i = 0; i < 6; i++) { const t = i * 1.05; CC.world.pushWater(h.x + Math.cos(t), h.z + Math.sin(t), 1, Math.cos(t), Math.sin(t), 5); }
          for (const q of CC.targets()) if (!q.isRemote && q.alive && Math.hypot(q.pos.x - h.x, q.pos.z - h.z) < 3.5) { q.wet = 1; q.burn = 0; }
        }
      };
      shots.push({ s, kind: 'rock', p }); snd('throw', m.o[0], m.o[1], m.o[2], 1, 0.7);
    },
    fissure(p, m) { p.fissurePw = CC.mint(p.id); CC.world.fissure(m.o[0], m.o[2], m.d[0], m.d[2], 23, p.id); snd('crack', m.o[0], m.o[1], m.o[2]); },
    arc(p, m) { arc(p, m); },
    strike(p, m) { strikes.push({ p, x: m.at[0], z: m.at[2], t: 0.7, wild: m.wild, k: m.weak ? 0.45 : 1 }); snd('zap', m.at[0], m.at[1], m.at[2], 0.5, 0.5); },
    nitro(p, m) {
      const s = CC.bodies.spawn({ shape: 'sphere', size: 0.15, pos: a.fromArray(m.o), vel: b.fromArray(m.d).multiplyScalar(22), spin: d.set(9, 3, 5), mat: 'glass', life: 6, owner: p.id, tag: 'nitro' });
      if (!s) return;
      const go = blast(5, D('alka', 0), 9, 'nitro', p.id);
      s.onHit = (body, h) => { snd('glass', h.x, h.y, h.z); go(body, h); };
      shots.push({ s, kind: 'nitro' }); snd('throw', m.o[0], m.o[1], m.o[2]);
    },
    sodium(p, m) {
      const s = CC.bodies.spawn({ shape: 'box', size: [0.34, 0.26, 0.3], pos: a.fromArray(m.o), vel: b.fromArray(m.d).multiplyScalar(18), spin: d.set(5, 3, 7), mat: 'sodium', life: 10, owner: p.id, tag: 'sodium' });
      if (!s) return;
      s.onHit = (body, h) => { const o = h.other; if (o && o.input) { if (o.wet > 0.4) body.pop = true; else CC.damage(o, D('alka', 1) / 3, { pw: body.pw, owner: p.id, kind: 'impact', atk: 'alka' }); } };
      sodium.push(s); snd('throw', m.o[0], m.o[1], m.o[2]);
    },
    slug(p, m) {
      const s = CC.bodies.spawn({ shape: 'sphere', size: 0.26, pos: a.fromArray(m.o), vel: b.fromArray(m.d).multiplyScalar(56), spin: d.set(0, 0, 9), mat: 'steel', owner: p.id, tag: 'slug' }); // they stay for the whole match
      if (!s) return; thin();
      const hit = k => (body, h) => {
        if (body.done) return; body.done = true;
        CC.fx.sparks(h.x, h.y, h.z, 10, 0xffd9a0); snd('clang', h.x, h.y, h.z, 0.7);
        const o = h.other;
        if (o && o.input) { CC.damage(o, D('magna', 0) * k * (o.boss ? 0.55 : 1), { /* a boss is too big to miss, so every scrap lands */ owner: p.id, kind: 'impact', atk: 'magna', x: m.o[0], y: h.y, z: m.o[2] }); shove(o, m.d, 2 * k, 0.3 * k); }
        else if (o && o.half) CC.bodies.hitBlock(o, 12, b.fromArray(m.d), p.id);
      };
      s.onHit = hit(0.7); shots.push({ s, kind: 'steel' }); snd('clang', m.o[0], m.o[1], m.o[2], 0.6, 1.5);
      for (let i = 0; i < 3; i++) { // bolts, cubes and other junk fly along, a little off the line
        const u = m.o[0] * 7.3 + m.o[2] * 3.1 + m.d[0] * 91 + i * 2.1, e = 0.05, j = CC.bodies.spawn({ shape: i === 1 ? 'box' : 'sphere', size: i === 1 ? [0.36, 0.36, 0.36] : 0.17, pos: a.fromArray(m.o).add(c.set(Math.sin(u) * 0.3, 0.12 * i, Math.cos(u) * 0.3)), vel: b.set(m.d[0] + Math.sin(u) * e, m.d[1] + Math.sin(u * 1.7) * e * 0.6, m.d[2] + Math.cos(u) * e).multiplyScalar(50 - i * 3), spin: d.set(7, 3, 9), mat: 'steel', owner: p.id, tag: 'slug' });
        if (j) { thin(); j.onHit = hit(0.13); shots.push({ s: j, kind: 'steel' }); }
      }
    },
    shard(p, m) {
      const v0 = b.fromArray(m.d), q = new THREE.Quaternion().setFromUnitVectors(d.set(0, 0, 1), v0);
      const s = CC.bodies.spawn({ shape: 'box', size: [0.17, 0.17, 0.8], quat: q, pos: a.fromArray(m.o), vel: v0.multiplyScalar(48), mat: 'ice', life: 9, owner: p.id, tag: 'shard' });
      if (!s) return;
      s.onHit = (body, h) => {
        if (body.done) return; body.done = true; const o = h.other;
        snd('glass', h.x, h.y, h.z, 0.6, 1.4); CC.fx.dust(h.x, h.y, h.z, 8, 0xe9fbff);
        if (o && o.input) { CC.damage(o, D('rime', 0), { owner: p.id, kind: 'ice', x: m.o[0], y: h.y, z: m.o[2] }); CC.freeze(o, 1.6); delayed.push({ t: 0, fn: () => CC.bodies.remove(body) }); }
        else if (o && o.half) CC.bodies.hitBlock(o, 20, b.fromArray(m.d), p.id);
        else if (h.water) { const x = h.x, z = h.z; delayed.push({ t: 0, fn: () => { CC.bodies.remove(body); floe(x, z, 1.3); } }); }
        CC.world.douse(h.x, h.z, 0.8); CC.foam.freeze(h.x, h.z, 0.5, p.id);
      };
      shots.push({ s, kind: 'ice' }); snd('throw', m.o[0], m.o[1], m.o[2], 0.7, 1.6);
    },
    frost(p, m) {
      const s = CC.bodies.spawn({ shape: 'sphere', size: 0.27, pos: a.fromArray(m.o), vel: b.fromArray(m.d).multiplyScalar(20), spin: d.set(5, 2, 3), mat: 'ice', life: 6, owner: p.id, tag: 'frost' });
      if (!s) return;
      s.onHit = (body, h) => {
        if (body.done) return; body.done = true; const x = h.x, y = h.y, z = h.z;
        delayed.push({ t: 0, fn: () => {
          CC.bodies.remove(body); CC.mayhem.wall(p, x, z, 4); const Wd = CC.world, R = 3.6; Wd.douse(x, z, R); CC.foam.freeze(x, z, R, p.id); CC.combos.frost(x, z, R, p.id); if (!p.isRemote && !p.boss) act(p, 'peaks', { o: [+x.toFixed(2), 0, +z.toFixed(2)], d: flat(m.d) }); for (const w of twisters) if (Math.hypot(w.x - x, w.z - z) < R + 2) { if (!w.p.isRemote || w.p.boss) act(w.p, 'chill', { o: spot(w), d: [w.dx, 0, w.dz], k: w.k }); CC.foam.react(p.id, 'cold', 'Blizzard!', '#7fcdf0'); } snd('glass', x, y, z, 1, 0.6); snd('steam', x, y, z, 0.7);
          CC.fx.catchRing(x, y + 0.2, z, 0xbfeeff); for (let i = 0; i < 9; i++) CC.fx.dust(x + Math.cos(i * 0.7) * 2.2, y + 0.4, z + Math.sin(i * 0.7) * 2.2, 5, 0xe9fbff);
          if (Wd.waterDepth(x, z) > 0.08) for (let i = 0; i < 5; i++) floe(x + (i ? Math.cos(i * 1.57) * 1.7 : 0), z + (i ? Math.sin(i * 1.57) * 1.7 : 0), 1.5);
          for (const q of CC.targets()) { if (!q.alive || q.id === p.id || CC.ally(p.id, q)) continue; const k = Math.hypot(q.pos.x - x, q.pos.z - z) - q.radius; if (k > R || Math.abs(q.pos.y - y) > 4) continue;
            CC.damage(q, D('rime', 1) * CC.clamp(1.25 - k / R, 0.3, 1), { owner: p.id, kind: 'ice', x, y, z }); CC.freeze(q, 3); }
        } });
      };
      shots.push({ s, kind: 'ice' }); snd('throw', m.o[0], m.o[1], m.o[2]);
    },
    peaks(p, m) { CC.combos.peaks(m.o[0], m.o[2], m.d[0], m.d[2], p.id); }, // the thrower's screen says where, so both get the same mountains
    twister(p, m) { twisters.push({ p, k: m.k || Math.floor(CC.rand() * 1e9), x: m.o[0], z: m.o[2], dx: m.d[0], dz: m.d[2], t: 0, fire: 0, wet: 0, mesh: null }); snd('wave', m.o[0], m.o[1], m.o[2], 1, 0.6); },
    rush(p) { // Overclock belongs to the player, so it carries over to whichever crab comes out next
      p.boost = CC.BOOST; p.energy = 100; const o = p.pos;
      CC.fx.catchRing(o.x, o.y + 0.4, o.z, 0xffe9a8); CC.fx.flashLight(o.x, o.y + 2, o.z, 0xff6fa8, 6, 0.4); snd('catch', o.x, o.y, o.z, 1, 1.5);
      if (p === CC.me) CC.ui.toast('Overclock!', '#ff6fa8'); else if (CC.state === 'play') CC.ui.kill((CC.coop ? 'Your friend' : 'Rival') + ' is overclocked');
    },
    blaze(p, m) { // a twister caught fire: from now on it never ends. m.k says which one
      let w = twisters.find(q => q.p === p && q.k === m.k); if (!w) twisters.push(w = { p, k: m.k, t: 3.6, fire: 0, wet: 0, mesh: null });
      if (!w.forever) {
        CC.foam.react(p.id, 'blaze', 'Fire tornado!', '#ff5a2c'); w.turns = 0;
        const all = twisters.filter(q => q.forever); if (all.length >= TORNADOES) all[0].forever = false; // the oldest dies down
      }
      w.forever = true; w.fire = 1; w.cold = 0; w.x = m.o[0]; w.z = m.o[2]; w.dx = m.d[0]; w.dz = m.d[2];
    },
    rip(p, m) { CC.isles.rip(m, p.id); },
    swell(p, m) { // someone shot fire, water or air into a tornado. m.at[1] is its new radius
      let w = twisters.find(q => q.k === m.k); if (!w) twisters.push(w = { p, k: m.k, x: m.at[0], z: m.at[2], dx: m.d[0], dz: m.d[2], t: 3.6, fire: 0, wet: 0, mesh: null, turns: 0 });
      const R = Math.min(m.at[1], CC.ARENA / 2); if (!(w.want >= 6) && R >= 6) CC.foam.react(p.id, 'swell', 'Monster tornado!', '#f2f6f4'); w.want = Math.max(w.want || 0, R); w.keep = m.e ? Math.max(w.keep || 0, 0.5) : 12; if (p.isRemote) { w.x = m.at[0]; w.z = m.at[2]; w.dx = m.d[0]; w.dz = m.d[2]; }
    },
    chill(p, m) { for (const w of twisters) if (w.p === p && w.k === m.k) { w.cold = 1; w.fire = 0; w.forever = false; w.want = 0; w.keep = 0; w.t = Math.min(w.t, 1); } },
    orb(p, m) {
      const s = CC.bodies.spawn({ shape: 'sphere', size: 0.26, pos: a.fromArray(m.o), vel: b.fromArray(m.d).multiplyScalar(21), mat: 'stone', life: 2.6, owner: p.id, tag: 'orb' });
      if (!s) return; s.hidden = true;
      s.onHit = (body, h) => {
        if (body.done) return; body.done = true; const o = h.other;
        CC.fx.sparks(h.x, h.y, h.z, 16, 0xe08cff); snd('thud', h.x, h.y, h.z, 1, 0.5);
        if (o && o.input) { CC.damage(o, D('orbit', 0), { owner: p.id, kind: 'gravity', x: m.o[0], y: h.y, z: m.o[2] }); shove(o, m.d, o.isHuman ? -5 : -13, 3); }
        else if (o && o.half) CC.bodies.hitBlock(o, 45, b.fromArray(m.d).negate(), p.id);
        delayed.push({ t: 0, fn: () => CC.bodies.remove(body) });
      };
      shots.push({ s, kind: 'orb', p }); snd('zap', m.o[0], m.o[1], m.o[2], 0.5, 0.35);
    },
    well(p, m) { wells.push({ p, x: m.at[0], y: m.at[1] + 1.3, z: m.at[2], t: 0, mesh: null }); snd('wave', m.at[0], m.at[1], m.at[2], 0.9, 0.35); },
    scrap(p, m) { // the magnet tears iron out of the ground when there is none lying about
      const s = CC.bodies.spawn({ shape: 'sphere', size: 0.26, pos: a.fromArray(m.o), vel: b.set(0, 7, 0), spin: d.set(3, 2, 4), mat: 'steel', owner: p.id, tag: 'slug' });
      if (s) { thin(); CC.fx.dust(m.o[0], m.o[1], m.o[2], 5, 0x9a8a7a); snd('clang', m.o[0], m.o[1], m.o[2], 0.35, 1.3); }
    },
    fling(p, m) {
      let n = 0;
      for (const s of CC.bodies.list) {
        if (!s.alive || s.held !== p.id) continue;
        s.held = null; s.owner = p.id; s.pw = CC.mint(p.id); s.hurt = true; s.hitMask = 0; s.flung = CC.time; n++; // every throw can hurt again
        // converge on the aimed point, with enough lift to cancel the drop
        a.fromArray(m.at || m.o).sub(s.pos); const r = a.length();
        s.vel.copy(a).multiplyScalar(34 / (r || 1)); s.vel.y += CC.G * r / 68;
      }
      if (n) snd('thud', p.pos.x, p.pos.y + 1, p.pos.z, 1, 0.7);
    },
    env(p, m) { CC.env.act(p, m); },
    grab(p, m) {
      const h = thing(m.b); if (!h || p.hold) return;
      if (h.tag === 'fuel') { if (!CC.env.carry(m.i | 0) && !p.isRemote) return; }
      else {
        let best = null, bd = 3; // the two screens may disagree a little on where it lies
        for (const s of CC.bodies.list) if (canLift(s) && s.mat === h.mat) { const r = Math.hypot(s.pos.x - m.o[0], s.pos.y - m.o[1], s.pos.z - m.o[2]); if (r < bd) { bd = r; best = s; } }
        if (best) CC.bodies.remove(best); else if (!p.isRemote) return;
      }
      p.hold = h; snd('thud', p.pos.x, p.pos.y + 1, p.pos.z, 0.7, 1.3);
    },
    toss(p, m) {
      const h = p.hold || thing(m.b); p.hold = null; if (!h) return;
      const s = CC.bodies.spawn({ shape: 'box', size: h.size, pos: a.fromArray(m.o), vel: b.fromArray(m.d).multiplyScalar(m.q ? 3 : 21), spin: d.set(3, 2, 5), mat: h.mat, owner: p.id, tag: h.tag === 'fuel' ? 'barrel' : h.tag });
      if (!s) return; snd('throw', m.o[0], m.o[1], m.o[2], 1, 0.7);
      if (h.tag === 'fuel') { s.fuel = true; shots.push({ s, kind: 'fuel' }); }
      if (m.q && h.tag !== 'fuel') return;
      s.onHit = (body, k) => {
        if (body.done) return; body.done = true; const o = k.other;
        if (h.tag === 'fuel') { const x = k.x, y = k.y, z = k.z; CC.bodies.remove(body); delayed.push({ t: 0, fn: () => CC.env.bang(x, y, z, p.id) }); return; }
        if (o && o.input) { CC.damage(o, h.dmg, { owner: p.id, kind: 'impact', x: m.o[0], y: k.y, z: m.o[2] }); shove(o, m.d, 7, 2.5); snd('thud', k.x, k.y, k.z); }
        else if (o && o.half) CC.bodies.hitBlock(o, 45 + h.dmg * 3, b.fromArray(m.d), p.id);
      };
    },
    pick(p, m) { // a trainer with no crabs left scoops one up off the ground
      const w = CC.wild.find(k => k.key === m.key && k.alive); if (!w) return;
      w.alive = false; CC.scene.remove(w.mesh); const y = CC.world.surface(w.x, w.z) + 0.4, def = CC.crabById[w.id];
      CC.fx.catchRing(w.x, y, w.z, new THREE.Color(def.color).getHex()); snd('catch', w.x, y, w.z);
      if (p !== CC.me && CC.state === 'play') CC.ui.kill(p.name + "'s trainer found " + def.name);
      if (p.isRemote) return;
      const i = p.crabs.length; p.crabs.push(w.id); p.hpOf.push(p.maxHp);
      p.hp = 0; p.down = 0; CC.sendOut(p, i); p.out = false; p.open = 0; p.energy = 100; p.safe = 1.2; p.stag = 0;
      p.pos.copy(p.human.pos); p.vel.set(0, 0, 0); p.yaw = p.human.yaw; CC.human.say(p.human, 'found', true);
      if (p === CC.me) CC.ui.toast('You found ' + def.name + '!', def.color);
    },
    net(p, m) {
      nets.push({ p, x: m.o[0], y: m.o[1], z: m.o[2], dx: m.d[0], dy: m.d[1], dz: m.d[2], t: 0, key: m.key });
      snd('netthrow', m.o[0], m.o[1], m.o[2]);
    },
  };
  // A slab of ice that floats, carries crabs and can be thrown
  function floe(x, z, w) { if (CC.world.waterDepth(x, z) < 0.05) return; CC.bodies.spawn({ shape: 'box', size: [w, 0.32, w], mat: CC.map === 'hell' ? 'stone' : 'ice', tag: 'debris', life: 40, pos: c.set(x, CC.world.surface(x, z) + 0.1, z) }); CC.fx.dust(x, CC.world.surface(x, z) + 0.2, z, 6, 0xe9fbff); }
  // Anything loose and crab-sized can be carried: crates, barrels, rubble, bits of dam
  const LIFT = ['wood', 'steel', 'stone', 'ice'], canLift = s => s.alive && !s.hidden && s.held == null && (!s.onHit || s.done) && s.shape === 'box' && LIFT.includes(s.mat) && s.r > 0.28 && s.r < 1.45;
  function thing(v) {
    if (!Array.isArray(v) || !(v[3] >= 0 && v[3] < 4)) return null;
    const size = v.slice(0, 3).map(n => CC.clamp(+n || 0.5, 0.2, 2.6)), mat = LIFT[v[3] | 0], tag = ['debris', 'barrel', 'crate', 'block', 'fuel'][v[4] | 0] || 'debris';
    return { size, mat, tag, dmg: Math.round(CC.clamp(6 + Math.cbrt(size[0] * size[1] * size[2]) * 9, 8, 15) * (mat === 'steel' ? 1.2 : 1)) };
  }
  function reachable(p) { // what your claws could pick up right now
    let best = null, bd = 2.6; const fx = p.pos.x - Math.sin(p.yaw) * 0.9, fz = p.pos.z - Math.cos(p.yaw) * 0.9;
    for (const s of CC.bodies.list) if (canLift(s)) { const r = Math.hypot(s.pos.x - fx, (s.pos.y - p.pos.y - 0.4) * 0.8, s.pos.z - fz) - s.r * 0.6; if (r < bd) { bd = r; best = s; } }
    for (const t of CC.env.props) if (t.up && t.kind === 'fuel') { const r = Math.hypot(t.x - fx, t.z - fz) - 0.4; if (r < bd) { bd = r; best = t; } }
    return best;
  }
  function grab(p) {
    const s = reachable(p); if (!s) { if (p === CC.me) { CC.audio.play('empty', {}); CC.ui.toast('Nothing close enough to grab'); } return; }
    if (s.kind === 'fuel') return act(p, 'grab', { o: [+s.x.toFixed(2), +s.y.toFixed(2), +s.z.toFixed(2)], d: [0, 1, 0], i: s.i, b: [0.8, 1.1, 0.8, 1, 4] });
    const t = Math.max(0, ['debris', 'barrel', 'crate', 'block'].indexOf(s.tag));
    act(p, 'grab', { o: arr(s.pos), d: [0, 1, 0], b: [s.hx * 2, s.hy * 2, s.hz * 2].map(n => +n.toFixed(2)).concat(LIFT.indexOf(s.mat), t) });
  }
  function toss(p, drop) {
    const h = p.hold; if (!h) return;
    if (p.isRemote) return;
    CC.eye(p, eye); CC.aim(p, dir); dir.y += 0.06; dir.normalize();
    const m = { o: arr(c.copy(eye).addScaledVector(dir, drop ? 0.2 : 1.1).setY(c.y + 0.5)), d: drop ? [0, 1, 0] : arr(dir), b: h.size.concat(LIFT.indexOf(h.mat), ['debris', 'barrel', 'crate', 'block', 'fuel'].indexOf(h.tag)) };
    if (drop) m.q = 1;
    act(p, 'toss', m);
  }
  function shove(o, dr, h, up) { if (o.isRemote) return; const w = CC.power ? Math.min(1, CC.power.k) : 1; h *= w; up *= w; o.vel.x += dr[0] * h; o.vel.z += dr[2] * h; o.vel.y += up; o.onGround = false; o.jumped = 0.2; }

  // Lightning takes the easiest path: target first, then hops through nearby metal
  function arc(p, m) {
    const o = a.fromArray(m.o).clone(), dr = b.fromArray(m.d).clone();
    let hit = trace(o, dr, 26, p, 0.45, true); const tw = CC.towers.aim(o, dr, hit.kind === 'none' ? 26 : hit.t); if (tw) hit = { kind: 'tower', x: tw.at.x, y: tw.at.y, z: tw.at.z, t: tw.dist };
    const end = new THREE.Vector3(hit.x, hit.y, hit.z), col = { color: 0x9fc4ff, width: 0.09, life: 0.16, branches: 3 };
    CC.fx.bolt(p.muzzle.clone(), end, col);
    snd('zap', o.x, o.y, o.z, 0.8);
    if (!(Math.abs(CC.time - (p.zapLit || -9)) < 0.14)) { p.zapLit = CC.time; CC.fx.flashLight(end.x, end.y, end.z, 0x8fb4ff, 2, 0.12); }
    CC.fx.sparks(end.x, end.y, end.z, 8, 0xbfd8ff);
    CC.foam.light(end.x, end.y, end.z, 0.6, p.id);
    CC.pals.cook(p, o, dr, o.distanceTo(end)); let zapped = false;
    const zap = (pl, dmg) => { zapped = true; CC.damage(pl, dmg * (1 + 0.25 * pl.wet), { owner: p.id, kind: 'electric', x: o.x, y: o.y, z: o.z }); if (!pl.isRemote) pl.shock = Math.max(pl.shock, 0.5 + pl.wet * 0.5); };
    if (hit.kind === 'player') zap(hit.player, D('volt', 0));
    if (hit.kind === 'water') CC.world.electrify(end.x, end.z, 2.6, p.id);
    if (hit.kind === 'none') return;
    conduct(p, end, D('volt', 0) * 0.8 * SPREAD, zapped ? [hit.player] : [], hit.kind === 'player' ? 6 : 2);
  }
  // The current runs through every piece of metal it can reach, ball to ball, and shocks whoever stands near any of it
  const HOP = 6;
  const SPREAD = 0.25; let webAt = -9; // current that ran through metal is weaker than a zap that was aimed
  function conduct(p, from, dmg, done, reach) {
    const show = !(Math.abs(CC.time - webAt) < 0.14); if (show) webAt = CC.time; // at 25x speed, drawing every web would white out the screen
    const left = CC.bodies.list.concat(CC.bodies.blocks).filter(k => k.alive && k.conductive).concat(CC.towers.nodes()), lit = [], q = [{ at: from, deep: 0 }], col = { color: 0x9fc4ff, width: 0.08, life: 0.2, branches: 1 };
    let wet = 0;
    while (q.length) {
      const n = q.shift(), lim = n.at.far || (n.deep ? HOP : reach); // towers throw the current further
      for (let i = left.length - 1; i >= 0; i--) {
        const k = left[i], x = k.pos.x - n.at.x, y = k.pos.y - n.at.y, z = k.pos.z - n.at.z, far = lim + (k.half || 0); if (x * x + y * y + z * z > far * far) continue;
        left.splice(i, 1); const at = k.pos.clone(), f = n.at; if (k.tower) { at.far = k.far; k.tower.hot = 1; CC.foam.light(at.x, CC.world.surface(at.x, at.z) + 0.4, at.z, 2, p.id); } lit.push(at); q.push({ at, deep: n.deep + 1 });
        if (!k.half) k.charge = 1;
        delayed.push({ t: n.deep * 0.035, fn: () => { if (lit.length > 12) { col.width = 0.045; col.branches = 0; } /* a big web would white out the screen */ if (show) { CC.fx.bolt(f, at, col); CC.fx.sparks(at.x, at.y, at.z, 2, 0xbfd8ff); } CC.foam.light(at.x, at.y, at.z, 0.5, p.id); } }); // you see it spread outward
        if (wet < 6 && CC.world.waterDepth(at.x, at.z) > 0.06 && at.y < CC.world.surface(at.x, at.z) + 0.8) { wet++; CC.world.electrify(at.x, at.z, 2.6, p.id); }
      }
    }
    if (!lit.length) return; CC.live(p, lit); for (const at of lit) CC.pals.fry(at.x, at.z, at.far ? 6 : 1.8, p.id, true);
    if (show && lit.length > 5) { snd('thunder', from.x, from.y, from.z, Math.min(0.8, 0.2 + lit.length * 0.02), 1.6); CC.fx.flashLight(from.x, from.y + 2, from.z, 0x8fb4ff, 2.5, 0.2); }
    for (const f of CC.marks(p)) {
      if (!f.alive || f.hp <= 0) continue;
      const mid = new THREE.Vector3(f.pos.x, f.pos.y + f.height * 0.45, f.pos.z); let near = 0, bd = 1e9, best = null; const own = f === p.human;
      for (const at of lit) { const l = at.distanceTo(mid); if (l >= (at.far || 5) + f.radius || at.far && own) continue; near++; if (l < bd) { bd = l; best = at; } }
      if (!best || done.includes(f) && near < 2) continue;
      CC.fx.bolt(best, mid, { color: 0xcfe0ff, width: 0.12, life: 0.22, branches: 3 });
      CC.damage(f, dmg * (done.includes(f) ? 0 : 1) + dmg * Math.min(0.5, (near - 1) * 0.1), { owner: p.id, kind: 'electric', x: best.x, y: best.y, z: best.z }); // more balls around them, more current
      if (!f.isRemote) f.shock = Math.max(f.shock, 0.5 + f.wet * 0.5);
    }
  }
  // No fixed limit on steel. Only when the physics gets too slow on this device do the two oldest balls weld into one bigger one, so none is ever lost
  const SLUGS = 700; let load = 0; const sim = CC.bodies.step; CC.bodies.step = dt => { const t = performance.now(); sim(dt); load += (performance.now() - t - load) * 0.06; };
  function thin() { // the slower it gets, the more pairs weld at once, so 25x speed cannot outrun it
    const L = CC.bodies.list.filter(s => s.alive && s.tag === 'slug'), cap = load > 5 ? 120 : SLUGS; let over = L.length - cap; if (over <= 0) return;
    const old = L.filter(s => s.held == null && s.age > (load > 5 ? 0.8 : 2) && !(s.onHit && !s.hitDone)); let k = Math.min(over, load > 5 ? 4 : 2, old.length >> 1);
    for (let i = 0; i < k; i++) { const x = old[i * 2], y = old[i * 2 + 1], r = Math.min(0.8, Math.cbrt(x.minH ** 3 + y.minH ** 3)), pos = y.pos.clone(); pos.y += 0.2; CC.bodies.remove(x); CC.bodies.remove(y); CC.bodies.spawn({ shape: 'sphere', size: r, pos, mat: 'steel', owner: y.owner, tag: 'slug' }); }
  }

  function skyStrike(s) {
    // the tallest steel nearby pulls the bolt off target
    let x = s.x, z = s.z, y = CC.world.surface(x, z), best = y + 2.5;
    const test = (px, py, pz) => { const r = Math.hypot(px - s.x, pz - s.z); if (r < 6 && py - r * 0.4 > best) { best = py - r * 0.4; x = px; y = py; z = pz; } };
    for (const k of CC.bodies.blocks) if (k.alive && k.mat === 'steel') test(k.x, k.y + (k.half || 0.75), k.z);
    const tree = CC.env.tall(x, z, 2.2); if (tree) { x = tree.x; z = tree.z; y = tree.y + 4.5; }
    const tw = CC.towers.near(x, z, s.wild ? 9 : 2.5); if (tw) { x = tw.x; z = tw.z; y = CC.world.surface(x, z); } const top = tw ? y + 5 : y; // storm lightning looks for towers
    CC.fx.bolt(new THREE.Vector3(x + 3, y + 38, z - 2), new THREE.Vector3(x, top, z), { color: 0xc8b8ff, width: 0.35, life: 0.35, branches: 7 });
    CC.fx.flashLight(x, y + 2, z, 0xb9b0ff, 9, 0.3); CC.fx.sparks(x, y, z, 30, 0xe0dcff); CC.fx.shake(0.35);
    snd('thunder', x, y, z);
    const W = CC.world, wet = W.waterDepth(x, z) > 0.06;
    if (wet) { W.electrify(x, z, 4.5, s.p.id); CC.fx.splash(x, y, z, 2); }
    else if (!tw && y - W.height(x, z) < 1) { W.dig(x, z, 1.4, 0.4); W.addFire(x, z, 1, 2.5, s.p.id); }
    if (tree) CC.env.strike(tree, x - s.p.pos.x, z - s.p.pos.z, s.p.id);
    CC.env.by(s.p.id); CC.bodies.blast(x, y, z, 4, 320); CC.env.by(null);
    for (const p of CC.targets()) {
      const r = Math.hypot(p.pos.x - x, p.pos.y + 0.5 - y, p.pos.z - z);
      if (r < 3.6) { CC.damage(p, s.k * D('volt', 1) * Math.min(1, 1.35 - r / 3.6) * (1 + p.wet * 0.25), { pw: s.pw, owner: s.p.id, kind: 'electric', x, y, z }); if (!p.isRemote) p.shock = Math.max(p.shock, 1); }
    }
    igniteGas(x, y, z, 5, s.p.id); CC.pals.fry(x, z, 4.5, s.p.id);
    if (!s.wild && !s.p.isRemote && !s.p.boss) act(s.p, 'tower', { at: [+x.toFixed(2), 0, +z.toFixed(2)] }); // the striker's screen says where
    conduct(s.p, new THREE.Vector3(x, y, z), D('volt', 0) * s.k * SPREAD, [], 5);
  }

  CC.bus.on('fissure', e => {
    const y = CC.world.height(e.x, e.z);
    CC.fx.dust(e.x, y + 0.8, e.z, 7, 0xb98a5e);
    if (CC.me) CC.fx.shake(CC.clamp(0.4 - Math.hypot(CC.me.pos.x - e.x, CC.me.pos.z - e.z) / 50, 0, 0.3));
    CC.bodies.blast(e.x, y, e.z, 2.2, 130);
    if (Math.random() < 0.35) CC.bodies.spawn({ shape: 'box', size: [0.4 + Math.random() * 0.4, 0.3, 0.4], pos: c.set(e.x, y + 3, e.z), vel: d.set((Math.random() - 0.5) * 5, 5 + Math.random() * 3, (Math.random() - 0.5) * 5), spin: a.set(3, 2, 4), mat: 'stone', life: 10, owner: e.owner });
    for (const p of CC.targets()) if (p.id !== e.owner && p.alive && p.pos.y < CC.world.height(p.pos.x, p.pos.z) + 1.2 && Math.hypot(p.pos.x - e.x, p.pos.z - e.z) < 1.7 && !(p.quakeAt > CC.time - 1.2) && p.onGround) {
      p.quakeAt = CC.time;
      CC.damage(p, D('fault', 1), { pw: (CC.players[e.owner] || {}).fissurePw, owner: e.owner, kind: 'earth', x: e.x, y, z: e.z });
      if (!p.isRemote) { p.vel.y = 6; p.onGround = false; p.jumped = 0.2; }
    }
  });
  CC.bus.on('steam', e => { CC.fx.steam(e.x, e.y, e.z, e.amount); if (Math.random() < 0.15) snd('steam', e.x, e.y, e.z, 0.35); });

  function D(id, i) { const c = CC.crabById[id]; return (i ? c.alt : c.primary).dmg; }
  const TYPES = { ember: [null, 'fireball'], tide: [null, 'wave'], fault: ['boulder', 'fissure'], volt: ['arc', 'strike'], alka: ['vial', 'nextvial'], magna: ['slug', null], rime: ['shard', 'frost'], gale: [null, 'twister'], orbit: ['orb', 'well'], tempo: ['tick', 'rush'] };

  const AT = ['strike', 'well', 'bramble', 'gusher', 'pad', 'call', 'meteor', 'storm', 'grow', 'weather', 'tower', 'chem', 'swell', 'rip', 'flask', 'mold']; // attacks aimed at a spot
  const TORNADOES = 80;
  const flat = v => { const l = Math.hypot(v[0], v[2]); return l < 0.05 ? [0, 0, 1] : [+(v[0] / l).toFixed(3), 0, +(v[2] / l).toFixed(3)]; };
  const spot = w => [+w.x.toFixed(2), 0, +w.z.toFixed(2)];
  function perform(p, type, m) { if (DO[type]) { const pw = Number.isFinite(m.pw) ? { id: p.id, k: CC.clamp(m.pw, 0, 2), b: CC.crabById[m.pc] ? m.pc : CC.crabOf(p) } : CC.mint(p.id); CC.withPower(pw, () => { if (CC.heard) CC.heard(p, type, m); DO[type](p, m); }); } }
  function act(p, type, data) {
    const pw = CC.mint(p.id), k = pw ? +pw.k.toFixed(4) : 1; // the other screen cannot know when this was fired, so tell it how strong it is
    perform(p, type, data);
    if (p.isLocal && CC.mode === 'online') CC.net.sendAction(type, pw ? Object.assign({}, data, { pw: k, pc: pw.b }) : data);
  }
  const okVec = v => Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && isFinite(n) && Math.abs(n) < 400) && Math.abs(v[0]) < 60 && Math.abs(v[2]) < 60;
  CC.bus.on('net:action', ({ type, data }) => {
    const p = CC.players.find(q => q.isRemote);
    if (!p || CC.state !== 'play' || !data || !Object.prototype.hasOwnProperty.call(DO, type)) return;
    if (data.at && !okVec(data.at)) return;
    if (AT.includes(type) ? !okVec(data.at) : !okVec(data.o) || !okVec(data.d)) return;
    if (data.d) { const l = Math.hypot(...data.d); if (l < 0.5 || l > 1.05) return; }
    perform(p, type, data);
  });

  function step(p, dt) {
    if (!p.alive || p.down > 0 || p.hp <= 0) { release(p); if (p.hold) toss(p, true); p.flaming = p.jetting = p.gusting = false; return; }
    const I = p.input, id = p.crabs[p.cur] || p.crabs[0], def = CC.crabById[id];
    if (!def) return;
    const cd = p.cds[id] || (p.cds[id] = [0, 0]);
    if (p.nova > 0) { I.fire = I.alt = I.grab = I.net = false; I.swap = -1; }
    const fast = CC.haste(p); // Overclock and potions: everything reloads faster, except Overclock itself
    for (const k in p.cds) { p.cds[k][0] = Math.max(-dt * fast, p.cds[k][0] - dt * fast); { const f = k === 'tempo' ? 1 : fast; p.cds[k][1] = Math.max(-dt * f, p.cds[k][1] - dt * f); } /* the bit of a frame left over counts towards the next shot, or top speed would fire every other frame */ }
    p.cool.primary = def.primary.cooldown ? Math.max(0, cd[0]) / def.primary.cooldown : 0;
    p.cool.alt = def.alt.cooldown ? Math.max(0, cd[1]) / def.alt.cooldown : 0;
    p.fireGlow = Math.max(0, p.fireGlow - dt * 5); p.altGlow = Math.max(0, p.altGlow - dt * 4);
    CC.eye(p, eye); CC.aim(p, dir);

    if (!p.isRemote) {
      if (p.stag > 0) { release(p); p.flaming = p.jetting = p.gusting = false; I.grab = false; return; }
      if (I.swap >= 0 && I.swap < p.crabs.length && I.swap !== p.cur) {
        const i = I.swap, no = CC.swapBlock(p, i); I.swap = -1;
        if (no) { if (p === CC.me) { CC.audio.play('empty', {}); CC.ui.toast(no); } }
        else if (!(p.swapWait > 0)) { release(p); p.swapTo = i; p.swapWait = CC.SWAP.time; p.swapHurt = 0; p.flaming = p.jetting = p.gusting = false; if (p === CC.me) CC.audio.play('swap', {}); }
      }
      if (p.swapWait > 0) { // calling the next crab in: no attacks until it arrives
        const n = CC.crabById[p.crabs[p.swapTo]];
        if (Math.random() < 0.5) CC.fx.sparks(p.pos.x, p.pos.y + 0.6, p.pos.z, 1, new THREE.Color(n.color).getHex());
        if (CC.swapBlock(p, p.swapTo)) { p.swapWait = 0; p.swapCd = CC.SWAP.fail; if (p === CC.me) CC.ui.toast('Too far from your trainer. Swap cancelled'); }
        else if ((p.swapWait -= dt) <= 0) { CC.sendOut(p, p.swapTo); if (p === CC.me) CC.audio.play('swap', {}); }
        p.flaming = p.jetting = p.gusting = false; return;
      }
      I.swap = -1;
      p.swapT = Math.max(0, (p.swapT || 0) - dt);
      if (p.swapT > 0) return;
      p.grabCd = Math.max(0, (p.grabCd || 0) - dt);
      if (I.grab || (p.hold && I.fire && p.grabCd <= 0)) { I.grab = false; if (p.grabCd <= 0) { p.grabCd = 0.45; if (p.hold) toss(p); else grab(p); } return; }
      if (p.hold) { p.flaming = p.jetting = p.gusting = false; return; } // claws are full
      const T = TYPES[id];
      if (I.fire && T[0]) tryOne(p, T[0], def.primary, cd, 0);
      if (I.alt && T[1]) tryOne(p, T[1], def.alt, cd, 1);
      if (I.net) { I.net = false; throwNet(p); }
    }
    const held = k => I[k] && (p.isRemote || spend(p, def[k === 'fire' ? 'primary' : 'alt'].cost * dt / CC.thrift(p)));
    let flame = false, water = false, mag = false, wind = false;
    if (id === 'ember' && held('fire')) { flame = true; flameJet(p, dt * fast); p.fireGlow = 1; }
    if (id === 'tide' && held('fire')) { water = true; waterJet(p, dt * fast); p.fireGlow = 1; }
    if (id === 'gale' && held('fire')) { wind = true; gust(p, dt * fast); p.fireGlow = 1; }
    if (id === 'magna' && I.alt && held('alt')) { mag = true; magnet(p, dt); p.altGlow = 1; }
    p.beaming = id === 'lumen' && held('fire'); if (p.beaming) { CC.pals.beam(p, dt * fast); p.fireGlow = 1; }
    if (p.magnet && !mag) release(p);
    p.magnet = mag; p.flaming = flame; p.jetting = water; p.gusting = wind;
  }
  function spend(p, n) { if (p.boost > 0) return true; if (p.energy < n) { if (p === CC.me && !(p.emptyAt > CC.time - 0.6)) { p.emptyAt = CC.time; CC.audio.play('empty', {}); } return false; } p.energy -= n; return true; }
  function release(p) {
    if (!p.magnet) return;
    p.magnet = false;
    if (!p.isRemote) CC.eye(p, eye); CC.aim(p, dir);
    const h = trace(eye, dir, 40, p, 0.6), far = Math.max(5, h.t); // ignore the scrap in hand
    act(p, 'fling', { o: arr(p.pos), d: arr(dir), at: arr(c.copy(eye).addScaledVector(dir, h.kind === 'body' && h.body.held === p.id ? 25 : far)) });
  }
  function tryOne(p, type, w, cd, i) {
    if (cd[i] > 0 || !spend(p, w.cost / CC.thrift(p))) return;
    cd[i] = Math.min(0, cd[i]) + w.cooldown;
    if (i) p.altGlow = 1; else p.fireGlow = 1;
    const o = c.copy(eye).addScaledVector(dir, 0.75), m = { o: arr(o), d: arr(dir) };
    if (type === 'wave' || type === 'fissure' || type === 'twister' || type === 'swarm' || type === 'drop' || type === 'chord') {
      const l = Math.hypot(dir.x, dir.z) || 1;
      m.d = [+(dir.x / l).toFixed(3), 0, +(dir.z / l).toFixed(3)];
      m.o = [+(p.pos.x + m.d[0] * 1.6).toFixed(3), +p.pos.y.toFixed(3), +(p.pos.z + m.d[2] * 1.6).toFixed(3)];
      if (type === 'twister') m.k = 1 + Math.floor(Math.random() * 1e9); // tells twisters thrown from one spot apart
    } else if (AT.includes(type)) {
      const h = trace(eye, dir, type === 'strike' ? 45 : 26, p, 0.3, true);
      CC.keepIn(h); m.at = [h.x, h.y, h.z].map(n => +n.toFixed(2)); delete m.o; delete m.d;
    } else if (type !== 'arc') { // lobbed: aim slightly up so the crosshair is honest up close
      const up = type === 'slug' || type === 'shard' || type === 'orb' || type === 'whip' || type === 'nova' || type === 'dash' || type === 'dark' || type === 'star' || type === 'smash' || type === 'card' || type === 'parrot' ? 0 : 0.045; dir.y += up; dir.normalize(); m.d = arr(dir);
    }
    if (type === 'swarm') m.k = CC.pals.army(p); if (type === 'vial') m.k = CC.chem.load(p);
    act(p, type, m);
  }

  const cone = (p, range, spread, q) => { // 0..1 how well the held jet covers the rival
    if (!q || !q.alive || q.hp <= 0) return 0;
    a.set(q.pos.x - eye.x, CC.clamp(eye.y, q.pos.y + 0.55, q.pos.y + q.height - 0.7) - eye.y, q.pos.z - eye.z);
    const r = a.length(); if (r > range) return 0;
    a.multiplyScalar(1 / (r || 1));
    if (q.isHuman && q.owner !== p) { const t = rayPlayer(eye, a, r, q.owner, 0.15); if (t >= 0 && t < r - 0.6) return 0; } // the crab takes it for its trainer
    if (a.dot(dir) < Math.cos(spread + 0.5 / Math.max(r, 0.6))) return 0;
    const h = CC.bodies.raycast(eye, a, r - 0.3); if (h && h.t < r - 0.6) return 0;
    const g = CC.world.raycast(eye, a, r - 0.3); if (g && g.t < r - 0.6) return 0;
    return Math.min(1, 1.25 - 0.4 * r / range);
  };

  function flameJet(p, dt) {
    for (let i = 0; i < 2; i++) {
      b.copy(dir).multiplyScalar(25 + Math.random() * 5); b.x += (Math.random() - 0.5) * 2.6; b.y += (Math.random() - 0.5) * 2.4 + 0.6; b.z += (Math.random() - 0.5) * 2.6;
      b.x += p.vel.x; b.z += p.vel.z;
      CC.fx.flame(p.muzzle, b, 0.42);
    }
    for (const q of CC.marks(p)) { const f = cone(p, 10, 0.12, q); if (!f) continue; CC.damage(q, D('ember', 0) * f * dt * (1 - 0.25 * q.wet), { owner: p.id, kind: 'fire', x: p.pos.x, y: p.pos.y, z: p.pos.z }); if (!q.isRemote) { q.wet = Math.max(0, q.wet - dt * 1.2); if (q.wet < 0.5) { q.burn = Math.max(q.burn, 2.4); q.burnOwner = p.id; } } }
    p.tick = (p.tick || 0) + dt; if (p.tick < 0.1) return; p.tick = 0;
    const h = trace(eye, dir, 10, p, 0, true);
    if (h.kind === 'ground' || h.kind === 'water') CC.volcano.light(p, h.x, h.z);
    if (h.kind === 'ground') { CC.world.addFire(h.x, h.z, 0.8, 3.5, p.id); CC.world.melt(h.x, h.z, 1, 0.05); }
    if (h.kind === 'water') CC.world.boil(h.x, h.z, 1.2, 0.35);
    if (h.body) { h.body.hot = Math.min(1, (h.body.hot || 0) + 0.2); if (h.body.mat === 'wood') CC.bodies.ignite(h.body); if (h.body.tag === 'sodium') h.body.pop = true; }
    if (h.block && (h.block.mat === 'wood' || h.block.prop)) CC.bodies.hitBlock(h.block, 7, dir, p.id); if (h.block && h.block.float) CC.mayhem.torch(p, h.block.x, h.block.y, h.block.z);
    for (let t = 1.5; t < h.t + 1; t += 2) igniteGas(eye.x + dir.x * t, eye.y + dir.y * t, eye.z + dir.z * t, 1.8, p.id);
  }

  function waterJet(p, dt) {
    const W = CC.world;
    for (let i = 0; i < 3; i++) {
      b.copy(dir).multiplyScalar(26 + Math.random() * 3); b.x += (Math.random() - 0.5) * 1.1; b.y += (Math.random() - 0.5) * 1.1 + 1.2; b.z += (Math.random() - 0.5) * 1.1;
      CC.fx.spray(p.muzzle, b, 0.2);
    }
    if (!p.isRemote) p.vel.addScaledVector(dir, -(p.onGround ? 5 : 19) * dt); // Newton's third law
    for (const q of CC.marks(p)) { const f = cone(p, 18, 0.06, q); if (!f) continue;
      CC.damage(q, D('tide', 0) * f * dt, { owner: p.id, kind: 'water', x: p.pos.x, y: p.pos.y, z: p.pos.z });
      if (!q.isRemote) { q.wet = Math.min(1, q.wet + dt * 3); q.vel.x += dir.x * 34 * f * dt; q.vel.z += dir.z * 34 * f * dt; if (q.burn > 0 && q.wet > 0.5) q.burn = 0; }
    }
    p.tick = (p.tick || 0) + dt; if (p.tick < 0.066) return; const k = p.tick; p.tick = 0;
    const h = trace(eye, dir, 18, p, 0.1, true);
    const x = CC.clamp(h.x, -31, 31), z = CC.clamp(h.z, -31, 31); // the slopes get wet too
    CC.storm.poured(x, z); W.addWater(x, z, 1.1, 1.7 * k); W.douse(x, z, 1.5);
    if (h.kind === 'ground' || h.kind === 'water') W.pushWater(x, z, 1.4, dir.x, dir.z, 2.4);
    if (h.kind !== 'none' && Math.random() < 0.6) CC.fx.splash(h.x, h.y, h.z, 0.5);
    if (h.block && h.block.prop) CC.bodies.hitBlock(h.block, 4, dir, p.id);
    if (h.body) { CC.bodies.impulse(h.body, b.copy(dir).multiplyScalar(300 * k), a.set(h.x, h.y, h.z)); h.body.hot = 0; h.body.burning = 0; }
  }

  function gust(p, dt) {
    const Wd = CC.world;
    for (let i = 0; i < 2; i++) { b.copy(dir).multiplyScalar(17 + Math.random() * 6); b.x += (Math.random() - 0.5) * 4; b.y += (Math.random() - 0.5) * 3; b.z += (Math.random() - 0.5) * 4; CC.fx.smoke(p.muzzle, b, 0.3, 0); }
    for (const q of CC.marks(p)) { const f = cone(p, 13, 0.17, q); if (!f) continue;
      CC.damage(q, D('gale', 0) * f * dt, { owner: p.id, kind: 'wind', x: p.pos.x, y: p.pos.y, z: p.pos.z });
      if (!q.isRemote) { const k = (q.isHuman ? 24 : 52) * f * dt; q.vel.x += dir.x * k; q.vel.z += dir.z * k; if (!q.isHuman && q.onGround && Math.random() < dt * 1.5) { q.vel.y += 4; q.onGround = false; q.jumped = 0.2; } }
    }
    for (const s of CC.bodies.list) { // everything loose goes along, and enemy shots are blown off course
      if (!s.alive || s.owner === p.id && s.onHit && !s.done) continue;
      a.copy(s.pos).sub(eye); const k = a.length(); if (k > 13 || k < 0.3 || a.dot(dir) / k < 0.9) continue;
      CC.bodies.wake(s); const g = (s.mass > 200 ? 9 : 34) * (1 - k / 16) * dt; s.vel.addScaledVector(dir, g); s.vel.y += g * 0.25; if (s.vel.lengthSq() > 40) { s.hurt = true; s.owner = p.id; s.pw = CC.mint(p.id); }
    }
    if (!p.isRemote && p.onGround && CC.combos.iceAt(p.pos.x, p.pos.z)) { p.vel.x += dir.x * 34 * dt; p.vel.z += dir.z * 34 * dt; } // sail along the ice
    for (let t = 2; t < 11; t += 2) CC.foam.push(eye.x + dir.x * t, eye.z + dir.z * t, dir.x, dir.z, 9 * dt);
    p.tick = (p.tick || 0) + dt; if (p.tick < 0.1) return; p.tick = 0;
    const h = trace(eye, dir, 13, p, 0, true);
    if (h.block) CC.bodies.hitBlock(h.block, h.block.prop ? 6 : 4, dir, p.id);
    for (let t = 1.5; t < Math.min(h.t, 11); t += 1) { // fan the flames downwind
      const x = eye.x + dir.x * t, z = eye.z + dir.z * t; if (eye.y + dir.y * t > Wd.height(x, z) + 1.6) break;
      if (Wd.fireAt(x, z) > 0.2) Wd.addFire(x + dir.x * 1.2, z + dir.z * 1.2, 0.9, 2.6, p.id);
    }
    if (h.kind === 'water' || h.kind === 'ground') Wd.pushWater(h.x, h.z, 1.6, dir.x, dir.z, 3);
  }

  // A tornado wanders forward, lifts what it meets, and takes on whatever it crosses
  function stepTwister(w, dt) {
    const Wd = CC.world, base = w.forever ? 4.4 : 3.4; w.R = Math.max(base, (w.R || base) + (Math.max(base, w.want || 0) - (w.R || base)) * Math.min(1, dt * 1.6)); const R = w.R, s0 = R / base, big = R > 6; if (w.keep > 0) w.keep -= dt; const stays = w.forever || w.keep > 0; w.t += dt; const wob = w.forever ? Math.sin(w.t * 1.3 + w.k % 13) * 3 : Math.sin(w.t * 3) * 1.6; // each fire tornado wanders its own way
    const sp = w.forever && w.t > 3.5 ? 3.8 : 5.6;
    w.x += (w.dx * sp - w.dz * wob) * dt; w.z += (w.dz * sp + w.dx * wob) * dt;
    if (stays && !CC.inside(w.x, w.z, 1.2)) { // turns back at the edge, on a new heading each time
      const l = Math.hypot(w.x, w.z) || 1, t = Math.sin((w.turns = (w.turns || 0) + 1) * 2.4 + w.k % 97) * 1.1, c1 = Math.cos(t), s1 = Math.sin(t), nx = -w.x / l, nz = -w.z / l; w.dx = nx * c1 - nz * s1; w.dz = nx * s1 + nz * c1;
      if (!w.p.isRemote) { CC.keepIn(w, 1.3); if (w.forever) act(w.p, 'blaze', { o: spot(w), d: [w.dx, 0, w.dz], k: w.k }); if (w.want > base) act(w.p, 'swell', { at: [spot(w)[0], +w.want.toFixed(2), spot(w)[2]], d: [w.dx, 0, w.dz], k: w.k, e: 1 }); } // keeps the other screen in step
    }
    CC.keepIn(w, 1);
    const y = Wd.surface(w.x, w.z); w.fire = w.forever ? 1 : Math.max(0, w.fire - dt * 0.35); w.wet = Math.max(0, w.wet - dt * 0.5);
    if (!w.forever && CC.storm.puddle(w.x, w.z)) CC.storm.drench(w.p, w, 1);
    if (w.forever && Wd.waterDepth(w.x, w.z) > 0.06 && CC.map !== 'hell') { if (Math.random() < 0.03) CC.fx.steam(w.x, y + 0.3, w.z, 0.5); } // too hot to put out
    else if (Wd.waterDepth(w.x, w.z) > 0.06 && CC.map !== 'hell') { w.wet = 1; w.fire = 0; if (CC.storm.state.sky) CC.storm.drench(w.p, w, 1); Wd.pushWater(w.x, w.z, 1.8, -w.dz, w.dx, 5); if (Math.random() < 0.3) CC.fx.splash(w.x, y, w.z, 1); }
    else if (!w.forever && !(w.cold > 0) && ([[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].some(o => Wd.fireAt(w.x + o[0], w.z + o[1]) > 0.2) || CC.targets().some(q => q.alive && q.burn > 0 && Math.hypot(q.pos.x - w.x, q.pos.z - w.z) < 2) || CC.map === 'hell' && Wd.waterDepth(w.x, w.z) > 0.06)) {
      if (!w.p.isRemote && !w.p.boss) act(w.p, 'blaze', { o: spot(w), d: [w.dx, 0, w.dz], k: w.k }); // the thrower's screen decides, so both see the same tornado
      else if (w.p.boss) w.fire = 1;
    }
    if (w.forever && (w.lit = (w.lit || 0) + dt) > 0.22) { w.lit = 0; Wd.addFire(w.x, w.z, Math.min(8, 3 * s0), 30, w.p.id); // the trail burns long enough for its tail to meet its head
      if (Math.random() < 0.3) { // spits burning lumps all around
        const t = Math.random() * 6.28, l = 3.5 + Math.random() * 5, x = w.x + Math.cos(t) * l, z = w.z + Math.sin(t) * l;
        for (let i = 1; i < 6; i++) CC.fx.flame(c.set(w.x + Math.cos(t) * l * i / 6, y + 4.5 * (1 - i / 6) + 1.5 * Math.sin(i / 6 * 3.14), w.z + Math.sin(t) * l * i / 6), b.set(Math.cos(t) * 5, -1, Math.sin(t) * 5), 0.55);
        if (CC.inside(x, z)) { const id = w.p.id; delayed.push({ t: 0.25, fn: () => CC.world.addFire(x, z, 1.4, 16, id) }); }
      }
      CC.foam.light(w.x, y + 0.4, w.z, 1.5, w.p.id); }
    if (w.fire > 0.1) { for (let i = 0; i < 2; i++) { if (w.forever && Math.random() > 6 / Math.max(6, twisters.length * 2)) continue; const t = Math.random() * 6.28, k = Math.random() * (w.forever ? 8 : 4); c.set(w.x + Math.cos(t) * (0.5 + k * 0.4), y + k, w.z + Math.sin(t) * (0.5 + k * 0.4)); CC.fx.flame(c, b.set(-Math.sin(t) * 8, 3, Math.cos(t) * 8), w.forever ? 0.95 : 0.6); } if (w.forever && Math.random() < 0.25) CC.fx.sparks(w.x, y + Math.random() * 7, w.z, 2, 0xffa126); if (Math.random() < dt * 6) Wd.addFire(w.x, w.z, 1, 2.5, w.p.id); }
    else if (Math.random() < 0.5) CC.fx.dust(w.x, y + 0.3, w.z, 2, w.wet > 0.2 ? 0xbfe8ff : 0xd9ccb0);
    CC.foam.pull(w.x, w.z, R + 1, 14 * dt);
    if (w.cold > 0) { w.cold = Math.max(0, w.cold - dt * 0.2); for (let i = 0; i < 2; i++) { const t = Math.random() * 6.28; CC.fx.dust(w.x + Math.cos(t) * 1.6, y + Math.random() * 4, w.z + Math.sin(t) * 1.6, 1, 0xe9fbff); } }
    const swirl = (o, k, lift, m) => { const x = o.pos.x - w.x, z = o.pos.z - w.z, l = Math.hypot(x, z) || 1; o.vel.x += (-z / l * 34 - x / l * 22) * k * m * dt; o.vel.z += (x / l * 34 - z / l * 22) * k * m * dt; o.vel.y += lift * k * dt; };
    for (const s of CC.bodies.list) if (s.alive && s.mass < 200 * s0 * s0 * s0 && !(s.onHit && !s.done)) { const l = Math.hypot(s.pos.x - w.x, s.pos.z - w.z); if (l > R || s.pos.y > y + 5.5 * s0) continue; CC.bodies.wake(s); swirl(s, 1 - l / R * 0.5, 32 + 6 * (s0 - 1), 1); s.hurt = true; s.owner = w.p.id; }
    w.age = w.forever || big ? (w.age || 0) + dt : 0; CC.mayhem.shred(w, dt); const wild = w.age > 1.5 && !w.p.boss; // once it burns for good, it does not care who made it
    for (const q of wild ? CC.targets() : CC.marks(w.p)) if (q.alive && q.hp > 0) { const l = Math.hypot(q.pos.x - w.x, q.pos.z - w.z), tw = q === w.p || q === w.p.human ? 'twirlOwn' : 'twirl'; if (l > R || q.pos.y > y + 5 * s0 || (w.forever || big) && q[tw] === CC.time) continue; const k = 1 - l / R * 0.6; if (w.forever || big) q[tw] = CC.time; // several at once do not add up
      CC.damage(q, D('gale', 1) * 1.2 * k * dt * (w.fire > 0.1 ? 1.3 : 1) * (w.t > 3.5 ? 0.5 : 1), { pw: w.pw, owner: w.p.id, kind: 'wind', reckless: wild, atk: w.fire > 0.1 ? 'ember' : 'gale' }); if (q.isRemote) continue;
      swirl(q, k, q.isHuman ? 0 : 27, q.isHuman ? 0.35 : 1); if (!q.isHuman) { q.onGround = false; q.jumped = 0.2; } if (w.cold > 0.1) CC.freeze(q, 1.5); if (w.wet > 0.2) q.wet = 1; if (w.fire > 0.1 && q.wet < 0.5) { q.burn = Math.max(q.burn, 1.5); q.burnOwner = w.p.id; } }
    w.hitT = (w.hitT || 0) + dt; if (w.hitT > 0.3) { w.hitT = 0; for (const k of CC.bodies.blocks.slice()) if (k.alive && big && !k.prop && !k.float && k.y < y + 5 * s0 && Math.hypot(k.x - w.x, k.z - w.z) < R * 0.6) CC.bodies.loosen(k); else if (k.alive && Math.hypot(k.x - w.x, k.z - w.z) < 1.6 * s0) CC.bodies.hitBlock(k, k.prop ? 14 : 12, a.set(w.dx, 0, w.dz), w.p.id); }
    if (big && (w.junk = (w.junk || 0) + dt) > 0.16) { // a monster rips stones out of the ground as it goes
      w.junk = 0; w.nJunk = (w.nJunk || 0) + 1; const r1 = Math.sin(w.nJunk * 12.9 + w.k % 97) * 0.5 + 0.5, r2 = Math.sin(w.nJunk * 78.2) * 3.14, x = w.x + Math.cos(r2) * R * (0.3 + r1 * 0.6), z = w.z + Math.sin(r2) * R * (0.3 + r1 * 0.6);
      if (CC.inside(x, z, 0.5)) { const e = 0.35 + r1 * 0.5; CC.bodies.spawn({ shape: 'box', size: [e, e * 0.8, e], pos: a.set(x, Wd.surface(x, z) + 0.6, z), vel: b.set(-Math.sin(r2) * 9, 9, Math.cos(r2) * 9), spin: d.set(4, 3, 5), mat: 'stone', life: 7, owner: w.p.id, tag: 'debris' }); if (w.nJunk % 6 === 0) Wd.dig(x, z, 1.2, 0.25); CC.fx.dust(x, Wd.surface(x, z) + 0.3, z, 4, 0xc9a070); }
    }
    if (!w.mesh) { w.mesh = new THREE.Group(); for (let i = 0; i < 6; i++) { const g = new THREE.Mesh(new THREE.CylinderGeometry(0.45 + (i + 1) * 0.3, 0.4 + i * 0.3, 0.85, 14, 1, true, 0, 5), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false })); g.position.y = 0.4 + i * 0.8; w.mesh.add(g); } CC.scene.add(w.mesh); }
    w.mesh.position.set(w.x, y, w.z); w.mesh.children.forEach((g, i) => { g.rotation.y = -w.t * (14 - i) + i; g.position.x = Math.sin(w.t * 5 + i * 0.8) * 0.12 * i; g.position.z = Math.cos(w.t * 4 + i * 0.8) * 0.12 * i; g.material.color.set(w.fire > 0.1 ? 0xff7a2a : w.wet > 0.2 ? 0x9fdcff : 0xf2f6f4); g.material.opacity = 0.32 * Math.min(1, w.t * 3, w.forever ? 1 : w.keep > 0 ? w.keep : (3.6 - w.t) * 2); }); w.mesh.scale.setScalar(s0); w.mesh.visible = !w.forever; // inferno.js draws the big ones
    return w.t > 3.5 && !stays;
  }
  // Two seconds of pull towards one point, then the slam
  function stepWell(w, dt) {
    if (w.t === 0 && w.p.boost > 0) CC.combos.zeroG(w.p);
    w.t += dt; const R = 6.5, T = 3, last = w.t >= T, near = [];
    CC.foam.pull(w.x, w.z, R, 16 * dt); for (let i = 0; i < 6; i++) { const t = w.t * 2 + i * 1.05; CC.world.pushWater(w.x + Math.cos(t) * 3, w.z + Math.sin(t) * 3, 1.2, -Math.cos(t), -Math.sin(t), 4); } // foam and water come too
    if (last) CC.foam.light(w.x, CC.world.surface(w.x, w.z) + 0.4, w.z, 2, w.p.id); // crushed foam goes off
    for (const s of CC.bodies.list) { if (!s.alive || s.onHit && !s.done) continue; a.set(w.x, w.y, w.z).sub(s.pos); const l = a.length(); if (l > R) continue; CC.bodies.wake(s); near.push(s); const k = (s.mass > 200 ? 16 : 48) * dt / (l || 1); s.vel.addScaledVector(a, k * Math.min(1, l)); s.vel.y += CC.G * dt * 0.9; s.vel.multiplyScalar(1 - 1.6 * dt); s.owner = w.p.id; s.pw = w.pw; }
    for (const q of CC.marks(w.p)) { if (!q.alive || q.hp <= 0) continue; const x = w.x - q.pos.x, z = w.z - q.pos.z, l = Math.hypot(x, z); if (l > R || Math.abs(q.pos.y - w.y) > 6) continue;
      if (!q.isRemote) { const k = (q.isHuman ? 16 : 46) * (1.15 - l / R) * dt / (l || 1); q.vel.x += x * k * Math.min(1, l); q.vel.z += z * k * Math.min(1, l); if (!q.isHuman) { q.vel.y += (q.pos.y < w.y - 0.6 ? 21 : 9) * dt; } }
      if (last && l < 4.2) { CC.damage(q, D('orbit', 1) * CC.clamp(1.3 - l / 4.2, 0.35, 1), { pw: w.pw, owner: w.p.id, kind: 'gravity', x: w.x, y: w.y, z: w.z }); if (!q.isRemote && !q.isHuman) q.vel.y = Math.min(q.vel.y, -9); }
    }
    if (!w.mesh) { w.mesh = new THREE.Group(); w.mesh.add(new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), new THREE.MeshBasicMaterial({ color: 0x0d0618 }))); for (let i = 0; i < 3; i++) w.mesh.add(new THREE.Mesh(new THREE.TorusGeometry(1.1 + i * 0.55, 0.045, 6, 40), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xf3a6ff : 0x9a6bff, transparent: true, opacity: 0.8 - i * 0.2, depthWrite: false }))); w.mesh.position.set(w.x, w.y, w.z); CC.scene.add(w.mesh); }
    w.mesh.scale.setScalar(Math.min(1, w.t * 4) * (w.t > T - 0.25 ? Math.max(0.05, (T - w.t) * 4) : 1)); w.mesh.children.forEach((g, i) => { if (i) g.rotation.set(1.2 + Math.sin(w.t * 2 + i) * 0.4, w.t * (3 + i), 0); });
    if (Math.random() < 0.7) { const t = Math.random() * 6.28; CC.fx.sparks(w.x + Math.cos(t) * 2.4, w.y + (Math.random() - 0.5) * 2, w.z + Math.sin(t) * 2.4, 1, 0xd9a0ff); }
    if (last) { for (const s of near) { s.vel.y = -14; s.hurt = true; } CC.fx.dust(w.x, w.y - 1, w.z, 26, 0xb9a0d8); CC.fx.shake(0.3); snd('bigboom', w.x, w.y, w.z, 0.7, 0.6); CC.env.by(w.p.id); for (const k of CC.bodies.blocks.slice()) if (k.alive && !k.float && Math.hypot(k.x - w.x, k.z - w.z) < 2.6 && k.y < w.y + 2) CC.bodies.hitBlock(k, 110, a.set(w.x - k.x, 0, w.z - k.z), w.p.id); CC.env.by(null);
      if (w.p.boss) CC.world.dig(w.x, w.z, 2, 0.45); else if (!w.p.isRemote) { const m = CC.isles.pick(); m.at = [+w.x.toFixed(2), 0, +w.z.toFixed(2)]; act(w.p, 'rip', m); } }
    return last;
  }
  let orbGeo, orbMat, haloMat;
  function orbMesh() {
    orbGeo = orbGeo || new THREE.SphereGeometry(1, 16, 12); orbMat = orbMat || new THREE.MeshBasicMaterial({ color: 0x1a0b33 }); haloMat = haloMat || new THREE.MeshBasicMaterial({ color: 0xc27bff, transparent: true, opacity: 0.35, depthWrite: false });
    const g = new THREE.Group(), i = new THREE.Mesh(orbGeo, orbMat), o = new THREE.Mesh(orbGeo, haloMat); i.scale.setScalar(0.24); o.scale.setScalar(0.42); g.add(i, o); CC.scene.add(g); return g;
  }

  // The magnet reaches the whole map: every bit of loose steel flies over and swirls in one big ball
  function magnet(p, dt) {
    const R = 0.5 + Math.cbrt(p.haul || 0) * 0.27; a.copy(eye).addScaledVector(dir, 2.4 + R); a.y = Math.max(a.y + R * 1.5, CC.world.surface(a.x, a.z) + R * 0.8); let n = 0;
    for (const s of CC.bodies.list) {
      if (!s.alive || s.mat !== 'steel' || s.held != null && s.held !== p.id || s.onHit && !s.hitDone && s.age < 0.4) continue;
      n++; s.held = p.id; s.owner = p.id; const u = n * 2.4 + CC.time * 3, h = ((n * 0.7549) % 1) * 2 - 1, w = Math.sqrt(1 - h * h) * R; // its own place on the ball
      b.copy(a).sub(s.pos); const far = b.length(); if (far > 6) { const y = CC.world.surface(s.pos.x, s.pos.z) + Math.min(5, far * 0.3); b.y = Math.max(b.y, (y - s.pos.y) * 2); } else { b.x += Math.cos(u) * w; b.y += h * R; b.z += Math.sin(u) * w; } // from far off it flies over the hills
      const r = b.length(); c.copy(b).multiplyScalar(r > 2 ? Math.min(46, 14 + r * 1.3) / r : 8).sub(s.vel).multiplyScalar(Math.min(1, 8 * dt)); s.vel.add(c); s.vel.y += CC.G * dt * 0.95; CC.bodies.wake(s);
      if (Math.random() < 1 / (p.haul + 8)) CC.fx.sparks(s.pos.x, s.pos.y, s.pos.z, 1, 0xff7a8a);
    }
    p.haul = n;
    p.scrapT = (p.scrapT || 0) + dt;
    if (n >= 8 || p.isRemote) p.scrapT = 0;
    else if (p.scrapT > 0.14) { p.scrapT = 0; const x = p.pos.x + dir.x * 2.4 + (Math.random() - 0.5) * 2, z = p.pos.z + dir.z * 2.4 + (Math.random() - 0.5) * 2; act(p, 'scrap', { o: [+x.toFixed(2), +(CC.world.height(x, z) + 0.3).toFixed(2), +z.toFixed(2)], d: [0, 1, 0] }); }
  }

  // Flung scrap bends a little towards whoever it was nearly aimed at
  function home(dt) {
    for (const s of CC.bodies.list) {
      if (!s.alive || !(s.flung > CC.time - 0.9) || s.held != null) continue; const p = CC.players[s.owner]; if (!p) continue;
      const sp = s.vel.length(); if (sp < 12) continue; let best = null, bc = 0.8;
      for (const q of CC.marks(p)) { if (!q.alive || q.hp <= 0 || q === p.human) continue; b.set(q.pos.x, q.pos.y + q.height * 0.5, q.pos.z).sub(s.pos); const l = b.length(); if (l > 26 || l < 0.5) continue; const k = b.dot(s.vel) / l / sp; if (k > bc) { bc = k; best = q; } }
      if (!best) continue; b.set(best.pos.x, best.pos.y + best.height * 0.5, best.pos.z).sub(s.pos).normalize().multiplyScalar(sp); s.vel.lerp(b, Math.min(1, 2.6 * dt)).setLength(sp);
    }
  }

  // ---- wild crabs: they live along the edge and run from everyone. They sprint for a few seconds, then tire, and slow down when boxed in.
  // Online, both screens run this and the guest's crabs are eased towards the host's (net.js).
  let nextWild = 0, wildN = 0, wrand = () => 0.5;
  CC.wild = [];
  const RUN = CC.RUN = { fear: 9, fast: 8.4, slow: 4.6, wind: 5, rest: 5, boxed: 0.6 }; // metres, metres a second, seconds
  const small = () => CC.ARENA < 18;
  function free(x, z, from) { // can a wild crab stand here (and step there from height `from`)?
    if (!CC.inside(x, z, 1.4) || CC.world.waterDepth(x, z) > (CC.map === 'hell' ? 0.02 : CC.world.rained() > 0 ? 1e3 : 0.5)) return false; // in a flood they swim
    if (from != null && Math.abs(CC.world.surface(x, z) - from) > 0.9) return false;
    return !CC.bodies.blocks.some(k => k.alive && Math.abs(k.x - x) < k.half + 0.45 && Math.abs(k.z - z) < k.half + 0.45);
  }
  const near = (x, z) => { let d = 1e9; for (const p of CC.players) { if (p.human && p.human.alive) d = Math.min(d, Math.hypot(p.human.pos.x - x, p.human.pos.z - z)); if (p.alive && p.hp > 0 && !p.out) d = Math.min(d, Math.hypot(p.pos.x - x, p.pos.z - z) + 1.5); } return d; };
  const rim = band => { // a random spot in the outer few metres
    const a = Math.random() * 6.283, x = Math.cos(a), z = Math.sin(a), r = (CC.ARENA - 1.8 - Math.random() * band) / (CC.map === 'island' ? Math.max(Math.abs(x), Math.abs(z)) : 1); return [x * r, z * r];
  };
  function addWild() {
    const id = CC.CRABS[Math.floor(wrand() * CC.CRABS.length)].id; let x = 0, z = 0, bs = -1e9; // only the kind comes from the seed: where depends on who is standing where
    for (let i = 0; i < 40; i++) { const [px, pz] = rim(3); if (!free(px, pz)) continue; let s = Math.min(near(px, pz), 24); for (const o of CC.wild) if (o.alive) s = Math.min(s, Math.hypot(o.x - px, o.z - pz) * 1.3); if (s > bs) { bs = s; x = px; z = pz; } }
    const m = CC.crabs.make(id, 0.62); m.traverse(o => { if (o.isMesh) o.castShadow = true; }); CC.scene.add(m);
    CC.wild.push({ id, key: ++wildN, x, z, tx: x, tz: z, dx: 0, dz: 0, wind: RUN.wind, think: 0, wait: 1, ph: Math.random() * 6.28, yaw: 0, alive: true, mesh: m, born: CC.weapons.clock });
    CC.fx.dust(x, CC.world.surface(x, z) + 0.2, z, 6, 0xf2d3a0);
  }
  function roam(w, dt) {
    const y = CC.world.surface(w.x, w.z), d = near(w.x, w.z); w.think -= dt; w.scared = d < RUN.fear || w.scared && d < RUN.fear + 4;
    if (w.scared && w.think <= 0) {
      w.think = 0.12; let bs = -1e9, bx = 0, bz = 0;
      for (const strict of [true, false]) { // strict: keep off steps and cracks unless there is no other way out
        for (let i = 0; i < 16; i++) {
          const a = i * 0.3927, x = Math.cos(a), z = Math.sin(a); if (!free(w.x + x * 0.7, w.z + z * 0.7, strict ? y : null)) continue;
          const far = free(w.x + x * 2.6, w.z + z * 2.6), s = near(w.x + x * 2.6, w.z + z * 2.6) + (x * w.dx + z * w.dz) * 0.7 - (far ? 0 : 2.2); if (s > bs) { bs = s; bx = x; bz = z; }
        }
        if (bs > -1e9) break;
      }
      w.dx = bx; w.dz = bz; w.boxed = near(w.x + bx * 2.6, w.z + bz * 2.6) < d - 0.2; // every way out leads back past someone
    } else if (!w.scared) { // potter along the edge
      if ((w.wait -= dt) < 0) { w.wait = 2 + Math.random() * 4; for (let i = 0; i < 12; i++) { const [x, z] = rim(3); if (Math.hypot(x - w.x, z - w.z) < 12 && free(x, z)) { w.tx = x; w.tz = z; break; } } }
      const x = w.tx - w.x, z = w.tz - w.z, l = Math.hypot(x, z); w.dx = l > 0.4 ? x / l : 0; w.dz = l > 0.4 ? z / l : 0;
    }
    const boss = CC.bossFight(), tired = w.wind <= (boss ? RUN.wind * 0.7 : 0) || w.tired; w.tired = tired && w.wind < RUN.wind * (boss ? 0.95 : 0.6);
    w.wind = w.scared && !tired ? w.wind - dt : Math.min(RUN.wind, w.wind + dt * RUN.wind / RUN.rest);
    const sp = !w.scared ? 1.5 : (tired ? boss ? 3 : RUN.slow : RUN.fast) * (w.boxed ? RUN.boxed : 1), ox = w.x, oz = w.z, nx = w.x + w.dx * sp * dt, nz = w.z + w.dz * sp * dt;
    if (free(nx, nz) || !free(w.x, w.z)) { w.x = nx; w.z = nz; } else if (free(nx, w.z)) w.x = nx; else if (free(w.x, nz)) w.z = nz; else w.wait = 0;
    CC.keepIn(w, 1.4);
    if (w.nx != null) { const ex = w.nx - w.x, ez = w.nz - w.z, k = Math.hypot(ex, ez) > 5 ? 1 : Math.min(1, dt * 4); w.x += ex * k; w.z += ez * k; } // the host's version
    const vx = w.x - ox, vz = w.z - oz; w.speed = Math.min(2, Math.hypot(vx, vz) / dt / 1.6);
    if (w.speed > 0.1) { const e = Math.atan2(-vx, -vz) + Math.PI / 2 - w.yaw; w.yaw += Math.atan2(Math.sin(e), Math.cos(e)) * Math.min(1, dt * 9); }
    if (w.scared && tired && Math.random() < dt * 5) CC.fx.dust(w.x, y + 0.5, w.z, 1, 0xcfe6f5); // panting
  }
  function stepWild(dt) {
    if (CC.weapons.clock >= nextWild && CC.wild.filter(w => w.alive).length < (small() ? 3 : 4)) { addWild(); nextWild = CC.weapons.clock + (wildN < (small() ? 2 : 4) ? 0 : CC.bossFight() ? 4 : 8); }
    for (const p of CC.players) {
      const h = p.human; if (!p.out || p.isRemote || !h || !h.alive || CC.state !== 'play' && CC.state !== 'menu') continue;
      const w = CC.wild.find(k => k.alive && Math.hypot(k.x - h.pos.x, k.z - h.pos.z) < 1.6);
      if (w) act(p, 'pick', { o: arr(h.pos), d: [0, 0, 1], key: w.key });
    }
    for (const w of CC.wild) if (w.alive) roam(w, dt);
  }
  function aimed(p, range) { // the wild crab under your aim
    CC.eye(p, eye); CC.aim(p, dir); let best = null, bd = 0.955;
    for (const w of CC.wild) {
      if (!w.alive) continue;
      a.set(w.x - eye.x, CC.world.surface(w.x, w.z) + 0.3 - eye.y, w.z - eye.z);
      const r = a.length(); if (r > range) continue;
      const k = a.dot(dir) / r; if (k > bd) { bd = k; best = w; }
    }
    return best;
  }
  function throwNet(p) {
    if (p.nets <= 0) { if (p === CC.me) CC.audio.play('empty', {}); return; }
    p.nets--; p.netTimer = 0;
    const w = aimed(p, 8.5), o = c.copy(eye).addScaledVector(dir, 0.6);
    act(p, 'net', { o: arr(o), d: arr(dir), key: w ? w.key : 0 });
  }
  function land(n) {
    const w = CC.wild.find(k => k.key === n.key && k.alive);
    if (!w) return;
    w.alive = false; CC.scene.remove(w.mesh);
    const y = CC.world.surface(w.x, w.z) + 0.4, def = CC.crabById[w.id], p = n.p;
    CC.fx.catchRing(w.x, y, w.z, new THREE.Color(def.color).getHex()); snd('catch', w.x, y, w.z);
    if (p.isRemote) { CC.ui.kill((CC.coop ? 'Your friend' : 'Rival') + ' caught ' + def.name); return; }
    p.energy = 100; p.crabs.push(w.id); p.hpOf.push(p.maxHp); // no limit on how many
    const msg = def.name + ' joined you';
    if (p === CC.me) CC.ui.toast(msg, def.color); else if (CC.state === 'play') CC.ui.kill((CC.coop ? 'Your friend' : 'Rival') + ' caught ' + def.name);
  }

  // ---- world-side stepping shared by both players
  function stepAll(dt) {
    CC.weapons.clock += dt;
    for (const p of CC.players) if (p.boost > 0) {
      p.boost = Math.max(0, p.boost - dt); p.energy = 100;
      if (p.alive && p.hp > 0 && Math.random() < 0.35) CC.fx.sparks(p.pos.x + (Math.random() - 0.5), p.pos.y + 0.3 + Math.random() * 0.7, p.pos.z + (Math.random() - 0.5), 1, Math.random() < 0.5 ? 0xffe9a8 : 0xff6fa8);
      if (p === CC.me && p.boost <= 0) CC.ui.toast('Overclock is over');
    }
    for (const s of CC.bodies.list) if ((s.tag === 'slug' || s.tag === 'ball') && s.alive && !CC.inside(s.pos.x, s.pos.z, 0.6)) { // balls stay in the arena
      CC.keepIn(s.pos, 0.7); const l = Math.hypot(s.pos.x, s.pos.z) || 1, out = (s.vel.x * s.pos.x + s.vel.z * s.pos.z) / l;
      if (out > 0) { s.vel.x = -s.vel.x * 0.35; s.vel.z = -s.vel.z * 0.35; if (s.onHit) s.done = true; } CC.bodies.wake(s);
    }
    stepWild(dt); CC.pals.step(dt); CC.sound.step(dt); CC.isles.step(dt); CC.volcano.step(dt); CC.tricks.step(dt); CC.storm.step(dt); CC.towers.step(dt); CC.chem.step(dt); CC.tonic.step(dt); CC.chaos.step(dt); CC.mayhem.step(dt); home(dt);
    sendMolds(dt);
    for (let i = delayed.length - 1; i >= 0; i--) if ((delayed[i].t -= dt) <= 0) { const f = delayed.splice(i, 1)[0]; f.fn(); }
    for (let i = strikes.length - 1; i >= 0; i--) {
      const s = strikes[i]; s.t -= dt;
      if (Math.random() < 0.4) CC.fx.sparks(s.x + (Math.random() - 0.5) * 2, CC.world.surface(s.x, s.z) + 0.1, s.z + (Math.random() - 0.5) * 2, 2, 0xc8b8ff);
      if (s.t <= 0) { strikes.splice(i, 1); CC.withPower(s.pw, () => skyStrike(s)); }
    }
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i], W = CC.world; w.t += dt; w.x += w.dx * 12 * dt; w.z += w.dz * 12 * dt;
      if (w.t > 1.35 || !CC.inside(w.x, w.z)) { waves.splice(i, 1); continue; }
      const f = 1 - w.t / 1.6, px = -w.dz, pz = w.dx;
      for (let k = -1; k <= 1; k++) {
        const x = w.x + px * k * 1.5, z = w.z + pz * k * 1.5, y = W.surface(x, z);
        CC.storm.poured(x, z); W.addWater(x, z, 1.1, 5.5 * f * dt); W.pushWater(x, z, 1.5, w.dx, w.dz, 8 * f); W.douse(x, z, 1.4);
        b.set(w.dx * 9 + (Math.random() - 0.5) * 2, 3 + Math.random() * 2.5, w.dz * 9 + (Math.random() - 0.5) * 2);
        CC.fx.spray(c.set(x + (Math.random() - 0.5), y + 0.3 + Math.random() * f, z + (Math.random() - 0.5)), b, 0.45);
        if (Math.random() < 0.15) CC.fx.splash(x, y, z, 0.9);
      }
      for (const q of CC.marks(w.p)) if (q.alive && !(w.hit && w.hit[q.id]) && Math.abs((q.pos.x - w.x) * w.dx + (q.pos.z - w.z) * w.dz) < 1.3 && Math.abs((q.pos.x - w.x) * px + (q.pos.z - w.z) * pz) < 2.7 && q.pos.y < W.surface(w.x, w.z) + 1.4) {
        (w.hit = w.hit || {})[q.id] = true; CC.damage(q, D('tide', 1), { pw: w.pw, owner: w.p.id, kind: 'water', x: w.x, y: 0, z: w.z });
        if (!q.isRemote) { q.wet = 1; q.burn = 0; shove(q, [w.dx, 0, w.dz], 13, 4); }
      }
      for (const s of CC.bodies.list) if (s.alive && s.mass < 400 && Math.hypot(s.pos.x - w.x, s.pos.z - w.z) < 2) CC.bodies.impulse(s, b.set(w.dx, 0.3, w.dz).multiplyScalar(s.mass * 14 * dt), s.pos);
    }
    for (let i = twisters.length - 1; i >= 0; i--) if (CC.withPower(twisters[i].pw, () => stepTwister(twisters[i], dt))) { CC.scene.remove(twisters[i].mesh); twisters.splice(i, 1); }
    for (let i = wells.length - 1; i >= 0; i--) if (CC.withPower(wells[i].pw, () => stepWell(wells[i], dt))) { CC.scene.remove(wells[i].mesh); wells.splice(i, 1); }
    for (let i = shots.length - 1; i >= 0; i--) {
      const q = shots[i], s = q.s;
      if (q.kind === 'orb' && s.alive && !s.done) { // floats, and leans towards the closest target
        s.vel.y += CC.G * dt; q.mesh = q.mesh || orbMesh(); q.mesh.position.copy(s.pos); q.mesh.children[1].scale.setScalar(0.42 + Math.sin(CC.time * 20) * 0.05);
        let t = null, bd = 9; for (const f of CC.foes(q.p)) if (f.alive && f.hp > 0) { const k = Math.hypot(f.pos.x - s.pos.x, f.pos.z - s.pos.z); if (k < bd) { bd = k; t = f; } }
        if (t) { a.set(t.pos.x, t.pos.y + t.height * 0.5, t.pos.z).sub(s.pos).normalize(); const v1 = s.vel.length(); if (a.dot(s.vel) > 0) s.vel.addScaledVector(a, 34 * dt).multiplyScalar(v1 / (s.vel.length() || 1)); }
        if (Math.random() < 0.4) CC.fx.sparks(s.pos.x, s.pos.y, s.pos.z, 1, 0xd9a0ff);
      }
      if (!s.alive || s.done) {
        if (q.mesh) CC.scene.remove(q.mesh); shots.splice(i, 1); continue; }
      if (q.kind === 'rock') {
        if (s.hot > 0.5) CC.fx.flame(s.pos, b.copy(s.vel).multiplyScalar(0.2), 0.6);
        else if (CC.world.fireAt(s.pos.x, s.pos.z) > 0.2 && s.pos.y < CC.world.height(s.pos.x, s.pos.z) + 2.4) { s.hot = 1; CC.foam.react(q.p.id, 'rock', 'Burning boulder!', '#ff5a2c'); }
      }
      if (q.kind === 'fuel') { if (Math.random() < 0.3) CC.fx.sparks(s.pos.x, s.pos.y + 0.5, s.pos.z, 1, 0xffa040); }
      else if (q.kind === 'fire') { CC.fx.flame(s.pos, b.copy(s.vel).multiplyScalar(0.25), 0.55); if ((q.n = (q.n || 0) + 1) % 4 === 0) { CC.fx.smoke(s.pos, b, 0.4, 0.6); igniteGas(s.pos.x, s.pos.y, s.pos.z, 1.6, s.owner); } }
      else if (q.kind === 'ice') { if (Math.random() < 0.35) CC.fx.dust(s.pos.x, s.pos.y, s.pos.z, 1, 0xe9fbff); }
      else if (q.kind === 'nitro') { if ((q.n = (q.n || 0) + 1) % 3 === 0) CC.fx.sparks(s.pos.x, s.pos.y, s.pos.z, 1, 0xc8ff6a); }
      else if (q.kind === 'steel') { if ((q.n = (q.n || 0) + 1) % 2 === 0) CC.fx.sparks(s.pos.x, s.pos.y, s.pos.z, 1, 0xff8090); }
    }
    for (let i = sodium.length - 1; i >= 0; i--) {
      const s = sodium[i];
      if (!s.alive) { sodium.splice(i, 1); continue; }
      const wd = CC.world.waterDepth(s.pos.x, s.pos.z), sf = CC.world.surface(s.pos.x, s.pos.z);
      const wet = wd > 0.05 && s.pos.y < sf + 0.25, hot = CC.world.fireAt(s.pos.x, s.pos.z) > 0.2 && s.pos.y < sf + 0.6;
      if (wet || s.pop || hot) { // 2 Na + 2 H2O -> 2 NaOH + H2, and the hydrogen catches
        const x = s.pos.x, y = s.pos.y, z = s.pos.z, o = s.owner, big = wet || s.pop && wd > 0;
        CC.bodies.remove(s); sodium.splice(i, 1);
        CC.withPower(s.pw, () => CC.explode({ x, y, z, radius: big ? 6.2 : 3, dmg: D('alka', 1) * (big ? 1.6 : 0.6), impulse: big ? 12 : 6, kind: 'sodium', owner: o }));
      } else if (Math.random() < 0.1) CC.fx.sparks(s.pos.x, s.pos.y + 0.1, s.pos.z, 1, 0xffd060);
    }
    for (let i = nets.length - 1; i >= 0; i--) {
      const n = nets[i]; n.t += dt;
      const w = n.key && CC.wild.find(k => k.key === n.key && k.alive);
      if (!n.mesh) { n.mesh = netMesh(); CC.scene.add(n.mesh); }
      if (w) { const k = Math.min(1, n.t / 0.32), y = CC.world.surface(w.x, w.z) + 0.3; n.mesh.position.set(CC.lerp(n.x, w.x, k), CC.lerp(n.y, y, k) + Math.sin(k * Math.PI) * 0.8, CC.lerp(n.z, w.z, k)); }
      else n.mesh.position.set(n.x + n.dx * 16 * n.t, n.y + n.dy * 16 * n.t - 5 * n.t * n.t + 1.5 * n.t, n.z + n.dz * 16 * n.t);
      n.mesh.rotation.set(n.t * 3, n.t * 11, 0); n.mesh.scale.setScalar(0.4 + Math.min(1, n.t * 4) * 0.7);
      if (n.t > (w ? 0.32 : 0.8)) { CC.scene.remove(n.mesh); nets.splice(i, 1); if (w) land(n); }
    }
    // open flames find hydrogen
    gasT += dt; if (gasT > 0.2) {
      gasT = 0;
      for (let i = CC.world.gas.length - 1; i >= 0; i--) { const g = CC.world.gas[i]; if (g && CC.world.fireAt(g.x, g.z) > 0.2 && g.y < CC.world.height(g.x, g.z) + 3) { igniteGas(g.x, g.y, g.z, 1, CC.world.fireOwner(g.x, g.z)); break; } }
      for (const p of CC.targets()) if (p.burn > 0) igniteGas(p.pos.x, p.pos.y + 0.6, p.pos.z, 1.5, p.burnOwner);
    }
  }
  let gasT = 0, netGeo, netMat;
  function netMesh() {
    netGeo = netGeo || new THREE.SphereGeometry(0.55, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    netMat = netMat || new THREE.MeshBasicMaterial({ color: 0xf4fff9, wireframe: true });
    return new THREE.Mesh(netGeo, netMat);
  }

  function reset(seed) {
    CC.wild.forEach(w => CC.scene.remove(w.mesh)); CC.wild.length = 0;
    nets.forEach(n => n.mesh && CC.scene.remove(n.mesh));
    for (const w of twisters.concat(wells, shots)) if (w.mesh) CC.scene.remove(w.mesh);
    nets.length = twisters.length = wells.length = waves.length = strikes.length = shots.length = delayed.length = molds.length = 0; sodium = [];
    let s = (seed * 7919 + 13) >>> 0;
    wrand = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    wildN = 0; nextWild = 0; CC.weapons.clock = 0;
  }
  function sync() {
    for (const w of CC.wild) if (w.alive) {
      const y = CC.world.surface(w.x, w.z), g = Math.min(1, (CC.weapons.clock - w.born) * 3);
      w.mesh.position.set(w.x, y, w.z); w.mesh.rotation.y = w.yaw; w.mesh.scale.setScalar(0.62 * g);
      w.mesh.userData.anim(CC.time + w.ph, { walk: w.speed || 0, fire: 0 });
    }
  }
  // how close the nearest fire tornado is: 1 inside it, 0 when it is far away
  const tornadoAt = (x, z) => { let k = 0; for (const w of twisters) if (w.forever || w.R > 4) k = Math.max(k, Math.min(1, ((w.R || 4.4) + 4.1 - Math.hypot(w.x - x, w.z - z)) / 4)); return Math.max(k, CC.storm.at(x, z)); };
  CC.weapons = { tornadoAt, kit: { DO, TYPES, act, trace, D, shove, delayed, snd, twisters, wells, waves, shots, conduct }, tornadoes: () => twisters.filter(w => w.forever), reachable, step, stepAll, act, reset, sync, aimed, release, trace, clock: 0 };
})();
