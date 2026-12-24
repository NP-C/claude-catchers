// Four reckless crabs: Jinx (random attacks), Boom (bombs that make more bombs), Titan (keeps growing) and Echo (repeats what everyone did).
(() => {
  'use strict';
  const CC = window.CC, { DO, TYPES, act, trace, D, shove, delayed, snd } = CC.weapons.kit;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), eye = new THREE.Vector3(), dir = new THREE.Vector3(), o3 = new THREE.Object3D();
  const GROW = 0.22, MEMORY = 10, REPLAY = 96, FULL = 70; // size per growth; seconds Echo remembers; most attacks in one replay; most full-size blasts in one chain
  let shots = [], waves = [], log = [], main = {}, held = {}, mesh = null;
  const react = (o, k, t, c) => CC.foam.react(o, k, t, c), up = q => q.alive && q.hp > 0, r2 = n => +n.toFixed(2), r3 = n => +n.toFixed(3);
  const mine = (q, id) => (q.isHuman ? q.side : q.id) === id;

  // ---------------------------------------------------------------- borrowing other crabs' attacks
  // How each attack wants to be told where to go: thrown from the eye, sent along the ground, or dropped on a spot
  const LOB = ['boulder', 'shard', 'slug', 'orb', 'dark', 'star', 'glob', 'bouncer', 'bop', 'fireball', 'nitro', 'arc', 'tick', 'vial', 'frost', 'bomb', 'ping'];
  const FLAT = ['chord', 'wave', 'fissure', 'twister', 'drop', 'swarm'], SPOT = ['strike', 'well', 'bramble', 'gusher', 'pad', 'meteor'];
  const ALL = LOB.concat(FLAT, SPOT);
  function make(type, o, d, at, k) {
    if (LOB.includes(type)) return { o: o.map(r3), d: d.map(r3), k };
    if (FLAT.includes(type)) { const l = Math.hypot(d[0], d[2]) || 1, f = [r3(d[0] / l), 0, r3(d[2] / l)]; return { o: [r3(o[0] + f[0] * 0.8), r3(o[1] - 0.9), r3(o[2] + f[2] * 0.8)], d: f, k: type === 'swarm' ? 6 : k }; }
    return { at: at.map(r2), k: 0 };
  }
  const seed = () => 1 + Math.floor(Math.random() * 1e9);
  function look(p) { // where this player is aiming
    CC.eye(p, eye); CC.aim(p, dir); const h = trace(eye, dir, 26, p, 0.3, true), e = { x: h.x, z: h.z }; CC.keepIn(e, 1);
    return { o: [eye.x + dir.x * 0.75, eye.y + dir.y * 0.75, eye.z + dir.z * 0.75], d: [dir.x, dir.y, dir.z], at: [e.x, CC.world.surface(e.x, e.z), e.z] };
  }
  // A borrowed attack hits for its own damage times this. Checked in CC.damage
  CC.BORROW = { jinx: 0.37, echo: 1.3 };

  // ---------------------------------------------------------------- simple thrown things
  function toss(p, m, kind, speed, size, hit, life) {
    const s = CC.bodies.spawn({ shape: 'sphere', size, pos: v.fromArray(m.o), vel: w.fromArray(m.d).multiplyScalar(speed), mat: 'stone', life: life || 5, owner: p.id, tag: kind }); if (!s) return null; s.hidden = true;
    s.onHit = (body, h) => { if (body.done) return; body.done = true; const q = h.other && h.other.input ? h.other : null, at = { x: h.x, y: h.y, z: h.z, nx: h.nx, ny: h.ny, nz: h.nz }; delayed.push({ t: 0, fn: () => { CC.bodies.remove(body); hit(at, q); } }); };
    shots.push({ s, kind, r: size, n: shots.length * 1.7 }); return s;
  }

  // ---------------------------------------------------------------- Boom
  const PIECE = [{ r: 3, k: 0.75, s: 0.27 }, { r: 2.3, k: 0.3, s: 0.19 }, { r: 1.8, k: 0.16, s: 0.14 }];
  function burst(p, h, g, a0) {
    const c = PIECE[g]; CC.explode({ x: h.x, y: h.y + 0.1, z: h.z, radius: c.r, dmg: D('boom', 0) * c.k, impulse: 7 - g * 2, kind: 'nitro', atk: 'boom', owner: p.id, plain: true });
    if (g < 2) for (let i = 0; i < 3; i++) { const a = a0 + i * 2.094, k = 5.5 - g; toss(p, { o: [h.x + Math.cos(a) * 0.4, h.y + 0.6, h.z + Math.sin(a) * 0.4], d: [Math.cos(a) * 0.5, 0.86, Math.sin(a) * 0.5] }, 'bomb', k + 3, PIECE[g + 1].s, e => burst(p, e, g + 1, a0 + i + 1), 6); }
  }
  // A wave of explosions runs across the map. Everything loose goes off, and whatever is steel or bounces survives to do it again
  function stepWaves(dt) {
    waves = waves.filter(q => {
      q.t += dt; const r = q.t * 15; let n = 0;
      for (const o of CC.tricks.state.oils) if (!o.lit && !o.fuse && Math.hypot(o.x - q.x, o.z - q.z) < r) CC.foam.light(o.x, CC.world.surface(o.x, o.z), o.z, 0.2, q.p.id);
      while (q.list.length && q.list[0].l < r && n < 5) {
        const s = q.list.shift().s; if (!s.alive || s.held != null) continue; n++; const x = s.pos.x, y = s.pos.y, z = s.pos.z, keep = s.tag === 'slug' || s.tag === 'ball';
        if (!keep) CC.bodies.remove(s); else { s.vel.set((Math.random() - 0.5) * 16, 9 + Math.random() * 5, (Math.random() - 0.5) * 16); s.owner = q.p.id; s.pw = q.pw; s.hurt = true; CC.bodies.wake(s); }
        if (q.n++ < FULL) CC.withPower(q.pw, () => CC.explode({ x, y: y + 0.1, z, radius: 2.8, dmg: D('boom', 1) * 0.3, impulse: 6, kind: 'nitro', atk: 'boom', owner: q.p.id, plain: true, share: true }));
        else { CC.fx.sparks(x, y, z, 6, 0xffb050); for (const f of CC.marks(q.p)) if (up(f) && Math.hypot(f.pos.x - x, f.pos.y + 0.6 - y, f.pos.z - z) < 2.8) CC.damage(f, D('boom', 1) * 0.12, { pw: q.pw, owner: q.p.id, kind: 'blast', atk: 'boom', foam: true, x, y, z }); }
      }
      return q.list.length && q.t < 9 || q.t < 3.2;
    });
  }

  // ---------------------------------------------------------------- Titan
  const isTitan = p => !p.isHuman && !p.boss && p.hp > 0 && CC.crabOf(p) === 'titan';
  const heft = B => B <= 4 ? Math.sqrt(B) : 2 * Math.pow(4 / B, 0.75); // up to 4x size a smash hits harder; past that it covers so much ground that it thins out
  function stepSize(p, dt) {
    if (p.isHuman || p.boss) return; const want = isTitan(p) ? 1 + GROW * (p.grown || 0) : 1; if (!(p.big > 0)) p.big = 1; if (p.big === want) return;
    p.big += (want - p.big) * Math.min(1, dt * 4); if (Math.abs(p.big - want) < 0.004) p.big = want; p.radius = 0.5 * p.big; p.height = 1.2 * p.big;
  }
  function trample(p, dt) { // too big to go around things
    if (!isTitan(p) || p.big < 1.3 || p.down > 0) return; const B = p.big, sp = Math.hypot(p.vel.x, p.vel.z);
    p.stompT = (p.stompT || 0) + dt * (sp > 1 && p.onGround ? 1 : 0); if (p.stompT > 0.34 + B * 0.05) { p.stompT = 0; snd('thud', p.pos.x, p.pos.y, p.pos.z, Math.min(1, 0.3 + B * 0.12), Math.max(0.4, 1.2 - B * 0.12)); CC.fx.dust(p.pos.x, p.pos.y + 0.2, p.pos.z, 4, 0xc9a070); }
    if (B > 1.7 && (p.bashT = (p.bashT || 0) - dt) <= 0) { p.bashT = 0.2; for (const k of CC.bodies.blocks.slice()) if (k.alive && !k.float && Math.hypot(k.x - p.pos.x, k.z - p.pos.z) < p.radius + k.half + 0.25 && k.y + k.half > p.pos.y + 0.3 && k.y - k.half < p.pos.y + p.height) CC.bodies.hitBlock(k, 30 * B, v.set(k.x - p.pos.x, 0, k.z - p.pos.z).normalize(), p.id); }
    for (const q of CC.foes(p)) if (up(q) && !(q.trodT > CC.time) && Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < p.radius * 0.85 + q.radius * 0.5 && Math.abs(q.pos.y - p.pos.y) < 1.2) { q.trodT = CC.time + 1; const l = Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) || 1; CC.damage(q, 3 + 2 * Math.min(B, 5), { owner: p.id, kind: 'impact', atk: 'titan', x: p.pos.x, y: p.pos.y, z: p.pos.z }); shove(q, [(q.pos.x - p.pos.x) / l, 0, (q.pos.z - p.pos.z) / l], 5 + B, 3); react(p.id, 'trod', 'Squashed!', '#d8a26a'); }
  }

  // ---------------------------------------------------------------- Echo
  const MAIN = ['boulder', 'shard', 'slug', 'orb', 'dark', 'star', 'glob', 'bouncer', 'bop', 'chord', 'vial', 'arc', 'fireball', 'bomb', 'ping'];
  function note(p, type, x, y, z) { log.push({ type, x, y, z, t: CC.time, by: p.id, k: CC.might(p.id) }); if (log.length > 400) log.shift(); if (MAIN.includes(type)) main[p.id] = type; }
  CC.heard = (p, type, m) => { // every attack goes through here as it is made, on both screens
    if (!ALL.includes(type) || m.ghost || CC.crabOf(p) === 'echo' || type === 'meteor' && m.k === 2) return; const o = m.o || m.at; if (Array.isArray(o)) note(p, type, p.pos.x, p.pos.y, p.pos.z);
  };
  function listen(dt) { // attacks you hold down are remembered as short bursts
    for (const p of CC.players) { const t = p.flaming ? 'fireball' : p.jetting ? 'wave' : p.beaming ? 'arc' : p.gusting ? 'twister' : ''; if (!t || p.boss || !up(p)) { held[p.id] = 0; continue; } if (p.flaming) main[p.id] = 'fireball'; else if (p.beaming) main[p.id] = 'arc'; if ((held[p.id] = (held[p.id] || 0) + dt) > (t === 'twister' ? 2 : t === 'wave' ? 1 : 0.6)) { held[p.id] = 0; note(p, t, p.pos.x, p.pos.y, p.pos.z); } }
  }

  // ---------------------------------------------------------------- Jinx
  const CARDS = ['boulder', 'shard', 'slug', 'orb', 'dark', 'star', 'glob', 'bouncer', 'bop', 'chord', 'vial', 'arc', 'fireball', 'nitro', 'bomb', 'wave'];
  const REELS = [['meteor', 'Meteors'], ['twister', 'Tornado'], ['gusher', 'Gusher'], ['bramble', 'Brambles'], ['well', 'Gravity well'], ['strike', 'Lightning'], ['drop', 'Bass drop'], ['frost', 'Ice mountains'], ['fissure', 'Fissure'], ['swarm', 'Giant Clawd'], ['wave', 'Tidal wave'], ['pad', 'Trampoline']];
  function pull(p, type, m, i) { // one prize
    const at = m.at, d = m.d, k = Math.abs(((m.k | 0) + i * 7919) | 0);
    if (type === 'frost') return DO.frost(p, { o: [at[0], at[1] + 5, at[2]], d: [d[0] * 0.05, -0.99, d[2] * 0.05], ghost: 1 });
    if (type === 'fissure' || type === 'wave') { const l = Math.hypot(d[0], d[2]) || 1, a = Math.atan2(d[0] / l, d[2] / l); for (const s of [-0.4, 0, 0.4]) DO[type](p, { o: [m.o[0], m.o[1] - 0.9, m.o[2]], d: [Math.sin(a + s), 0, Math.cos(a + s)], ghost: 1 }); return; }
    if (type === 'strike') { for (let j = 0; j < 5; j++) { const a = k % 7 + j * 1.257, e = { x: at[0] + Math.cos(a) * (j ? 3 : 0), z: at[2] + Math.sin(a) * (j ? 3 : 0) }; CC.keepIn(e, 1); delayed.push({ t: j * 0.2, fn: () => DO.strike(p, { at: [e.x, at[1], e.z] }) }); } return; }
    DO[type](p, Object.assign(make(type, m.o, d, at, k), { ghost: 1 }));
  }

  Object.assign(DO, {
    card(p) { if (p.isRemote) return; const L = look(p), type = CARDS[Math.floor(Math.random() * CARDS.length)]; L.d[1] += type === 'arc' || type === 'slug' || type === 'shard' ? 0 : 0.045; const l = Math.hypot(...L.d); p.card = type; act(p, type, make(type, L.o, L.d.map(n => n / l), L.at, type === 'vial' ? Math.floor(Math.random() * CC.chem.KINDS.length) : seed())); CC.fx.sparks(L.o[0], L.o[1], L.o[2], 5, 0xffd45e); },
    jackpot(p) { if (p.isRemote) return; const L = look(p); act(p, 'spin', { o: L.o.map(r2), d: L.d.map(r3), at: L.at.map(r2), k: seed() }); },
    spin(p, m) { // three reels, the same three on both screens. Two of a kind and every prize there is goes off
      if (!Array.isArray(m.at) || !CC.inside(m.at[0], m.at[2], -1)) return; let s = Math.abs(m.k | 0) || 1; const next = () => { s = (s * 48271) % 2147483647; return s; }; for (let i = 0; i < 4; i++) next();
      const R = [0, 1, 2].map(() => REELS[next() % REELS.length]), win = R[0] === R[1] || R[1] === R[2] || R[0] === R[2]; p.jinxT = CC.time + 8; /* its prizes stay weak even if Jinx is swapped out */ snd('catch', m.o[0], m.o[1], m.o[2], 1, 1.4); for (let i = 0; i < 3; i++) CC.fx.catchRing(m.o[0], m.o[1] + i * 0.4, m.o[2], [0xffd45e, 0xff6fa8, 0x6fd6c2][i]);
      if (p === CC.me || win) CC.ui.toast(win ? 'JACKPOT! EVERYTHING AT ONCE!' : R.map(r => r[1]).join(' + '), win ? '#ffd45e' : '#c9a4ff'); if (win) { CC.fx.shake(0.8); snd('thunder', m.o[0], m.o[1], m.o[2], 1, 0.8); }
      (win ? REELS : R).forEach((r, i) => delayed.push({ t: 0.15 + i * 0.28, fn: () => pull(p, r[0], m, i) }));
    },
    bomb(p, m) { snd('throw', m.o[0], m.o[1], m.o[2], 0.9, 0.8); toss(p, m, 'bomb', 22, PIECE[0].s, h => burst(p, h, 0, Math.abs(m.d[0] * 37 + m.d[2] * 91)), 6); },
    chain(p, m) {
      const x = m.o[0], z = m.o[2], list = CC.bodies.list.filter(s => s.alive && s.held == null && !(s.onHit && !s.hitDone && !s.done && s.tag !== 'ball')).map(s => ({ s, l: Math.hypot(s.pos.x - x, s.pos.z - z) })).sort((a, b) => a.l - b.l);
      waves.push({ p, pw: CC.mint(p.id), x, z, t: 0, n: 0, list }); snd('bigboom', x, m.o[1], z, 1, 0.6); CC.fx.catchRing(x, m.o[1], z, 0xff7a2a); CC.post.shock(x, m.o[1], z, 10); CC.fx.shake(0.5); react(p.id, 'chain', list.length > 30 ? list.length + ' explosions!' : 'Chain reaction!', '#ff9a3c');
      const a0 = Math.atan2(m.d[2], m.d[0]); for (let i = 0; i < 7; i++) { const a = a0 + (i - 3) * 0.32; toss(p, { o: [x, m.o[1] + 0.5, z], d: [Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8] }, 'bomb', 9 + (i % 3) * 3.5, PIECE[1].s, h => burst(p, h, 1, a + 1), 6); }
    },
    smash(p, m) {
      const B = p.big || 1, l = Math.hypot(m.d[0], m.d[2]) || 1, x = m.o[0] + m.d[0] / l * (0.7 + B * 0.9), z = m.o[2] + m.d[2] / l * (0.7 + B * 0.9), y = CC.world.surface(x, z), R = 1.9 + B * 0.9, id = p.id;
      delayed.push({ t: 0.09, fn: () => {
        CC.fx.catchRing(x, y + 0.2, z, 0xd8a26a); CC.post.shock(x, y + 0.4, z, R * 1.4); snd(B > 2 ? 'bigboom' : 'thud', x, y, z, 1, Math.max(0.45, 1.1 - B * 0.12)); for (let i = 0; i < 10; i++) { const a = i * 0.628; CC.fx.dust(x + Math.cos(a) * R * 0.7, y + 0.2, z + Math.sin(a) * R * 0.7, 2, 0xc9a070); } if (CC.me && Math.hypot(CC.me.pos.x - x, CC.me.pos.z - z) < 18) CC.fx.shake(Math.min(0.7, 0.12 + B * 0.07));
        CC.bodies.blast(x, y, z, R * 1.2, 90 * Math.min(B, 6)); CC.pals.launch(x, y, z, R, 6, id, 2.5, id); CC.combos.shatter(x, z, R); if (B > 1.5) CC.world.dig(x, z, R * 0.5, 0.05 * B);
        for (const k of CC.bodies.blocks.slice()) if (k.alive && !k.float && Math.hypot(k.x - x, k.z - z) < R + k.half && k.y - k.half < y + 1 + B) CC.bodies.hitBlock(k, 35 * B, v.set(k.x - x, 0, k.z - z).normalize(), id);
        for (const q of CC.marks(p)) { const r = Math.hypot(q.pos.x - x, q.pos.z - z); if (!up(q) || r > R + q.radius || Math.abs(q.pos.y - y) > 1.6 + B * 0.6) continue; const n = Math.hypot(q.pos.x - m.o[0], q.pos.z - m.o[2]) || 1; CC.damage(q, D('titan', 0) * heft(B) * (1.1 - 0.4 * r / (R + q.radius)), { owner: id, kind: 'impact', atk: 'titan', x: m.o[0], y, z: m.o[2] }); shove(q, [(q.pos.x - m.o[0]) / n, 0, (q.pos.z - m.o[2]) / n], q.isHuman ? 3 + B : 5 + B * 2, 3 + B * 0.5); }
      } });
    },
    enlarge(p) { if (!p.isRemote) act(p, 'bulk', { o: [p.pos.x, p.pos.y, p.pos.z].map(r2), d: [0, 0, 1], k: (p.grown || 0) + 1 }); },
    bulk(p, m) {
      p.grown = Math.max(p.grown || 0, CC.clamp(m.k | 0, 0, 5000)); const B = 1 + GROW * p.grown, x = p.pos.x, y = p.pos.y, z = p.pos.z; if (!p.isRemote && p.hp > 0) { p.hp = Math.min(p.maxHp, p.hp + 8 * CC.might(p.id)); p.vel.y = Math.max(p.vel.y, 4); p.onGround = false; p.jumped = 0.2; }
      CC.fx.catchRing(x, y + 0.4, z, 0xd8a26a); CC.fx.catchRing(x, y + 1.2 * B, z, 0xffe08a); CC.post.shock(x, y + 0.6, z, 3 + B * 2); CC.fx.shake(0.3); snd('bigboom', x, y, z, 0.8, Math.max(0.35, 1.2 - B * 0.1)); if (p === CC.me) CC.ui.toast('Size x' + B.toFixed(1), '#d8a26a'); else if (p.grown % 3 === 0) CC.ui.toast((CC.ally(p.id, CC.me || p) ? "Your friend's" : 'The rival') + ' Titan is ' + B.toFixed(1) + ' times as big!', '#d8a26a');
      for (const q of CC.marks(p)) { const l = Math.hypot(q.pos.x - x, q.pos.z - z) || 1; if (up(q) && !mine(q, p.id) && l < 2.2 + B * 1.2 && Math.abs(q.pos.y - y) < 2 + B) { CC.damage(q, D('titan', 1) * 0.6, { owner: p.id, kind: 'impact', atk: 'titan', x, y, z }); shove(q, [(q.pos.x - x) / l, 0, (q.pos.z - z) / l], 9, 5); } }
    },
    ping(p, m) { snd('zap', m.o[0], m.o[1], m.o[2], 0.5, 1.4); toss(p, m, 'ping', 34, 0.2, (h, q) => { CC.fx.catchRing(h.x, h.y, h.z, 0x7fe0d4); if (q) { CC.damage(q, D('echo', 0), { owner: p.id, kind: 'echo', atk: 'echo', x: m.o[0], y: h.y, z: m.o[2] }); shove(q, m.d, 4, 1); } }, 4); },
    parrot(p) { // whatever your rival last attacked with
      if (p.isRemote) return; const f = CC.foeOf(p), L = look(p), type = f && main[f.id] || 'ping'; L.d[1] += type === 'arc' || type === 'slug' || type === 'shard' || type === 'ping' ? 0 : 0.045; const l = Math.hypot(...L.d); act(p, type, make(type, L.o, L.d.map(n => n / l), L.at, type === 'vial' ? Math.floor(Math.random() * CC.chem.KINDS.length) : seed())); CC.fx.sparks(L.o[0], L.o[1], L.o[2], 4, 0x7fe0d4);
    },
    replay(p) { // the last ten seconds of everyone's attacks, all at once, from where they were made and all at your rival
      if (p.isRemote) return; let L = log.filter(e => e.t > CC.time - MEMORY).slice(-REPLAY); const own = CC.foes(p).filter(up); if (!own.length) return;
      while (L.length < 5) L.push({ type: 'ping', x: p.pos.x + (Math.random() - 0.5) * 8, z: p.pos.z + (Math.random() - 0.5) * 8 }); // a quiet moment echoes too
      const out = L.map((e, i) => { const q = own[i % own.length], n = SPOT.includes(e.type) ? 3 : 1.2, t = { x: q.pos.x + (Math.random() - 0.5) * n, z: q.pos.z + (Math.random() - 0.5) * n }; CC.keepIn(t, 0.8); return [ALL.indexOf(e.type), r2(e.x), r2(e.z), r2(t.x), r2(t.z), Math.floor(Math.random() * 1e5), +(e.k === undefined ? 1 : e.k).toFixed(4)]; });
      for (let i = 0; i < out.length; i += 24) act(p, 'again', { o: [p.pos.x, p.pos.y, p.pos.z].map(r2), d: [0, 0, 1], l: out.slice(i, i + 24), k: out.length, i });
    },
    again(p, m) {
      if (!Array.isArray(m.l)) return; if (!m.i) { CC.fx.catchRing(m.o[0], m.o[1] + 0.6, m.o[2], 0x7fe0d4); CC.post.shock(m.o[0], m.o[1] + 0.6, m.o[2], 12); snd('wave', m.o[0], m.o[1], m.o[2], 1, 1.7); CC.ui.toast(p === CC.me ? (m.k | 0) + ' attacks, all over again!' : 'Echo replays ' + (m.k | 0) + ' attacks!', '#7fe0d4'); }
      m.l.slice(0, 24).forEach((e, i) => {
        if (!Array.isArray(e) || e.length !== 7 || !e.every(n => Number.isFinite(n)) || !CC.inside(e[1], e[2], -1) || !CC.inside(e[3], e[4], -1)) return; const type = ALL[e[0] | 0]; if (!type) return;
        delayed.push({ t: 0.2 + ((m.i | 0) + i) * 0.025, fn: () => {
          const W = CC.world, y = W.surface(e[1], e[2]) + 1.6, ty = W.surface(e[3], e[4]), dx = e[3] - e[1], dz = e[4] - e[2], l = Math.hypot(dx, dz) || 1, sp = CC.bot && CC.bot.ballistics && CC.bot.ballistics[type] ? CC.bot.ballistics[type].v : 40, t = l / sp; let d = [dx, ty + 0.7 - y + (type === 'arc' || type === 'orb' ? 0 : CC.G * t * t / 2), dz]; const n = Math.hypot(...d) || 1; d = d.map(q => q / n);
          CC.fx.catchRing(e[1], y - 0.6, e[2], 0x7fe0d4); const a = make(type, [e[1] + d[0], y, e[2] + d[2]], d, [e[3], ty, e[4]], type === 'vial' ? e[5] % 8 : e[5]); a.ghost = 1; const was = CC.mint(p.id); CC.withPower({ id: p.id, k: was.k * CC.clamp(e[6], 0, 1), b: 'echo' }, () => DO[type](p, a));
        } });
      });
    },
  });
  Object.assign(TYPES, { jinx: ['card', 'jackpot'], boom: ['bomb', 'chain'], titan: ['smash', 'enlarge'], echo: ['parrot', 'replay'] });

  function step(dt) {
    shots = shots.filter(f => f.s.alive); stepWaves(dt); listen(dt); if (log.length && log[0].t < CC.time - MEMORY - 1) log.shift();
    for (const p of CC.players) { stepSize(p, dt); trample(p, dt); }
    for (const f of shots) if (f.kind === 'bomb' && Math.random() < 0.5) CC.fx.sparks(f.s.pos.x, f.s.pos.y + f.r, f.s.pos.z, 1, 0xffb050);
  }
  function reset() { shots = []; waves = []; log = []; main = {}; held = {}; for (const p of CC.players) { p.grown = 0; p.big = 1; p.jinxT = 0; p.stompT = p.bashT = 0; if (!p.boss) { p.radius = 0.5; p.height = 1.2; } for (const q of [p, p.human]) if (q) q.trodT = 0; } }

  // ---------------------------------------------------------------- drawing
  const lin = c => new THREE.Color(c).convertSRGBToLinear(), INK = lin('#2c2a33'), FUSE = lin('#ffb03c'), RED = lin('#d8432f'), TEAL = lin('#7fe0d4'), PALE = lin('#e6fffb');
  function sync() {
    if (!CC.scene || !mesh && !shots.length) return; if (!mesh) { mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 1600); mesh.frustumCulled = false; mesh.setColorAt(0, INK); CC.scene.add(mesh); }
    let n = 0; const T = CC.time, put = (x, y, z, s, a, c) => { if (n >= 1600) return; o3.position.set(x, y, z); o3.rotation.set(a, a * 1.3, 0); o3.scale.setScalar(s); o3.updateMatrix(); mesh.setMatrixAt(n, o3.matrix); mesh.setColorAt(n++, c); };
    for (const f of shots) { const p = f.s.pos, a = T * 8 + f.n; if (f.kind === 'bomb') { put(p.x, p.y, p.z, f.r * 1.8, a, INK); put(p.x, p.y, p.z, f.r * 1.5, a + 0.8, RED); put(p.x, p.y + f.r * 1.3, p.z, f.r * (0.6 + 0.3 * Math.sin(T * 30)), a, FUSE); } else { put(p.x, p.y, p.z, f.r * 1.5, a, TEAL); for (let i = 0; i < 3; i++) { const k = a + i * 2.09; put(p.x + Math.cos(k) * f.r * 1.6, p.y, p.z + Math.sin(k) * f.r * 1.6, f.r * 0.6, -a, PALE); } } }
    mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  CC.chaos = { step, sync, reset, get state() { return { shots, waves, log, main }; } };
})();
