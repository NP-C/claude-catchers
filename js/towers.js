// Lightning towers: a sky strike leaves one behind for the rest of the match. Every arc that reaches one jumps on to the others and to rivals near them.
window.CC = window.CC || {};
(() => {
  const CC = window.CC, { DO, snd } = CC.weapons.kit, MOST = 150, v = new THREE.Vector3(), o3 = new THREE.Object3D();
  let list = [], solid = null, glow = null;
  const tall = t => 4 + t.lv * 0.9, reach = t => 10 + t.lv * 1.5, foot = t => CC.world.height(t.x, t.z);
  const near = (x, z, r) => { let b = null, d = r; for (const t of list) { const l = Math.hypot(t.x - x, t.z - z); if (l < d) { d = l; b = t; } } return b; };
  DO.tower = (p, m) => { // m.at comes from the thrower's screen, so it stands in the same place on both
    const c = { x: m.at[0], z: m.at[2] }; CC.keepIn(c, 0.8); let t = near(c.x, c.z, 2.5) || list.length >= MOST && near(c.x, c.z, 99);
    if (t) { { t.lv++; t.grow = 0; } } else { list.push(t = { x: c.x, z: c.z, lv: 1, grow: 0, hot: 1, ph: list.length * 2.4, pos: new THREE.Vector3() }); CC.foam.react(p.id, 'tower', 'Lightning tower!', '#b9b0ff'); }
    t.hot = 1; const y = foot(t); CC.fx.dust(t.x, y + 0.3, t.z, 18, 0xb9b0ff); snd('clang', t.x, y, t.z, 1, 0.5); snd('rock', t.x, y, t.z, 0.8, 0.7);
  };
  // What conduct() in weapons.js runs through. `far` is how far a tower can throw the current
  const nodes = () => list.map(t => ({ alive: true, conductive: true, half: 3, far: reach(t), tower: t, pos: new THREE.Vector3(t.x, foot(t) + tall(t), t.z) }));
  // The first tower an aimed arc touches, so you can shoot one on purpose
  function aim(o, d, max) {
    let best = null, bd = max; const flat = Math.hypot(d.x, d.z); if (flat < 0.05) return null;
    for (const t of list) { const x = t.x - o.x, z = t.z - o.z, s = (x * d.x + z * d.z) / (flat * flat); if (s < 0 || s > bd || Math.hypot(x - d.x * s, z - d.z * s) > 0.9) continue; const y = o.y + d.y * s, f = foot(t); if (y < f - 0.3 || y > f + tall(t) + 0.8) continue; bd = s; best = t; }
    return best && { t: best, dist: bd, at: new THREE.Vector3(best.x, foot(best) + tall(best), best.z) };
  }
  function step(dt) {
    for (const t of list) {
      t.grow = Math.min(1, t.grow + dt * 1.8); t.hot = Math.max(0, t.hot - dt * 1.4); const y = foot(t);
      for (const q of CC.targets()) { if (q.isRemote || q.boss || !q.alive || q.pos.y > y + tall(t)) continue; const x = q.pos.x - t.x, z = q.pos.z - t.z, l = Math.hypot(x, z) || 0.01, r = 0.55 + q.radius; if (l >= r) continue; q.pos.x += x / l * (r - l); q.pos.z += z / l * (r - l); const s = (q.vel.x * x + q.vel.z * z) / l; if (s < 0) { q.vel.x -= x / l * s; q.vel.z -= z / l * s; } } // solid
      if (Math.random() < dt * 1.5) CC.fx.sparks(t.x, y + tall(t), t.z, 2, 0xcfc4ff);
    }
  }
  const lin = c => new THREE.Color(c).convertSRGBToLinear(), IRON = lin('#4b4660'), DARK = lin('#2f2b42'), GOLD = lin('#eab84a'), PALE = lin('#b9b0ff'), WHITE = lin('#ffffff'), mix = new THREE.Color();
  const make = (m, n) => { const q = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), m, n); q.frustumCulled = false; q.setColorAt(0, GOLD); CC.scene.add(q); return q; };
  function sync() {
    if (!CC.scene || !list.length && !solid) return;
    if (!solid) { solid = make(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.25 }), MOST * 40); solid.castShadow = true; glow = make(new THREE.MeshBasicMaterial({ color: 0xffffff }), MOST * 6); }
    let n = 0, g = 0; const T = CC.time;
    const put = (q, i, x, y, z, sx, sy, sz, r, c) => { o3.position.set(x, y, z); o3.rotation.set(0, r, 0); o3.scale.set(sx, sy, sz); o3.updateMatrix(); q.setMatrixAt(i, o3.matrix); q.setColorAt(i, c); };
    for (const t of list) {
      const h = tall(t), y = foot(t) - 0.4 - (1 - t.grow) * (t.lv > 1 ? 0.9 : h), c = mix.copy(PALE).lerp(WHITE, t.hot).clone();
      put(solid, n++, t.x, y + 0.45, t.z, 1.7, 0.9, 1.7, 0, DARK); put(solid, n++, t.x, y + 1.05, t.z, 1.2, 0.5, 1.2, 0, IRON); put(solid, n++, t.x, y + h * 0.5 + 0.4, t.z, 0.5, h - 0.6, 0.5, 0, IRON);
      for (let i = 0; i < 4 + t.lv && n < MOST * 40 - 4; i++) { const u = (i + 1) / (5 + t.lv), s = 1.15 - u * 0.4; put(solid, n++, t.x, y + 1.1 + u * (h - 1.2), t.z, s, 0.16, s, i * 0.4, i % 2 ? GOLD : DARK); }
      const s = 0.72 + t.hot * 0.35 + Math.sin(T * 5 + t.ph) * 0.05; put(glow, g++, t.x, y + h + 0.4, t.z, s, s, s, T * 1.5 + t.ph, c);
      for (let i = 0; i < 3; i++) { const a = T * 2.4 + i * 2.094 + t.ph; put(glow, g++, t.x + Math.cos(a) * 0.95, y + h + 0.4 + Math.sin(T * 3 + i) * 0.2, t.z + Math.sin(a) * 0.95, 0.16, 0.16, 0.16, a, c); }
    }
    for (const [q, k] of [[solid, n], [glow, g]]) { q.count = k; q.visible = k > 0; q.instanceMatrix.needsUpdate = true; if (q.instanceColor) q.instanceColor.needsUpdate = true; }
  }
  function reset() { list = []; if (solid) solid.count = glow.count = 0; }
  CC.towers = { step, sync, reset, near, nodes, aim, get list() { return list; } };
})();
