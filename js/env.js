// The grove's moving parts: trees that topple, boulders that roll, dams that burst.
// Each is a "prop": hidden static blocks for collision, one mesh, and (once released) one rigid body.
// Damage is permanent for the match. Whoever's attack releases a prop decides it, and tells the other screen, so both see the same tree fall.
window.CC = window.CC || {};
(() => {
  const CC = window.CC;
  const TREE_H = 5.2, TRUNK = 0.35, UP = new THREE.Vector3(0, 1, 0);
  const MAPS = {
    island: { r: 31, spawn: 25, round: false },
    grove: { r: 16, spawn: 12, round: true },
    hell: { r: 19, spawn: 14, round: true },
    canyon: { r: 21, spawn: 16, round: true },
    reef: { r: 20, spawn: 15, round: true },
  };
  CC.MAPS = ['grove', 'island', 'snow', 'canyon', 'reef', 'hell']; // online matches send the position in this list, so only add to the end
  const both = (x, z, f) => { f(x, z); f(-x, -z); };
  let props = [], scene = null, petals = null, lilies = null, padAt = [], group = null, geo = null;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), o3 = new THREE.Object3D(), col = new THREE.Color();
  const lin = h => new THREE.Color(h).convertSRGBToLinear();

  CC.map = 'island'; CC.ARENA = 31;
  CC.setMap = (name, winter) => {
    CC.winter = !!winter || name === 'snow'; if (name === 'snow') name = 'grove';
    const m = MAPS[name] || MAPS.island; CC.map = MAPS[name] ? name : 'island'; CC.ARENA = m.r;
    CC.spawns[0].z = m.spawn; CC.spawns[1].z = -m.spawn;
  };
  // Is a point inside the play area, with m metres to spare?
  CC.inside = (x, z, m = 0) => (MAPS[CC.map].round ? Math.hypot(x, z) < CC.ARENA - m : Math.abs(x) < CC.ARENA - m && Math.abs(z) < CC.ARENA - m);
  CC.keepIn = (p, m = 0) => {
    const L = CC.ARENA - m;
    if (MAPS[CC.map].round) { const r = Math.hypot(p.x, p.z); if (r > L) { p.x *= L / r; p.z *= L / r; return true; } return false; }
    const x = CC.clamp(p.x, -L, L), z = CC.clamp(p.z, -L, L), out = x !== p.x || z !== p.z; p.x = x; p.z = z; return out;
  };

  // ---- layout: every entry is mirrored through the centre
  const TREES = [[-6.5, 5.2], [6.2, 8.2], [-10.8, 9.2], [11.3, 4.2], [0.8, 6.4]];
  const ROCKS = [[10.6, 14.8], [-11.6, 14]];
  const TANKS = [[-7.4, 11.8], [4.6, 0.4]];
  const ISLE = { tree: [[-6, 9], [13, 10], [-14, 17], [18, 20]], rock: [[4, 17], [-22, 3]], fuel: [[8, 13], [-13, 7], [2, 21]] };
  const RUINS = [[3.6, 3.6, 1], [-3.2, 9.6, 1], [8.6, 11.2, 1]];
  const DAM_X = 14.7;

  function reset(seed) {
    for (const p of props) group.remove(p.mesh);
    props = []; planted[0] = planted[1] = 0;
    const isle = CC.map === 'island'; if (!group) return;
    group.visible = true; lilies.visible = petals.visible = CC.map === 'grove' && !CC.winter;
    let s = seed * 31 + 7; const rnd = () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
    const B = CC.bodies;
    if (isle) { // find each one a clear, dry spot near its place
      const W = CC.world, bad = (x, z) => B.blocks.some(b => Math.hypot(b.x - x, b.z - z) < b.half + 1.9) || B.list.some(b => Math.hypot(b.pos.x - x, b.pos.z - z) < 1.8) || W.waterDepth(x, z) > 0.03;
      for (const kind in ISLE) for (const [x0, z0] of ISLE[kind]) for (let i = 0; i < 40; i++) {
        const x = x0 + (rnd() - 0.5) * (2 + i * 0.25), z = z0 + (rnd() - 0.5) * (2 + i * 0.25), k = rnd();
        if (Math.abs(x) > 28 || Math.abs(z) > 28 || Math.hypot(x, z - 25) < 4 || bad(x, z) || bad(-x, -z)) continue;
        add(kind, x, z, k); add(kind, -x, -z, k); break;
      }
      return;
    }
    if (CC.map === 'hell') { // basalt pillars and steel to hide behind, and plenty that explodes
      for (const [x, z] of [[-14.5, 1.5], [4.4, 7.2]]) { const k = rnd(); for (const m of [1, -1]) add('rock', x * m, z * m, k); }
      for (const [x, z] of [[-1.6, 9.6], [12.6, 8.4], [7.4, -7.6]]) for (const m of [1, -1]) add('fuel', x * m, z * m, 0);
      for (const [x, z, n, mat] of [[5.4, 11.6, 3, 'stone'], [-5.8, 4.2, 2, 'steel'], [-12, 7.6, 3, 'stone'], [0.6, 13.4, 1, 'steel']]) for (const m of [1, -1]) B.column(x * m, z * m, n, 0.7, mat, mat === 'stone' ? 0x5b4a4e : undefined);
      for (const m of [1, -1]) B.spawn({ shape: 'box', size: [0.8, 1.1, 0.8], mat: 'steel', tag: 'barrel', pos: { x: 8 * m, y: CC.world.height(8 * m, 14 * m) + 0.6, z: 13 * m } });
      return;
    }
    if (CC.map === 'canyon' || CC.map === 'reef') {
      const reef = CC.map === 'reef', L = reef
        ? { tree: [[-6, 8.4], [9.8, 5.6], [-13.6, 5], [4.6, 14.6]], rock: [[13.4, -5.4]], fuel: [[-9.8, 12.4], [2.4, 6.6]], col: [[5.6, 9.8, 2, 'steel'], [-2.8, 11.2, 1, 'stone'], [-9.6, 1.2, 3, 'steel']], barrel: [[1.6, 9.4], [-7.4, 3.2]] }
        : { tree: [[15.8, 7.4]], rock: [[-9.4, 9.2], [10.4, 9.6], [-3.4, 7.4], [14.6, 3.4]], fuel: [[3.4, 6.2], [-12.6, 6.2]], col: [[5.2, 11.6, 2, 'stone'], [-5.4, 12, 1, 'steel'], [0.4, 9.6, 1, 'stone']], barrel: [[8, 13.4]] };
      for (const kind of ['tree', 'rock', 'fuel']) for (const [x, z] of L[kind]) { const k = rnd(); both(x, z, (a, b) => add(kind, a, b, k)); }
      for (const [x, z, n, mat] of L.col) both(x, z, (a, b) => B.column(a, b, n, 0.7, mat, mat === 'stone' ? (reef ? 0x7f8fb0 : 0xc4764e) : undefined));
      for (const [x, z] of L.barrel) both(x, z, (a, b) => B.spawn({ shape: 'box', size: [0.8, 1.1, 0.8], mat: 'steel', tag: 'barrel', pos: { x: a, y: CC.world.height(a, b) + 0.6, z: b } }));
      return;
    }
    for (const [x0, z0] of TREES) {
      const x = x0 + (rnd() - 0.5) * 1.4, z = z0 + (rnd() - 0.5) * 1.4, k = rnd();
      for (const m of [1, -1]) add('tree', x * m, z * m, k);
    }
    for (const [x, z] of ROCKS) { const k = rnd(); for (const m of [1, -1]) add('rock', x * m, z * m, k); }
    for (const [x, z] of TANKS) for (const m of [1, -1]) add('fuel', x * m, z * m, 0);
    for (const m of [1, -1]) add('dam', DAM_X * m, 0, 0);
    for (const [x, z, n] of RUINS) for (const m of [1, -1]) B.column(x * m, z * m, n, 0.7, 'stone', 0x8fb4dc);
    for (const [x, z] of [[-8.8, 2.9], [5, 13]]) for (const m of [1, -1]) {
      const y = CC.world.height(x * m, z * m);
      B.spawn({ shape: 'box', size: [0.8, 1.1, 0.8], mat: 'steel', tag: 'barrel', pos: { x: x * m, y: y + 0.6, z: z * m } });
    }
    padAt = [];
    for (let i = 0; i < 14; i++) { const t = rnd() * 6.28, r = 1 + rnd() * 2.2; padAt.push({ x: Math.cos(t) * r, z: Math.sin(t) * r, s: 0.22 + rnd() * 0.2, a: rnd() * 6.28 }); }
  }

  function add(kind, x, z, k, i) {
    const p = { i: i === undefined ? props.length : i, kind, x, z, k, blocks: [], body: null, up: false, hp: 0, t: 0, grow: 1, leaf: 1, char: 0, hits: {}, shake: 0 };
    p.mesh = kind === 'tree' ? (CC.map === 'grove' ? treeMesh(k) : palmMesh(k)) : kind === 'rock' ? rockMesh() : kind === 'fuel' ? tankMesh() : damMesh();
    group.add(p.mesh); props.push(p); stand(p);
  }
  function stand(p) {
    const B = CC.bodies, W = CC.world;
    p.y = W.height(p.x, p.z); p.up = true; p.body = null; p.char = 0; p.leaf = 1; p.hits = {}; p.lit = false;
    if (p.kind === 'tree') { p.hp = 110; for (let i = 0; i < 7; i++) p.blocks.push(B.addBlock(p.x, p.y - 0.05 + TRUNK + i * TRUNK * 2, p.z, TRUNK, 'wood')); }
    else if (p.kind === 'rock') { p.hp = 30; p.blocks.push(B.addBlock(p.x, p.y + 0.8, p.z, 0.8, 'stone')); }
    else if (p.kind === 'fuel') { p.hp = 9; p.blocks.push(B.addBlock(p.x, p.y + 0.58, p.z, 0.5, 'stone')); }
    else { p.hp = 70; const s = Math.sign(p.x); for (const z of [-1.3, 0, 1.3]) { const y = W.height(p.x, z); for (let i = 0; i < 2; i++) p.blocks.push(B.addBlock(p.x + s * i * 0.25, y + 0.6 + i * 1.2, z, 0.62, 'wood')); } }
    for (const b of p.blocks) { b.prop = p; b.hidden = true; }
  }

  // ---- being hit. Returns true when the prop handled it.
  let lastBy = null;
  function hit(b, dmg, dir, owner) {
    const p = b.prop; if (!p.up) return;
    if (owner == null) owner = lastBy;
    p.by = owner; p.pw = CC.mint(owner); p.shake = Math.min(1, p.shake + dmg / 60); p.hp -= dmg;
    if (dir) { p.dx = dir.x; p.dz = dir.z; }
    if (p.kind === 'tree' && dmg > 5) leaves(p, 5);
    if (p.hp <= 0) want(p, p.dx, p.dz, owner);
  }
  function lost(b) { // burnt through, or the ground went from under it
    const p = b.prop; if (!p.up) return;
    want(p, p.dx, p.dz, p.by);
  }
  // Only the attacker's own screen may release a prop online; accidents belong to the host
  function want(p, dx, dz, owner) {
    if (p.pw && p.pw.id === owner && CC.power !== p.pw) return CC.withPower(p.pw, () => want(p, dx, dz, owner));
    const all = CC.players, who = all.find(o => o.id === owner), online = CC.mode === 'online' && CC.state !== 'menu';
    const l = Math.hypot(dx || 0, dz || 0);
    if (l > 0.01) { dx /= l; dz /= l; } else { const t = p.k * 40 + p.i; dx = Math.cos(t); dz = Math.sin(t); }
    if (online) {
      if (who ? who.isRemote : CC.me.id !== 0) { p.hp = Math.max(p.hp, 1); return; }
      CC.weapons.act(CC.me, 'env', { i: p.i, n: who ? 0 : 1, o: [0, 0, 0], d: [+dx.toFixed(3), 0, +dz.toFixed(3)] });
    } else release(p, dx, dz, who ? owner : null);
  }
  function act(pl, m) { const p = props.find(q => q.i === (m.i | 0)); if (p && p.up) release(p, m.d[0], m.d[2], m.n ? null : pl.id); }
  // Bloom's trees. Their roots never die: burnt or knocked down, they grow back.
  const planted = [0, 0], FOREST = 130, REGROW = 5;
  function plant(owner, x, z) {
    const W = CC.world; if (!group || !CC.inside(x, z, 1) || CC.map === 'hell' && W.waterDepth(x, z) > 0.05) return false;
    if (props.some(p => (p.kind !== 'tree' || p.up || p.root) && Math.hypot(p.x - x, p.z - z) < 1.7)) return false;
    if (planted[0] + planted[1] >= FOREST) return false;
    for (const b of CC.bodies.blocks.slice()) if (!b.prop && !b.float && Math.abs(b.x - x) < b.half + 0.3 && Math.abs(b.z - z) < b.half + 0.3) CC.bodies.loosen(b);
    add('tree', x, z, Math.abs(Math.sin(x * 12.9 + z * 78.2) * 43758.5) % 1, 1000 * (owner + 1) + planted[owner]++);
    const p = props[props.length - 1]; p.root = true; p.grow = 0.05; leaves(p, 10); return true;
  }

  function release(p, dx, dz, owner) {
    if (p.kind === 'fuel') { p.up = false; p.t = 0; p.owner = owner; p.pw = CC.mint(owner); p.fuse = 0.12; for (const b of p.blocks) CC.bodies.dropStatic(b); p.blocks.length = 0; return; }
    const B = CC.bodies, W = CC.world;
    const burning = p.blocks.some(b => b.burning > 0);
    p.up = false; p.t = 0; p.owner = owner; p.pw = CC.mint(owner); p.hits = {}; p.landed = false; p.pv = null;
    for (const b of p.blocks) B.dropStatic(b);
    p.blocks.length = 0;
    if (p.kind === 'tree') {
      const b = p.body = B.spawn({ shape: 'box', size: [0.52, TREE_H, 0.52], mat: 'wood', tag: 'log', mass: 95, pos: { x: p.x, y: p.y + TREE_H / 2 + 0.05, z: p.z }, spin: { x: dz * 0.85, y: 0, z: -dx * 0.85 }, vel: { x: dx * 2.2, y: 0, z: dz * 2.2 }, owner });
      b.hidden = true; if (burning) B.ignite(b);
      snd('crack', p.x, p.y + 1, p.z, 1); leaves(p, 14);
    } else if (p.kind === 'rock') {
      const l = Math.hypot(p.x, p.z), foe = owner == null ? null : nearest(p, owner); // it rolls downhill, bending a little towards the rival
      let tx = -p.x / l, tz = -p.z / l;
      if (foe) { const fx = foe.pos.x - p.x, fz = foe.pos.z - p.z, fl = Math.hypot(fx, fz) || 1; tx += fx / fl * 1.4; tz += fz / fl * 1.4; const n = Math.hypot(tx, tz) || 1; tx /= n; tz /= n; }
      const b = p.body = B.spawn({ shape: 'sphere', size: 0.95, mat: 'stone', tag: 'roller', mass: 320, pos: { x: p.x, y: p.y + 1.1, z: p.z }, vel: { x: tx * 10, y: 1.5, z: tz * 10 }, spin: { x: tz * 10, y: 0, z: -tx * 10 }, owner });
      b.hidden = true; snd('rock', p.x, p.y, p.z, 1);
    } else {
      const s = Math.sign(p.x);
      W.cut(s * 18.2, 0, s * 12.6, 0, 1.5, 1.5, 0.5);
      for (let i = 0; i < 9; i++) B.spawn({ shape: 'box', size: [0.24, 0.24, 1.5 + Math.random()], mat: 'wood', tag: 'debris', hurt: true, owner, pos: { x: p.x - s * 0.5, y: p.y + 0.4 + (i % 3) * 0.6, z: (Math.random() - 0.5) * 2.6 }, vel: { x: -s * (4 + Math.random() * 4), y: 2 + Math.random() * 2, z: (Math.random() - 0.5) * 3 } });
      W.pushWater(s * 17, 0, 2.6, -s, 0, 6); snd('crack', p.x, p.y, p.z, 1); snd('splash', p.x, p.y, p.z, 1);
      CC.fx.splash(p.x - s, p.y + 0.5, p.z, 2.5); p.mesh.visible = false;
      if (CC.state === 'play') CC.ui.toast('The dam burst!');
    }
  }
  // A bass drop washes the scenery away: it slides off the map without hurting anyone. Planted trees are not stray, so they stay
  function wash(here, take) {
    for (const p of props) {
      if (p.root || !here(p)) continue; if (!p.up) { p.calm = true; continue; }
      const B = CC.bodies; for (const b of p.blocks) B.dropStatic(b); p.blocks.length = 0; p.up = false; p.t = 0; p.fuse = 0; p.calm = p.landed = true; leaves(p, 6);
      if (p.kind === 'tree' || p.kind === 'rock') { p.body = B.spawn(p.kind === 'tree' ? { shape: 'box', size: [0.52, TREE_H, 0.52], mat: 'wood', tag: 'log', mass: 95, pos: { x: p.x, y: p.y + TREE_H / 2 + 0.05, z: p.z }, spin: { x: 1.2, y: 0.5, z: 1 } } : { shape: 'sphere', size: 0.95, mat: 'stone', tag: 'roller', mass: 320, pos: { x: p.x, y: p.y + 1.1, z: p.z } }); p.body.hidden = true; take(p.body); }
      else CC.fx.dust(p.x, p.y + 0.6, p.z, 14, 0xd8c8a0);
    }
  }
  function nearest(p, owner) {
    let best = null, bd = 1e9;
    for (const t of CC.targets()) if (t.alive && t.hp > 0 && t.id !== owner && t.side !== owner) { const r = Math.hypot(t.pos.x - p.x, t.pos.z - p.z); if (r < bd) { bd = r; best = t; } }
    return best;
  }
  // A crab picks a fuel tank up whole: no bang until it lands
  function carry(i) { const p = props[i]; if (!p || !p.up || p.kind !== 'fuel') return false; p.up = false; p.fuse = 0; for (const b of p.blocks) CC.bodies.dropStatic(b); p.blocks.length = 0; return true; }
  function bang(x, y, z, owner) { CC.explode({ x, y, z, radius: 4.6, dmg: 20, impulse: 10, kind: 'fire', owner }); CC.world.addFire(x, z, 2.6, 6, owner); CC.fx.shake(0.3); }
  const snd = (n, x, y, z, vol) => CC.audio.play(n, { x, y, z, vol });
  function leaves(p, n) { if (p.leaf > 0.3) for (let i = 0; i < 3; i++) CC.fx.dust(p.x + (Math.random() - 0.5) * 2, p.y + 3.8 + Math.random(), p.z + (Math.random() - 0.5) * 2, n, CC.winter ? 0xf2f6f7 : p.k < 0.4 ? 0xf3a9bd : 0x7fbf5a); }

  // ---- crushing: anyone the falling trunk or rolling boulder meets
  function crush(p) {
    const b = p.body, tree = p.kind === 'tree';
    if (!b || !b.alive || !b.awake) return;
    if (tree) v.set(0, TREE_H / 2, 0).applyQuaternion(b.quat); else v.set(0, 0, 0);
    for (const t of CC.targets()) {
      if (!t.alive || t.hp <= 0 || p.hits[t.id] || t.id === p.owner && p.t < 0.5) continue;
      const cy = t.pos.y + t.height / 2;
      // nearest point on the trunk's axis to the target's middle
      const dx = t.pos.x - b.pos.x, dy = cy - b.pos.y, dz = t.pos.z - b.pos.z, L = v.lengthSq();
      const u = L ? CC.clamp((dx * v.x + dy * v.y + dz * v.z) / L, -1, 1) : 0;
      const ax = v.x * u, ay = v.y * u, az = v.z * u, ox = dx - ax, oz = dz - az, gap = Math.hypot(ox, oz), high = Math.abs(dy - ay);
      if (gap > t.radius + (tree ? 0.5 : 1.1) || high > t.height / 2 + (tree ? 0.45 : 0.95)) continue;
      const vx = b.vel.x + b.spin.y * az - b.spin.z * ay, vy = b.vel.y + b.spin.z * ax - b.spin.x * az, vz = b.vel.z + b.spin.x * ay - b.spin.y * ax;
      const sp = Math.hypot(vx, vy, vz); if (sp < 2.8) continue;
      p.hits[t.id] = true;
      CC.damage(t, (tree ? 28 : 26) * CC.clamp(sp / 6.5, 0.45, 1), { pw: p.pw, owner: p.owner, kind: 'impact', atk: null, x: b.pos.x, y: b.pos.y, z: b.pos.z });
      snd('thud', t.pos.x, t.pos.y, t.pos.z, 1); CC.fx.dust(t.pos.x, t.pos.y + 0.5, t.pos.z, 14, 0xb8a27a);
      if (!t.isRemote) { const k = 5 / (sp || 1); t.vel.x += vx * k; t.vel.z += vz * k; t.vel.y += 2.5; t.onGround = false; t.jumped = 0.2; }
    }
  }

  // A toppling tree pivots on its roots: gravity turns it about the stump
  function hinge(p, dt) {
    const b = p.body; w.copy(UP).applyQuaternion(b.quat);
    const lean = Math.hypot(w.x, w.z), H = TREE_H / 2; if (w.y < 0.25 || lean < 0.001) return;
    const sp = Math.hypot(b.spin.x, b.spin.y, b.spin.z) + 1.5 * CC.G * lean / TREE_H * dt, ax = w.z / lean, az = -w.x / lean;
    b.spin.set(ax * sp, 0, az * sp); CC.bodies.wake(b);
    b.pos.set(p.x + w.x * H, p.y + 0.1 + w.y * H, p.z + w.z * H);
    b.vel.set(-az * w.y * H * sp, (az * w.x - ax * w.z) * H * sp, ax * w.y * H * sp);
  }
  // Boulders flatten what is in their way, and a falling tree can take its neighbour with it
  function smash(p) {
    const b = p.body; if (!b.awake) return;
    const sp = b.vel.length(), rock = p.kind === 'rock';
    if (rock && p.pv && p.pv.length() > 3.5) {
      let broke = false;
      for (const c of CC.bodies.blocks.slice()) if (c.alive && !(c.prop && c.prop.kind === 'dam') && Math.abs(c.x - b.pos.x) < c.half + 1.15 && Math.abs(c.z - b.pos.z) < c.half + 1.15 && Math.abs(c.y - b.pos.y) < c.half + 0.9) { CC.bodies.hitBlock(c, 400, p.pv, p.owner); broke = broke || !c.alive; }
      const keep = Math.hypot(p.pv.x, p.pv.z) * 0.95; // heavy: logs and crates barely slow it at first
      if (!broke && p.t < 1.8 && Math.hypot(b.vel.x, b.vel.z) < keep) { b.vel.x = p.pv.x * 0.95; b.vel.z = p.pv.z * 0.95; }
      if (broke) { b.vel.copy(p.pv).multiplyScalar(0.86); CC.fx.shake(0.15); }
    }
    if (rock) (p.pv = p.pv || new THREE.Vector3()).copy(b.vel);
    else if (sp > 2.5) {
      w.copy(UP).applyQuaternion(b.quat); if (w.y > 0.85) return;
      for (const t of props) {
        if (t === p || !t.up || t.kind !== 'tree' || p.hits['p' + t.i]) continue;
        const dx = t.x - b.pos.x, dz = t.z - b.pos.z, l = w.x * w.x + w.z * w.z || 1, u = CC.clamp((dx * w.x + dz * w.z) / l, -TREE_H / 2, TREE_H / 2);
        if (Math.hypot(dx - w.x * u, dz - w.z * u) > 0.75 || b.pos.y + w.y * u > t.y + 4.8) continue;
        p.hits['p' + t.i] = true; hit(t.blocks[0], 80, { x: w.x, y: 0, z: w.z }, p.owner);
      }
    }
  }

  function step(dt) {
    for (const p of props) {
      if (p.fuse > 0 && (p.fuse -= dt) <= 0) CC.withPower(p.pw, () => bang(p.x, p.y + 0.6, p.z, p.owner));
      if (p.up && p.kind === 'fuel' && CC.world.fireAt(p.x, p.z) > 0.2) { const o = CC.world.fireOwner(p.x, p.z); want(p, 1, 0, o); continue; }
      p.shake = Math.max(0, p.shake - dt * 2.5);
      if (p.up) {
        p.grow = Math.min(1, p.grow + dt * (p.root ? 2.6 : 0.6));
        if (p.kind !== 'dam') { const up = CC.world.height(p.x, p.z) - p.y; if (up > 0.25) { p.y += up; for (const b of p.blocks) { b.y += up; b.pos.y = b.y; } } } // rises with the ground under it
        if (p.kind === 'tree') {
          const f = p.blocks.some(b => b.burning > 0);
          if (f) { if (!p.lit) { p.lit = true; if (p.by == null) p.by = CC.world.fireOwner(p.x, p.z); } p.char = Math.min(1, p.char + dt / 7); p.leaf = Math.max(0, p.leaf - dt / 6); fireLeaves(p); }
        }
        continue;
      }
      p.t += dt; const b = p.body;
      if (p.root && p.t > REGROW) { if (b && b.alive) CC.bodies.remove(b); p.dx = p.dz = 0; p.by = null; stand(p); p.grow = 0.05; leaves(p, 10); continue; }
      if (b && b.alive) {
        if (p.kind === 'tree' && !p.landed && p.t < 4) hinge(p, dt);
        if (!p.calm) { smash(p); crush(p); }
        if (p.kind === 'tree') {
          if (!p.landed && p.t > 0.4) { w.set(0, 1, 0).applyQuaternion(b.quat); if (w.y < 0.25) { p.landed = true; snd('thud', b.pos.x, b.pos.y, b.pos.z, 1); v.copy(w).multiplyScalar(1.9).add(b.pos); for (let i = 0; i < 3; i++) CC.fx.dust(v.x + (Math.random() - 0.5) * 2, v.y + 0.4, v.z + (Math.random() - 0.5) * 2, 12, p.k < 0.4 ? 0xf3a9bd : 0x7fbf5a); if (CC.me) CC.fx.shake(CC.clamp(0.35 - CC.me.pos.distanceTo(b.pos) / 60, 0, 0.3)); } }
          if (p.landed) p.leaf = Math.max(0, p.leaf - dt * 0.5);
          if (b.burning > 0) p.char = Math.min(1, p.char + dt / 6);
        } else if (p.t > 1 && b.awake && b.vel.length() > 3 && Math.random() < dt * 14) CC.fx.dust(b.pos.x, b.pos.y - 0.8, b.pos.z, 3, 0xa89470);
      }
    }
  }
  function fireLeaves(p) {
    if (Math.random() < 0.5) { v.set(p.x + (Math.random() - 0.5) * 2.4, p.y + 3.2 + Math.random() * 2, p.z + (Math.random() - 0.5) * 2.4); w.set((Math.random() - 0.5), 1.8, (Math.random() - 0.5)); CC.fx.flame(v, w, 0.6); }
  }
  // Lightning prefers the tallest thing around
  function tall(x, z, r) { let best = null; for (const p of props) if (p.up && p.kind === 'tree') { const d = Math.hypot(p.x - x, p.z - z); if (d < r) { r = d; best = p; } } return best; }
  function strike(p, dx, dz, owner) { if (!p.up) return; for (const b of p.blocks) CC.bodies.ignite(b); p.by = owner; p.pw = CC.mint(owner); p.hp = 0; want(p, dx, dz, owner); }

  // A computer player that has a tree or rock lined up with its target shoots that instead
  const lure = { };
  function trick(p, e, dt) {
    p.trickT = (p.trickT || 0) - dt;
    if (CC.settings.difficulty === 'easy') return e;
    if (p.trickT <= 0) {
      p.trickT = 1.6; p.trick = null;
      if (Math.random() < 0.55) for (const t of props) {
        if (!t.up || t.kind === 'dam' || t.grow < 1) continue;
        const ax = t.x - p.pos.x, az = t.z - p.pos.z, al = Math.hypot(ax, az), bx = e.pos.x - t.x, bz = e.pos.z - t.z, bl = Math.hypot(bx, bz);
        if (al < 2 || al > 14) continue;
        if (t.kind === 'fuel' ? bl < 3.8 && al > 5.5 : t.kind === 'tree' ? bl < 5.2 && (ax * bx + az * bz) / (al * bl || 1) > 0.9 : bl < 14) { p.trick = t; break; }
      }
    }
    const t = p.trick; if (!t || !t.up) return e;
    const l = Math.hypot(p.pos.x - t.x, p.pos.z - t.z) || 1, d = t.kind === 'tree' ? 0.7 : 1.2;
    Object.setPrototypeOf(lure, e);
    const put = (k, val) => Object.defineProperty(lure, k, { value: val, writable: true, configurable: true });
    put('pos', new THREE.Vector3(t.x + (p.pos.x - t.x) / l * d, t.y + 0.3, t.z + (p.pos.z - t.z) / l * d)); put('vel', new THREE.Vector3()); put('height', 1.4);
    return lure;
  }

  // ---- looks
  const mat = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: lin(c), roughness: 0.95, flatShading: true }, o));
  const GREENS = ['#5e8a56', '#74a15f', '#8cb56a', '#a9c97c'], PINKS = ['#d98a94', '#e8a3a6', '#f3bdb8', '#fbd9ce'];
  function treeMesh(k) {
    const g = new THREE.Group(), bark = mat(0x7a5a43), trunk = new THREE.Mesh(geo.trunk, bark), crown = new THREE.Group();
    trunk.castShadow = trunk.receiveShadow = true; g.add(trunk);
    const cols = CC.winter ? ['#6f9488', '#c9d8da', '#eef4f3', '#ffffff'] : k < 0.4 ? PINKS : GREENS;
    const kind = CC.winter ? 'w' : k < 0.4 ? 'p' : 'g', id = kind + Math.floor(k * 97) % 3, m = new THREE.Mesh(geo[id] = geo[id] || CC.vox.crown([[0, 5, 0, 1.75], [1.2, 4.3, 0.4, 1.2], [-1, 4.4, 0.75, 1.25], [0.1, 4.3, -1.15, 1.2], [0.2, 6.2, 0.1, 1.1]], 0.27, cols, id.charCodeAt(1)), CC.sway(mat(0xffffff, { vertexColors: true, flatShading: false }), 0.07));
    m.castShadow = m.receiveShadow = true; m.userData.c = m.material.color.clone(); crown.add(m);
    g.add(crown); g.crown = crown; g.trunk = trunk; g.rotation.y = 0; return g;
  }
  function palmMesh(k) { // same trunk and crown handles as a grove tree
    const g = new THREE.Group(), trunk = new THREE.Mesh(geo.trunk, mat(0x9a7550)), crown = new THREE.Group(); trunk.castShadow = trunk.receiveShadow = true; g.add(trunk);
    if (!geo.palm) { // eight stepped fronds and a few coconuts
      const v = new CC.vox.Vox(), drop = [0, 1, 1, 1, 0, -1, -2, -4], tone = ['#8cb56a', '#7fae6b', '#6b9c5c', '#5e8a56'];
      for (let d = 0; d < 8; d++) { const a = d * Math.PI / 4, dx = Math.round(Math.cos(a)), dz = Math.round(Math.sin(a)), diag = dx && dz; for (let n = 0; n < (diag ? 6 : 8); n++) for (let w = n > 5 ? 0 : -1; w <= (n > 5 ? 0 : 1); w++) { const x = dx * (n + 1) + (diag ? (w > 0 ? dx : 0) : w * Math.abs(dz)), z = dz * (n + 1) + (diag ? (w < 0 ? dz : 0) : w * Math.abs(dx)), y = drop[diag ? Math.min(7, n + 1) : n] - (w && !diag ? 1 : 0); v.set(x, y, z, tone[(n + d) % 4]); if (n > 4) v.set(x, y + 1, z, tone[(n + d + 1) % 4]); } }
      v.box(-1, 0, -1, 3, 2, 3, '#a9c97c'); [[-1, -1, 1], [1, -1, 0], [0, -1, -1]].forEach(c => v.box(c[0], c[1], c[2], 1, 1, 1, '#7a4f3a'));
      geo.palm = v.geo(0.27, { x: 0.5, z: 0.5 });
    }
    const m = new THREE.Mesh(geo.palm, CC.sway(mat(0xffffff, { vertexColors: true, flatShading: false }), 0.09)); m.position.y = 4.55; m.rotation.y = Math.floor(k * 8) * Math.PI / 4; m.castShadow = m.receiveShadow = true; m.userData.c = m.material.color.clone(); crown.add(m);
    g.add(crown); g.crown = crown; g.trunk = trunk; return g;
  }
  function tankMesh() {
    const g = new THREE.Group(), red = mat(0xd8402f, { flatShading: false, roughness: 0.45 }), pale = mat(0xfff0d2, { flatShading: false }), dark = mat(0x3a2f2c);
    const put = (r, h, y, m) => { const o = new THREE.Mesh(geo.can, m); o.scale.set(r, h, r); o.position.y = y; o.castShadow = o.receiveShadow = true; g.add(o); };
    put(0.46, 1.1, 0.57, red); put(0.475, 0.26, 0.57, pale); put(0.485, 0.07, 0.08, dark); put(0.485, 0.07, 1.08, dark); put(0.1, 0.12, 1.17, pale); return g;
  }
  function rockMesh() { const g = new THREE.Group(), m = new THREE.Mesh(geo.rock, mat(CC.map === 'hell' ? 0x4d3b3e : CC.map === 'canyon' ? 0xc27c5a : 0xb0aa9c, { vertexColors: true, flatShading: false })); m.scale.setScalar(1.02); m.castShadow = m.receiveShadow = true; g.add(m); const moss = new THREE.Mesh(geo.leaf, mat(CC.map === 'hell' ? 0x7a2a14 : CC.map === 'canyon' ? 0xd08a5c : CC.winter ? 0xf2f6f7 : 0x7da35a)); moss.scale.set(0.62, 0.3, 0.62); moss.position.y = 0.72; g.add(moss); return g; }
  function damMesh() {
    const g = new THREE.Group(), a = mat(0x8d6844), b = mat(0x6f5138);
    for (let i = 0; i < 26; i++) { // a beaver's idea of engineering
      const t = i / 26, m = new THREE.Mesh(geo.stick, i % 2 ? a : b), len = 2 + (i * 7 % 5) * 0.5;
      m.scale.set(1, len, 1); m.position.set(0.15 + ((i * 13) % 7) * 0.09, 0.15 + t * 2.3, ((i * 5) % 9) * 0.32 - 1.3);
      m.rotation.set(Math.PI / 2 + ((i * 3) % 5 - 2) * 0.13, 0, ((i * 11) % 5 - 2) * 0.16); m.castShadow = m.receiveShadow = true; g.add(m);
    }
    return g;
  }

  function init(sc) {
    scene = sc; group = new THREE.Group(); group.visible = false; scene.add(group);
    geo = { trunk: new THREE.BoxGeometry(0.52, 4.6, 0.52), leaf: new THREE.BoxGeometry(1.7, 1.7, 1.7), rock: CC.vox.boulder(), stick: new THREE.BoxGeometry(0.22, 1, 0.22) };
    geo.trunk.translate(0, 2.3, 0); geo.can = new THREE.CylinderGeometry(1, 1, 1, 18);
    lilies = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.06, 1.6), mat(0x5fa65a, { side: THREE.DoubleSide }), 14); lilies.frustumCulled = false; group.add(lilies);
    petals = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.09, 0.07), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), 90); petals.frustumCulled = false; group.add(petals);
    for (let i = 0; i < 90; i++) petals.setColorAt(i, i % 3 ? lin(0xf9c3d1) : lin(0xfff2b0));
  }
  function sync(dt) {
    if (!group) return;
    const t = CC.time;
    for (const p of props) {
      const m = p.mesh, b = p.body;
      if (p.up) {
        m.visible = true; m.position.set(p.x, p.y, p.z); m.quaternion.identity(); m.scale.setScalar(p.grow);
        if (p.kind === 'tree') { m.rotation.z = Math.sin(t * 1.1 + p.k * 20) * 0.012 + Math.sin(t * 38) * p.shake * 0.03; m.rotation.x = Math.sin(t * 0.8 + p.k * 9) * 0.01; }
        else if (p.kind === 'rock') m.position.y += 0.75;
        else if (p.kind === 'fuel') m.rotation.z = Math.sin(t * 40) * p.shake * 0.06;
        else { m.scale.x = Math.sign(p.x); m.position.x += Math.sin(t * 40) * p.shake * 0.04; }
      } else if (b && b.alive) {
        m.visible = true; m.quaternion.copy(b.quat); m.scale.setScalar(1);
        if (p.kind === 'tree') m.position.copy(v.set(0, -TREE_H / 2, 0).applyQuaternion(b.quat)).add(b.pos); else m.position.copy(b.pos);
      } else m.visible = false;
      if (p.kind === 'tree') {
        const l = p.leaf; m.crown.visible = l > 0.03;
        m.crown.children.forEach(c => { c.material.color.copy(c.userData.c).multiplyScalar(1 - p.char * 0.85); });
        m.crown.scale.set(0.35 + l * 0.65, 0.75 + l * 0.25, 0.35 + l * 0.65);
        m.trunk.material.color.copy(lin(0x7a5a43)).multiplyScalar(1 - p.char * 0.8);
      }
    }
    if (CC.map !== 'grove' || CC.winter) return;
    for (let i = 0; i < 14; i++) { // lily pads ride the water, floods included
      const a = padAt[i], W = CC.world; if (!a) { o3.scale.setScalar(0); o3.updateMatrix(); lilies.setMatrixAt(i, o3.matrix); continue; }
      const dep = W.waterDepth(a.x, a.z);
      if (dep > 0.06) { W.waterVel(a.x, a.z, v); a.x = CC.clamp(a.x + v.x * dt * 0.6, -13, 13); a.z = CC.clamp(a.z + v.z * dt * 0.6, -13, 13); }
      o3.position.set(a.x, W.surface(a.x, a.z) + 0.035, a.z); o3.rotation.set(0, a.a + Math.sin(t * 0.4 + i) * 0.3, 0); o3.scale.setScalar(a.s); o3.scale.y = 1; o3.updateMatrix(); lilies.setMatrixAt(i, o3.matrix);
    }
    lilies.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 90; i++) {
      const s = i * 7.31, y = 6 - ((t * (0.3 + (i % 5) * 0.06) + s) % 6);
      o3.position.set(((s * 5.7 + t * 0.5) % 32) - 16, 0.7 + y, ((s * 9.1 + Math.sin(t * 0.5 + i) * 1.2) % 32) - 16);
      o3.rotation.set(t * 1.3 + i, t * 0.9 + i, i); o3.scale.setScalar(1); o3.updateMatrix(); petals.setMatrixAt(i, o3.matrix);
    }
    petals.instanceMatrix.needsUpdate = true;
  }

  CC.bus.on('fissure', e => { // a crack under the roots tips the tree
    for (const p of props) if (p.up && Math.hypot(p.x - e.x, p.z - e.z) < 1.9) { p.by = e.owner; p.pw = (CC.players[e.owner] || {}).fissurePw || CC.mint(e.owner); p.hp = 0; want(p, e.dx, e.dz, e.owner); }
  });
  CC.env = { plant, wash, init, reset, step, sync, hit, lost, act, tall, strike, trick, carry, bang, tankMesh, palmMesh, by(o) { lastBy = o; }, get props() { return props; } };
})();
