// Floating chunks: when a gravity well ends it tears pieces out of the ground all over the map. They stay up for the rest of the match.
// Each well takes more pieces and lifts them 2 metres higher than the last one did: 2, 4, 6, 8, 10 and on. A chunk stops at its own height for good, so every well adds a new layer.
(function () {
  'use strict';
  const CC = window.CC, MAX = 640, FULL = 2400, PACE = 24, STEP = 2, BIG = 1.05, SMALL = 0.6;
  const SKIN = { island: 0xf0d79a, grove: 0xa4d47c, snow: 0xf6faff, canyon: 0xe39a68, reef: 0xb4a4ea, hell: 0x8a5a5e };
  let isles = [], level = 0, queue = [];
  const name = (x, z) => Math.round(x * 100) * 10000 + Math.round(z * 100); // the same on both screens
  const alive = i => i.blocks.some(b => b.alive);
  // One chunk whose top ends up `rise` metres above the ground it came from
  function make(x, y, z, rise) {
    const W = CC.world, B = CC.bodies;
    if (B.blocks.length > FULL) return null; // more than the physics can hold
    const isle = { id: name(x, z), x, z, base: y, y, rise, blocks: [], t: 0 }, skin = SKIN[CC.winter ? 'snow' : CC.map] || SKIN.island, turn = Math.sin(x * 12.9 + z * 78.2) * 3;
    for (const k of B.blocks.slice()) if (k.alive && !k.prop && !k.float && Math.abs(k.x - x) < k.half + 1.8 && Math.abs(k.z - z) < k.half + 1.8) B.loosen(k);
    const put = (dx, dy, dz, half, color) => { const b = B.addBlock(x + dx, y + dy, z + dz, half, 'stone'); b.hp = b.maxHp = 900; b.color = color; b.float = true; b.isle = isle; isle.blocks.push(b); };
    put(0, -BIG, 0, BIG, skin); put(Math.cos(turn) * 1.35, -SMALL, Math.sin(turn) * 1.35, SMALL, skin); put(0, -BIG * 2 - 0.35, 0, 0.4, 0xa674ff); // the glowing stone holds it up
    W.dig(x, z, 1.9, 1.2); CC.fx.dust(x, y + 0.3, z, 14, 0xcbb6e8); CC.audio.play('rock', { x, y, z, vol: 0.6, rate: 0.6 }); isles.push(isle); return isle;
  }
  const lift = (x, z) => make(x, CC.world.height(x, z), z, STEP);
  // Where the next well takes its pieces from. Only the thrower's screen picks, then both get the same list
  function pick() {
    const W = CC.world, out = [], n = Math.min(24, 5 + level * 3), A = CC.ARENA, B = CC.bodies;
    for (let t = 0; t < 260 && out.length < n; t++) {
      const x = (Math.random() * 2 - 1) * A * 0.92, z = (Math.random() * 2 - 1) * A * 0.92; if (!CC.inside(x, z, 2)) continue;
      if (out.some(q => Math.hypot(q[0] - x, q[2] - z) < 3.6) || isles.some(i => Math.hypot(i.x - x, i.z - z) < 2.6 && Math.abs(i.y + i.rise - W.height(x, z) - (level + 1) * STEP) < 3.5)) continue;
      if (CC.towers.near(x, z, 2.5) || B.blocks.some(k => k.alive && (k.prop || k.mat === 'steel') && Math.abs(k.x - x) < k.half + 2 && Math.abs(k.z - z) < k.half + 2)) continue;
      out.push([+x.toFixed(2), +W.height(x, z).toFixed(2), +z.toFixed(2)]);
    }
    // There is always room for more: once MAX of them hang up there, the ones farthest from everybody make way
    const over = isles.length + queue.length + out.length - MAX, x = []; if (over > 0) { const who = CC.targets(), gap = i => Math.min(...who.map(q => Math.hypot(q.pos.x - i.x, q.pos.y - i.y, q.pos.z - i.z))); x.push(...isles.map(i => [gap(i), i.id]).sort((a, b) => b[0] - a[0]).slice(0, Math.min(24, over)).map(e => e[1])); }
    return { k: level + 1, c: out, x };
  }
  function rip(m, id) { // runs on both screens
    const k = Math.max(1, Math.min(1e5, m.k | 0)); level = Math.max(level, k); if (!Array.isArray(m.c)) return;
    if (Array.isArray(m.x)) for (const id of m.x) { const i = isles.find(i => i.id === id); if (i) { isles.splice(isles.indexOf(i), 1); for (const b of i.blocks) if (b.alive) CC.bodies.dropStatic(b); } }
    m.c.slice(0, 24).forEach((q, i) => { if (Array.isArray(q) && q.length === 3 && q.every(n => typeof n === 'number' && isFinite(n)) && CC.inside(q[0], q[2]) && Math.abs(q[1]) < 40) queue.push({ t: i * 0.07, q, rise: k * STEP }); });
    if (id != null) CC.foam.react(id, 'rip' + k, 'The ground rises ' + k * STEP + ' metres!', '#c79aff'); CC.fx.shake(0.6);
  }
  function step(dt) {
    queue = queue.filter(e => { if ((e.t -= dt) > 0) return true; make(e.q[0], e.q[1], e.q[2], e.rise); return false; });
    for (let n = isles.length - 1; n >= 0; n--) {
      const i = isles[n]; if (!alive(i)) { isles.splice(n, 1); continue; } i.t += dt;
      if (i.rise > 0) {
        const d = Math.min(i.rise, Math.min(PACE, 1.8 + i.rise * 0.5) * dt); i.rise -= d; i.y += d;
        for (const b of i.blocks) if (b.alive) { b.y += d; b.pos.y = b.y; }
        if (Math.floor(i.t * 6) !== Math.floor((i.t - dt) * 6)) { CC.bodies.wakeNear(i.x, i.y + 0.3, i.z, 2.2); CC.fx.dust(i.x + (Math.random() - 0.5) * 2, i.y - 2.4, i.z + (Math.random() - 0.5) * 2, 2, 0xcbb6e8); }
      }
      if (Math.random() < dt * 0.8) CC.fx.sparks(i.x, i.y - 2.8, i.z, 1, 0xc79aff);
    }
    // gravity is weak beside a chunk: hold jump to drift up its side
    for (const q of CC.targets()) { if (q.isRemote || q.boss || !q.alive || q.hp <= 0 || !q.input || !q.input.jump) continue; for (const i of isles) { const l = Math.hypot(q.pos.x - i.x, q.pos.z - i.z); if (l < 3.6 && q.pos.y < i.y + 0.6 && q.pos.y > i.y - 60) { q.vel.y = Math.min(7.5, q.vel.y + 32 * dt); q.onGround = false; q.jumped = 0.1; if (l < 1.7 + q.radius && q.pos.y < i.y - 0.5) { q.vel.x += (q.pos.x - i.x) / (l || 1) * 26 * dt; q.vel.z += (q.pos.z - i.z) / (l || 1) * 26 * dt; } if (Math.random() < 0.3) CC.fx.sparks(q.pos.x, q.pos.y, q.pos.z, 1, 0xc79aff); break; } } }
  }
  CC.isles = { lift, pick, rip, step, reset: () => { isles = []; queue = []; level = 0; }, list: () => isles, get level() { return level; } };
})();
