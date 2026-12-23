// The trainers: big, talkative, and the whole point of the fight. If yours goes down, you lose.
// Each side's own screen moves its trainer; an online rival's trainer follows the network.
window.CC = window.CC || {};
(() => {
  const CC = window.CC, SCALE = 2.1, HP = 400, POTION = 25, POTION_CD = 18, REACH = 16;
  const a = { x: 0, y: 0, z: 0 }, d = { x: 0, y: 0, z: 0 }, potions = [];
  const LINES = {
    start: ['Go get them!', 'You can do this!', "Let's win this!"],
    hurt: ['Ow!', 'Help me!', "I'm hit!", 'Cover me!'],
    low: ["I can't take much more!", 'Protect me!'],
    faint: ['Oh no!', 'Not my crab!', 'Next one, go!'],
    hit: ['Nice shot!', 'Yes!', 'Keep going!'],
    dodge: ['Whoa!', 'Missed me!', 'Close one!'],
    potion: ['Catch!', 'Drink up!'],
    follow: ['Right behind you!'], heal: ['Patching myself up!', 'Much better!'], found: ['Got one!', 'Come with me!'], cover: ['Taking cover!'], win: ['We did it!'],
  };
  const pick = l => l[(Math.random() * l.length) | 0];

  function make(p, color) {
    const h = CC.makePlayer(p.id + 2, { name: p.name + "'s trainer", crabs: [], isRemote: p.isRemote });
    Object.assign(h, { isHuman: true, side: p.id, owner: p, maxHp: HP, hp: HP, radius: 0.75, height: 1.8 * SCALE, slowK: 0.8, order: 'cover', color });
    h.mesh = CC.crabs.trainer(color); h.mesh.scale.setScalar(SCALE); CC.scene.add(h.mesh);
    h.mesh.traverse(o => { if (o.userData && o.userData.id) o.visible = false; });
    // floating health bar and speech
    const c = h.canvas = document.createElement('canvas'); c.width = 512; c.height = 192;
    h.tex = new THREE.CanvasTexture(c); h.tex.encoding = THREE.sRGBEncoding;
    h.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: h.tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
    h.tag.renderOrder = 20; h.tag.center.set(0.5, 0); CC.scene.add(h.tag);
    p.human = h; spawn(h);
    return h;
  }
  function remove(h) { if (h.shellMesh) { CC.scene.remove(h.shellMesh); h.shellMesh.material.dispose(); } CC.scene.remove(h.mesh); CC.scene.remove(h.tag); h.tex.dispose(); h.tag.material.dispose(); }
  function clear() { potions.forEach(o => CC.scene.remove(o.m)); potions.length = 0; }
  function spawn(h) {
    const s = CC.spawns[h.side], g = CC.map === 'grove', x = (h.side ? -1 : 1) * (g ? 3 : 5), z = s.z * 1.08;
    h.pos.set(x, CC.world.height(x, z), z); h.vel.set(0, 0, 0); h.yaw = s.yaw; h.hp = HP; h.alive = true; h.safe = 1;
    h.burn = h.shock = h.wet = h.debris = 0; h.order = CC.mode === 'boss' ? 'follow' : 'cover'; h.gx = x; h.gz = z; h.think = 0; h.side1 = 0; h.stuck = 0; h.potionCd = 6; h.flee = h.roll = h.rollCd = 0; h.eyes = 0; h.selfCd = 10;
    h.guard = null; h.wall = []; h.watched = false; h.owner.guardCd = 5; h.text = ''; h.textT = 0; h.sayAt = -9; h.key = ''; h.throwT = 0; h.input = CC.blankInput(); h.cheer = 0;
    say(h, 'start');
  }
  function say(h, kind, now) {
    if (!now && CC.time < h.sayAt + 3.5) return;
    h.sayAt = CC.time; h.text = pick(LINES[kind]); h.textT = 2.2;
  }

  // Is the spot screened from the rival crab?
  function hidden(x, z, foe) {
    a.x = foe.pos.x; a.y = foe.pos.y + 1; a.z = foe.pos.z;
    d.x = x - a.x; d.y = CC.world.height(x, z) + 1.2 - a.y; d.z = z - a.z;
    const l = Math.hypot(d.x, d.y, d.z) || 1; d.x /= l; d.y /= l; d.z /= l;
    const t = CC.bodies.raycast(a, d, l); return !!(t && t.block && t.t < l - 0.8);
  }
  function choose(h, foe) {
    const W = CC.world, sg = Math.sign(CC.spawns[h.side].z), me = h.owner;
    let best = -1e9;
    for (let i = 0; i < 9; i++) {
      let x, z;
      if (h.order === 'follow') { // a few steps behind your crab, away from the rival
        const ax = me.pos.x - foe.pos.x, az = me.pos.z - foe.pos.z, l = Math.hypot(ax, az) || 1;
        const side = foe.boss ? (i % 2 ? 1 : -1) * (0.9 + Math.random() * 0.5) : (Math.random() - 0.5) * 0.9, c = Math.cos(side), q = Math.sin(side), R = foe.boss ? 4.2 : 3.6; // beside you, out of the line of fire
        x = me.pos.x + (ax * c - az * q) / l * R; z = me.pos.z + (ax * q + az * c) / l * R;
      } else if (foe.boss) { const A = CC.ARENA * 0.9, t = Math.random() * 6.283, r = A * Math.sqrt(Math.random()); x = Math.cos(t) * r; z = Math.sin(t) * r; // anywhere the boss isn't
      } else { const A = CC.ARENA; x = (Math.random() * 2 - 1) * A * 0.5; z = sg * A * (0.38 + Math.random() * 0.52); }
      if (!CC.inside(x, z, 1.5)) continue;
      if (CC.bodies.blocks.some(b => b.alive && Math.abs(b.x - x) < 1.5 && Math.abs(b.z - z) < 1.5)) continue;
      const r = Math.hypot(x - foe.pos.x, z - foe.pos.z);
      const s = Math.min(r, 18) * (foe.boss ? 0.45 : 0.25) - Math.hypot(x - h.pos.x, z - h.pos.z) * 0.12 + (h.order === 'cover' && hidden(x, z, foe) ? 4 : 0)
        - (h.order === 'follow' ? Math.abs(Math.hypot(x - me.pos.x, z - me.pos.z) - 4) * 0.8 : 0) - (foe.boss && CC.boss.risk ? CC.boss.risk(foe, x, z) * 1.5 : 0)
        - (CC.foam.at(x, z, h.side) ? 6 : 0) - (W.fireAt(x, z) > 0.1 ? 6 : 0) - CC.weapons.tornadoAt(x, z) * 14 - (W.waterDepth(x, z) > (CC.map === 'hell' ? 0.01 : 0.1) ? (CC.map === 'hell' ? 30 : 2) : 0) - (W.height(x, z) < -0.2 ? 8 : 0) + Math.random();
      if (s - (inLine(h, x, z) ? 6 : 0) > best) { best = s - (inLine(h, x, z) ? 6 : 0); h.gx = x; h.gz = z; }
    }
  }

  // Against a boss: get out of marked ground, jump shockwaves, call for a guard and use a potion on themself
  function survive(h, foe, dt) {
    const B = CC.boss, p = h.owner; if (!B.risk) return;
    h.rollCd = Math.max(0, (h.rollCd || 0) - dt); h.roll = Math.max(0, (h.roll || 0) - dt * 2.2);
    if (h.rollCd <= 0 && B.imminent(foe, h)) { // dive out of the way: nothing lands on them for a moment
      h.rollCd = 2;
      if (Math.random() < 0.85) {
        let x = h.ex, z = h.ez; if (!(h.flee > 0)) { const q = h.pos.x - foe.pos.x, r = h.pos.z - foe.pos.z, l = Math.hypot(q, r) || 1, s = Math.random() < 0.5 ? 1 : -1; x = -r / l * s; z = q / l * s; }
        if (!CC.inside(h.pos.x + x * 3, h.pos.z + z * 3, 0.8)) { x = -x; z = -z; }
        h.ex = x; h.ez = z; h.flee = 0.4; h.roll = 1; h.safe = 0.5; h.vel.x = x * 11; h.vel.z = z * 11; say(h, 'dodge', true); CC.fx.dust(h.pos.x, h.pos.y + 0.2, h.pos.z, 6, 0xffffff);
      }
    }
    h.selfCd = Math.max(0, (h.selfCd == null ? 10 : h.selfCd) - dt);
    h.eyes = (h.eyes || 0) - dt;
    if (h.eyes <= 0) {
      h.eyes = 0.12; const now = B.risk(foe, h.pos.x, h.pos.z);
      if (now > 0.4) {
        let best = now - 0.05, on = false;
        for (let i = 0; i < 16; i++) {
          const t = i * 0.3927, x = Math.cos(t), z = Math.sin(t);
          const s = B.risk(foe, h.pos.x + x * 1.3, h.pos.z + z * 1.3) * 0.5 + B.risk(foe, h.pos.x + x * 3.2, h.pos.z + z * 3.2) * 0.5 - (h.flee > 0 ? (x * h.ex + z * h.ez) * 0.25 : 0); // keep going the same way
          if (s < best) { best = s; h.ex = x; h.ez = z; on = true; }
        }
        if (on) { if (!(h.flee > 0)) say(h, 'dodge'); h.flee = 0.2; h.think = Math.min(h.think, 0.3); }
        if (p.hp > 0 && !(p.guardCd > 0) && h.hp < h.maxHp * 0.9 && now > 1.2 && h.pos.distanceTo(p.pos) < GUARD.near) guard(p, true);
      } else if (h.selfCd <= 0 && h.hp < h.maxHp * 0.55 && h.pos.distanceTo(foe.pos) > 6) { // a quiet moment
        h.selfCd = 18; h.hp = Math.min(h.maxHp, h.hp + 60); h.burn = 0; h.throwT = 1; say(h, 'heal', true);
        CC.fx.catchRing(h.pos.x, h.pos.y + 1, h.pos.z, 0xff7fb0); CC.audio.play('catch', { x: h.pos.x, y: h.pos.y, z: h.pos.z });
      }
    }
  }

  // in front of their own crab, where its attacks would hit them
  function inLine(h, x, z) { const p = h.owner; if (!(p.hp > 0) || p.boss) return false; const dx = x - p.pos.x, dz = z - p.pos.z, l = Math.hypot(dx, dz); return l > 0.8 && l < 16 && (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / l > Math.max(0.6, 1 - 1.2 / l); }
  function step(h, dt, live) {
    const I = h.input, foe = CC.players[1 - h.side], W = CC.world;
    h.textT = Math.max(0, h.textT - dt); h.throwT = Math.max(0, h.throwT - dt * 2.5); h.cheer = Math.max(0, h.cheer - dt);
    h.potionCd = Math.max(0, h.potionCd - dt);
    if (h.hurtGlow > 0.95 && h.alive) say(h, h.hp < HP * 0.35 ? 'low' : 'hurt');
    I.mx = I.mz = 0; I.jump = false; stepGuard(h, dt);
    if (h.hurtGlow > 0.95) h.hitAt = CC.time;
    if (h.isRemote || !h.alive || !live || !foe) { CC.stepPlayer(h, dt); return; }

    if (h.owner.out && h.owner === CC.me) { // last stand: you run for it yourself
      const D = h.owner.drive || I; h.yaw = h.owner.yaw; I.mx = D.mx || 0; I.mz = D.mz || 0; I.jump = !!D.jump; I.sprint = !!D.sprint;
      CC.stepPlayer(h, dt); I.sprint = false; return;
    }
    h.think -= dt;
    const danger = CC.map === 'hell' && W.waterDepth(h.pos.x, h.pos.z) > 0.03 || W.fireAt(h.pos.x, h.pos.z) > 0.15 || CC.weapons.tornadoAt(h.pos.x, h.pos.z) > 0.2 || W.chargeAt(h.pos.x, h.pos.z) > 0.1 || CC.foam.at(h.pos.x, h.pos.z, h.side) || inLine(h, h.pos.x, h.pos.z);
    if (h.think <= 0 || (h.hurtGlow > 0.95 && h.think < 1.4) || (danger && h.think < 1.5)) {
      h.think = h.order === 'follow' ? 0.3 : 1.6 + Math.random() * 1.4; choose(h, foe);
    }
    if (h.owner.out) { let bd = 1e9; for (const w of CC.wild) if (w.alive) { const k = Math.hypot(w.x - h.pos.x, w.z - h.pos.z); if (k < bd) { bd = k; h.gx = w.x; h.gz = w.z; } } } // go and find another crab
    if (foe.boss) survive(h, foe, dt);
    // sidestep what is flying at them, though not every time
    if (h.side1 <= 0) for (const b of CC.bodies.list) {
      if (!b.alive || b.owner !== foe.id || b.dodged === h.id) continue;
      const x = h.pos.x - b.pos.x, z = h.pos.z - b.pos.z, r = Math.hypot(x, z), v = Math.hypot(b.vel.x, b.vel.z);
      if (r > 9 || v < 9 || (x * b.vel.x + z * b.vel.z) / (r * v || 1) < 0.9) continue;
      b.dodged = h.id;
      if (Math.random() < (foe.boss ? 0.8 : 0.4)) { const s = Math.random() < 0.5 ? 1 : -1; h.sx = -b.vel.z / v * s; h.sz = b.vel.x / v * s; h.side1 = 0.4; I.jump = Math.random() < 0.4; say(h, 'dodge'); }
      break;
    }
    let wx = h.gx - h.pos.x, wz = h.gz - h.pos.z; const l = Math.hypot(wx, wz);
    const chase = h.order === 'follow' && l > 3.5 && !(h.flee > 0) && !(h.side1 > 0); if (chase) I.sprint = true; // run to keep up
    if (h.flee > 0) { h.flee -= dt; h.side1 = 0; wx = h.ex; wz = h.ez; I.sprint = true; }
    else if (h.side1 > 0) { h.side1 -= dt; wx = h.sx; wz = h.sz; }
    else if (l > 0.7) { wx /= l; wz /= l; } else wx = wz = 0;
    if (CC.map === 'hell' && !h.owner.out && (wx || wz) && W.waterDepth(h.pos.x, h.pos.z) < 0.03 && [0.8, 1.6].some(k => W.waterDepth(h.pos.x + wx * k, h.pos.z + wz * k) > 0.03)) { h.side1 = 0; h.think = Math.min(h.think, 0.25); wx = wz = 0; }
    if (wx || wz) {
      if (Math.hypot(h.vel.x, h.vel.z) < 0.9) h.stuck += dt; else h.stuck = Math.max(0, h.stuck - dt * 2);
      if (h.stuck > 0.25) I.jump = true;
      if (h.stuck > 0.9) { h.stuck = 0; const t = Math.random() * 6.28; h.sx = Math.cos(t); h.sz = Math.sin(t); h.side1 = 0.6; h.think = 0; }
      if (W.height(h.pos.x + wx * 1.2, h.pos.z + wz * 1.2) < W.height(h.pos.x, h.pos.z) - 0.9) I.jump = true; // hop over cracks
    }
    const want = h.flee > 0 || chase && (wx || wz) ? Math.atan2(-wx, -wz) : Math.atan2(-(foe.pos.x - h.pos.x), -(foe.pos.z - h.pos.z)), e = want - h.yaw;
    h.yaw += Math.atan2(Math.sin(e), Math.cos(e)) * Math.min(1, dt * (h.flee > 0 || chase ? 14 : 6));
    const sy = Math.sin(h.yaw), cy = Math.cos(h.yaw);
    I.mx = wx * cy - wz * sy; I.mz = -wx * sy - wz * cy;
    CC.stepPlayer(h, dt); I.sprint = false;
    if (h.owner.isBot && h.owner.hp > 0 && h.owner.hp < 22) potion(h.owner);
    if (h.owner.isBot && h.owner.hp > 0 && h.hitAt > CC.time - 1 && !(h.owner.guardCd > 0) && h.owner.energy >= GUARD.cost && h.pos.distanceTo(h.owner.pos) < GUARD.near) guard(h.owner);
  }

  // Orders and potions
  function order(p) {
    const h = p.human; if (!h || !h.alive) return;
    h.order = h.order === 'cover' ? 'follow' : 'cover'; h.think = 0; say(h, h.order, true);
  }
  function potion(p) {
    const h = p.human, me = p === CC.me; if (!h || !h.alive || p.hp <= 0) return;
    if (h.potionCd > 0) { if (me) CC.ui.toast('Potion ready in ' + Math.ceil(h.potionCd) + ' seconds'); return; }
    if (h.pos.distanceTo(p.pos) > REACH) { if (me) CC.ui.toast('Get closer to your trainer for a potion'); return; }
    if (p.hp > p.maxHp - 5) { if (me) CC.ui.toast('Your crab is healthy'); return; }
    h.potionCd = POTION_CD; CC.weapons.act(p, 'potion', { o: [0, 0, 0], d: [0, 1, 0] });
  }
  // Every crab protects its trainer in its own way: some build a wall, the rest wrap them in their element
  const GUARD = { cost: 35, cd: 13, near: 14, time: 7 };
  const KIND = {
    magna: { name: 'Steel wall', wall: 'steel' }, fault: { name: 'Rock wall', wall: 'stone' }, rime: { name: 'Ice wall', wall: 'ice' },
    tide: { name: 'Water shell', hp: 50 }, ember: { name: 'Ring of fire', hp: 25 }, volt: { name: 'Live fence', hp: 30 }, alka: { name: 'Healing mist', hp: 15 },
    gale: { name: 'Wind shell', hp: 40 }, orbit: { name: 'Gravity shell', hp: 40 }, tempo: { name: 'Time bubble', hp: 35 },
    haiku: { name: 'Clawd pile', hp: 45 }, sonnet: { name: 'Sound shell', hp: 35 }, bloom: { name: 'Healing leaves', hp: 20 }, lumen: { name: 'Light shell', hp: 40 },
  };
  function guard(p, free) { // free: the trainer called for it, so it costs the crab no energy
    const h = p.human, me = p === CC.me, foe = CC.players[1 - p.id]; if (!h || !h.alive || p.hp <= 0) return;
    const no = p.guardCd > 0 ? 'Guard ready in ' + Math.ceil(p.guardCd) + ' seconds' : h.pos.distanceTo(p.pos) > GUARD.near ? 'Get closer to your trainer to guard them' : p.energy < GUARD.cost && !free ? 'Not enough energy to guard' : '';
    if (no) { if (me) CC.ui.toast(no); return; }
    p.guardCd = GUARD.cd; if (!free) p.energy -= GUARD.cost;
    const x = foe.pos.x - h.pos.x, z = foe.pos.z - h.pos.z, l = Math.hypot(x, z) || 1;
    CC.weapons.act(p, 'guard', { o: [+h.pos.x.toFixed(2), +h.pos.y.toFixed(2), +h.pos.z.toFixed(2)], d: [+(x / l).toFixed(3), 0, +(z / l).toFixed(3)], c: CC.crabOf(p) });
  }
  function raise(p, m) { // runs on both screens
    const h = p.human, id = KIND[m.c] ? m.c : CC.crabOf(p), k = KIND[id]; if (!h || !k) return;
    const B = CC.bodies, W = CC.world, dx = m.d[0], dz = m.d[2], col = new THREE.Color(CC.crabById[id].color).getHex();
    if (p === CC.me) CC.ui.toast(k.name + '!', CC.crabById[id].color);
    if (!k.wall) { h.guard = { id, hp: k.hp, max: k.hp, t: GUARD.time, tick: 0, flash: 1 }; CC.fx.catchRing(h.pos.x, h.pos.y + 1, h.pos.z, col); CC.audio.play('wave', { x: h.pos.x, y: h.pos.y, z: h.pos.z, vol: 0.6, rate: 1.4 }); return; }
    // the last wall comes loose: its blocks are yours to throw
    for (const b of (h.wall || [])) if (b.alive) B.loosen(b);
    h.wall = [];
    const half = 0.55;
    for (let i = -2; i <= 2; i++) {
      const t = i * 0.44, c = Math.cos(t), s = Math.sin(t), wx = dx * c - dz * s, wz = dx * s + dz * c, x = m.o[0] + wx * 2.6, z = m.o[2] + wz * 2.6;
      if (!CC.inside(x, z, 0.3)) continue;
      const y = W.height(x, z) - 0.12;
      for (let j = 0; j < 3; j++) {
        const cy = y + half + j * half * 2;
        if (B.blocks.some(b => b.alive && Math.abs(b.x - x) < b.half + half - 0.12 && Math.abs(b.z - z) < b.half + half - 0.12 && Math.abs(b.y - cy) < b.half + half - 0.12)) continue;
        const b = B.addBlock(x, cy, z, half, k.wall); b.hp = b.maxHp = k.wall === 'steel' ? 7 : k.wall === 'ice' ? 60 : 90; h.wall.push(b);
      }
      CC.fx.dust(x, y + 0.6, z, 8, col);
    }
    h.gx = h.pos.x; h.gz = h.pos.z; h.think = 4; CC.fx.shake(0.12);
    CC.audio.play(k.wall === 'steel' ? 'clang' : k.wall === 'ice' ? 'glass' : 'rock', { x: h.pos.x, y: h.pos.y, z: h.pos.z, vol: 1, rate: 0.7 });
  }
  function stepGuard(h, dt) {
    const p = h.owner, g = h.guard; p.guardCd = Math.max(0, (p.guardCd || 0) - dt);
    h.watched = p.hp > 0 && h.alive && Math.hypot(p.pos.x - h.pos.x, p.pos.z - h.pos.z) < 4.5;
    if (!g) return;
    if ((g.t -= dt) <= 0 || !h.alive || (g.hp <= 0 && !h.isRemote)) { if (g.t > 0) CC.audio.play('glass', { x: h.pos.x, y: h.pos.y, z: h.pos.z }); h.guard = null; return; }
    g.flash = Math.max(0, g.flash - dt * 4);
    const foe = CC.players[1 - h.side], W = CC.world, r = foe ? Math.hypot(foe.pos.x - h.pos.x, foe.pos.z - h.pos.z) : 99;
    if (!h.isRemote) {
      if (g.id === 'tide') h.burn = 0;
      if (g.id === 'alka' || g.id === 'bloom') { h.hp = Math.min(h.maxHp, h.hp + 5 * dt); h.burn = 0; }
    }
    if (foe && !foe.isRemote && foe.hp > 0 && r < 4 && (g.id === 'gale' || g.id === 'tide')) { const k = 26 * dt / (r || 1); foe.vel.x += (foe.pos.x - h.pos.x) * k; foe.vel.z += (foe.pos.z - h.pos.z) * k; }
    if (g.id === 'gale' || g.id === 'orbit' || g.id === 'sonnet') for (const b of CC.bodies.list) { // shots bend around them
      if (!b.alive || b.owner !== foe.id) continue; const x = b.pos.x - h.pos.x, z = b.pos.z - h.pos.z, q = Math.hypot(x, z); if (q > 4.5 || q < 0.1) continue;
      const push = (g.id === 'gale' ? 130 : 90) * dt / q; b.vel.x += x * push - z * push * 0.8; b.vel.z += z * push + x * push * 0.8;
    }
    if ((g.tick -= dt) > 0) return; g.tick = 0.6;
    if (g.id === 'ember') for (let i = 0; i < 12; i++) W.addFire(h.pos.x + Math.cos(i * 0.524) * 3, h.pos.z + Math.sin(i * 0.524) * 3, 0.5, 1.1, h.side);
    if (g.id === 'volt' && foe && foe.hp > 0 && r < 5) {
      CC.fx.bolt(new THREE.Vector3(h.pos.x, h.pos.y + 2.4, h.pos.z), new THREE.Vector3(foe.pos.x, foe.pos.y + 0.6, foe.pos.z), { color: 0x9fc4ff, width: 0.08, life: 0.18, branches: 2 });
      CC.audio.play('zap', { x: h.pos.x, y: h.pos.y, z: h.pos.z, vol: 0.6 }); CC.damage(foe, 4, { owner: h.side, kind: 'electric', x: h.pos.x, y: h.pos.y, z: h.pos.z });
    }
  }
  let bubble;
  function shell(h) { // the see-through shell around a guarded trainer
    const g = h.guard;
    if (!g) { if (h.shellMesh) h.shellMesh.visible = false; return; }
    if (!h.shellMesh) { bubble = bubble || new THREE.SphereGeometry(1, 20, 14); h.shellMesh = new THREE.Mesh(bubble, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })); CC.scene.add(h.shellMesh); }
    const m = h.shellMesh, s = 1 + Math.sin(CC.time * 5) * 0.03; m.visible = h.mesh.visible;
    m.material.color.set(CC.crabById[g.id].color).convertSRGBToLinear(); m.material.opacity = (0.13 + 0.14 * g.hp / g.max + g.flash * 0.25) * Math.min(1, g.t);
    m.position.set(h.pos.x, h.pos.y + 2, h.pos.z); m.scale.set(1.9 * s, 2.5 * s, 1.9 * s);
  }
  let geo, mat;
  function throwPotion(p) { // runs on both screens
    const h = p.human; if (!h) return;
    say(h, 'potion', true); h.throwT = 1;
    geo = geo || new THREE.SphereGeometry(0.2, 10, 8); mat = mat || new THREE.MeshBasicMaterial({ color: 0xff7fb0 });
    const m = new THREE.Mesh(geo, mat); CC.scene.add(m);
    potions.push({ p, m, t: 0, x: h.pos.x, y: h.pos.y + 2.2, z: h.pos.z });
    CC.audio.play('throw', { x: h.pos.x, y: h.pos.y + 2, z: h.pos.z });
  }
  function stepPotions(dt) {
    for (let i = potions.length - 1; i >= 0; i--) {
      const o = potions[i], p = o.p; o.t += dt * 1.7; const k = Math.min(1, o.t);
      o.m.position.set(CC.lerp(o.x, p.pos.x, k), CC.lerp(o.y, p.pos.y + 0.6, k) + Math.sin(k * Math.PI) * 1.8, CC.lerp(o.z, p.pos.z, k));
      if (k < 1) continue;
      CC.scene.remove(o.m); potions.splice(i, 1);
      CC.fx.catchRing(p.pos.x, p.pos.y + 0.5, p.pos.z, 0xff7fb0); CC.audio.play('catch', { x: p.pos.x, y: p.pos.y, z: p.pos.z });
      if (!p.isRemote && p.hp > 0) { p.hp = Math.min(p.maxHp, p.hp + POTION); p.burn = 0; if (p === CC.me) CC.ui.toast('+' + POTION + ' health', '#ff7fb0'); }
    }
  }

  function tag(h) {
    const mine = h.owner === CC.me, open = h.owner.open > 0 && h.alive, txt = open ? (h.owner.out ? 'No crabs left!' : 'Double damage!') : h.textT > 0 && h.alive ? h.text : '', q = Math.ceil(h.hp / 2), key = q + txt;
    if (key !== h.key) {
      h.key = key; const g = h.canvas.getContext('2d'); g.clearRect(0, 0, 512, 192);
      const box = (x, y, w, hh, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + hh, r); g.arcTo(x + w, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
      if (txt) {
        g.font = '500 40px "Source Serif 4", Georgia, serif'; const w = Math.min(500, g.measureText(txt).width + 48), x = 256 - w / 2;
        g.fillStyle = open ? '#ffd45e' : '#f4fff9'; box(x, 8, w, 74, 24); g.fill(); g.beginPath(); g.moveTo(240, 80); g.lineTo(256, 106); g.lineTo(272, 80); g.fill();
        g.fillStyle = '#1f1e1d'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 256, 46, 460);
      }
      if (h.alive) {
        g.fillStyle = '#1f1e1d'; box(136, 124, 240, 32, 15); g.fill();
        const w = 228 * h.hp / h.maxHp; if (w > 12) { g.fillStyle = h.color; box(142, 130, w, 20, 9); g.fill(); }
        g.fillStyle = h.color; g.beginPath(); g.moveTo(240, 164); g.lineTo(272, 164); g.lineTo(256, 186); g.fill();
      }
      h.tex.needsUpdate = true;
    }
    const r = CC.camera.position.distanceTo(h.pos), s = CC.clamp(r * 0.3, 3, 11);
    h.tag.scale.set(s, s * 0.375, 1); h.tag.position.set(h.pos.x, h.pos.y + h.height + 0.15 + Math.sin(CC.time * 3) * 0.05, h.pos.z);
    const near = mine && h.alive && Math.hypot(CC.camera.position.x - h.pos.x, CC.camera.position.z - h.pos.z) < 3.4;
    h.mesh.visible = h.tag.visible = !near; // never let your own trainer block the view
  }
  function sync(h) {
    h.mesh.position.copy(h.pos); h.mesh.rotation.y = h.yaw;
    const cheer = h.cheer > 0 && h.onGround ? Math.abs(Math.sin(CC.time * 9)) * 0.35 : 0; h.mesh.position.y += cheer;
    h.mesh.rotation.x = -(h.roll || 0) * 0.9; // the dive
    h.mesh.userData.anim(CC.time, { speed: Math.hypot(h.vel.x, h.vel.z), onGround: h.onGround && !cheer, pitch: h.throwT * 0.5, fire: h.throwT, dead: !h.alive, hurt: h.hurtGlow });
    tag(h); shell(h);
  }

  CC.bus.on('faint', e => { if (e.p.human) say(e.p.human, 'faint', true); });
  CC.targets = () => CC.players.concat(CC.players.map(p => p.human).filter(Boolean));
  CC.marks = p => { const L = CC.foes(p); if (p.human) L.push(p.human); return L; }; // everyone your attacks can hit: your own trainer too
  CC.foes = p => { const q = CC.players[1 - p.id]; return q ? (q.human ? [q, q.human] : [q]) : []; };

  // Whom a computer player goes for: usually the trainer, unless a crab is in its face
  CC.pickTarget = (p, dt) => {
    const q = CC.players[1 - p.id], h = q.human, hard = { easy: 0.35, normal: 0.35, hard: 0.42 }[CC.settings.difficulty] || 0.35;
    p.aimT = (p.aimT || 0) - dt;
    if (!h || !h.alive) return q;
    if (q.hp <= 0 || q.down > 0 || q.open > 0) return h;
    if (p.aimT <= 0) {
      p.aimT = 2.5 + Math.random() * 3;
      const close = Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < 8;
      p.hunt = Math.random() < (close ? hard * 0.5 : hard);
    }
    return p.hunt ? h : q;
  };
  CC.human = { guard, raise, make, remove, clear, spawn, step, sync, order, potion, throwPotion, stepPotions, say, HP };
})();
