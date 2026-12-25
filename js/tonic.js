// Tempo's potions (anyone can drink them, and they stack) and Bloom's tree rides.
window.CC = window.CC || {};
(() => {
  'use strict';
  const CC = window.CC, { DO, D, act, delayed, snd } = CC.weapons.kit, LAST = 12, KEEP = 900, MOST = 120, DEEPEST = 60;
  let flasks = [], mesh = null; const o3 = new THREE.Object3D(), v = new THREE.Vector3(), w = new THREE.Vector3();
  // Overclock is 4x speed for half damage. Each potion is 2x speed for half damage, on top of everything else. The only ceiling is one shot every frame (60 a second); damage follows the speed really reached, so another potion never makes you weaker
  const sips = p => p.tonics ? p.tonics.length : 0;
  CC.haste = p => { const h = (p.boost > 0 ? 4 : 1) * Math.pow(2, sips(p)), c = CC.crabById[CC.crabOf(p)], cd = c && c.primary.cooldown; return cd ? Math.max(1, Math.min(h, Math.round(cd * 60))) : h; };
  CC.speedText = p => { const h = CC.haste(p); return (h < 10000 ? String(h) : h >= 1e15 ? h.toExponential(0).replace('+', '') : new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 0 }).format(h)) + 'x'; }; // 563T, not 562949953421312
  CC.punch = p => (p.boost > 0 ? 2 : 1) / CC.haste(p);
  // An attack keeps the strength it was fired with, however late it lands. CC.power is the stamp of the attack being worked on right now
  CC.power = null;
  CC.mint = id => { if (id && typeof id === 'object') id = id.id; if (CC.power && CC.power.id === id) return CC.power; const p = CC.players && id != null && CC.players[id]; return p ? { id, k: CC.punch(p), b: p.jinxT > CC.time ? 'jinx' : CC.crabOf(p) } : null; }; // k: how strong, b: which crab made it
  CC.might = id => { const pw = CC.mint(id); return pw ? Math.min(1, pw.k) : 1; }; // for healing, shoving and energy stealing, which speed must not multiply either
  CC.withPower = (pw, fn) => { const was = CC.power; CC.power = pw || null; try { return fn(); } finally { CC.power = was; } };
  CC.thrift = p => Math.pow(2, sips(p)); // a potion also makes each attack cheaper and energy come back faster
  DO.tick = (p, m) => {
    const s = CC.bodies.spawn({ shape: 'sphere', size: 0.2, pos: v.fromArray(m.o), vel: w.fromArray(m.d).multiplyScalar(19), mat: 'stone', life: 4, owner: p.id, tag: 'tick' }); if (!s) return; s.hidden = true; flasks.push({ s, t: 0 }); snd('throw', m.o[0], m.o[1], m.o[2], 0.6, 1.5);
    s.onHit = (body, h) => {
      if (body.done) return; body.done = true; const q = h.other; if (q && q.input) CC.damage(q, D('tempo', 0), { owner: p.id, kind: 'impact', atk: 'tempo', x: m.o[0], y: h.y, z: m.o[2] });
      delayed.push({ t: 0, fn: () => CC.bodies.remove(body) }); if (!p.isRemote) { const e = { x: h.x, z: h.z }; CC.keepIn(e, 1); act(p, 'flask', { at: [+e.x.toFixed(2), 0, +e.z.toFixed(2)], k: 1 + Math.floor(Math.random() * 1e9) }); }
    };
  };
  DO.flask = (p, m) => { const own = flasks.filter(f => f.k); if (own.length >= MOST) flasks.splice(flasks.indexOf(own[0]), 1); flasks.push({ k: m.k, x: m.at[0], z: m.at[2], t: 0 }); snd('glass', m.at[0], CC.world.surface(m.at[0], m.at[2]), m.at[2], 0.4, 1.8); };
  DO.sip = (p, m) => { // whoever walks over it drinks it, and their own screen decides
    flasks = flasks.filter(f => f.k !== m.k); p.tonics = p.tonics || []; if (p.tonics.length >= DEEPEST) p.tonics.shift(); p.tonics.push(LAST); const o = p.pos; CC.fx.catchRing(o.x, o.y + 0.5, o.z, 0xff8fb8); snd('catch', o.x, o.y, o.z, 0.8, 1.7);
    if (p === CC.me) CC.ui.toast(CC.speedText(p) + ' attack speed, softer hits', '#ff8fb8'); else if (CC.state === 'play' && p.isRemote) CC.ui.toast((CC.coop ? 'Your friend' : 'Your rival') + ' drank a potion', '#ff8fb8');
  };
  // ---- Bloom and its trees: stand on the crown, climb by holding jump, leap off the top
  const crown = t => t.y + (CC.map === 'grove' ? 7 : 6.2) * t.grow;
  function ride(p, dt) {
    if (p.isRemote || p.boss || p.isHuman || !p.alive || p.hp <= 0 || CC.crabOf(p) !== 'bloom') { p.perch = null; return; }
    let t = null, bd = 2.1; for (const q of CC.env.props) if (q.up && q.kind === 'tree') { const l = Math.hypot(q.x - p.pos.x, q.z - p.pos.z); if (l < bd) { bd = l; t = q; } }
    const jump = p.input && p.input.jump && !p.clung, held = p.input && p.input.jump, was = p.perch; p.perch = null;
    if (was && jump && p.vel.y > 3) { const l = Math.hypot(p.vel.x, p.vel.z), dx = l > 1 ? p.vel.x / l : -Math.sin(p.yaw), dz = l > 1 ? p.vel.z / l : -Math.cos(p.yaw); p.vel.set(dx * 15, 10, dz * 15); p.soft = CC.time + 5; p.leapT = CC.time + 0.6; CC.fx.dust(p.pos.x, p.pos.y, p.pos.z, 14, 0xf58fb0); snd('throw', p.pos.x, p.pos.y, p.pos.z, 1, 0.8); return; }
    if (!t || p.leapT > CC.time) return; const y = crown(t), up = t.root && t.grow < 1 && t.t2 > CC.time; // t2: it was planted under someone a moment ago
    if (up || p.pos.y > y - 0.9 && p.pos.y < y + 0.12 && p.vel.y <= 0.5) { p.pos.y = y; p.vel.y = 0; p.onGround = true; p.jumped = 0; p.perch = t; p.soft = CC.time + 2; if (up) { p.pos.x += (t.x - p.pos.x) * Math.min(1, dt * 12); p.pos.z += (t.z - p.pos.z) * Math.min(1, dt * 12); } }
    else if (held && p.pos.y < y - 0.5) { p.clung = true; p.vel.y = Math.min(10, Math.sqrt(2 * CC.G * Math.max(0.1, y + 0.5 - p.pos.y))); p.onGround = false; p.jumped = 0.1; p.soft = CC.time + 3; if (p.pos.y > y - 1.6) { p.vel.x += (t.x - p.pos.x) * 14 * dt; p.vel.z += (t.z - p.pos.z) * 14 * dt; } if (Math.random() < 0.4) CC.fx.dust(p.pos.x, p.pos.y, p.pos.z, 1, 0x7fbf5a); }
  }
  const bramble = DO.bramble; DO.bramble = (p, m) => { bramble(p, m); const L = CC.env.props, t = L[L.length - 1]; if (t && t.root && t.grow < 0.1 && Math.hypot(t.x - p.pos.x, t.z - p.pos.z) < 2.1 && Math.abs(p.pos.y - t.y) < 2.5) t.t2 = CC.time + 1; };
  function step(dt) {
    for (const p of CC.players) { if (p.tonics && p.tonics.length) { p.tonics = p.tonics.map(t => t - dt).filter(t => t > 0); if (p.alive && p.hp > 0 && Math.random() < 0.3) CC.fx.sparks(p.pos.x + Math.random() - 0.5, p.pos.y + Math.random(), p.pos.z + Math.random() - 0.5, 1, 0xff8fb8); } ride(p, dt); }
    flasks = flasks.filter(f => {
      f.t += dt; if (f.s) return f.s.alive; if (f.t > KEEP) return false; if (f.t < 0.5) return true; const y = CC.world.surface(f.x, f.z);
      for (const q of CC.players) if (!q.isRemote && !q.boss && q.alive && q.hp > 0 && !(q.down > 0) && !q.out && Math.hypot(q.pos.x - f.x, q.pos.z - f.z) < q.radius + 0.7 && Math.abs(q.pos.y - y) < 1.6) { delayed.push({ t: 0, fn: () => act(q, 'sip', { o: [+f.x.toFixed(2), 0, +f.z.toFixed(2)], d: [0, 0, 1], k: f.k }) }); return false; }
      return true;
    });
  }
  const lin = c => new THREE.Color(c).convertSRGBToLinear(), PINK = lin('#ff7fae'), HOT = lin('#ffd1e2'), CORK = lin('#a8714a'), GOLD = lin('#ffe08a');
  function sync() {
    if (!CC.scene || !mesh && !flasks.length) return; if (!mesh) { mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), 1000); mesh.frustumCulled = false; mesh.setColorAt(0, PINK); CC.scene.add(mesh); }
    let n = 0; const T = CC.time, put = (x, y, z, a, b, r, c) => { if (n >= 1000) return; o3.position.set(x, y, z); o3.rotation.set(0, r, 0); o3.scale.set(a, b, a); o3.updateMatrix(); mesh.setMatrixAt(n, o3.matrix); mesh.setColorAt(n++, c); };
    for (const f of flasks) { const x = f.s ? f.s.pos.x : f.x, z = f.s ? f.s.pos.z : f.z, y = f.s ? f.s.pos.y - 0.2 : CC.world.surface(x, z) + 0.25 + Math.sin(T * 3 + x) * 0.08, r = T * (f.s ? 9 : 1.4) + x; put(x, y + 0.2, z, 0.5, 0.4, r, PINK); put(x, y + 0.24, z, 0.34, 0.42, r + 0.785, HOT); put(x, y + 0.5, z, 0.2, 0.22, r, HOT); put(x, y + 0.65, z, 0.24, 0.12, r, CORK); if (!f.s) for (let i = 0; i < 4; i++) { const a = i * 1.571 + T * 1.2; put(x + Math.cos(a) * 0.75, CC.world.surface(x, z) + 0.08, z + Math.sin(a) * 0.75, 0.16, 0.08, a, GOLD); } }
    mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
  }
  CC.tonic = { step, sync, reset: () => { flasks = []; for (const p of CC.players) { p.tonics = []; p.perch = null; p.leapT = 0; } if (mesh) mesh.count = 0; }, drop: k => { flasks = flasks.filter(f => f.k !== k); }, list: () => flasks };
})();
