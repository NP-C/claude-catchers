// The boss crabs. Opus fights with every element in the snow, Fable burns the place down, Sonnet (sonata) turns the reef into a concert and Haiku (legion) brings a whole swarm.
// A boss is a player with p.boss set: no trainer, no swapping, one big health bar.
// Co-op: the host's screen runs the boss and announces every move. The friend's screen plays the same moves on its copy, so each screen decides its own player's hits.
window.CC = window.CC || {};
(() => {
  const CC = window.CC, V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), UP = { x: 0, y: 1, z: 0 };
  const T = CC.BOSS = {
    opus: { name: 'Opus', hp: 620, stun: 85, speed: 0.72, scale: 2.7, gap: [1.5, 1.05, 0.7], map: 'grove', winter: true, tint: 0xd97757,
      hint: 'Make it charge into rock or steel to stun it', moves: [['swipe', 'charge', 'slam', 'volley'], ['swipe', 'charge', 'slam', 'volley', 'element', 'element'], ['swipe', 'charge', 'slam', 'volley', 'element', 'element', 'nova']],
      tip: 'Knows every element', element: 'Everything', color: '#d97757', color2: '#faf0e2', calls: ['Opus is getting serious!', 'Opus is furious!'] },
    fable: { name: 'Fable', hp: 600, stun: 105, speed: 0.86, scale: 3, gap: [1.15, 0.8, 0.5], map: 'hell', tint: 0xff4a1c,
      hint: 'Weak to water and ice', moves: [['swipe', 'charge', 'slam', 'volley', 'breath'], ['swipe', 'charge', 'slam', 'breath', 'meteors', 'nova'], ['swipe', 'charge', 'slam', 'breath', 'meteors', 'meteors', 'nova', 'volley']],
      tip: 'Weak to water and ice', element: 'Hellfire', color: '#5a1512', color2: '#ff6a1f', calls: ['The lava is rising!', 'All hell breaks loose!'] },
    sonata: { name: 'Sonnet', hp: 600, stun: 95, speed: 0.78, scale: 2.6, gap: [1.35, 0.95, 0.6], map: 'reef', tint: 0xffd27a, as: 'sonnet',
      hint: 'Jump on the beat', moves: [['swipe', 'riff', 'beat', 'slam'], ['swipe', 'riff', 'beat', 'solo', 'bassdrop', 'slam'], ['riff', 'beat', 'beat', 'solo', 'solo', 'bassdrop', 'slam']],
      tip: 'Weak to earth, wind and light', element: 'Symphony', color: '#3a4590', color2: '#ffd27a', calls: ['Sonnet turns it up!', 'Sonnet goes for the encore!'] },
    legion: { name: 'Haiku', hp: 560, stun: 90, speed: 0.95, scale: 2.4, gap: [1.2, 0.85, 0.5], map: 'grove', tint: 0xf0a98f, as: 'haiku',
      hint: 'Do not let the little ones pile up', moves: [['swipe', 'brood', 'poem', 'slam'], ['swipe', 'brood', 'poem', 'downpour', 'fuse', 'slam'], ['brood', 'poem', 'poem', 'downpour', 'fuse', 'slam', 'charge']],
      tip: 'Weak to water, chemistry and sound', element: 'Swarm', color: '#f0a98f', color2: '#fff1dc', calls: ['Haiku calls the family!', 'Haiku calls EVERYONE!'] },
  };
  const LEVEL = { easy: { hp: 0.7, dmg: 0.7, gap: 1.35 }, normal: { hp: 1, dmg: 1, gap: 1 }, hard: { hp: 1.25, dmg: 1.25, gap: 0.75 } };
  const lvl = () => LEVEL[CC.coop ? CC.coop.diff : CC.settings.difficulty] || LEVEL.normal, TWO = 1.75, PAIR = 1.5, HURRY = 0.65; // health against two players
  const dice = s => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; // the same throws on both screens
  const snd = (n, p, vol = 1, rate = 1) => CC.audio.play(n, { x: p.x, y: p.y, z: p.z, vol, rate });
  let S = null, marks = [], later = [];

  for (const id in T) CC.crabById[id] = { id, name: T[id].name, element: T[id].element, color: T[id].color, color2: T[id].color2, blurb: '', primary: { name: '', cooldown: 0, cost: 0, dmg: 0 }, alt: { name: '', cooldown: 0, cost: 0, dmg: 0 } };
  const eff = CC.effect;
  CC.effect = (atk, def) => def === 'fable' ? (atk === 'tide' || atk === 'rime' ? CC.STRONG : atk === 'ember' ? 0.5 : 1) : atk === 'fable' ? 1 : eff(atk, T[def] && T[def].as || def); // Sonnet and Haiku have the same weak spots as their small selves

  function setup(p, id) {
    const t = T[id]; p.boss = id; p.maxHp = Math.round(t.hp * lvl().hp * (CC.coop ? TWO : 1)); p.radius = 0.5 * t.scale; p.height = 1.15 * t.scale; p.slowK = t.speed; p.bv = V(); p.stunMax = t.stun * (CC.coop ? 2.4 : 1); p.crabs = [id];
  }
  function reset() {
    for (const m of marks) CC.scene.remove(m.mesh); marks = []; later = [];
    S = { move: null, t: 0, cool: 2, phase: 0, last: '', crush: 0, lava: 0, lavaTo: 0, who: 0, rng: Math.random };
  }

  // ---- warnings painted on the ground
  function mark(x, z, r, time, fn, color) {
    const y = CC.world.surface(x, z) + 0.12, g = new THREE.Group(), M = o => new THREE.MeshBasicMaterial({ color: color || 0xff3a1c, transparent: true, opacity: o, depthWrite: false, depthTest: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.94, r, 40), M(0.85)), fill = new THREE.Mesh(new THREE.CircleGeometry(r, 40), M(0.28));
    g.add(ring, fill); g.rotation.x = -Math.PI / 2; g.position.set(x, y, z); g.renderOrder = 3; ring.renderOrder = fill.renderOrder = 3; CC.scene.add(g);
    marks.push({ mesh: g, fill, t: 0, time, fn, x, z, r });
  }
  function lane(p, len, wide, time) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(wide, len), new THREE.MeshBasicMaterial({ color: 0xff3a1c, transparent: true, opacity: 0.32, depthWrite: false, depthTest: false }));
    g.rotation.set(-Math.PI / 2, 0, p.yaw, 'YXZ'); g.rotation.order = 'YXZ'; g.rotation.set(-Math.PI / 2, p.yaw, 0); g.renderOrder = 3;
    g.position.set(p.pos.x - Math.sin(p.yaw) * len / 2, p.pos.y + 0.25, p.pos.z - Math.cos(p.yaw) * len / 2); CC.scene.add(g);
    marks.push({ mesh: g, fill: null, t: 0, time, fn: null });
  }
  function stepMarks(dt) {
    for (let i = marks.length - 1; i >= 0; i--) {
      const m = marks[i]; m.t += dt; if (m.fill) m.fill.scale.setScalar(Math.min(1, m.t / m.time));
      if (m.t >= m.time) { CC.scene.remove(m.mesh); m.mesh.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); marks.splice(i, 1); if (m.fn) m.fn(); }
    }
    for (let i = later.length - 1; i >= 0; i--) if ((later[i].t -= dt) <= 0) { const f = later[i].fn; later.splice(i, 1); f(); }
  }
  const soon = (t, fn) => later.push({ t, fn });

  // ---- hitting things
  const kindOf = p => p.boss === 'fable' ? 'fire' : 'impact';
  function hurt(p, q, dmg, push, up, from) {
    CC.damage(q, dmg, { owner: p.id, kind: kindOf(p), atk: 'fable', x: from.x, y: from.y, z: from.z });
    if (q.safe > 0) return;
    const x = q.pos.x - from.x, z = q.pos.z - from.z, l = Math.hypot(x, z) || 1, k = q.isHuman ? 0.6 : 1;
    q.vel.x += x / l * push * k; q.vel.z += z / l * push * k; q.vel.y = Math.max(q.vel.y, up * k); q.onGround = false; q.jumped = 0.2;
    if (p.boss === 'fable' && q.wet < 0.5) { q.burn = Math.max(q.burn, 1.5); q.burnOwner = p.id; }
  }
  const foes = p => CC.foes(p).filter(q => q.alive && q.hp > 0);
  const flat = (p, q) => Math.hypot(q.pos.x - p.x, q.pos.z - p.z);
  const low = q => q.pos.y - CC.world.height(q.pos.x, q.pos.z) < 1.1;
  // Smash scenery close by. Returns true if it was rock or steel, which stops a charge
  function crush(p, r, dmg) {
    let solid = false;
    for (const k of CC.bodies.blocks.slice()) {
      if (!k.alive || Math.hypot(k.x - p.pos.x, k.z - p.pos.z) > r + k.half || k.y - k.half > p.pos.y + p.height || k.y + k.half < p.pos.y + 0.3) continue;
      if (k.mat === 'steel' || k.mat === 'stone') solid = true;
      a.set(k.x - p.pos.x, 0, k.z - p.pos.z).normalize(); CC.bodies.hitBlock(k, dmg, a, p.id);
    }
    return solid;
  }
  function stun(p, secs, told) {
    if (p.isRemote && !told) return; // the host decides
    if (CC.coop && !p.isRemote) CC.net.sendAction('boss', { m: 'stun', len: secs });
    S.move = 'stun'; S.t = 0; S.len = secs; p.poise = 0; p.flaming = false; p.vel.x *= 0.1; p.vel.z *= 0.1;
    CC.fx.sparks(p.pos.x, p.pos.y + p.height, p.pos.z, 30, 0xffe08a); CC.fx.shake(0.35); snd('bigboom', p.pos, 0.5, 1.5);
    CC.ui.toast(T[p.boss].name + ' is stunned! Hit it now', '#e3a68d');
  }
  // Called from CC.damage. Returns the damage to take
  function struck(p, amount) {
    if (S.move === 'stun') return amount * 1.6;
    p.poise = (p.poise || 0) + amount; return amount;
  }

  // ---- moves. Each runs until it returns true
  const face = (p, x, z, rate, dt) => { const e = Math.atan2(-(x - p.pos.x), -(z - p.pos.z)) - p.yaw; p.yaw += CC.clamp(Math.atan2(Math.sin(e), Math.cos(e)), -rate * dt, rate * dt); };
  const dirTo = (p, spread = 0) => { const w = p.yaw + spread; return [-Math.sin(w), 0, -Math.cos(w)]; };
  const front = (p, d, up) => [p.pos.x - Math.sin(p.yaw) * d, p.pos.y + up, p.pos.z - Math.cos(p.yaw) * d].map(n => +n.toFixed(3));
  const inside = (x, z, m) => { const o = { x, z }; CC.keepIn(o, m); return o; };
  const POEMS = [['Small crab, big shadow', 'the whole beach leans in to watch', 'your trainer should run'], ['Seventeen small steps', 'every one of them is mine', 'and none of them miss'], ['The tide goes back out', 'it saw how many we are', 'it will not return'], ['One Clawd is a pet', 'forty Clawds are a problem', 'you have a problem']];
  const MOVES = {
    swipe(p, q, dt) {
      p.altGlow = 1; if (S.t < 0.5) face(p, q.pos.x, q.pos.z, 4, dt); p.pitch = S.t < 0.5 ? 0.5 : -0.4;
      if (S.t >= 0.5 && !S.did) {
        S.did = true; snd('throw', p.pos, 1, 0.45); CC.fx.shake(0.15); crush(p, p.radius + 2.6, 160);
        for (const f of foes(p)) if (flat(p.pos, f) < p.radius + 3.4 && f.pos.y < p.pos.y + p.height) { a.set(f.pos.x - p.pos.x, 0, f.pos.z - p.pos.z).normalize(); if (a.x * -Math.sin(p.yaw) + a.z * -Math.cos(p.yaw) > 0.2) hurt(p, f, 12, 15, 5, p.pos); }
        for (let i = -3; i <= 3; i++) { const d = dirTo(p, i * 0.28); CC.fx.dust(p.pos.x + d[0] * 4, p.pos.y + 0.8, p.pos.z + d[2] * 4, 4, T[p.boss].tint); }
      }
      return S.t > 0.95;
    },
    charge(p, q, dt) {
      if (S.t < 0.95) { face(p, q.pos.x, q.pos.z, S.t < 0.7 ? 3 : 0, dt); p.pitch = 0.35; if (S.t > 0.7 && !S.lane) { S.lane = true; lane(p, 20, p.radius * 2, 0.35); snd('rock', p.pos, 1, 0.5); } if (Math.random() < 0.4) CC.fx.dust(p.pos.x, p.pos.y + 0.2, p.pos.z, 2, 0xffffff); S.hit = {}; return false; }
      const d = dirTo(p), sp = 17; p.vel.x = d[0] * sp; p.vel.z = d[2] * sp; p.pitch = -0.2; p.keepVel = true;
      CC.fx.dust(p.pos.x, p.pos.y + 0.2, p.pos.z, 2, p.boss === 'fable' ? 0xff7a2a : 0xffffff);
      if (p.boss === 'fable' && Math.random() < 0.5) CC.world.addFire(p.pos.x, p.pos.z, 1, 3, p.id);
      for (const f of foes(p)) if (!S.hit[f.id] && flat(p.pos, f) < p.radius + f.radius + 0.5 && f.pos.y < p.pos.y + p.height) { S.hit[f.id] = 1; hurt(p, f, 17, 17, 6, p.pos); CC.fx.shake(0.3); snd('thud', p.pos, 1, 0.6); }
      a.set(p.pos.x, 0, p.pos.z);
      if (crush(p, p.radius + 0.45, 500)) { stun(p, 3.4); return false; }
      if (!CC.inside(p.pos.x + d[0] * 0.6, p.pos.z + d[2] * 0.6, 0.4)) { stun(p, 2.2); return false; }
      return S.t > 2.1;
    },
    slam(p, q, dt) {
      if (S.t < 0.35) { face(p, q.pos.x, q.pos.z, 5, dt); p.pitch = 0.4; return false; }
      if (!S.air) {
        const o = inside(q.pos.x + q.vel.x * 0.5, q.pos.z + q.vel.z * 0.5, p.radius), t = 1.05; S.air = true; S.x = o.x; S.z = o.z;
        p.vel.set((o.x - p.pos.x) / t, 14 * t / 2 + (CC.world.height(o.x, o.z) - p.pos.y) / t, (o.z - p.pos.z) / t); p.onGround = false; p.jumped = 0.3; p.keepVel = true;
        mark(o.x, o.z, 4.8, t); snd('jump', p.pos, 1, 0.4); return false;
      }
      p.keepVel = true;
      if (S.t > 0.75 && p.onGround && !S.did) {
        S.did = true; S.end = S.t + 0.55; p.vel.x = p.vel.z = 0; const x = p.pos.x, y = p.pos.y, z = p.pos.z;
        CC.fx.shake(0.6); snd('bigboom', p.pos, 0.9, 0.7); crush(p, 3.6, 400); CC.world.dig(x, z, 2.8, 0.5); CC.bodies.blast(x, y, z, 6, 260);
        for (let i = 0; i < 16; i++) CC.fx.dust(x + Math.cos(i * 0.4) * 3.5, y + 0.3, z + Math.sin(i * 0.4) * 3.5, 4, p.boss === 'fable' ? 0xff7a2a : 0xe8eef0);
        for (const f of foes(p)) { const r = flat(p.pos, f); if (r < 5.2 && low(f)) hurt(p, f, 20 * (1 - r / 5.2 * 0.6), 13, 7, p.pos); }
        if (p.boss === 'fable') CC.world.addFire(x, z, 3.4, 4, p.id);
      }
      return S.did ? S.t > S.end : S.t > 3;
    },
    volley(p, q, dt) {
      face(p, q.pos.x, q.pos.z, 4, dt); p.fireGlow = 1; const n = 3 + S.phase;
      if (S.t > 0.5 && (S.n || 0) < n && S.t > 0.5 + (S.n || 0) * 0.22) {
        S.n = (S.n || 0) + 1; const o = front(p, p.radius + 0.8, p.height * 0.75), type = p.boss === 'fable' ? 'fireball' : 'boulder', sp = type === 'fireball' ? 20 : 30;
        const t = Math.hypot(q.pos.x - o[0], q.pos.z - o[2]) / sp; b.set(q.pos.x + q.vel.x * t * 0.7, q.pos.y + q.height * 0.5 + CC.G * t * t / 2, q.pos.z + q.vel.z * t * 0.7).sub(a.fromArray(o)); b.x += (S.rng() - 0.5) * 3; b.z += (S.rng() - 0.5) * 3; b.normalize();
        CC.weapons.act(p, type, { o, d: [b.x, b.y, b.z] });
      }
      return S.t > 0.9 + n * 0.22;
    },
    element(p, q, dt) { // Opus borrows a move from one of your crabs
      face(p, q.pos.x, q.pos.z, 3, dt); p.altGlow = 1; p.pitch = 0.45;
      const L = [['fissure', 'Earth'], ['wave', 'Water'], ['twister', 'Wind'], ['strike', 'Electricity'], ['well', 'Gravity'], ['frost', 'Ice']];
      if (!S.el) { let i; do i = (S.rng() * L.length) | 0; while (L[i][0] === S.lastEl); S.el = L[i]; S.lastEl = L[i][0]; CC.ui.toast('Opus uses ' + S.el[1].toLowerCase() + '!', '#d97757'); CC.fx.catchRing(p.pos.x, p.pos.y + 1.5, p.pos.z, T.opus.tint); }
      if (S.t > 0.8 && !S.did) {
        S.did = true; const k = S.el[0], o = front(p, p.radius + 1, 0);
        if (k === 'fissure' || k === 'wave') for (const s of [-0.38, 0, 0.38]) CC.weapons.act(p, k, { o, d: dirTo(p, s) });
        else if (k === 'twister') for (const s of S.phase > 1 ? [-0.5, 0.5] : [0]) CC.weapons.act(p, k, { o, d: dirTo(p, s) });
        else if (k === 'frost') for (const s of [-0.3, 0, 0.3]) { const d = dirTo(p, s); CC.weapons.act(p, k, { o: front(p, p.radius + 1, p.height * 0.7), d: [d[0] * 0.97, 0.22, d[2] * 0.97] }); }
        else if (k === 'well') CC.weapons.act(p, k, { at: [q.pos.x, CC.world.height(q.pos.x, q.pos.z), q.pos.z] });
        else for (let i = 0; i < 3 + S.phase; i++) soon(i * 0.45, () => { const f = aimAt(p), g = inside(f.pos.x + f.vel.x * 0.4, f.pos.z + f.vel.z * 0.4, 0.5); mark(g.x, g.z, 2.2, 0.7, null, 0x9fc4ff); CC.weapons.act(p, 'strike', { at: [g.x, CC.world.height(g.x, g.z), g.z] }); });
      }
      return S.t > 1.5;
    },
    nova(p, q, dt) { // a ring that rolls outward: jump over it
      p.pitch = S.t < 0.8 ? 0.5 : -0.3; p.altGlow = 1;
      if (S.t < 0.8) { if (!S.lane) { S.lane = true; mark(p.pos.x, p.pos.z, 4, 0.8); CC.ui.toast('Jump!', '#e3a68d'); } return false; }
      if (!S.did) { S.did = true; S.r = 1.5; S.hit = {}; S.x = p.pos.x; S.z = p.pos.z; CC.fx.shake(0.45); snd('bigboom', p.pos, 0.9, 0.5); }
      S.r += 10.5 * dt; c.set(S.x, p.pos.y, S.z);
      for (let i = 0; i < 5; i++) { const t = Math.random() * 6.283, x = S.x + Math.cos(t) * S.r, z = S.z + Math.sin(t) * S.r; if (!CC.inside(x, z)) continue; const y = CC.world.surface(x, z); if (p.boss === 'fable') { a.set(x, y + 0.2, z); CC.fx.flame(a, b.set(Math.cos(t) * 3, 3.5, Math.sin(t) * 3), 0.8); if (i === 0) CC.world.addFire(x, z, 0.6, 1.2, p.id); } else CC.fx.dust(x, y + 0.3, z, 5, 0xf2f6f8); }
      for (const f of foes(p)) if (!S.hit[f.id] && Math.abs(flat(c, f) - S.r) < 0.8 && low(f) && f.pos.y - CC.world.height(f.pos.x, f.pos.z) < 0.7) { S.hit[f.id] = 1; hurt(p, f, 14, 9, 6, c); }
      return S.r > CC.ARENA * 1.2;
    },
    // ---- Sonnet
    riff(p, q, dt) { // waves of sound along the ground, to a rhythm
      face(p, q.pos.x, q.pos.z, 3.5, dt); p.fireGlow = 1; const n = 3 + S.phase; p.pitch = Math.sin(S.t * 14) * 0.25;
      if (S.t > 0.5 && (S.n || 0) < n && S.t > 0.5 + (S.n || 0) * 0.42) { S.n = (S.n || 0) + 1; CC.weapons.act(p, 'chord', { o: front(p, p.radius + 0.8, 0.2), d: dirTo(p, (S.rng() - 0.5) * 0.3) }); }
      return S.t > 0.9 + n * 0.42;
    },
    beat(p, q, dt) { // three or more rings, one on every beat
      const n = 3 + S.phase, B = 0.72; p.altGlow = 1; p.pitch = Math.sin(S.t / B * Math.PI * 2) * 0.35; if (!S.rings) { S.rings = []; S.n = 0; mark(p.pos.x, p.pos.z, 4, 0.8); CC.ui.toast('Jump to the beat!', '#ffd27a'); }
      if (S.n < n && S.t > 0.8 + S.n * B) { S.n++; S.rings.push({ x: p.pos.x, z: p.pos.z, r: 1.5, hit: {} }); CC.fx.shake(0.3); snd('bigboom', p.pos, 0.8, 0.8 + (S.n % 2) * 0.3); CC.post.shock(p.pos.x, p.pos.y + 0.6, p.pos.z, 5); }
      for (const g of S.rings) { g.r += 10 * dt; c.set(g.x, p.pos.y, g.z); for (let i = 0; i < 5; i++) { const t = Math.random() * 6.283, x = g.x + Math.cos(t) * g.r, z = g.z + Math.sin(t) * g.r; if (CC.inside(x, z)) CC.fx.sparks(x, CC.world.surface(x, z) + 0.35, z, 2, i % 2 ? 0xffd27a : 0xff6fa8); }
        for (const f of foes(p)) if (!g.hit[f.id] && Math.abs(flat(c, f) - g.r) < 0.7 && f.pos.y - CC.world.height(f.pos.x, f.pos.z) < 0.7) { g.hit[f.id] = 1; hurt(p, f, 9, 6, 4, c); } }
      S.rings = S.rings.filter(g => g.r < CC.ARENA * 1.15); return S.n >= n && !S.rings.length;
    },
    solo(p, q, dt) { // beams of light and sound that sweep round like a record
      const n = 2 + S.phase, LEN = 15; p.altGlow = 1; p.pitch = 0.3; if (!S.lane) { S.lane = true; S.way = S.rng() < 0.5 ? 1 : -1; S.a0 = p.yaw + 0.8; S.hit = {}; CC.ui.toast('Guitar solo!', '#ff6fa8'); snd('zap', p.pos, 1, 0.5);
        for (let i = 0; i < n; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, LEN), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xff6fa8 : 0xffd27a, transparent: true, opacity: 0.9 })); CC.scene.add(m); marks.push({ mesh: m, t: 0, time: 5.6, beam: { p, st: S, off: i / n * 6.283, len: LEN } }); } }
      const live = S.t > 0.9; S.ang = S.a0 + S.way * Math.max(0, S.t - 0.9) * (0.95 + S.phase * 0.15);
      if (live) { p.yaw = S.ang; if ((S.tick = (S.tick || 0) + dt) > 0.24) { S.tick = 0; snd('clang', p.pos, 0.35, 0.7 + (S.n = ((S.n || 0) + 1) % 5) * 0.2); }
        for (const f of foes(p)) { if (S.hit[f.id] > S.t || f.pos.y - CC.world.height(f.pos.x, f.pos.z) > 0.85) continue; const x = f.pos.x - p.pos.x, z = f.pos.z - p.pos.z; for (let i = 0; i < n; i++) { const w = S.ang + i / n * 6.283, along = -Math.sin(w) * x - Math.cos(w) * z, off = Math.abs(-Math.sin(w) * z + Math.cos(w) * x); if (along > 0 && along < LEN + 0.5 && off < f.radius + 0.25) { S.hit[f.id] = S.t + 0.7; a.set(p.pos.x, f.pos.y, p.pos.z); hurt(p, f, 10, 6, 5, a); break; } } } }
      return S.t > 5.5;
    },
    bassdrop(p, q, dt) { p.altGlow = 1; p.pitch = S.t < 0.9 ? 0.5 : -0.4; if (!S.lane) { S.lane = true; mark(p.pos.x, p.pos.z, 5, 0.9, null, 0x8fa4f0); } if (S.t > 0.9 && !S.did) { S.did = true; CC.weapons.act(p, 'drop', { o: front(p, 1.6, 0.1), d: dirTo(p) }); } return S.t > 1.7; },
    // ---- Haiku
    brood(p, q, dt) { // the little ones pour out
      face(p, q.pos.x, q.pos.z, 4, dt); p.fireGlow = 1; const n = 5 + S.phase * 3; p.pitch = Math.sin(S.t * 20) * 0.2; if (S.t > 0.35 && (S.n || 0) < n && S.t > 0.35 + (S.n || 0) * 0.1) { const i = S.n = (S.n || 0) + 1, d = dirTo(p, (S.rng() - 0.5) * 1.5); CC.weapons.act(p, 'bop', { o: front(p, p.radius * 0.6, p.height + 0.3), d: [d[0] * 0.8, 0.6, d[2] * 0.8], k: i }); }
      return S.t > 0.8 + n * 0.1;
    },
    downpour(p, q, dt) { // it rains Clawds
      p.pitch = 0.6; p.altGlow = 1; if (S.did) return S.t > 1.6; if (S.t < 0.4) return false; S.did = true; CC.ui.toast('It is raining Clawds!', '#f0a98f'); const n = 9 + S.phase * 4, rng = S.rng, off = Array.from({ length: n * 2 }, () => rng() - 0.5);
      for (let i = 0; i < n; i++) soon(i * 0.17, () => { const f = i % 3 === 0 ? foes(p)[1] || aimAt(p) : aimAt(p), w = i % 3 === 2 ? 12 : 4, g = inside(f.pos.x + f.vel.x * 0.6 + off[i * 2] * w, f.pos.z + f.vel.z * 0.6 + off[i * 2 + 1] * w, 0.6), y = CC.world.surface(g.x, g.z);
        mark(g.x, g.z, 2.1, 1.1, () => { if (!p.alive) return; CC.fx.shake(0.15); snd('thud', { x: g.x, y, z: g.z }, 0.8, 0.8); CC.fx.dust(g.x, y + 0.3, g.z, 12, 0xf0a98f); a.set(g.x, y, g.z); const at = a.clone(); for (const f of foes(p)) if (Math.hypot(f.pos.x - g.x, f.pos.z - g.z) < 2.2 && low(f)) hurt(p, f, 10, 6, 5, at); if (i % 2 === 0) CC.weapons.act(p, 'bop', { o: [g.x, y + 1.2, g.z].map(n => +n.toFixed(2)), d: [0.05, -0.99, 0.05], k: i }); });
        const m = new THREE.Mesh(CC.pals.tiny(), CC.pals.tinyMat()); m.scale.setScalar(3.4); m.position.set(g.x + 6, y + 26, g.z + 4); CC.scene.add(m); marks.push({ mesh: m, t: 0, time: 1.1, fly: { x: g.x, y, z: g.z } }); }); return false;
    },
    poem(p, q, dt) { // five, seven, five. Every syllable lands somewhere
      p.altGlow = 1; p.pitch = 0.3; face(p, q.pos.x, q.pos.z, 2, dt); if (!S.poem) { S.poem = POEMS[Math.floor(S.rng() * POEMS.length) % POEMS.length]; S.n = 0; }
      if (S.n < 3 && S.t > 0.3 + S.n * 1.05) { const i = S.n++, count = [5, 7, 5][i], f = aimAt(p), w = p.yaw + (i === 1 ? 0 : 1.571) + (S.rng() - 0.5) * 0.5, cx = f.pos.x + f.vel.x * 0.5, cz = f.pos.z + f.vel.z * 0.5; CC.ui.toast(S.poem[i], '#fff1dc'); snd('clang', p.pos, 0.5, 0.8 + i * 0.25);
        for (let k = 0; k < count; k++) { const l = (k - (count - 1) / 2) * 2.7, x = cx - Math.sin(w) * l, z = cz - Math.cos(w) * l; if (!CC.inside(x, z, 0.5)) continue; mark(x, z, 1.6, 0.95 + k * 0.05, () => { if (!p.alive) return; const y = CC.world.surface(x, z); CC.explode({ x, y: y + 0.2, z, radius: 1.9, dmg: 11, impulse: 6, kind: 'nitro', atk: 'fable', owner: p.id, plain: true }); CC.fx.dust(x, y + 0.3, z, 8, 0xf58fb0); }, 0xf58fb0); } }
      return S.t > 3.6;
    },
    fuse(p, q, dt) { // everybody climbs on top of each other
      p.altGlow = 1; p.pitch = 0.5; const n = CC.pals.army(p); if (n < 5 && !S.did) return MOVES.brood(p, q, dt); if (S.t > 0.8 && !S.did) { S.did = true; CC.ui.toast('They are stacking up!', '#f0a98f'); CC.weapons.act(p, 'swarm', { o: front(p, p.radius + 1.5, 0), d: dirTo(p), k: n }); } return S.t > 1.6;
    },
    breath(p, q, dt) {
      face(p, q.pos.x, q.pos.z, S.t < 0.7 ? 3 : 0.95, dt); p.pitch = S.t < 0.7 ? 0.5 : -0.1; p.fireGlow = 1;
      if (S.t < 0.7) { if (Math.random() < 0.5) CC.fx.sparks(...front(p, p.radius + 0.4, p.height * 0.5), 2, 0xff8a2a); return false; }
      p.flaming = true; const o = front(p, p.radius + 0.3, p.height * 0.5), R = 12, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      for (let i = 0; i < 4; i++) { a.fromArray(o); const s = (Math.random() - 0.5) * 0.7, w = p.yaw + s; b.set(-Math.sin(w) * 17, -1.2 + Math.random() * 1.5, -Math.cos(w) * 17); CC.fx.flame(a, b, 0.9); }
      for (const f of foes(p)) {
        const x = f.pos.x - p.pos.x, z = f.pos.z - p.pos.z, l = Math.hypot(x, z) || 1; if (l > R || (x * fx + z * fz) / l < 0.92) continue;
        a.fromArray(o); b.set(f.pos.x, f.pos.y + f.height * 0.5, f.pos.z).sub(a); const len = b.length(); b.normalize(); const h = CC.bodies.raycast(a, b, len); if (h && h.block && h.t < len - 0.8) continue; // walls stop it
        CC.damage(f, 19 * dt, { owner: p.id, kind: 'fire', atk: 'fable', x: p.pos.x, y: p.pos.y, z: p.pos.z }); if (f.wet < 0.5) { f.burn = Math.max(f.burn, 1); f.burnOwner = p.id; }
      }
      S.tick = (S.tick || 0) + dt; if (S.tick > 0.18) { S.tick = 0; const k = 3 + Math.random() * 8; CC.world.addFire(p.pos.x + fx * k, p.pos.z + fz * k, 1, 2.2, p.id); a.fromArray(o); b.set(fx, -0.05, fz); const h = CC.bodies.raycast(a, b, R); if (h && h.block) CC.bodies.hitBlock(h.block, 9, b, p.id); }
      return S.t > 3;
    },
    meteors(p, q, dt) {
      p.pitch = 0.6; p.altGlow = 1; if (S.did) return S.t > 1.4; if (S.t < 0.4) return false;
      S.did = true; CC.ui.toast('Meteors!', '#d97757'); const n = 6 + S.phase * 3, rng = S.rng, off = Array.from({ length: n * 2 }, () => rng() - 0.5);
      for (let i = 0; i < n; i++) soon(i * 0.26, () => {
        const f = i % 3 === 0 ? foes(p)[1] || aimAt(p) : aimAt(p), w = i % 3 === 2 ? 9 : 2.5, g = inside(f.pos.x + f.vel.x * 0.6 + off[i * 2] * w, f.pos.z + f.vel.z * 0.6 + off[i * 2 + 1] * w, 0.6);
        const y = CC.world.surface(g.x, g.z); mark(g.x, g.z, 2.6, 1.15, () => { if (p.alive) CC.explode({ x: g.x, y: y + 0.2, z: g.z, radius: 2.7, dmg: 13, impulse: 6, kind: 'fire', owner: p.id }); });
        const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), new THREE.MeshBasicMaterial({ color: 0xff7a2a })); m.position.set(g.x + 6, y + 26, g.z + 4); CC.scene.add(m); marks.push({ mesh: m, t: 0, time: 1.15, fly: { x: g.x, y, z: g.z } });
      });
      return false;
    },
  };
  const RANGE = { swipe: d => d < 5.5 ? 3.5 : 0, charge: d => d > 6 ? 1.6 : 0.3, slam: d => d > 3.5 ? 1.3 : 0.6, volley: d => d > 6 ? 1.2 : 0.2, breath: d => d < 11 ? 1.6 : 0.3, riff: d => d > 4 ? 1.4 : 0.6, solo: d => d < 13 ? 1.3 : 0.3 };

  function prey() { if (!CC.coop) return CC.players.find(q => !q.boss); const L = CC.players.slice(0, 2).filter(q => q.alive); return L.find(q => S && q.id === S.who) || L[0] || CC.players[0]; }
  function aimAt(p) { const me = prey(), h = me.human; return h && h.alive && (me.hp <= 0 || me.down > 0 || S && S.hunt) ? h : me; }
  function pickMove(p, d) {
    const L = T[p.boss].moves[S.phase], W = L.map(m => (m === S.last ? 0.25 : 1) * (RANGE[m] ? RANGE[m](d) : 1)); let r = Math.random() * W.reduce((x, y) => x + y, 0), i = 0;
    while (i < L.length - 1 && (r -= W[i]) > 0) i++;
    S = { cool: 0, phase: S.phase, crush: 0, lava: S.lava, lavaTo: S.lavaTo, lastEl: S.lastEl, hunt: S.hunt, who: S.who, move: L[i], last: L[i], t: 0 };
    const seed = (Math.random() * 1e9) | 0; S.rng = dice(seed); if (CC.coop) CC.net.sendAction('boss', { m: S.move, who: S.who, hunt: S.hunt ? 1 : 0, seed });
  }

  CC.bus.on('net:action', e => { // the friend's screen: start the move the host announced
    const p = CC.coop && CC.players[2], m = e.data; if (e.type !== 'boss' || !p || !p.isRemote || !m || !S || CC.state !== 'play' || !p.alive) return;
    if (m.m === 'stun') return stun(p, CC.clamp(+m.len || 3, 0.5, 5), true);
    if (typeof m.m !== 'string' || !Object.prototype.hasOwnProperty.call(MOVES, m.m)) return;
    S = { cool: 0, phase: S.phase, crush: 0, lava: S.lava, lavaTo: S.lavaTo, lastEl: S.lastEl, hunt: m.hunt === 1, who: m.who === 1 ? 1 : 0, move: m.m, last: m.m, t: 0, rng: dice((+m.seed || 0) | 0) };
  });

  function think(p, dt) {
    const t = T[p.boss]; if (!S) reset();
    // too heavy to be thrown around
    if (!p.keepVel) { p.vel.x = CC.lerp(p.bv.x, p.vel.x, 0.12); p.vel.z = CC.lerp(p.bv.z, p.vel.z, 0.12); p.vel.y = Math.min(p.vel.y, Math.max(p.bv.y, 0) + 0.5); }
    p.keepVel = false; p.burn = p.shock = 0; p.wet = 0; p.stag = 0; p.fireGlow = Math.max(0, p.fireGlow - dt * 4); p.altGlow = Math.max(0, p.altGlow - dt * 4); p.pitch *= 1 - Math.min(1, dt * 6);
    const I = p.input; I.mx = I.mz = 0; I.jump = I.sprint = false; p.flaming = false;
    stepMarks(dt);
    for (const m of marks) if (m.fly) { const k = m.t / m.time; m.mesh.position.set(m.fly.x + 6 * (1 - k), m.fly.y + 26 * (1 - k), m.fly.z + 4 * (1 - k)); m.mesh.rotation.x += dt * 5; if (p.boss === 'legion') m.mesh.rotation.z += dt * 7; else CC.fx.flame(a.copy(m.mesh.position), b.set(1, 2, 1), 0.8); }
    for (const m of marks) if (m.beam) { const e = m.beam, w = (e.st.ang || 0) + e.off; if (S !== e.st || S.move !== 'solo') { m.t = m.time; continue; } const live = S.t > 0.9; m.mesh.visible = S.ang !== undefined; m.mesh.scale.set(live ? 1 + Math.sin(CC.time * 40) * 0.25 : 0.2, live ? 1 : 0.2, 1); m.mesh.rotation.y = w; m.mesh.position.set(p.pos.x - Math.sin(w) * e.len / 2, p.pos.y + 0.5, p.pos.z - Math.cos(w) * e.len / 2); }
    if (S.lava < S.lavaTo) { S.lava = Math.min(S.lavaTo, S.lava + dt * 0.05); CC.world.lava(S.lava); }
    const left = p.hp / p.maxHp, ph = left > 0.62 ? 0 : left > 0.3 ? 1 : 2;
    if (ph > S.phase) {
      S.phase = ph; CC.ui.toast(t.calls[ph - 1], '#d97757'); CC.fx.shake(0.6); snd('thunder', p.pos, 1, 0.7); CC.fx.catchRing(p.pos.x, p.pos.y + 1.5, p.pos.z, t.tint); if (p.boss === 'fable') S.lavaTo += 0.26;
    }
    if (!p.isRemote && p.poise >= p.stunMax && S.move !== 'stun' && p.onGround) stun(p, 3.6); else if (S.move !== 'stun' && !p.isRemote) p.poise = Math.max(0, (p.poise || 0) - dt * 3);

    S.t += dt;
    if (S.move === 'stun') { p.stag = 0.1; p.pitch = -0.3; if (Math.random() < 0.3) CC.fx.sparks(p.pos.x, p.pos.y + p.height, p.pos.z, 1, 0xffe08a); if (S.t > S.len) { S.move = null; S.cool = 0.4; } return; }
    S.huntT = (S.huntT || 0) - dt; if (S.huntT <= 0 && !p.isRemote) { S.huntT = 5; S.hunt = Math.random() < 0.3; }
    const q = aimAt(p), d = Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z);
    if (S.move) { if (MOVES[S.move](p, q, dt) && S.move !== 'stun') { S.move = null; S.cool = t.gap[S.phase] * lvl().gap * (CC.coop ? HURRY : 1) * (0.8 + Math.random() * 0.5); if (!p.isRemote) S.who = Math.random() < 0.5 ? 0 : 1; } return; }
    // stalk
    if (!p.isRemote) { face(p, q.pos.x, q.pos.z, 2.6, dt); if (d > p.radius + 2.6) I.mz = 1; }
    if ((S.crush += dt) > 0.25) { S.crush = 0; crush(p, p.radius + 0.35, 60); }
    if (!p.isRemote && (S.cool -= dt) <= 0) pickMove(p, d);
  }
  const after = p => p.bv.copy(p.vel);

  // How dangerous a spot is for the trainer right now, 0 when it is safe. They read the same warnings you see.
  function covered(p, x, z) { // the same line the fire takes, a little stricter
    const h = prey().human; a.fromArray(front(p, p.radius + 0.3, p.height * 0.5)); b.set(x, CC.world.height(x, z) + h.height * 0.65, z).sub(a); const l = b.length(); b.normalize();
    const t = CC.bodies.raycast(a, b, l); return !!(t && t.block && t.t < l - 0.9);
  }
  function risk(p, x, z) {
    let k = 0; const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz) || 0.01, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), W = CC.world;
    for (const m of marks) if (m.r) { const q = Math.hypot(x - m.x, z - m.z), R = m.r + 1; if (q < R) k += 1 + 3 * (1 - q / R); }
    const along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx), mv = S && S.move;
    if (mv === 'charge') { const R = p.radius + 1.7; if (side < R && along > -1 && along < 26) k += 1 + 3 * (1 - side / R); }
    if (mv === 'breath' && d < 13.5 && along / d > 0.72 && !covered(p, x, z)) k += 1.5 + 8 * (along / d - 0.72) + (13.5 - d) * 0.12;
    if (mv === 'solo') { const n = 2 + S.phase; for (let i = 0; i < n; i++) { const w = (S.ang || p.yaw) + i / n * 6.283 + S.way * 0.25, al = -Math.sin(w) * dx - Math.cos(w) * dz, of = Math.abs(-Math.sin(w) * dz + Math.cos(w) * dx); if (al > 0 && al < 15.5 && of < 1.8) k += 1 + 1.5 * (1 - of / 1.8); } }
    for (const b of CC.bodies.list) { // boulders and fireballs on their way
      if (!b.alive || b.owner !== p.id) continue; const v = Math.hypot(b.vel.x, b.vel.z); if (v < 6) continue;
      const ox = x - b.pos.x, oz = z - b.pos.z, ah = (ox * b.vel.x + oz * b.vel.z) / v, off = Math.abs(ox * b.vel.z - oz * b.vel.x) / v; const w = p.boss === 'fable' ? 3.6 : 2; if (ah > -1 && ah < 16 && off < w) k += 2 * (1 - off / w) + 0.5; // fireballs burst wide
    }
    if (mv !== 'stun') { const R = p.radius + (mv === 'swipe' ? 5 : 4); if (d < R) k += 0.5 + 2.5 * (1 - d / R); }
    if (W.fireAt(x, z) > 0.1) k += 1.2;
    if (CC.map === 'hell' && W.waterDepth(x, z) > 0.02) k += 4;
    if (!CC.inside(x, z, 0.8)) k += 5;
    for (const b of CC.bodies.blocks) if (b.alive && Math.abs(b.x - x) < b.half + 0.55 && Math.abs(b.z - z) < b.half + 0.55) { k += 2.5; break; }
    return k;
  }
  // Will something land on the trainer in the next moment? This is when they dive
  function imminent(p, h) {
    const x = h.pos.x, z = h.pos.z, dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz) || 0.01, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx), mv = S && S.move;
    if (mv === 'swipe' && S.t > 0.3 && S.t < 0.5 && d < p.radius + 3.8) return true;
    if (mv === 'charge' && S.t > 0.9 && side < p.radius + 1.3 && along > 0 && along < p.radius + 5) return true;
    if (mv === 'breath' && S.t > 0.65 && d < 12.5 && along / d > 0.9 && !covered(p, x, z)) return true;
    if (mv === 'nova' && S.did) { const g = Math.hypot(x - S.x, z - S.z) - S.r; if (g > 0 && g < 2.6) return true; }
    if (mv === 'beat' && S.rings) for (const r of S.rings) { const g = Math.hypot(x - r.x, z - r.z) - r.r; if (g > 0 && g < 2.4) return true; }
    if (mv === 'solo' && S.t > 0.85) { const n = 2 + S.phase; for (let i = 0; i < n; i++) { const w = S.ang + i / n * 6.283 + S.way * 0.12, al = -Math.sin(w) * dx - Math.cos(w) * dz, of = Math.abs(-Math.sin(w) * dz + Math.cos(w) * dx); if (al > 0 && al < 15.5 && of < 1) return true; } }
    for (const m of marks) if (m.r && m.time - m.t < 0.22 && Math.hypot(x - m.x, z - m.z) < m.r + 0.6) return true;
    for (const b of CC.bodies.list) {
      if (!b.alive || b.owner !== p.id) continue; const v = Math.hypot(b.vel.x, b.vel.z); if (v < 6) continue;
      const ox = x - b.pos.x, oz = z - b.pos.z, ah = (ox * b.vel.x + oz * b.vel.z) / v; if (ah > 0 && ah < v * 0.2 && Math.abs(ox * b.vel.z - oz * b.vel.x) / v < (p.boss === 'fable' ? 2.6 : 1.6)) return true;
    }
    return false;
  }

  CC.boss = { prey, risk, imminent, level: () => lvl().dmg * (CC.coop ? PAIR : 1), // it has to split its attention between two of you
     setup, reset, think, after, struck, get state() { return S; } };
})();
