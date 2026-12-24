// Trainers: movement, health and the state effects of water, fire and charge.
window.CC = window.CC || {};
(() => {
  const CC = window.CC;
  const nrm = { x: 0, y: 1, z: 0 }, wv = { x: 0, z: 0 };

  CC.makePlayer = (id, opts) => ({
    id, name: opts.name || 'Rival', pos: new THREE.Vector3(), vel: new THREE.Vector3(),
    yaw: 0, pitch: 0, hp: CC.MAXHP, maxHp: CC.MAXHP, hpOf: opts.crabs.map(() => CC.MAXHP), slowK: 1, down: 0, safe: 0, swapCd: 0, pop: 0, debris: 0,
    alive: true, onGround: true, radius: 0.5, height: 1.2,
    crabs: opts.crabs.slice(), cur: 0, energy: 100, burn: 0, burnOwner: null, shock: 0, wet: 0,
    isBot: !!opts.isBot, isLocal: !!opts.isLocal, isRemote: !!opts.isRemote,
    score: 0, nets: 1, netTimer: 0, input: CC.blankInput(), muzzle: new THREE.Vector3(), rig: null,
    cds: {}, cool: { primary: 0, alt: 0 }, fireGlow: 0, altGlow: 0, stepAcc: 0, hurtGlow: 0, lastHitBy: '',
  });
  CC.EYE = 0.95;
  CC.OPEN = 6; // seconds a trainer takes double damage after their crab faints
  // Swapping is a commitment: stand by your trainer, hold off attacking, and do not get hit
  CC.SWAP = { near: 9, time: 1.6, cd: 15, fail: 4, hurt: 5 };
  CC.swapBlock = (p, i) => { // why slot i cannot be sent out now, or ''
    if (p.hpOf[i] <= 0) return CC.crabById[p.crabs[i]].name + ' is out for this match';
    if (p.swapCd > 0) return 'You can swap again in ' + Math.ceil(p.swapCd) + ' seconds';
    const h = p.human;
    if (h && Math.hypot(h.pos.x - p.pos.x, h.pos.z - p.pos.z) > CC.SWAP.near) return 'Get next to your trainer to swap';
    return '';
  };
  CC.blankInput = () => ({ mx: 0, mz: 0, jump: false, sprint: false, fire: false, alt: false, net: false, grab: false, swap: -1 });

  CC.eye = (p, out) => { out.x = p.pos.x; out.y = p.pos.y + CC.EYE * (p.big > 1 ? p.big : 1); out.z = p.pos.z; return out; };
  CC.aim = (p, out) => {
    const c = Math.cos(p.pitch);
    out.x = -Math.sin(p.yaw) * c; out.y = Math.sin(p.pitch); out.z = -Math.cos(p.yaw) * c;
    return out;
  };

  // Send out the crab in slot i
  CC.sendOut = (p, i) => {
    if (p.hp > 0) p.hpOf[p.cur] = p.hp;
    p.cur = i; p.hp = p.hpOf[i]; p.burn = p.shock = p.chill = 0; p.pop = 0; p.swapT = 0.4; p.swapCd = CC.SWAP.cd; p.swapWait = 0;
  };
  const nextUp = p => p.crabs.findIndex((_, i) => p.hpOf[i] > 0);

  CC.spawnPlayer = p => {
    const s = CC.spawnOf(p.id);
    p.hpOf = p.crabs.map(() => p.maxHp); p.boost = p.foamHit = 0; p.cur = 0; p.swapWait = 0; p.pick = -1; p.chill = p.stag = p.stagCd = p.slowT = p.poise = 0; p.sinceHit = 9; p.hold = null; p.out = false; p.open = p.down = p.swapCd = p.pop = p.debris = 0; p.safe = 1;
    p.pos.set(s.x, CC.world.height(s.x, s.z), s.z);
    p.vel.set(0, 0, 0);
    p.yaw = s.yaw; p.pitch = 0; p.hp = p.maxHp; p.alive = true; p.energy = 100;
    p.burn = p.shock = p.wet = 0; p.nets = 1; p.netTimer = 0; p.cds = {}; p.cool.primary = p.cool.alt = 0;
    p.burnOwner = null; p.magnet = false; p.lastHitBy = '';
    p.input = CC.blankInput();
    if (p.human) CC.human.spawn(p.human);
  };

  const BY_KIND = { fire: 'ember', water: 'tide', earth: 'fault', electric: 'volt', ice: 'rime', wind: 'gale', gravity: 'orbit', swarm: 'haiku', sound: 'sonnet', plant: 'bloom', light: 'lumen', tar: 'slick', bounce: 'jelly', shadow: 'shade', star: 'comet', echo: 'echo' };

  // A knockout leaves that side's trainer open, and pumps up the crab that is still standing
  function faint(p) {
    p.open = CC.OPEN;
    const q = CC.foeOf(p);
    if (q && !q.isRemote && q.alive && q.hp > 0 && !CC.coop) { /* a boss would never go down with two of you losing crabs */ q.hp = Math.min(q.maxHp, q.hp + 20); q.energy = 100; q.burn = 0; }
    CC.bus.emit('faint', { p, id: CC.crabOf(p) });
  }

  // Hits push a crab back, and enough of them at once stagger it: no attacking for a moment
  CC.STAGGER = { need: 11, time: 0.55, immune: 2.6 };
  function deter(p, amount, src) {
    const q = CC.foeOf(p), x = src.x != null ? src.x : q ? q.pos.x : p.pos.x, z = src.z != null ? src.z : q ? q.pos.z : p.pos.z;
    const dx = p.pos.x - x, dz = p.pos.z - z, l = Math.hypot(dx, dz) || 1;
    p.vel.x += dx / l * amount * 0.38; p.vel.z += dz / l * amount * 0.38; p.slowT = Math.max(p.slowT || 0, 0.3);
    if (p.stagCd > 0) return;
    if ((p.poise = (p.poise || 0) + amount) < CC.STAGGER.need) return;
    p.poise = 0; p.stag = CC.STAGGER.time; p.stagCd = CC.STAGGER.immune;
    p.vel.x += dx / l * 5; p.vel.z += dz / l * 5; p.vel.y += 2.5; p.onGround = false; p.jumped = 0.2;
    CC.fx.sparks(p.pos.x, p.pos.y + 1, p.pos.z, 10, 0xffe08a);
    if (p === CC.me) CC.ui.toast('Staggered!', '#d97757');
  }

  // The victim's own screen decides its health; hits on a remote player only show a marker here.
  CC.BOSSHIT = 0.29; // share of a boss's damage that reaches a trainer, now that nothing heals them
  CC.damage = (p, amount, src) => {
    if (!p || !p.alive || CC.state !== 'play' && CC.state !== 'menu' || !(amount > 0)) return;
    const owner = src && src.owner != null ? src.owner : null;
    const ownerId = owner && typeof owner === 'object' ? owner.id : owner;
    const own = p.isHuman && ownerId === p.side; // your attacks do everything to your own trainer that they do to the rival's, at half damage
    if (p.down > 0 || p.safe > 0 || p.hp <= 0 || CC.ally(ownerId, p)) return; // friends in co-op cannot hurt each other
    if (src.debris) { // flying scrap shares one budget, so a pile is not a one-shot
      amount = Math.min(amount, (src.flung ? 26 : 14) - p.debris); if (amount <= 0) return; p.debris += amount;
    }
    if (src.foam) { amount = Math.min(amount * 0.8, 20 - (p.foamHit || 0)); if (amount <= 0) return; p.foamHit = (p.foamHit || 0) + amount; } // a chain of foam blasts shares one budget
    const from = CC.players[ownerId]; if (from && from.boss && from !== p) amount *= CC.boss.level() * (p.isHuman ? CC.BOSSHIT : 1); // a trainer running beside you should be able to last
    const atk = src.atk || BY_KIND[src.kind], eff = atk ? CC.effect(atk, CC.crabOf(p)) : 1;
    amount *= eff;
    if (from && from !== p && !from.isHuman && !from.boss) { const pw = src.pw || CC.power, c = pw && pw.id === ownerId && pw.b || (from.jinxT > CC.time ? 'jinx' : CC.crabOf(from)), k = CC.BORROW[c]; if (k && atk !== c) amount *= k; } // Jinx and Echo hit with other crabs' attacks
    if (p.big > 1 && !p.isHuman) amount /= Math.sqrt(p.big); // a big Titan shrugs things off
    if (p.isHuman) {
      if (own) amount *= 0.5;
      if (p.owner.open > 0 && !(p.owner.out && from && from.boss)) amount *= 2; // chasing a new crab with a boss about is hard enough
      if (p.watched && !own) amount *= 0.7; // your crab is right there
    }
    if (from && from !== p && !src.nibble && (src.pw || src.x != null) && src.kind !== 'fall') { const pw = src.pw || CC.power; amount *= pw && pw.id === ownerId ? pw.k : CC.punch(from); } // potions and Overclock trade power for speed
    if (p.boss) { if (ownerId === p.id || src.kind === 'fall') return; amount = CC.boss.struck(p, amount); }
    if (ownerId === p.id && src.kind !== 'fall') amount *= src.chem ? 0.9 : 0.5; // chemistry does not care who made it
    if (CC.me && ownerId === CC.me.id && p !== CC.me && !own) {
      CC.game.dealt(p, amount, src, eff);
    }
    if (p.isRemote) return;
    p.hp -= amount; p.sinceHit = src.nibble ? Math.min(p.sinceHit, 2.5) : 0; // healing starts a second after the last nibble
    if (!p.isHuman && !p.boss && ownerId !== p.id && src.kind !== 'fall' && !src.nibble) deter(p, amount, src);
    p.hurtGlow = 1;
    p.lastHitBy = src.kind;
    if (p === CC.me && CC.state === 'play') {
      let ang = null;
      if (src.x != null) ang = p.yaw - Math.atan2(-(src.x - p.pos.x), -(src.z - p.pos.z));
      CC.ui.hurt(amount, ang);
      if (amount > 2.5) { CC.audio.play('hurt', { vol: Math.min(1, amount / 14) }); CC.fx.shake(Math.min(0.4, amount / 40)); }
    }
    if (p.isHuman) {
      if (p.owner === CC.me && CC.state === 'play' && !src.nibble && !(p.warnAt > CC.time - 7)) { p.warnAt = CC.time; CC.ui.toast(own ? 'You are hurting your own trainer!' : 'Your trainer is under attack!'); }
      if (p.hp <= 0) { p.hp = 0; p.alive = false; p.owner.alive = false; CC.bus.emit('death', { p: p.owner, kind: src.kind, owner: ownerId }); }
      return;
    }
    if (p.boss) { if (p.hp <= 0) { p.hp = p.hpOf[0] = 0; p.alive = false; CC.bus.emit('death', { p, kind: src.kind, owner: ownerId }); } return; }
    if (p.hp <= 0) {
      if (CC.mode === 'practice' && p.isLocal) { p.hp = p.maxHp; return; }
      p.hp = 0; p.hpOf[p.cur] = 0;
      faint(p);
      p.down = 2.5; p.swapWait = 0; p.pick = -1; // out for good
    } else if (p.swapWait > 0 && ownerId !== p.id && !src.nibble && (p.swapHurt += amount) >= CC.SWAP.hurt) {
      p.swapWait = 0; p.swapCd = CC.SWAP.fail;
      if (p === CC.me) { CC.ui.toast('Swap interrupted!', '#d97757'); CC.audio.play('empty', {}); }
    }
  };

  // Cold slows; cold on wet freezes solid for a moment
  CC.freeze = (p, secs) => {
    if (p.isRemote || p.safe > 0) return;
    if (p.boss) { p.chill = Math.max(p.chill || 0, secs * 0.6); return; }
    if (p.wet > 0.35 && !(p.iceCd > CC.time)) { p.iceCd = CC.time + 5; p.stag = 1.3; p.stagCd = 3; p.wet = 0; p.vel.x = p.vel.z = 0; CC.fx.dust(p.pos.x, p.pos.y + 0.7, p.pos.z, 18, 0xdff6ff); CC.audio.play('glass', { x: p.pos.x, y: p.pos.y, z: p.pos.z, rate: 0.6 }); if (p === CC.me) CC.ui.toast('Frozen solid!', '#7fcdf0'); }
    p.chill = Math.max(p.chill || 0, secs); p.burn = 0;
  };

  // Walking or jumping into a wall of earth used to carry you straight up it. Now you creep up at CLIMB metres a second and slide along the rest.
  const STEEP = 0.7, CLIMB = 1.2;
  function climb(p, dt, was) {
    const W = CC.world, dx = p.vel.x * dt, dz = p.vel.z * dt, l = Math.hypot(dx, dz); if (l < 1e-4) return;
    const up = W.height(p.pos.x, p.pos.z) - Math.max(was, p.pos.y); if (up <= CLIMB * dt || (W.height(p.pos.x, p.pos.z) - was) / l < 0.95 || CC.combos.iceAt(p.pos.x, p.pos.z)) return;
    W.normal(p.pos.x, p.pos.z, nrm); const g = Math.hypot(nrm.x, nrm.z); if (g < 0.01) return;
    const gx = nrm.x / g, gz = nrm.z / g, into = -(dx * gx + dz * gz); if (into <= 0) return;
    const cut = into * (1 - CC.clamp(CLIMB * dt / up, 0, 1)); p.pos.x += gx * cut; p.pos.z += gz * cut;
  }
  CC.stepPlayer = (p, dt) => {
    const I = p.input, W = CC.world;
    p.hurtGlow = Math.max(0, p.hurtGlow - dt * 3);
    const depth = p.boss ? 0 : W.waterDepth(p.pos.x, p.pos.z), hell = CC.map === 'hell'; // bosses wade straight through
    const ground = W.height(p.pos.x, p.pos.z);
    const inWater = p.pos.y < ground + depth - 0.05;
    const sub = inWater ? CC.clamp(ground + depth - p.pos.y, 0, 1.8) : 0;
    p.pop = Math.min(1, p.pop + dt * 3.2);
    p.debris = Math.max(0, p.debris - 12 * dt); p.foamHit = Math.max(0, (p.foamHit || 0) - 12 * dt);
    p.safe = Math.max(0, p.safe - dt);
    p.open = Math.max(0, (p.open || 0) - dt);
    if (p.crabs.length) { p.out = CC.standing(p) === 0; if (p.out) p.open = Math.max(p.open, 0.5); } // no crabs left: the trainer stays exposed
    if (p.isRemote) {
      if (!p.isHuman) { const out = p.hp <= 0; if (out && !p.wasOut && p.alive) faint(p); p.wasOut = out; }
      return;
    }
    p.swapCd = Math.max(0, p.swapCd - dt);
    if (p.crabs.length) {
      p.stag = Math.max(0, (p.stag || 0) - dt); p.stagCd = Math.max(0, (p.stagCd || 0) - dt); p.slowT = Math.max(0, (p.slowT || 0) - dt); p.poise = Math.max(0, (p.poise || 0) - dt * 5);
      p.sinceHit = (p.sinceHit || 0) + dt; const H = CC.HEAL;
      if (p.hp > 0 && p.sinceHit > H.wait && !p.boss) p.hp = Math.min(p.maxHp, p.hp + H.rate * dt);
      for (let i = 0; i < p.crabs.length; i++) if (i !== p.cur && p.hpOf[i] > 0) p.hpOf[i] = Math.min(p.maxHp, p.hpOf[i] + H.bench * dt); // resting on the bench, never back from a knockout
    }
    if (p.down > 0) {
      const D = p.drive = p.drive || {}; D.mx = I.mx; D.mz = I.mz; D.jump = I.jump; D.sprint = I.sprint; // steers the trainer once every crab is out
      if (I.swap >= 0 && p.hpOf[I.swap] > 0) { p.pick = I.swap; if (p === CC.me) CC.ui.toast(CC.crabById[p.crabs[p.pick]].name + ' is up next'); }
      I.mx = I.mz = 0; I.fire = I.alt = I.jump = I.net = false; I.swap = -1;
      if ((p.down -= dt) <= 0) { // the trainer sends out the next crab from their side
        const s = CC.spawnOf(p.id), i = p.hpOf[p.pick] > 0 ? p.pick : nextUp(p);
        if (i < 0) { p.down = 0.05; return; } // nobody left: the trainer is on their own
        p.pos.set(s.x, W.height(s.x, s.z), s.z); p.vel.set(0, 0, 0);
        CC.sendOut(p, Math.max(0, i)); p.energy = 100; p.safe = 1.2; p.swapCd = 4;
      }
    }

    if (p.nova > 0 && p.novaD) { I.mx = I.mz = 0; I.jump = false; p.yaw = Math.atan2(-p.novaD[0], -p.novaD[2]); p.pitch = Math.asin(p.novaD[1]); }
    if (p.alive) {
      const slow = (p.shock > 0 ? 0.55 : 1) * (p.chill > 0 ? 0.6 : 1) * (1 - 0.45 * CC.clamp(sub / 1.2, 0, 1)) * (p.magnet ? 0.8 : 1) * (p.swapWait > 0 ? 0.35 : 1) * (p.stag > 0 ? 0.25 : p.slowT > 0 ? 0.75 : 1) * (p.hold ? 0.85 : 1) * (p.nova > 0 ? 0.2 : 1) * p.slowK;
      const ice = p.onGround && !p.boss ? CC.combos.iceAt(p.pos.x, p.pos.z) : 0; // ice is quick, a frozen ravine much quicker
      const top = (I.sprint && I.mz > 0.3 ? 8.6 : 6.2) * slow * (ice === 2 ? 1.9 : ice ? 1.4 : 1) * (p.grease > 0 ? 1.55 : 1) * (p.big > 1 ? 1 + (p.big - 1) * 0.12 : 1);
      if (ice === 2 && Math.random() < 0.25 && p.vel.lengthSq() > 60) CC.fx.dust(p.pos.x, p.pos.y + 0.3, p.pos.z, 1, 0xe9fbff);
      let mx = I.mx, mz = I.mz;
      const m = Math.hypot(mx, mz);
      if (m > 1) { mx /= m; mz /= m; } if (p.dizzy > 0 && !p.boss) { mx = -mx; mz = -mz; }
      const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
      let tx = (cy * mx - sy * mz) * top, tz = (-sy * mx - cy * mz) * top;
      if (p.onGround) { // steep walls of a crack are slow to climb
        W.normal(p.pos.x, p.pos.z, nrm);
        const up = -(tx * nrm.x + tz * nrm.z);
        if (up > 0 && nrm.y < 0.8 && !ice && p.pos.y < ground + 0.1) { const f = CC.clamp(nrm.y * 1.1, 0.6, 1); tx *= f; tz *= f; }
      }
      const surf = p.grease > 0 && !p.isBot && CC.surfer(p); p.surf = surf;
      if (surf) { if (m > 0.05) { p.vel.x += tx / top * 24 * dt; p.vel.z += tz / top * 24 * dt; } } // no friction, no drag, no top speed
      const k = surf ? 0 : 1 - Math.exp(-(p.slip > 0 && !p.boss ? 1.1 : ice ? 3.6 : p.onGround ? 13 : sub > 0.5 ? 5 : 1.6) * dt);
      if (p.onGround || m > 0.05 || sub > 0.5) { p.vel.x += (tx - p.vel.x) * k; p.vel.z += (tz - p.vel.z) * k; }
      if (!I.jump) p.clung = false;
      if (I.jump && p.onGround && !p.clung) {
        W.normal(p.pos.x, p.pos.z, nrm); p.vel.y = nrm.y < STEEP && !ice && !p.boss && p.pos.y < ground + 0.1 ? 3.5 : 7 * Math.sqrt(p.big > 1 ? p.big : 1); p.onGround = false; p.jumped = 0.25; // hardly any foothold on a wall
        CC.audio.play('jump', { x: p.pos.x, y: p.pos.y, z: p.pos.z, vol: 0.5 });
      }
      if (depth > 1.8) { if (sub > 0.45) { p.onGround = false; p.jumped = Math.max(p.jumped || 0, 0.05 + dt); } if (sub > 0.45) p.vel.y += (I.jump ? 34 : 24) * Math.min(1.3, sub + 0.3) * dt; if (I.jump && sub > 0.2 && sub < 0.9 && p.vel.y < 2) { p.vel.y = 6.5; p.jumped = 0.25; } } // out of your depth: you float, and jumping leaps out of the water
      else if (sub > 1) p.vel.y += (I.jump ? 26 : 13) * dt; // float, swim up
    } else {
      p.vel.x *= Math.exp(-4 * dt); p.vel.z *= Math.exp(-4 * dt);
    }
    p.jumped = Math.max(0, (p.jumped || 0) - dt);
    if (sub > 0.2) {
      W.waterVel(p.pos.x, p.pos.z, wv);
      const c = Math.min(1, sub) * 2.2 * dt;
      p.vel.x += (wv.x) * c; p.vel.z += (wv.z) * c;
      p.vel.y *= Math.exp(-1.8 * sub * dt);
    }
    p.vel.y -= (p.boss ? 14 : CC.G) * dt;
    const sp = p.vel.length();
    if (sp > 40 && !p.surf && !(p.slam > 0)) p.vel.multiplyScalar(40 / sp);
    const wasGround = p.onGround, vy = p.vel.y;
    if (p.surf) { // small steps, so nothing is skipped however fast it goes. It bounces off the edge of the map without slowing down
      const n = Math.max(1, Math.min(60, Math.ceil(sp * dt / 0.25))), h = dt / n;
      for (let i = 0; i < n; i++) {
        p.pos.x += p.vel.x * h; p.pos.y += p.vel.y * h; p.pos.z += p.vel.z * h; const x = p.pos.x, z = p.pos.z;
        if (CC.keepIn(p.pos)) { const a = p.pos.x - x, b = p.pos.z - z, l = Math.hypot(a, b) || 1, o = (p.vel.x * a + p.vel.z * b) / l; if (o < 0) { p.vel.x -= 2 * o * a / l; p.vel.z -= 2 * o * b / l; } CC.audio.play('thud', { x: x, y: p.pos.y, z: z, vol: 0.6 }); }
        const g = W.height(p.pos.x, p.pos.z); if (p.pos.y < g) p.pos.y = g; const vx = p.vel.x, vz = p.vel.z; CC.bodies.collidePlayer(p); const a = vx - p.vel.x, b = vz - p.vel.z; if (Math.hypot(a, b) > 0.5) { p.vel.x -= a * 0.9; p.vel.z -= b * 0.9; } // slides off anything solid instead of stopping dead
      }
    } else { p.pos.x += p.vel.x * dt; p.pos.y += p.vel.y * dt; p.pos.z += p.vel.z * dt; }
    if (!p.boss && !p.surf) climb(p, dt, ground);
    const bx = p.pos.x, bz = p.pos.z;
    if (CC.keepIn(p.pos)) { if (p.pos.x !== bx) p.vel.x *= 0.5; if (p.pos.z !== bz) p.vel.z *= 0.5; }

    p.onGround = false;
    CC.bodies.collidePlayer(p);
    const h = W.height(p.pos.x, p.pos.z);
    if (p.pos.y <= h) {
      p.pos.y = h; if (p.vel.y < 0) p.vel.y = 0; p.onGround = true;
    } else if (wasGround && p.jumped <= 0 && vy <= 0.5 && p.pos.y - h < 0.35 && !p.onGround) {
      p.pos.y = h; p.vel.y = 0; p.onGround = true; // stick to gentle slopes
    }
    // Squeezed under or into a cover block (a crater opened beneath it): slide out the nearest side
    for (const k of CC.bodies.blocks) {
      const dx = p.pos.x - k.x, dz = p.pos.z - k.z, H = k.half;
      if (Math.abs(dx) > H + 0.1 || Math.abs(dz) > H + 0.1 || p.pos.y > k.y + H - 0.1 || p.pos.y + p.height < k.y - H + 0.05) continue;
      if (Math.abs(dx) > Math.abs(dz)) p.pos.x += (dx < 0 ? -1 : 1) * 5 * dt; else p.pos.z += (dz < 0 ? -1 : 1) * 5 * dt;
    }
    if (p.onGround && !wasGround && vy < -15 && p.alive && !(CC.softFall > CC.time) && !(p.soft > CC.time)) {
      CC.damage(p, (-vy - 15) * 1.2, { kind: 'fall' });
    }

    if (p.onGround && p.alive) {
      p.stepAcc += Math.hypot(p.vel.x, p.vel.z) * dt;
      if (p.stepAcc > 2.3) {
        p.stepAcc = 0;
        CC.audio.play(sub > 0.08 ? 'splash' : 'step', { x: p.pos.x, y: p.pos.y, z: p.pos.z, vol: sub > 0.08 ? 0.25 : 0.3 });
        if (sub > 0.08) CC.fx.splash(p.pos.x, h + depth, p.pos.z, 0.4);
      }
    }
    if (!p.alive) return;

    // What the arena does to you
    if (hell && sub > 0.08) { p.wet = 0; p.burn = Math.max(p.burn, 1.2); p.burnOwner = CC.foeOf(p.isHuman ? p.owner : p).id; CC.damage(p, 9 * dt, { owner: p.burnOwner, kind: 'fire', atk: 'fable' }); if (Math.random() < 0.2) CC.fx.sparks(p.pos.x, h + depth, p.pos.z, 2, 0xffa03c); }
    if (sub > 0.15 && !hell) p.wet = 1; else p.wet = Math.max(0, p.wet - dt * 0.12);
    p.shock = Math.max(0, p.shock - dt); p.chill = p.burn > 0 ? 0 : Math.max(0, (p.chill || 0) - dt);
    if (p.chill > 0 && Math.random() < 0.12) CC.fx.dust(p.pos.x, p.pos.y + 0.7, p.pos.z, 1, 0xe9fbff);
    const feet = p.pos.y - h < 0.5;
    if (feet && depth < 0.1) {
      const f = W.fireAt(p.pos.x, p.pos.z);
      if (f > 0.2 && p.wet < 0.6) { p.burn = Math.max(p.burn, 1.6); p.burnOwner = W.fireOwner(p.pos.x, p.pos.z); }
    }
    if (p.burn > 0) {
      p.burn -= dt;
      if ((sub > 0.3 && !hell || p.wet > 0.85) && !CC.storm.hell()) { p.burn = 0; CC.world.boil && CC.fx.steam(p.pos.x, p.pos.y + 1, p.pos.z, 0.6); CC.audio.play('steam', { x: p.pos.x, y: p.pos.y, z: p.pos.z, vol: 0.5 }); }
      else CC.damage(p, (CC.storm.hell() ? 3.4 : 2.2) * dt, { owner: p.burnOwner, kind: 'fire' });
    }
    if (inWater && depth > 0.05 && !hell) {
      const c = W.chargeAt(p.pos.x, p.pos.z);
      if (c > 0.08) {
        p.shock = Math.max(p.shock, 0.35);
        CC.damage(p, 5 * c * dt, { owner: W.chargeOwner(p.pos.x, p.pos.z), kind: 'electric' });
      }
    }
    p.netTimer += dt;
    if (p.nets < 1 && p.netTimer > 1) p.nets = 1; // nets never run out
    p.energy = Math.min(100, p.energy + CC.REGEN * CC.thrift(p) * dt);
  };
})();
