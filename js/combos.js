// Two-crab combos that change the arena: ice spikes and frozen ravines (Rime, with Fault and Gale), and zero gravity (Orbit with Tempo).
window.CC = window.CC || {};
(() => {
  const CC = window.CC, o3 = new THREE.Object3D(), cracks = [], patches = [], spikes = [], later = [];
  const MAXP = 1200, MAXS = 1200, NORMAL = 14, FLOAT = 6;
  let discs = null, cones = null, look = 0, zero = 0;
  const react = (o, k, t, c) => CC.foam.react(o, k, t, c);
  const rnd = (x, z, n) => { const v = Math.sin(x * 127.1 + z * 311.7 + n * 74.7) * 43758.5; return v - Math.floor(v); }; // the same on both screens

  // ---------------------------------------------------------------- ice
  function patch(x, z, r, ravine) { if (!CC.inside(x, z, 0.2)) return; if (!ravine && patches.some(p => Math.hypot(p.x - x, p.z - z) < 0.3)) return;
    if (patches.length >= MAXP) { const i = Math.max(0, patches.findIndex(p => !p.ravine)), o = patches.splice(i, 1)[0]; if (o.ravine) for (const k of cracks) if (k.x === o.x && k.z === o.z) k.ice = false; }
    patches.push({ x, z, r, ravine, heat: 0, t: 0 }); }
  function spike(x, z, h, lx, lz) {
    if (!CC.inside(x, z, 0.3) || CC.world.waterDepth(x, z) > 0.1 && CC.map === 'hell') return;
    if (spikes.length >= MAXS) spikes.shift();
    spikes.push({ x, z, h, lx, lz, t: 0, a: rnd(x, z, 1) * 6.28 });
    CC.fx.dust(x, CC.world.height(x, z) + 0.3, z, 4, 0xe9fbff);
  }
  function hurt(x, z, owner, hit) { // whoever stands where a spike comes up
    for (const q of CC.targets()) {
      if (!q.alive || q.hp <= 0 || q.id === owner || hit.has(q) || Math.hypot(q.pos.x - x, q.pos.z - z) > 1 + q.radius || q.pos.y > CC.world.height(x, z) + 2) continue;
      hit.add(q); CC.damage(q, 9, { owner, kind: 'ice', x, y: q.pos.y, z }); if (!q.isRemote && !q.boss) { q.vel.y = 6; q.onGround = false; q.jumped = 0.2; }
    }
  }
  function freezeCrack(k, owner, hit) {
    if (k.ice) return; k.ice = true;
    patch(k.x, k.z, Math.max(1.15, k.w * 0.75), true);
    const nx = -k.dz, nz = k.dx, off = k.w * 0.5 + 0.95;
    for (const s of [-1, 1]) { // a ridge on each bank makes the crack a valley
      const x = k.x + nx * off * s, z = k.z + nz * off * s; if (!CC.inside(x, z, 0.4)) continue;
      if (!k.raised) CC.world.raise(x, z, 0.8, 0.4);
      if ((k.n + (s > 0 ? 1 : 0)) % 2) { spike(x, z, 1.3 + rnd(x, z, 2) * 1.1, nx * s * 0.28, nz * s * 0.28); hurt(x, z, owner, hit); }
    }
    k.raised = true;
  }
  // A frost bomb on land: spikes in a ring, an icy floor, and any ravine it touches freezes from end to end
  function frost(x, z, R, owner) {
    const W = CC.world, hit = new Set(); if (W.waterDepth(x, z) > 0.08) return;
    for (let i = 0; i < 7; i++) { const a = i * 1.047, d = i ? 1.35 : 0; patch(x + Math.cos(a) * d, z + Math.sin(a) * d, 0.95, false); }
    let wave = cracks.filter(k => !k.ice && Math.hypot(k.x - x, k.z - z) < R), n = 0; const seen = new Set(wave);
    if (wave.length) react(owner, 'valley', 'Ice valley! Slide through it', '#7fcdf0');
    while (wave.length && n < 60) {
      const now = wave, t = 0.12 + n * 0.05; n++; later.push({ t, fn: () => now.forEach(k => freezeCrack(k, owner, hit)) });
      wave = cracks.filter(k => !k.ice && !seen.has(k) && now.some(j => Math.hypot(j.x - k.x, j.z - k.z) < 1.5)); wave.forEach(k => seen.add(k));
    }
  }
  // The same bomb throws up two ridges along its path with an icy valley between them: a fissure turned upside down. Again on the same spot and they grow taller.
  function peaks(x, z, dx, dz, owner) {
    const W = CC.world, B = CC.bodies, l = Math.hypot(dx, dz) || 1, hit = new Set(), LEN = 5; dx /= l; dz /= l; CC.fx.shake(0.3); CC.audio.play('crack', { x, y: W.height(x, z), z, vol: 1, rate: 1.3 });
    for (let i = -LEN; i <= LEN; i++) {
      const cx = x + dx * i, cz = z + dz * i, taper = 1 - Math.pow(Math.abs(i) / (LEN + 1), 2);
      later.push({ t: (i + LEN) * 0.03, fn: () => {
        if (!CC.inside(cx, cz, 0.5) || CC.map === 'hell' && W.waterDepth(cx, cz) > 0.1) return;
        if (Math.abs(i) < LEN) { W.raise(cx, cz, 1.2, -0.3); if (!patches.some(p => p.ravine && Math.hypot(p.x - cx, p.z - cz) < 0.6)) patch(cx, cz, 1, true); }
        for (const s of [-1, 1]) {
          const px = cx - dz * s * 2.3, pz = cz + dx * s * 2.3, r = rnd(px, pz, 5); if (!CC.inside(px, pz, 0.6)) continue;
          for (const b of B.blocks.slice()) if (!b.prop && !b.float && Math.hypot(b.x - px, b.z - pz) < 1.6 + b.half) B.loosen(b);
          W.frostUp(px, pz, 2.1, (1 + r * 0.7) * taper); B.wakeNear(px, W.height(px, pz), pz, 2.4); hurt(px, pz, owner, hit);
          CC.fx.dust(px, W.height(px, pz) + 0.4, pz, 5, 0xe9fbff); if ((i + (s > 0 ? 1 : 0)) % 3 === 0) spike(px, pz, 0.9 + r, -dz * s * 0.25, dx * s * 0.25);
        }
      } });
    }
  }
  CC.bus.on('fissure', e => {
    const k = { x: e.x, z: e.z, dx: e.dx, dz: e.dz, w: e.width, n: cracks.length }; if (cracks.length >= 1000) cracks.shift(); cracks.push(k);
    if (patches.some(p => Math.hypot(p.x - e.x, p.z - e.z) < p.r + 1)) later.push({ t: 0.45, fn: () => { react(e.owner, 'valley', 'Ice valley! Slide through it', '#7fcdf0'); freezeCrack(k, e.owner, new Set()); } }); // opened through ice: it freezes as it goes
  });
  // 0 no ice, 1 icy ground, 2 a frozen ravine
  function iceAt(x, z) { let v = 0; for (const p of patches) { const a = p.x - x, b = p.z - z; if (a * a + b * b < p.r * p.r) { if (p.ravine) return 2; v = 1; } } return v; }
  function shatter(x, z, r) { for (let i = spikes.length - 1; i >= 0; i--) { const s = spikes[i]; if (Math.hypot(s.x - x, s.z - z) > r) continue; spikes.splice(i, 1);
    if (i % 2) CC.bodies.spawn({ shape: 'box', size: [0.3, 0.6, 0.3], pos: { x: s.x, y: CC.world.height(s.x, s.z) + 0.7, z: s.z }, mat: 'ice', life: 12, tag: 'debris' }); CC.fx.dust(s.x, CC.world.height(s.x, s.z) + 0.6, s.z, 4, 0xe9fbff); } }

  // ---------------------------------------------------------------- zero gravity
  function zeroG(p) {
    if (zero <= 0) {
      CC.G = 0.35;
      for (const b of CC.bodies.list) if (b.alive && b.mass < 900) { CC.bodies.wake(b); b.vel.y += 1.4 + rnd(b.pos.x, b.pos.z, 5) * 1.6; }
      for (const q of CC.targets()) if (q.alive && !q.isRemote && !q.boss) { q.vel.y = Math.max(q.vel.y, 3); q.onGround = false; q.jumped = 0.4; }
      CC.ui.toast('Zero gravity!', '#6d4cc2'); CC.audio.play('wave', { x: p.pos.x, y: p.pos.y, z: p.pos.z, vol: 1, rate: 0.4 });
    }
    zero = FLOAT;
  }
  function float(dt) {
    if (zero <= 0) return;
    CC.softFall = CC.time + 3; // nobody is hurt by the drop at the end
    for (const q of CC.targets()) if (q.alive && !q.isRemote && !q.boss) {
      const y = q.pos.y - CC.world.height(q.pos.x, q.pos.z);
      if (y > 4.5) q.vel.y -= 7 * dt; if (q.input && q.input.jump && y < 6) q.vel.y += 7 * dt; // hold jump to rise
      q.vel.y *= Math.exp(-0.7 * dt);
    }
    for (const b of CC.bodies.list) if (b.pos.y - CC.world.height(b.pos.x, b.pos.z) > 6 && b.vel.y > 0) b.vel.y *= Math.exp(-4 * dt);
    if ((zero -= dt) <= 0) { CC.G = NORMAL; for (const b of CC.bodies.list) CC.bodies.wake(b); CC.fx.shake(0.2); }
  }

  function step(dt) {
    float(dt);
    for (let i = later.length - 1; i >= 0; i--) if ((later[i].t -= dt) <= 0) later.splice(i, 1)[0].fn();
    for (const s of spikes) s.t += dt; for (const p of patches) p.t += dt;
    if (spikes.length) for (const q of CC.targets()) { // spikes are solid
      if (!q.alive || q.isRemote || q.boss) continue;
      for (const s of spikes) { const x = q.pos.x - s.x, z = q.pos.z - s.z, l = Math.hypot(x, z) || 1, m = 0.28 + q.radius * 0.6; if (l < m && q.pos.y < CC.world.height(s.x, s.z) + s.h * 0.7) { q.pos.x += x / l * (m - l); q.pos.z += z / l * (m - l); } }
    }
    if ((look += dt) < 0.25) return; look = 0;
    for (let i = patches.length - 1; i >= 0; i--) { // fire melts it back to water
      const p = patches[i]; if (CC.world.fireAt(p.x, p.z) < 0.2) { p.heat = Math.max(0, p.heat - 0.05); continue; }
      if ((p.heat += 0.25) < 1.2) continue;
      patches.splice(i, 1); CC.world.addWater(p.x, p.z, p.r, 0.25); if (Math.random() < 0.3) CC.fx.steam(p.x, CC.world.height(p.x, p.z) + 0.3, p.z, 0.5);
      for (let j = spikes.length - 1; j >= 0; j--) if (Math.hypot(spikes[j].x - p.x, spikes[j].z - p.z) < p.r + 1.4) spikes.splice(j, 1);
      for (const k of cracks) if (k.ice && Math.hypot(k.x - p.x, k.z - p.z) < 0.1) k.ice = false;
    }
  }
  function reset() { cracks.length = patches.length = spikes.length = later.length = 0; zero = 0; CC.G = NORMAL; CC.softFall = 0; }

  function sync() {
    if (!cones) {
      if (!CC.scene) return; const lin = h => new THREE.Color(h).convertSRGBToLinear();
      const g = new THREE.ConeGeometry(0.34, 1, 6); g.translate(0, 0.5, 0);
      cones = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: lin(0xa9e4fb), emissive: lin(0x1f4a63), roughness: 0.15, metalness: 0.1, flatShading: true }), MAXS);
      discs = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1.05, 0.12, 18), new THREE.MeshStandardMaterial({ color: lin(0xc9f0ff), emissive: lin(0x17384c), roughness: 0.08, metalness: 0.15 }), MAXP);
      for (const m of [cones, discs]) { m.frustumCulled = false; m.receiveShadow = true; CC.scene.add(m); } cones.castShadow = true;
    }
    let n = 0;
    for (const s of spikes) { const k = Math.min(1, s.t * 6); o3.position.set(s.x, CC.world.height(s.x, s.z) - 0.1, s.z); o3.rotation.set(s.lz, s.a, -s.lx, 'XZY'); o3.scale.set(k, s.h * k, k); o3.updateMatrix(); cones.setMatrixAt(n++, o3.matrix); }
    cones.count = n; cones.visible = n > 0; cones.instanceMatrix.needsUpdate = true;
    n = 0; const v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const p of patches) { const k = Math.min(1, p.t * 4) * p.r; o3.position.set(p.x, CC.world.height(p.x, p.z) + 0.02, p.z); if (p.ravine) o3.quaternion.identity(); else { CC.world.normal(p.x, p.z, v); o3.quaternion.setFromUnitVectors(up, v); } o3.scale.set(k, 1, k); o3.updateMatrix(); discs.setMatrixAt(n++, o3.matrix); }
    discs.count = n; discs.visible = n > 0; discs.instanceMatrix.needsUpdate = true;
  }
  const skin = (x, z, r, h, lx, lz) => { patch(x, z, r, false); if (h) spike(x, z, h, lx, lz); }; // icy ground, with a spike if h is set
  CC.combos = { skin, frost, peaks, iceAt, shatter, zeroG, step, reset, sync, patches, spikes, cracks, get floating() { return zero; } };
})();
