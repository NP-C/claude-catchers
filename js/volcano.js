// Volcano: fire from Ember into a really deep hole wakes what is under it. The ground swells into a cone that never goes away,
// keeps lava in its crater and on its slopes, and spits a few bombs every so often. Fire into it again and it erupts again.
(() => {
  'use strict';
  const CC = window.CC, R = 7.2, H = 5, DEEP = 5.5, MAX = 30, AGAIN = 10, a = new THREE.Vector3(), b = new THREE.Vector3(), o3 = new THREE.Object3D();
  let list = [], bombs = [], mesh = null;
  const rand = s => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const near = (x, z, r) => list.find(v => Math.hypot(v.x - x, v.z - z) < r);
  // Fire landed at x, z. Only the shooter's own screen asks, and then tells the other one
  function light(p, x, z) {
    if (p.isRemote || p.boss) return;
    const old = near(x, z, 3.2); if (old) { if (old.t > AGAIN) CC.weapons.act(p, 'erupt', { o: [old.x, 0, old.z], d: [0, 0, 1] }); return; }
    const low = CC.world.deepest(x, z, 2); if (low.depth < DEEP || list.length >= MAX || near(low.x, low.z, R * 1.3) || !CC.inside(low.x, low.z, 2)) return;
    CC.weapons.act(p, 'erupt', { o: [+low.x.toFixed(2), 0, +low.z.toFixed(2)], d: [0, 0, 1] });
  }
  function erupt(p, x, z) {
    let v = near(x, z, 1); if (v && v.t < 1) return;
    if (!v) { if (list.length >= MAX) return; v = { x, z, grown: false, streams: [] }; list.push(v); const r = rand(Math.round(x * 91 + z * 57)); for (let i = 0; i < 4; i++) v.streams.push(i * 1.57 + r() * 1.1); }
    v.p = p; v.t = 0; v.rng = rand(Math.round(x * 131 + z * 17) + (v.count = (v.count || 0) + 1)); v.left = 16; v.next = 1.1; v.blown = false; v.tick = 0;
    CC.foam.react(p.id, 'volcano', 'Volcano!', '#ff5a2c'); CC.audio.play('rock', { x, y: CC.world.height(x, z), z, vol: 1, rate: 0.4 });
  }
  function bomb(v) { const w = v.rng() * 6.283, d = 4.5 + v.rng() * 10.5, x = v.x + Math.cos(w) * d, z = v.z + Math.sin(w) * d; if (CC.inside(x, z, 0.4)) bombs.push({ p: v.p, x0: v.x, y0: CC.world.height(v.x, v.z) + 1, z0: v.z, x, z, t: 0, T: 1.5 + v.rng() * 0.5 }); }
  function blow(v) {
    const W = CC.world, y = W.height(v.x, v.z), B = CC.bodies; v.blown = true;
    CC.audio.play('bigboom', { x: v.x, y, z: v.z, vol: 1, rate: 0.6 }); CC.fx.shake(0.8); CC.fx.flashLight(v.x, y + 4, v.z, 0xff7a2a, 12, 0.6); CC.post.shock(v.x, y + 2, v.z, 12); CC.fx.explosion(v.x, y + 1.5, v.z, 5, 'nitro');
    for (const k of B.blocks.slice()) if (!k.prop && !k.float && Math.hypot(k.x - v.x, k.z - v.z) < R - 1.5) B.loosen(k);
    CC.env.by(v.p.id); B.blast(v.x, y, v.z, 7, 220); CC.env.by(null); CC.pals.fry(v.x, v.z, 3.5, v.p.id);
    for (const q of CC.targets()) { if (!q.alive || q.hp <= 0) continue; const l = Math.hypot(q.pos.x - v.x, q.pos.z - v.z); if (l > 4 || q.pos.y > y + 9) continue;
      CC.damage(q, 18, { owner: v.p.id, kind: 'fire', x: v.x, y, z: v.z }); if (!q.isRemote && !q.boss) { q.vel.set((q.pos.x - v.x) / (l || 1) * 8, 11, (q.pos.z - v.z) / (l || 1) * 8); q.onGround = false; q.jumped = 0.3; } }
  }
  function step(dt) {
    const W = CC.world;
    for (const v of list) {
      v.t += dt; const y = W.height(v.x, v.z);
      if (v.t < 1) { if (Math.random() < 0.5) CC.fx.smoke(a.set(v.x, y + 0.5, v.z), b.set(Math.random() - 0.5, 4, Math.random() - 0.5), 1.2, true); CC.fx.shake(0.06); continue; }
      if (!v.blown) blow(v);
      if (!v.grown) { W.cone(v.x, v.z, R, H, Math.min(1, (v.t - 1) / 1.8)); CC.bodies.wakeNear(v.x, y, v.z, R); if (v.t > 3.6) v.grown = true; }
      if ((v.next -= dt) <= 0 || v.left > 0 && v.t > 1.1 && v.next > 0.3) { bomb(v); v.left--; v.next = v.left > 0 ? 0.26 : v.left % 2 ? 0.4 : 9 + v.rng() * 5; }
      if ((v.tick -= dt) <= 0) { // keeps the lava hot
        v.tick = 0.7; W.melt(v.x, v.z, 2, 0); W.addFire(v.x, v.z, 1.4, 0.6, v.p.id);
        if (v.t > 2) for (const w of v.streams) for (let d = 2; d < R + 1; d += 0.6) { const u = w + Math.sin(d * 1.3 + w * 5) * 0.14; if (d < (v.t - 2) * 2.5) W.melt(v.x + Math.cos(u) * d, v.z + Math.sin(u) * d, 0.75, 0); }
        const w = v.streams[Math.floor(Math.random() * 4)]; W.addFire(v.x + Math.cos(w) * (R - 0.5), v.z + Math.sin(w) * (R - 0.5), 0.5, 0.8, v.p.id);
      }
      for (const q of CC.targets()) if (q.alive && q.hp > 0 && Math.hypot(q.pos.x - v.x, q.pos.z - v.z) < 1.8 && q.pos.y < y + 1) CC.damage(q, 9 * dt, { owner: v.p.id, kind: 'fire', x: v.x, y, z: v.z }); // do not fall in
      const busy = v.left > 0; if (Math.random() < (busy ? 0.9 : 0.12)) CC.fx.smoke(a.set(v.x + Math.random() - 0.5, y + 1, v.z + Math.random() - 0.5), b.set(Math.random() * 1.5, busy ? 8 : 3, Math.random() - 0.5), busy ? 2 : 1.4, true);
      if (Math.random() < (busy ? 0.9 : 0.06)) CC.fx.flame(a.set(v.x, y + 0.5, v.z), b.set((Math.random() - 0.5) * 5, busy ? 13 : 4, (Math.random() - 0.5) * 5), busy ? 1.3 : 0.6);
    }
    bombs = bombs.filter(m => {
      m.t += dt; place(m); if (Math.random() < 0.6) CC.fx.flame(a, b.set(0, 1, 0), 0.5);
      if (m.t < m.T) return true;
      const y = W.surface(m.x, m.z); CC.explode({ x: m.x, y: y + 0.2, z: m.z, radius: 2.5, dmg: 9, impulse: 5, kind: 'fire', owner: m.p.id }); W.melt(m.x, m.z, 1.1, 0.15); return false;
    });
  }
  function place(m) { const k = Math.min(1, m.t / m.T), y1 = CC.world.surface(m.x, m.z); return a.set(CC.lerp(m.x0, m.x, k), CC.lerp(m.y0, y1, k) + 30 * m.T * m.T / 4 * k * (1 - k), CC.lerp(m.z0, m.z, k)); }
  const lin = c => new THREE.Color(c).convertSRGBToLinear();
  function sync() {
    if (!mesh) { mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), 1200); mesh.frustumCulled = false; mesh.setColorAt(0, lin('#fff')); CC.scene.add(mesh); }
    let n = 0; const T = CC.time, put = (x, y, z, s, c, r) => { if (n >= 1200) return; o3.position.set(x, y, z); o3.rotation.set(r, r * 1.3, 0); o3.scale.setScalar(s); o3.updateMatrix(); mesh.setMatrixAt(n, o3.matrix); mesh.setColorAt(n++, lin(c)); };
    for (const v of list) if (v.t > 1.6 || v.grown) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { // a bubbling pool of cubes
      if (Math.abs(i) + Math.abs(j) > 3) continue; const u = Math.sin(T * 1.8 + i * 2.1 + j * 3.7); put(v.x + i * 0.62, CC.world.height(v.x, v.z) + 0.25 + u * 0.14, v.z + j * 0.62, 0.62, u > 0.55 ? '#ffd75a' : u > -0.2 ? '#ff8a2a' : '#f0501c', 0); }
    for (const m of bombs) { const p = place(m); put(p.x, p.y, p.z, 0.75, '#ff8a2a', m.t * 7); put(p.x, p.y, p.z, 0.6, '#5a2418', m.t * 5 + 1); }
    mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  CC.weapons.kit.DO.erupt = (p, m) => erupt(p, m.o[0], m.o[2]);
  CC.volcano = { light, step, sync, reset: () => { list = []; bombs = []; }, list: () => list };
})();
