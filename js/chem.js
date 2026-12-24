// Alka's chemistry set: eight vials, each a cheap copy of another crab's trick. A vial that lands in a puddle of another chemical reacts with it.
window.CC = window.CC || {};
(() => {
  const CC = window.CC, { DO, act, D, delayed, snd, conduct } = CC.weapons.kit, MIX = 2.9, LAST = 900, MOST = 150, o3 = new THREE.Object3D();
  const KINDS = [['Nitro', '#c8ff6a'], ['Sodium', '#f4f0e6'], ['Brine', '#4aa8f0'], ['Thermite', '#ff6a2a'], ['Liquid nitrogen', '#a8ecff'], ['Acid', '#58d64a'], ['Battery fluid', '#ffd84a'], ['Helium', '#ff9ad8']];
  let puddles = [], fly = [], mesh = null;
  const V = (x, y, z) => new THREE.Vector3(x, y, z), id = p => p.id, W = () => CC.world;
  const boom = (p, x, y, z, radius, k, impulse, kind) => CC.explode({ x, y, z, radius, dmg: D('alka', 0) * k, impulse, kind: kind || 'nitro', owner: p.id, atk: 'alka' });
  function splash(p, x, y, z, r, k, kind, fn) { // hurts everyone close, and does something to them
    for (const q of CC.marks(p)) { if (!q.alive || q.hp <= 0) continue; const l = Math.hypot(q.pos.x - x, q.pos.z - z); if (l > r + q.radius || Math.abs(q.pos.y - y) > r + 1) continue; CC.damage(q, D('alka', 0) * k * (1 - l / (r + q.radius) * 0.45), { owner: p.id, kind, atk: 'alka', x, y, z }); if (!q.isRemote && fn) fn(q); }
  }
  const up = v => q => { if (q.boss) return; q.vel.y = Math.max(q.vel.y, q.isHuman ? v * 0.5 : v); q.onGround = false; q.jumped = 0.25; };
  const burn = p => q => { if (q.wet < 0.6) { q.burn = Math.max(q.burn, 2); q.burnOwner = p.id; } }, wet = q => { q.wet = 1; }, cold = q => CC.freeze(q, 1.2), slow = q => { q.slowT = Math.max(q.slowT || 0, 1.5); }, shock = q => { q.shock = Math.max(q.shock, 0.7); };
  const ring = (x, z, r, n, fn) => { for (let i = 0; i < n; i++) { const a = i / n * 6.283, e = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r }; if (CC.inside(e.x, e.z, 0.6)) fn(e.x, e.z, i); } };
  const lift = (x, y, z, r, v) => { for (const s of CC.bodies.list) if (s.alive && s.mass < 200 && s.pos.distanceTo(V(x, y, z)) < r) { CC.bodies.wake(s); s.vel.y += v; } };
  const shake = (x, z, r, k, p) => { for (const b of CC.bodies.blocks.slice()) if (b.alive && Math.hypot(b.x - x, b.z - z) < r + b.half) CC.bodies.hitBlock(b, k, V(b.x - x, 0, b.z - z).normalize(), p.id); };
  const water = (x, z, r, v) => { if (CC.map !== 'hell') W().addWater(x, z, r, v); };

  // One vial by itself
  const ALONE = [
    (p, x, y, z) => boom(p, x, y, z, 4.8, 0.95, 9),
    (p, x, y, z) => { const w = W().waterDepth(x, z) > 0.04 && CC.map !== 'hell'; boom(p, x, y, z, w ? 6.2 : 3, w ? 2 : 0.7, w ? 12 : 6, 'sodium'); },
    (p, x, y, z) => { water(x, z, 1.8, 1.3); W().douse(x, z, 2.4); CC.fx.splash(x, y, z, 2); snd('splash', x, y, z); splash(p, x, y, z, 3, 0.75, 'water', wet); },
    (p, x, y, z) => { W().addFire(x, z, 2, 9, id(p)); W().melt(x, z, 1.5, 0.25); CC.fx.sparks(x, y, z, 24, 0xffa040); CC.foam.light(x, y, z, 1.5, id(p)); splash(p, x, y, z, 3, 0.75, 'fire', burn(p)); },
    (p, x, y, z) => { W().douse(x, z, 2.6); CC.foam.freeze(x, z, 2.6, id(p)); CC.combos.frost(x, z, 2.6, id(p)); CC.fx.dust(x, y + 0.4, z, 20, 0xe9fbff); splash(p, x, y, z, 3, 0.75, 'ice', cold); },
    (p, x, y, z) => { W().dig(x, z, 1.7, 0.45); shake(x, z, 1.6, 45, p); CC.fx.dust(x, y + 0.3, z, 12, 0x7be05a); splash(p, x, y, z, 2.8, 0.8, 'acid', slow); },
    (p, x, y, z) => { if (W().waterDepth(x, z) > 0.05) W().electrify(x, z, 3, id(p)); CC.fx.sparks(x, y, z, 24, 0xfff0a0); snd('zap', x, y, z); CC.foam.light(x, y, z, 1.5, id(p)); splash(p, x, y, z, 2.8, 0.55, 'electric', shock); conduct(p, V(x, y, z), D('alka', 0) * 0.45, [], 5); },
    (p, x, y, z) => { CC.fx.dust(x, y + 0.5, z, 16, 0xffc4e6); snd('wave', x, y, z, 0.6, 1.8); lift(x, y, z, 3.5, 9); splash(p, x, y, z, 3.2, 0.6, 'wind', up(11)); },
  ];
  // Two together. Keys are the two kinds, smaller first
  const TWO = {
    '01': ['Double boom!', (p, x, y, z) => boom(p, x, y, z, 7, 1.7, 13)],
    '02': ['Foam party!', (p, x, y, z) => { boom(p, x, y, z, 3.5, 0.8, 6); ring(x, z, 3, 6, (a, b) => delayed.push({ t: 0.5, fn: () => CC.foam.add(a, b, 1.7, id(p)) })); }],
    '03': ['Temu Supernova!', (p, x, y, z) => { boom(p, x, y, z, 6.5, 1.6, 10); W().melt(x, z, 3.2, 0.9); ring(x, z, 3, 8, (a, b) => W().addFire(a, b, 1.4, 10, id(p))); CC.fx.flashLight(x, y + 2, z, 0xffffff, 16, 0.5); }],
    '04': ['Freeze bomb!', (p, x, y, z) => { boom(p, x, y, z, 4.5, 0.9, 7); splash(p, x, y, z, 6, 0.5, 'ice', cold); CC.fx.dust(x, y + 1, z, 40, 0xe9fbff); }],
    '05': ['Temu Fault!', (p, x, y, z) => { boom(p, x, y, z, 5, 1.3, 9); W().dig(x, z, 3.4, 1.5); shake(x, z, 3.5, 120, p); }],
    '06': ['Temu Volt!', (p, x, y, z) => DO.strike(p, { at: [x, y, z], wild: true, weak: true })],
    '07': ['Temu Comet!', (p, x, y, z) => { DO.meteor(p, { at: [x, 0, z], k: 2, weak: true }); ring(x, z, 4, 3, (a, b, i) => delayed.push({ t: 0.35 * (i + 1), fn: () => DO.meteor(p, { at: [a, 0, b], k: 2, weak: true }) })); }],
    '12': ['Chemistry class!', (p, x, y, z) => { water(x, z, 2, 1); boom(p, x, y, z, 6.6, 1.7, 13, 'sodium'); }],
    '13': ['Fireworks!', (p, x, y, z) => { boom(p, x, y, z, 4, 0.9, 7, 'sodium'); ring(x, z, 4, 5, (a, b, i) => delayed.push({ t: 0.15 * (i + 1), fn: () => boom(p, a, W().surface(a, b) + 0.4, b, 2.6, 0.4, 5, 'sodium') })); }],
    '14': ['Time bomb!', (p, x, y, z) => { splash(p, x, y, z, 4, 0.5, 'ice', cold); CC.fx.dust(x, y + 0.6, z, 26, 0xe9fbff); delayed.push({ t: 1.1, fn: () => boom(p, x, W().surface(x, z) + 0.4, z, 5.8, 1.4, 11, 'sodium') }); }],
    '15': ['Hydrogen bang!', (p, x, y, z) => boom(p, x, y + 0.5, z, 6, 1.6, 12, 'hydrogen')],
    '16': ['Short circuit!', (p, x, y, z) => { boom(p, x, y, z, 3.5, 0.6, 6, 'sodium'); splash(p, x, y, z, 5, 0.8, 'electric', shock); conduct(p, V(x, y, z), D('alka', 0), [], 8); }],
    '17': ['Lift off!', (p, x, y, z) => { boom(p, x, y, z, 4.5, 1, 6, 'hydrogen'); lift(x, y, z, 5, 15); splash(p, x, y, z, 5, 0.4, 'wind', up(17)); }],
    '23': ['Geyser!', (p, x, y, z) => { for (let i = 0; i < 12; i++) CC.fx.steam(x + Math.random() * 2 - 1, y + i * 0.6, z + Math.random() * 2 - 1, 2); snd('steam', x, y, z, 1); lift(x, y, z, 4, 13); splash(p, x, y, z, 4, 1.3, 'fire', up(15)); }],
    '24': ['Temu Rime!', (p, x, y, z, m) => { splash(p, x, y, z, 4, 0.6, 'ice', cold); CC.combos.peaks(x, z, m.d[0], m.d[2], id(p)); }],
    '25': ['Acid rain!', (p, x, y, z) => { for (let i = 0; i < 6; i++) delayed.push({ t: i * 0.35, fn: () => { ring(x, z, 1 + i % 3 * 1.5, 7, (a, b) => CC.fx.dust(a, y + 3 - i * 0.3, b, 2, 0x7be05a)); splash(p, x, y, z, 5.2, 0.3, 'acid', slow); } }); }],
    '26': ['Electric lake!', (p, x, y, z) => { water(x, z, 3, 4); W().electrify(x, z, 5, id(p)); snd('zap', x, y, z); splash(p, x, y, z, 4.5, 1, 'electric', q => { wet(q); shock(q); }); }],
    '27': ['Temu Orbit!', (p, x, y, z) => { splash(p, x, y, z, 4, 0.9, 'gravity', up(13)); lift(x, y, z, 4, 11); CC.isles.lift(x, z); }],
    '34': ['Thermal shock!', (p, x, y, z) => { CC.combos.shatter(x, z, 6); shake(x, z, 4.5, 200, p); snd('glass', x, y, z, 1, 0.5); boom(p, x, y, z, 5.4, 1.3, 9); }],
    '35': ['Temu Shade!', (p, x, y, z) => { for (let i = 0; i < 8; i++) CC.fx.smoke(V(x + Math.random() * 4 - 2, y + Math.random() * 2, z + Math.random() * 4 - 2), V(0, 1, 0), 1.6, 2); splash(p, x, y, z, 5, 1.1, 'acid', q => { slow(q); if (!q.isHuman && !q.boss && !(q.darkAt > CC.time)) { q.darkAt = CC.time + 6; q.dizzy = 1.2; } }); }],
    '36': ['Plasma!', (p, x, y, z) => { W().addFire(x, z, 2.6, 8, id(p)); CC.fx.flashLight(x, y + 1, z, 0xd9a0ff, 12, 0.4); splash(p, x, y, z, 4.5, 1.1, 'fire', q => { burn(p)(q); shock(q); }); conduct(p, V(x, y, z), D('alka', 0) * 0.8, [], 7); }],
    '37': ['Temu Gale!', (p, x, y, z, m) => { DO.twister(p, { o: [x, y, z], d: m.d, k: m.s }); W().addFire(x, z, 1.4, 4, id(p)); }],
    '45': ['Slush!', (p, x, y, z) => { ring(x, z, 3, 6, (a, b) => CC.combos.frost(a, b, 2.4, id(p))); splash(p, x, y, z, 5.5, 1, 'ice', q => { cold(q); slow(q); }); }],
    '46': ['Superconductor!', (p, x, y, z) => { splash(p, x, y, z, 5, 0.9, 'electric', q => { shock(q); cold(q); }); conduct(p, V(x, y, z), D('alka', 0) * 1.3, [], 10); }],
    '47': ['Blizzard!', (p, x, y, z, m) => { DO.twister(p, { o: [x, y, z], d: m.d, k: m.s }); DO.chill(p, { k: m.s }); for (const t of CC.weapons.kit.twisters) if (t.k === m.s) t.t = 0; }],
    '56': ['Homemade battery!', (p, x, y, z) => { splash(p, x, y, z, 3.5, 0.9, 'electric', shock); DO.tower(p, { at: [x, 0, z] }); }],
    '57': ['Temu Jelly!', (p, x, y, z) => { DO.pad(p, { at: [x, y, z] }); }],
    '67': ['Ball lightning!', (p, x, y, z) => { for (let i = 0; i < 5; i++) CC.fx.bolt(V(x, y + 2, z), V(x + Math.cos(i * 1.26) * 4, y + 0.3, z + Math.sin(i * 1.26) * 4), { color: 0xffe9a8, width: 0.12, life: 0.3, branches: 2 }); snd('thunder', x, y, z, 0.7, 1.5); splash(p, x, y, z, 5, 1.2, 'electric', q => { shock(q); up(10)(q); }); }],
  };
  const load = p => { const k = p.vial || 0; if (p !== CC.me && !p.isRemote) p.vial = Math.floor(Math.random() * KINDS.length); return k; }; // computer players grab any vial
  DO.vial = (p, m) => {
    const k = Math.abs(m.k | 0) % KINDS.length, s = CC.bodies.spawn({ shape: 'sphere', size: 0.17, pos: V(...m.o), vel: V(...m.d).multiplyScalar(22), spin: V(9, 3, 5), mat: 'glass', life: 6, owner: p.id, tag: 'vial' });
    if (!s) return; snd('throw', m.o[0], m.o[1], m.o[2]); fly.push({ s, k });
    s.onHit = (body, h) => {
      if (body.done) return; body.done = true; snd('glass', h.x, h.y, h.z); CC.fx.dust(h.x, h.y, h.z, 8, new THREE.Color(KINDS[k][1]).getHex()); delayed.push({ t: 0, fn: () => CC.bodies.remove(body) });
      if (p.isRemote) return; // the thrower's screen says where it broke and what it met
      let best = null, bd = MIX; for (const q of puddles) { const l = Math.hypot(q.x - h.x, q.z - h.z); if (q.k !== k && l < bd) { bd = l; best = q; } }
      const l = Math.hypot(m.d[0], m.d[2]) || 1; act(p, 'chem', { at: [+h.x.toFixed(2), +CC.clamp(h.y, -20, 50).toFixed(2), +h.z.toFixed(2)], d: l > 0.05 ? [+(m.d[0] / l).toFixed(3), 0, +(m.d[2] / l).toFixed(3)] : [0, 0, 1], k, w: best ? best.k : -1, s: 1 + Math.floor(Math.random() * 1e9) });
    };
  };
  DO.nextvial = p => { p.vial = ((p.vial || 0) + 1) % KINDS.length; if (p === CC.me) { CC.ui.toast(KINDS[p.vial][0], KINDS[p.vial][1]); CC.audio.play('glass', { vol: 0.3, rate: 1.8 }); } };
  DO.chem = (p, m) => {
    const k = Math.abs(m.k | 0) % KINDS.length, w = m.w >= 0 && m.w < KINDS.length ? m.w | 0 : -1, c = { x: m.at[0], z: m.at[2] }, y = m.at[1]; CC.keepIn(c, 0.3); if (!m.d) m.d = [0, 0, 1];
    if (w >= 0 && w !== k) {
      let i = -1, bd = MIX + 1.5; puddles.forEach((q, j) => { const l = Math.hypot(q.x - c.x, q.z - c.z); if (q.k === w && l < bd) { bd = l; i = j; } }); if (i >= 0) puddles.splice(i, 1);
      const r = TWO['' + Math.min(k, w) + Math.max(k, w)]; CC.foam.react(p.id, 'mix' + k + w, r[0], KINDS[k][1]); for (const u of [k, w]) CC.fx.dust(c.x, y + 0.6, c.z, 16, new THREE.Color(KINDS[u][1]).getHex()); CC.fx.catchRing(c.x, y + 0.4, c.z, new THREE.Color(KINDS[k][1]).getHex()); r[1](p, c.x, y, c.z, m); return;
    }
    ALONE[k](p, c.x, y, c.z); const same = puddles.find(q => q.k === k && Math.hypot(q.x - c.x, q.z - c.z) < 1.5); if (same) { same.t = 0; return; }
    if (puddles.length >= MOST) puddles.shift(); puddles.push({ x: c.x, z: c.z, k, t: 0, pw: CC.mint(p.id), id: p.id, seed: c.x * 3.1 + c.z * 5.7 });
  };
  function step(dt) {
    puddles = puddles.filter(q => (q.t += dt) < LAST); fly = fly.filter(f => f.s.alive && !f.s.done);
    for (const q of puddles) if (q.k === 5) { const p = CC.players[q.id]; if (!p) continue; for (const f of CC.marks(p)) if (f.alive && f.hp > 0 && f !== p.human && Math.hypot(f.pos.x - q.x, f.pos.z - q.z) < 1.5 + f.radius * 0.5 && f.pos.y < W().surface(q.x, q.z) + 0.8) { CC.damage(f, 2.2 * dt, { pw: q.pw, owner: q.id, kind: 'acid', atk: 'alka', x: q.x, y: f.pos.y, z: q.z }); if (!f.isRemote) f.slowT = Math.max(f.slowT || 0, 0.2); } }
    for (const f of fly) if (Math.random() < 0.4) CC.fx.sparks(f.s.pos.x, f.s.pos.y, f.s.pos.z, 1, new THREE.Color(KINDS[f.k][1]).getHex());
  }
  const LIN = KINDS.map(k => new THREE.Color(k[1]).convertSRGBToLinear());
  function sync() {
    if (!CC.scene || !mesh && !puddles.length && !fly.length) return;
    if (!mesh) { mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, transparent: true, opacity: 0.85 }), MOST * 12 + 40); mesh.frustumCulled = false; mesh.setColorAt(0, LIN[0]); CC.scene.add(mesh); }
    let n = 0; const T = CC.time, put = (x, y, z, sx, sy, sz, r, c) => { if (n >= MOST * 12 + 40) return; o3.position.set(x, y, z); o3.rotation.set(0, r, 0); o3.scale.set(sx, sy, sz); o3.updateMatrix(); mesh.setMatrixAt(n, o3.matrix); mesh.setColorAt(n++, c); };
    for (const q of puddles) { const g = Math.min(1, q.t * 6) * Math.min(1, (LAST - q.t) / 3); for (let i = 0; i < 12; i++) { const a = q.seed + i * 2.4, d = 1.5 * Math.sqrt(i / 12) * g, x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d, bub = i > 8, s = (bub ? 0.16 : 0.75) * g; put(x, W().surface(x, z) + (bub ? 0.1 + ((T * 0.6 + i * 0.37) % 1) * 0.7 : 0.03), z, s, bub ? s : 0.07, s, 0, LIN[q.k]); } }
    for (const f of fly) put(f.s.pos.x, f.s.pos.y, f.s.pos.z, 0.34, 0.42, 0.34, T * 9, LIN[f.k]);
    mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  function reset() { puddles = []; fly = []; if (mesh) mesh.count = 0; for (const p of CC.players) p.vial = 0; }
  CC.chem = { step, sync, reset, load, name: p => KINDS[p.vial || 0][0], KINDS, TWO, get puddles() { return puddles; } };
})();
