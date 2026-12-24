// Floating islands: every gravity well tears the ground it hits loose and leaves it hanging in the air for the rest of the match.
// Wells close together make each new island higher than the last, so they turn into stairs. A second well on an island lifts it further.
(function () {
  'use strict';
  const CC = window.CC, HALF = 0.55, MAX = 14, STEP = 1.2, TOP = 7;
  const SKIN = { island: 0xf0d79a, grove: 0xa4d47c, snow: 0xf6faff, canyon: 0xe39a68, reef: 0xb4a4ea, hell: 0x8a5a5e };
  let isles = [];
  const alive = i => i.blocks.some(b => b.alive), top = i => i.y + i.rise;
  function drop(i) { for (const b of i.blocks) b.float = false; isles.splice(isles.indexOf(i), 1); } // it comes down as rubble
  function lift(x, z) { // runs on both screens
    const W = CC.world, B = CC.bodies, base = Math.max(W.height(x, z), W.surface(x, z) - 0.6);
    let old = null, bd = 2.6; for (const i of isles) { const l = Math.hypot(i.x - x, i.z - z); if (l < bd) { bd = l; old = i; } }
    if (old) { old.rise = Math.min(old.rise + STEP, Math.max(old.rise, old.base + TOP - old.y)); return old; }
    let want = base + 1.5; for (const i of isles) if (Math.hypot(i.x - x, i.z - z) < 6.5 && top(i) + STEP <= base + TOP) want = Math.max(want, top(i) + STEP);
    const isle = { x, z, base, y: base, rise: want - base, blocks: [], t: 0 }, skin = SKIN[CC.winter ? 'snow' : CC.map] || SKIN.island;
    const put = (px, pz, py, color) => {
      if (!CC.inside(px, pz, 0.6)) return;
      for (const k of B.blocks.slice()) if (k.alive && Math.abs(k.x - px) < k.half + HALF - 0.05 && Math.abs(k.z - pz) < k.half + HALF - 0.05) { if (k.isle === isle) { if (Math.abs(k.y - py) < 1) return; } else if (k.prop || k.float) return; else B.loosen(k); }
      const b = B.addBlock(px, py, pz, HALF, 'stone'); b.hp = b.maxHp = 900; b.color = color; b.float = true; b.isle = isle; isle.blocks.push(b);
    };
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) put(x + i * HALF * 2, z + j * HALF * 2, base - HALF, skin);
    if (!isle.blocks.length) return null;
    put(x, z, base - HALF * 3, 0xa674ff); // the glowing stone that holds it up
    isles.push(isle); while (isles.length > MAX) drop(isles[0]);
    W.dig(x, z, 2.5, 1.4); return isle;
  }
  function step(dt) {
    for (const i of isles.slice()) {
      if (!alive(i)) { isles.splice(isles.indexOf(i), 1); continue; }
      i.t += dt;
      if (i.rise > 0) {
        const d = Math.min(i.rise, 2.4 * dt); i.rise -= d; i.y += d;
        for (const b of i.blocks) if (b.alive) { b.y += d; b.pos.y = b.y; }
        if (Math.floor(i.t * 6) !== Math.floor((i.t - dt) * 6)) { CC.bodies.wakeNear(i.x, i.y + 0.3, i.z, 2.6); CC.fx.dust(i.x + (Math.random() - 0.5) * 3, i.y - 1.2, i.z + (Math.random() - 0.5) * 3, 3, 0xcbb6e8); }
      }
      if (Math.random() < dt * 2.5) CC.fx.sparks(i.x + (Math.random() - 0.5) * 1.4, i.y - 2.3, i.z + (Math.random() - 0.5) * 1.4, 1, 0xc79aff);
    }
  }
  CC.isles = { lift, step, reset: () => { isles = []; }, list: () => isles };
})();
