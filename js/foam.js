// Alka's foam: it sticks to whoever wades in, swells on water, and goes off when fire, lightning or a blast reaches it.
window.CC = window.CC || {};
(() => {
  const CC = window.CC, MAX = 220, PUFFS = 9, LIFE = 900, list = [], o3 = new THREE.Object3D();
  let mesh = null, t = 0;
  const near = {};
  // Tells the player about a reaction the first few times it happens
  function react(owner, key, text, color) { if (!CC.me || owner !== CC.me.id || near[key] > CC.time - 8) return; near[key] = CC.time; CC.ui.toast(text, color); }

  function add(x, z, r, owner) {
    if (CC.map === 'hell' && CC.world.waterDepth(x, z) > 0.05) return; // it burns off on lava
    const p = { x, z }; CC.keepIn(p, 0.4); x = p.x; z = p.z;
    const same = list.find(f => !(f.fuse > 0) && Math.hypot(f.x - x, f.z - z) < f.r * 0.5);
    if (same) { same.r = Math.min(2.8, Math.hypot(same.r, r * 0.6)); same.t = 0; same.pw = CC.mint(owner); same.owner = owner; return; }
    if (list.length >= MAX) list.shift();
    list.push({ x, z, r, owner, pw: CC.mint(owner), t: 0, vx: 0, vz: 0, fuse: 0, by: null, seed: (x * 12.9 + z * 78.2) % 6.28 });
  }
  function light(x, y, z, r, by) {
    let any = false;
    for (const f of list) if (!(f.fuse > 0) && Math.hypot(f.x - x, f.z - z) < f.r + r && Math.abs(CC.world.surface(f.x, f.z) + 0.4 - y) < r + 1.4) { f.fuse = 0.1 + 0.05 * Math.hypot(f.x - x, f.z - z); f.by = by; any = true; }
    return any;
  }
  function freeze(x, z, r, owner) { // foam turns to blocks of ice
    let n = 0;
    for (let i = list.length - 1; i >= 0; i--) { const f = list[i]; if (Math.hypot(f.x - x, f.z - z) > r + f.r * 0.6) continue;
      list.splice(i, 1); n++; const s = Math.min(1.3, f.r * 0.6);
      CC.bodies.spawn({ shape: 'box', size: [s, s * 0.7, s], pos: { x: f.x, y: CC.world.surface(f.x, f.z) + s * 0.5, z: f.z }, mat: 'ice', life: 25, owner, tag: 'debris' }); }
    if (n) react(owner, 'ice', 'The foam froze solid!', '#7fcdf0');
  }
  function push(x, z, dx, dz, k) { for (const f of list) if (Math.hypot(f.x - x, f.z - z) < f.r + 1) { f.vx += dx * k; f.vz += dz * k; } }
  function pull(x, z, r, k) { for (const f of list) { const a = x - f.x, b = z - f.z, l = Math.hypot(a, b); if (l < r && l > 0.4) { f.vx += a / l * k; f.vz += b / l * k; } } }
  const at = (x, z, side) => list.some(f => f.owner !== side && Math.hypot(f.x - x, f.z - z) < f.r);

  function step(dt) {
    const W = CC.world; t += dt; const look = t > 0.1; if (look) t = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const f = list[i]; if (!f) continue; f.t += dt;
      if (f.fuse > 0) {
        if ((f.fuse -= dt) <= 0) {
          list.splice(i, 1); react(f.by, 'boom', 'Foam explosion!', '#39c25a');
          const by = CC.players[f.by] && CC.players[f.by].boss ? f.owner : f.by; // a boss that lights your foam still gets hurt by it
          CC.withPower({ id: by, k: f.pw ? f.pw.k : 1, b: f.pw && f.pw.b }, () => CC.explode({ x: f.x, y: W.surface(f.x, f.z) + 0.4, z: f.z, radius: 2.2 + f.r * 1.1, dmg: 7 + f.r * 4, impulse: 7 + f.r * 2, kind: 'foam', owner: by }));
        }
        continue;
      }
      if (f.t > LIFE) { list.splice(i, 1); continue; }
      f.x += f.vx * dt; f.z += f.vz * dt; const k = Math.exp(-2.2 * dt); f.vx *= k; f.vz *= k; CC.keepIn(f, 0.4);
      const wet = W.waterDepth(f.x, f.z) > 0.05;
      if (wet && CC.map !== 'hell') f.r = Math.min(2.8, f.r + 0.22 * dt); // swells on water
      if (!look) continue;
      if (W.fireAt(f.x, f.z) > 0.2) { f.fuse = 0.15; f.by = W.fireOwner(f.x, f.z); continue; }
      if (W.chargeAt(f.x, f.z) > 0.1) { f.fuse = 0.15; f.by = W.chargeOwner(f.x, f.z); continue; }
      for (const q of CC.targets()) {
        if (!q.alive || q.hp <= 0 || Math.hypot(q.pos.x - f.x, q.pos.z - f.z) > f.r + q.radius * 0.5 || q.pos.y > W.surface(f.x, f.z) + 1) continue;
        if (q.burn > 0) { f.fuse = 0.2; f.by = q.burnOwner; break; }
        if (q.id === f.owner) continue;
        CC.damage(q, 0.45, { pw: f.pw, owner: f.owner, kind: 'acid', atk: 'alka', x: f.x, y: q.pos.y, z: f.z }); if (!q.isRemote) q.slowT = Math.max(q.slowT || 0, 0.25);
      }
    }
  }
  function reset() { list.length = 0; for (const k in near) delete near[k]; }

  function sync() {
    if (!mesh) {
      if (!CC.scene) return;
      mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 9), new THREE.MeshStandardMaterial({ color: new THREE.Color(0xe2ffc9).convertSRGBToLinear(), roughness: 0.35, emissive: new THREE.Color(0x2c5a1c).convertSRGBToLinear() }), MAX * PUFFS);
      mesh.frustumCulled = false; mesh.castShadow = false; mesh.name = 'foam'; CC.scene.add(mesh);
    }
    let n = 0;
    for (const f of list) {
      const grow = Math.min(1, f.t * 5) * Math.min(1, (LIFE - f.t) / 3), hot = f.fuse > 0 ? 1.25 : 1;
      for (let i = 0; i < PUFFS; i++) {
        const a = f.seed + i * 2.4, d = f.r * 0.8 * Math.sqrt(i / PUFFS), x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d, s = f.r * (0.42 - i * 0.022) * (1 + Math.sin(CC.time * 2 + i * 1.7 + f.seed) * 0.07) * grow * hot;
        o3.position.set(x, CC.world.surface(x, z) + s * 0.25, z); o3.scale.set(s, s * 0.8, s); o3.updateMatrix(); mesh.setMatrixAt(n++, o3.matrix);
      }
    }
    mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true;
  }
  CC.foam = { list, add, light, freeze, push, pull, at, step, reset, sync, react };
})();
