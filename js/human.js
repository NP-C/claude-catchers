// The trainers: big, talkative, and the whole point of the fight. If yours goes down, you lose.
// Each side's own screen moves its trainer; an online rival's trainer follows the network.
window.CC = window.CC || {};
(() => {
  const CC = window.CC, SCALE = 2.1, HP = 700; // net.js clamps to the same number
    const LINES = {
    start: ['Go get them!', 'You can do this!', "Let's win this!"],
    hurt: ['Ow!', 'Help me!', "I'm hit!", 'Cover me!'],
    low: ["I can't take much more!", 'Protect me!'],
    faint: ['Oh no!', 'Not my crab!', 'Next one, go!'],
    hit: ['Nice shot!', 'Yes!', 'Keep going!'],
    dodge: ['Whoa!', 'Missed me!', 'Close one!'],
    found: ['Got one!', 'Come with me!'], win: ['We did it!'],
  };
  const pick = l => l[(Math.random() * l.length) | 0];

  function make(p, color) {
    const h = CC.makePlayer(p.id + 2, { name: p.name + "'s trainer", crabs: [], isRemote: p.isRemote });
    Object.assign(h, { isHuman: true, side: p.id, owner: p, maxHp: HP, hp: HP, radius: 0.75, height: 1.8 * SCALE, slowK: 0.8, color });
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
  function remove(h) { CC.scene.remove(h.mesh); CC.scene.remove(h.tag); h.tex.dispose(); h.tag.material.dispose(); }
  function spawn(h) {
    const s = CC.spawnOf(h.side), g = CC.map === 'grove', x = CC.coop ? s.x * 1.8 : (h.side ? -1 : 1) * (g ? 3 : 5), z = s.z * 1.08;
    h.pos.set(x, CC.world.height(x, z), z); h.vel.set(0, 0, 0); h.yaw = s.yaw; h.hp = HP; h.alive = true; h.safe = 1;
    h.burn = h.shock = h.wet = h.debris = 0; h.gx = x; h.gz = z; h.think = 0; h.side1 = 0; h.stuck = 0; h.flee = h.roll = h.rollCd = 0; h.eyes = 0;
    h.watched = false; h.text = ''; h.textT = 0; h.sayAt = -9; h.key = ''; h.throwT = 0; h.input = CC.blankInput(); h.cheer = 0;
    say(h, 'start');
  }
  function say(h, kind, now) {
    if (!now && CC.time < h.sayAt + 3.5) return;
    h.sayAt = CC.time; h.text = pick(LINES[kind]); h.textT = 2.2;
  }

  function choose(h, foe) {
    const W = CC.world, me = h.owner;
    let best = -1e9;
    for (let i = 0; i < 9; i++) {
      // a few steps behind your crab, away from the rival
      const ax = me.pos.x - foe.pos.x, az = me.pos.z - foe.pos.z, l = Math.hypot(ax, az) || 1;
      const side = foe.boss ? (i % 2 ? 1 : -1) * (0.9 + Math.random() * 0.5) : (Math.random() - 0.5) * 0.9, c = Math.cos(side), q = Math.sin(side), R = foe.boss ? 4.2 : 3.6; // beside you, out of the line of fire
      const x = me.pos.x + (ax * c - az * q) / l * R, z = me.pos.z + (ax * q + az * c) / l * R;
      if (!CC.inside(x, z, 1.5)) continue;
      if (CC.bodies.blocks.some(b => b.alive && Math.abs(b.x - x) < 1.5 && Math.abs(b.z - z) < 1.5)) continue;
      const r = Math.hypot(x - foe.pos.x, z - foe.pos.z);
      const s = Math.min(r, 18) * (foe.boss ? 0.45 : 0.25) - Math.hypot(x - h.pos.x, z - h.pos.z) * 0.12
        - Math.abs(Math.hypot(x - me.pos.x, z - me.pos.z) - 4) * 0.8 - (foe.boss && CC.boss.risk ? CC.boss.risk(foe, x, z) * 1.5 : 0)
        - (CC.foam.at(x, z, h.side) ? 6 : 0) - (W.fireAt(x, z) > 0.1 ? 6 : 0) - CC.weapons.tornadoAt(x, z) * 14 - (W.waterDepth(x, z) > (CC.map === 'hell' ? 0.01 : 0.1) ? (CC.map === 'hell' ? 30 : 2) : 0) - (W.height(x, z) < -0.2 ? 8 : 0) + Math.random();
      if (s - (inLine(h, x, z) ? 6 : 0) > best) { best = s - (inLine(h, x, z) ? 6 : 0); h.gx = x; h.gz = z; }
    }
  }

  // Against a boss: get out of marked ground, jump shockwaves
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
      }
    }
  }

  // in front of their own crab, where its attacks would hit them
  function inLine(h, x, z) { const p = h.owner; if (!(p.hp > 0) || p.boss) return false; const dx = x - p.pos.x, dz = z - p.pos.z, l = Math.hypot(dx, dz); return l > 0.8 && l < 16 && (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / l > Math.max(0.6, 1 - 1.2 / l); }
  function step(h, dt, live) {
    const I = h.input, foe = CC.foeOf(h.owner), W = CC.world;
    h.textT = Math.max(0, h.textT - dt); h.throwT = Math.max(0, h.throwT - dt * 2.5); h.cheer = Math.max(0, h.cheer - dt);
    if (h.hurtGlow > 0.95 && h.alive) say(h, h.hp < HP * 0.35 ? 'low' : 'hurt');
    I.mx = I.mz = 0; I.jump = false; stepWatched(h);
    if (h.hurtGlow > 0.95) h.hitAt = CC.time;
    if (h.isRemote || !h.alive || !live || !foe) { CC.stepPlayer(h, dt); return; }

    if (h.owner.out && h.owner === CC.me) { // last stand: you run for it yourself
      const D = h.owner.drive || I; h.yaw = h.owner.yaw; I.mx = D.mx || 0; I.mz = D.mz || 0; I.jump = !!D.jump; I.sprint = !!D.sprint;
      CC.stepPlayer(h, dt); I.sprint = false; return;
    }
    h.think -= dt;
    const danger = CC.map === 'hell' && W.waterDepth(h.pos.x, h.pos.z) > 0.03 || W.fireAt(h.pos.x, h.pos.z) > 0.15 || CC.weapons.tornadoAt(h.pos.x, h.pos.z) > 0.2 || W.chargeAt(h.pos.x, h.pos.z) > 0.1 || CC.foam.at(h.pos.x, h.pos.z, h.side) || inLine(h, h.pos.x, h.pos.z);
    if (h.think <= 0 || (h.hurtGlow > 0.95 && h.think < 1.4) || (danger && h.think < 1.5)) {
      h.think = 0.3; choose(h, foe);
    }
    if (h.owner.out) { let bd = 1e9; for (const w of CC.wild) if (w.alive) { const k = Math.hypot(w.x - h.pos.x, w.z - h.pos.z) + (w.tired ? 0 : 3); if (k < bd) { bd = k; h.gx = w.x + w.dx * 1.2; h.gz = w.z + w.dz * 1.2; } } } // chase down another crab, a tired one if possible
    if (foe.boss) survive(h, foe, dt);
    { const e = CC.dodge(h); if (e) { if (!(h.flee > 0)) say(h, 'dodge'); h.flee = 0.2; h.ex = e.x; h.ez = e.z; } }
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
    const chase = (h.owner.out || l > 3.5) && !(h.flee > 0) && !(h.side1 > 0); if (chase) I.sprint = true; // run to keep up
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
  }

  // Next to their crab, a trainer takes less damage (CC.damage)
  function stepWatched(h) { const p = h.owner; h.watched = p.hp > 0 && h.alive && Math.hypot(p.pos.x - h.pos.x, p.pos.z - h.pos.z) < 4.5; }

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
    tag(h);
  }

  CC.bus.on('faint', e => { if (e.p.human) say(e.p.human, 'faint', true); });
  CC.targets = () => CC.players.concat(CC.players.map(p => p.human).filter(Boolean));
  CC.marks = p => { const L = CC.foes(p); if (p.human) L.push(p.human); return L; }; // everyone your attacks can hit: your own trainer too
  // Co-op: players 0 and 1 are friends and the boss is player 2. CC.coop is null in every other kind of match
  CC.bossFight = () => CC.mode === 'boss' || !!CC.coop;
  CC.foeOf = p => !CC.coop ? CC.players[1 - p.id] : p.boss ? CC.boss.prey() : CC.players[2];
  CC.ally = (id, q) => !!CC.coop && !q.boss && id != null && id < 2 && (q.isHuman ? q.side : q.id) !== id;
  CC.spawnOf = id => !CC.coop ? CC.spawns[id] : id === 2 ? CC.spawns[1] : { x: id ? 3.5 : -3.5, z: CC.spawns[0].z, yaw: 0 };
  CC.foes = p => { if (CC.coop && p.boss) return [0, 1].flatMap(i => [CC.players[i], CC.players[i].human]); const q = CC.foeOf(p); return q ? (q.human ? [q, q.human] : [q]) : []; };

  // Whom a computer player goes for: usually the trainer, unless a crab is in its face
  CC.pickTarget = (p, dt) => {
    const q = CC.foeOf(p), h = q.human, hard = { easy: 0.35, normal: 0.35, hard: 0.42 }[CC.settings.difficulty] || 0.35;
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
  CC.human = { make, remove, spawn, step, sync, say, HP };
})();
