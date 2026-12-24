// Sonnet's sound: every wave is made of little drops that bounce off the edge of the arena until each one has touched a rival.
// A bass drop also sends a ring out and back that levels the ground and washes loose props off the map.
(() => {
  'use strict';
  const CC = window.CC, K = CC.weapons.kit, { DO, D, snd } = K;
  const SPEED = 13, HIGH = 0.55, MAX = 1500, FAN = 9, RING = 40, v = new THREE.Vector3(), o3 = new THREE.Object3D();
  let drops = [], rings = [], junk = [], mesh = null;
  const rnd = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5; return s - Math.floor(s); }; // the same on both screens
  const seed = m => (m.o[0] * 13.7 + m.o[2] * 7.3 + m.d[0] * 31.1 + m.d[2] * 17.9) % 997;
  function emit(p, x, z, a, gap, pow, k, bass) {
    drops.push({ p, x, z, dx: Math.sin(a), dz: Math.cos(a), gap, pow, k, bass, n: 0, s: 0, pw: CC.mint(p.id) });
    let have = 0, old = null, next = null; for (const q of drops) if (q.p === p) { have++; if (!old) old = q; else if (!next) next = q; }
    if (have > MAX) { next.pow += old.pow; drops.splice(drops.indexOf(old), 1); } // too many to draw: two old ones join up, so no sound is lost
  }
  DO.chord = (p, m) => {
    const a = Math.atan2(m.d[0], m.d[2]), x = m.o[0] - m.d[0] * 1.3, z = m.o[2] - m.d[2] * 1.3, k = seed(m), g = 0.075;
    snd('clang', m.o[0], m.o[1], m.o[2], 0.5, 0.7 + (K.beat = ((K.beat || 0) + 1) % 4) * 0.22);
    for (let i = 0; i < FAN; i++) emit(p, x, z, a + (i - (FAN - 1) / 2) * g, g, D('sonnet', 0) / FAN, k, false);
    const fx = m.o[0] + m.d[0] * 3.5, fz = m.o[2] + m.d[2] * 3.5; CC.pals.launch(fx, m.o[1] + 0.5, fz, 4, 5, p.id, 4, p.id); CC.combos.shatter(fx, fz, 2.4); CC.world.douse(fx, fz, 1.4);
    CC.env.by(p.id); CC.bodies.blast(fx, m.o[1] + 0.5, fz, 3.2, 70); CC.env.by(null);
  };
  DO.drop = (p, m) => {
    const x = m.o[0] - m.d[0] * 1.6, z = m.o[2] - m.d[2] * 1.6, y = CC.world.surface(x, z), k = seed(m), g = Math.PI * 2 / RING;
    for (let i = 0; i < RING; i++) emit(p, x, z, i * g, g, D('sonnet', 1) / RING, k, true);
    rings.push({ p, x, z, r: 0, back: false, far: CC.ARENA * (CC.map === 'island' ? 1.42 : 1) + Math.hypot(x, z) });
    snd('bigboom', x, y, z, 0.9, 0.55); CC.post.shock(x, y + 0.5, z, 8); CC.fx.shake(0.4); CC.pals.launch(x, y, z, 11, 6, p.id, 2.3, p.id); CC.foam.react(p.id, 'level', 'Levelled!', '#8fa4f0');
  };
  function bounce(q) {
    const L = CC.ARENA - 0.4; q.n++; let nx = 0, nz = 0;
    if (CC.map === 'island') { if (Math.abs(q.x) > L) nx = Math.sign(q.x); if (Math.abs(q.z) > L) nz = Math.sign(q.z); if (nx * q.dx > 0) q.dx = -q.dx; if (nz * q.dz > 0) q.dz = -q.dz; }
    else { const l = Math.hypot(q.x, q.z) || 1; nx = q.x / l; nz = q.z / l; const s = q.dx * nx + q.dz * nz; if (s > 0) { q.dx -= 2 * s * nx; q.dz -= 2 * s * nz; } }
    const t = (rnd(q.k, q.n) - 0.5) * 0.7, c = Math.cos(t), s = Math.sin(t), dx = q.dx * c - q.dz * s, dz = q.dx * s + q.dz * c; // the whole wave turns a little, so it never keeps missing the same places
    if (dx * nx + dz * nz < 0) { q.dx = dx; q.dz = dz; } CC.keepIn(q, 0.4);
  }
  function touch(q) {
    for (const f of CC.marks(q.p)) {
      if (f === q.p.human || !f.alive || f.hp <= 0 || f.safe > 0 || f.down > 0 || f.out) continue; const x = f.pos.x - q.x, z = f.pos.z - q.z, r = f.radius + 0.4;
      if (x * x + z * z > r * r || f.pos.y > CC.world.surface(f.pos.x, f.pos.z) + HIGH) continue; // jump over it
      CC.damage(f, q.pow * (q.n ? 0.5 * q.pw.k : 1), { pw: q.pw, owner: q.p.id, kind: 'sound', nibble: q.n > 0, x: q.x - q.dx, y: f.pos.y, z: q.z - q.dz }); // an echo does not stop anyone from healing
      if (!q.n) K.shove(f, [q.dx, 0, q.dz], f.isHuman ? 0.4 : 1, 0.1); if (q.bass && !q.n && !f.isRemote && !f.boss && !(f.bassT > CC.time - 1)) { f.bassT = CC.time; f.vel.y = Math.max(f.vel.y, f.isHuman ? 3 : 7); f.onGround = false; f.jumped = 0.2; }
      CC.fx.sparks(q.x, f.pos.y + 0.5, q.z, 2, 0x8fa4f0); return true;
    }
    return false;
  }
  // ---- the levelling ring
  function carry(b, x, z) { if (!b || b.washed) return; b.washed = 0.01; b.held = 'wash'; b.hurt = false; b.onHit = null; const l = Math.hypot(b.pos.x - x, b.pos.z - z) || 1; junk.push({ b, dx: (b.pos.x - x) / l, dz: (b.pos.z - z) / l }); }
  function level(q, dt) {
    const W = CC.world, B = CC.bodies, r0 = Math.max(0, q.r - 3), r1 = q.r, on = (x, z, e) => { const l = Math.hypot(x - q.x, z - q.z); return l > r0 - e && l < r1 + e; };
    W.flatten(q.x, q.z, r0, r1, 1 - Math.exp(-14 * dt));
    for (const b of B.list) if (b.alive && !b.awake && on(b.pos.x, b.pos.z, 0.5)) B.wake(b);
    if (!q.back) { // the way out takes everything loose with it. Things you built stay: planted trees, towers, trampolines, floating chunks
      for (const k of B.blocks.slice()) if (k.alive && !k.prop && !k.float && on(k.x, k.z, 0)) carry(B.loosen(k), q.x, q.z);
      for (const b of B.list.slice()) { if (!b.alive || b.held != null || b.onHit && !b.hitDone || !on(b.pos.x, b.pos.z, 0)) continue; if (b.tag === 'slug' || b.tag === 'ball') { const l = Math.hypot(b.pos.x - q.x, b.pos.z - q.z) || 1; b.vel.x += (b.pos.x - q.x) / l * 40 * dt; b.vel.z += (b.pos.z - q.z) / l * 40 * dt; } else carry(b, q.x, q.z); }
      CC.env.wash(p => on(p.x, p.z, 0), b => carry(b, q.x, q.z));
    }
    for (let i = 0; i < 6; i++) { const a = Math.random() * 6.283, x = q.x + Math.cos(a) * q.r, z = q.z + Math.sin(a) * q.r; if (!CC.inside(x, z)) continue; W.douse(x, z, 1.2); CC.combos.shatter(x, z, 2.5); if (i < 2) CC.fx.dust(x, W.surface(x, z) + 0.2, z, 2, 0xd8c8a0); }
  }
  function step(dt) {
    drops = drops.filter(q => { q.x += q.dx * SPEED * dt; q.z += q.dz * SPEED * dt; q.s += SPEED * dt; if (!CC.inside(q.x, q.z, 0.4)) bounce(q); return !touch(q); });
    rings = rings.filter(q => { q.r += (q.back ? -1 : 1) * SPEED * dt; if (q.r > q.far + 3) { q.back = true; } level(q, dt); return !(q.back && q.r <= 0); });
    junk = junk.filter(j => {
      const b = j.b; if (!b.alive) return false; b.washed += dt; const y = CC.world.surface(b.pos.x, b.pos.z) + b.minH + 0.15 + Math.abs(Math.sin(b.washed * 7)) * 0.35; CC.bodies.wake(b);
      b.vel.x = j.dx * (SPEED - 1.5); b.vel.z = j.dz * (SPEED - 1.5); b.vel.y = CC.clamp((y - b.pos.y) * 8, -9, 9);
      if (CC.inside(b.pos.x, b.pos.z, 0.2) && b.washed < 6) return true; CC.fx.dust(b.pos.x, b.pos.y, b.pos.z, 8, 0xd8c8a0); CC.bodies.remove(b); return false;
    });
  }
  const lin = c => new THREE.Color(c).convertSRGBToLinear(), BLUE = lin('#8fa4f0'), GOLD = lin('#ffd27a'), DEEP = lin('#6f86e0'), PALE = lin('#fff1cf');
  function sync() {
    if (!CC.scene || !mesh && !drops.length && !rings.length) return; const W = CC.world, T = CC.time, TOP = 3400;
    if (!mesh) { mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85 }), TOP); mesh.frustumCulled = false; mesh.setColorAt(0, BLUE); CC.scene.add(mesh); }
    let n = 0; const put = (x, z, w, h, t, yaw, c) => { if (n >= TOP) return; o3.position.set(x, W.surface(x, z) + h / 2, z); o3.rotation.set(0, yaw, 0); o3.scale.set(w, h, t); o3.updateMatrix(); mesh.setMatrixAt(n, o3.matrix); mesh.setColorAt(n++, c); };
    drops.forEach((q, i) => { const w = CC.clamp(q.gap * q.s * 0.9, 0.3, 1.5), mine = CC.me && q.p.id === CC.me.id; put(q.x, q.z, w, 0.28 + 0.2 * Math.abs(Math.sin(T * 14 + i * 1.7)), 0.22, Math.atan2(q.dx, q.dz), q.bass ? (mine ? PALE : GOLD) : mine ? BLUE : DEEP); });
    for (const q of rings) { const N = Math.min(150, Math.ceil(q.r * 5)); for (let i = 0; i < N; i++) { const a = i / N * 6.283, x = q.x + Math.sin(a) * q.r, z = q.z + Math.cos(a) * q.r; if (CC.inside(x, z)) put(x, z, q.r * 6.283 / N * 0.8, 0.35 + 0.25 * Math.abs(Math.sin(i * 2.4 + T * 18)), 0.45, a, i % 3 ? BLUE : GOLD); } }
    mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
  }
  CC.sound = { step, sync, reset: () => { drops = []; rings = []; junk = []; if (mesh) mesh.count = 0; }, state: { get drops() { return drops; }, get rings() { return rings; }, get junk() { return junk; } } };
})();
