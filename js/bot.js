/* bot.js: the computer rival. Drives only p.input, p.yaw, p.pitch.
   Facing: dir = (-sin(yaw)cos(pitch), sin(pitch), -cos(yaw)cos(pitch)). */
window.CC = window.CC || {};
(function () {
  'use strict';
  var CC = window.CC;
  var PI = Math.PI, TAU = PI * 2;

  var SKILL = {
    easy: {
      react: 0.55, turn: 2.4, gain: 6, err: 0.17, errMin: 0.55, errDecay: 2.5, lead: 0.25,
      burst: [0.35, 0.9], pause: [0.9, 1.9], swapMin: 7, strafe: 0.55, hop: 0.0, combo: false,
      comboCd: 99, blind: false, coverHp: 13, sprint: false, fov: 1.15
    },
    normal: {
      react: 0.32, turn: 4.5, gain: 10, err: 0.09, errMin: 0.32, errDecay: 1.6, lead: 0.75,
      burst: [0.6, 1.4], pause: [0.45, 1.1], swapMin: 3.5, strafe: 0.85, hop: 0.12, combo: true,
      comboCd: 11, blind: true, coverHp: 17, sprint: true, fov: 1.35
    },
    hard: {
      react: 0.18, turn: 7.5, gain: 15, err: 0.05, errMin: 0.18, errDecay: 1.0, lead: 1.0,
      burst: [0.9, 1.9], pause: [0.18, 0.55], swapMin: 1.8, strafe: 1.0, hop: 0.28, combo: true,
      comboCd: 5, blind: true, coverHp: 20, sprint: true, fov: 1.6
    }
  };

  // Launch speeds (m/s) and gravity factor used for aiming. speed 0 = aim straight.
  var BALL = {
    fireball: { v: 24, g: 1 }, boulder: { v: 30, g: 1 }, nitro: { v: 22, g: 1 },
    sodium: { v: 18, g: 1 }, slug: { v: 55, g: 1 }, shard: { v: 48, g: 1 }, frost: { v: 20, g: 1 }, orb: { v: 21, g: 0 }, card: { v: 32, g: 1 }, bomb: { v: 22, g: 1 }, ping: { v: 34, g: 1 }, tick: { v: 19, g: 1 }, bop: { v: 28, g: 1 }, bolt: { v: 34, g: 1 }, glob: { v: 25, g: 1 }, bouncer: { v: 27, g: 1 }, dark: { v: 32, g: 1 }, star: { v: 38, g: 1 }, jet: { v: 0, g: 0 }
  };

  // range/min in metres; hold = held stream; need = energy wanted if crabs.js data is missing
  function W(crab, alt, o) { o.crab = crab; o.alt = alt; return o; }
  var WEAPONS = {
    ember: [W('ember', false, { kind: 'direct', min: 0, range: 9.5, hold: true, need: 12 }),
            W('ember', true, { kind: 'arc', ball: 'fireball', min: 6.5, range: 32, need: 25 })],
    tide: [W('tide', false, { kind: 'direct', ball: 'jet', min: 0, range: 17, hold: true, need: 12 }),
           W('tide', true, { kind: 'flat', speed: 14, min: 0, range: 14, need: 30 })],
    fault: [W('fault', false, { kind: 'arc', ball: 'boulder', min: 2, range: 40, need: 22 }),
            W('fault', true, { kind: 'ground', speed: 22, min: 3, range: 21, need: 35 })],
    volt: [W('volt', false, { kind: 'direct', min: 0, range: 25, need: 18 }),
           W('volt', true, { kind: 'strike', delay: 0.7, min: 6, range: 34, need: 40 })],
    alka: [W('alka', false, { kind: 'arc', ball: 'nitro', min: 7.5, range: 30, need: 16 }),
           W('alka', false, { kind: 'arc', ball: 'nitro', min: 4.5, range: 26, need: 16 })],
    magna: [W('magna', false, { kind: 'arc', ball: 'slug', min: 0, range: 50, need: 20 }),
            W('magna', true, { kind: 'magnet', min: 0, range: 26, need: 20 })],
    rime: [W('rime', false, { kind: 'arc', ball: 'shard', min: 0, range: 32, need: 10 }),
           W('rime', true, { kind: 'arc', ball: 'frost', min: 5, range: 22, need: 32 })],
    gale: [W('gale', false, { kind: 'direct', min: 0, range: 12, hold: true, need: 12 }),
           W('gale', true, { kind: 'flat', speed: 6, min: 0, range: 13, need: 34 })],
    orbit: [W('orbit', false, { kind: 'arc', ball: 'orb', min: 0, range: 26, need: 14 }),
            W('orbit', true, { kind: 'strike', delay: 0.8, min: 5, range: 24, need: 36 })],
    tempo: [W('tempo', false, { kind: 'arc', ball: 'tick', min: 0, range: 24, need: 10 }),
            W('tempo', true, { kind: 'direct', min: 0, range: 60, need: 40 })],
    haiku: [W('haiku', false, { kind: 'arc', ball: 'bop', min: 0, range: 24, need: 10 }),
            W('haiku', true, { kind: 'direct', min: 0, range: 26, need: 38 })],
    sonnet: [W('sonnet', false, { kind: 'direct', min: 0, range: 17, need: 12 }),
             W('sonnet', true, { kind: 'direct', min: 0, range: 16, need: 36 })],
    bloom: [W('bloom', false, { kind: 'direct', min: 0, range: 3.9, need: 10 }),
            W('bloom', true, { kind: 'strike', delay: 0.3, min: 0, range: 24, need: 34 })],
    lumen: [W('lumen', false, { kind: 'direct', min: 0, range: 26, hold: true, need: 12 }),
            W('lumen', true, { kind: 'direct', min: 7, range: 34, need: 85 })],
    slick: [W('slick', false, { kind: 'arc', ball: 'glob', min: 0, range: 22, need: 12 }), W('slick', true, { kind: 'strike', delay: 0.5, min: 3, range: 24, need: 36 })],
    jelly: [W('jelly', false, { kind: 'arc', ball: 'bouncer', min: 0, range: 24, need: 12 }), W('jelly', true, { kind: 'strike', delay: 0.1, min: 0, range: 20, need: 30 })],
    shade: [W('shade', false, { kind: 'arc', ball: 'dark', min: 0, range: 26, need: 12 }), W('shade', true, { kind: 'direct', min: 1, range: 8, need: 22 })],
    jinx: [W('jinx', false, { kind: 'arc', ball: 'card', min: 0, range: 26, need: 12 }), W('jinx', true, { kind: 'strike', delay: 0.4, min: 3, range: 26, need: 45 })],
    boom: [W('boom', false, { kind: 'arc', ball: 'bomb', min: 4, range: 26, need: 18 }), W('boom', true, { kind: 'direct', min: 3, range: 16, need: 40 })],
    titan: [W('titan', false, { kind: 'direct', min: 0, range: 3.4, need: 14 }), W('titan', true, { kind: 'direct', min: 0, range: 60, need: 36 })],
    echo: [W('echo', false, { kind: 'arc', ball: 'ping', min: 0, range: 26, need: 12 }), W('echo', true, { kind: 'direct', min: 0, range: 40, need: 45 })],
    comet: [W('comet', false, { kind: 'arc', ball: 'star', min: 0, range: 30, need: 12 }), W('comet', true, { kind: 'strike', delay: 1.7, min: 10, range: 30, need: 60 })]
  };
  var PREF = { ember: 6, tide: 10, fault: 14, volt: 14, alka: 14, magna: 20, rime: 14, gale: 9, orbit: 15, tempo: 16, haiku: 14, sonnet: 8, bloom: 2.6, lumen: 16, slick: 12, jelly: 11, shade: 12, comet: 16, jinx: 14, boom: 13, titan: 2.6, echo: 14 };

  var STEER = [0, 0.5, -0.5, 1.0, -1.0, 1.55, -1.55, 2.3, -2.3, PI];

  var S = {};
  var V = { o: null, d: null };
  var aimOut = { yaw: 0, pitch: 0, t: 0 };

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function wrap(a) { a %= TAU; if (a > PI) a -= TAU; if (a < -PI) a += TAU; return a; }
  function skill() { return SKILL[(CC.settings && CC.settings.difficulty) || 'normal'] || SKILL.normal; }

  function vec() {
    if (!V.o) {
      var T = window.THREE;
      V.o = T ? new T.Vector3() : { x: 0, y: 0, z: 0 };
      V.d = T ? new T.Vector3() : { x: 0, y: 0, z: 0 };
    }
  }
  function set(v, x, y, z) { v.x = x; v.y = y; v.z = z; }

  function height(x, z) { return CC.world && CC.world.height ? CC.world.height(x, z) : 0; }
  function depth(x, z) { return CC.world && CC.world.waterDepth ? CC.world.waterDepth(x, z) : 0; }
  function charge(x, z) { return CC.world && CC.world.chargeAt ? CC.world.chargeAt(x, z) : 0; }
  function fire(x, z) { return CC.world && CC.world.fireAt ? Math.max(CC.world.fireAt(x, z), CC.weapons.tornadoAt(x, z)) : 0; }

  // distance to the first thing along a unit direction, or max
  function cast(ox, oy, oz, dx, dy, dz, max) {
    var best = max, h;
    set(V.o, ox, oy, oz); set(V.d, dx, dy, dz);
    if (CC.bodies && CC.bodies.raycast) { h = CC.bodies.raycast(V.o, V.d, max); if (h && h.t < best) best = h.t; }
    if (CC.world && CC.world.raycast) { h = CC.world.raycast(V.o, V.d, best); if (h && h.t < best) best = h.t; }
    return best;
  }
  function clearLine(ax, ay, az, bx, by, bz, slack) {
    var dx = bx - ax, dy = by - ay, dz = bz - az;
    var L = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (L < 0.01) return true;
    return cast(ax, ay, az, dx / L, dy / L, dz / L, L) >= L - slack;
  }

  function reset(p) {
    vec();
    S = p ? (p.botMind = {}) : {}; // each bot has its own memory
    S.p = p;
    S.t = 0;
    S.state = 'engage';
    S.stateT = 0;
    S.vis = false; S.seenFor = 0; S.unseenFor = 99; S.reactLeft = 0; S.losT = 0;
    var sp = CC.spawns && CC.spawns[0];
    var guessZ = p && p.pos ? -p.pos.z : (sp ? sp.z : 0);
    var guessX = p && p.pos ? -p.pos.x : 0;
    S.lastX = guessX; S.lastY = height(guessX, guessZ); S.lastZ = guessZ;
    S.vx = 0; S.vz = 0;
    S.track = 0; S.errT = 0; S.errYaw = 0; S.errPitch = 0; S.errYawT = 0; S.errPitchT = 0;
    S.strafe = Math.random() < 0.5 ? -1 : 1; S.strafeT = 1;
    S.thinkT = 0; S.moveX = 0; S.moveZ = 0; S.steerT = 0; S.steerJump = false; S.steerOff = 0;
    S.jumpHold = 0; S.hopT = rnd(1, 3);
    S.stuckT = 0; S.checkT = 0.8; S.px = p && p.pos ? p.pos.x : 0; S.pz = p && p.pos ? p.pos.z : 0;
    S.escapeT = 0; S.escapeA = 0; S.wantMove = false;
    S.weapon = null; S.firing = 0; S.pause = 0.6; S.magT = 0; S.tap = 0;
    S.swapT = 1; S.swapReq = -1; S.pickT = 0; S.bias = {}; S.biasT = 0;
    S.combo = 0; S.comboT = 0; S.comboCd = 4;
    S.hp = p ? p.hp : 100; S.hurtT = 99; S.coverCd = 0;
    S.gx = 0; S.gz = 0;
    S.wild = null; S.netCd = 0; S.wildCd = 0;
    S.steel = false; S.steelT = 0;
    S.searchX = 0; S.searchZ = 0; S.searchT = 0;
    S.lowEnergy = false;
    if (p) {
      if (!p.input) p.input = {};
      idle(p.input);
    }
  }

  function idle(i) {
    i.mx = 0; i.mz = 0; i.jump = false; i.sprint = false;
    i.fire = false; i.alt = false; i.net = false; i.grab = false; i.swap = -1;
  }

  // ---------------------------------------------------------------- perception
  function perceive(p, e, dt, k) {
    var ex = e.pos.x, ey = e.pos.y, ez = e.pos.z;
    S.losT -= dt;
    if (S.losT <= 0) {
      S.losT = 0.1;
      var ox = p.pos.x, oy = p.pos.y + CC.EYE, oz = p.pos.z;
      var dx = ex - ox, dz = ez - oz, d = Math.sqrt(dx * dx + dz * dz);
      var off = Math.abs(wrap(Math.atan2(-dx, -dz) - p.yaw));
      // notices what is in front, what is close, and what it was already watching
      var inView = off < k.fov || d < 6 || S.unseenFor < 1.5;
      var v = false;
      if (inView && d < 60) {
        v = clearLine(ox, oy, oz, ex, ey + e.height * 0.42, ez, 0.45) || clearLine(ox, oy, oz, ex, ey + e.height * 0.8, ez, 0.45);
      }
      if (v && !S.vis) {
        if (S.unseenFor > 0.6) { S.reactLeft = k.react; S.track = 0; S.vx = 0; S.vz = 0; }
        else S.reactLeft = Math.max(S.reactLeft, k.react * 0.4);
      }
      S.vis = v;
    }
    if (S.vis) {
      S.unseenFor = 0; S.seenFor += dt; S.track += dt;
      S.reactLeft -= dt;
      S.lastX = ex; S.lastY = ey; S.lastZ = ez;
      var a = 1 - Math.exp(-dt / Math.max(0.05, k.react * 0.6));
      S.vx += ((e.vel ? e.vel.x : 0) - S.vx) * a;
      S.vz += ((e.vel ? e.vel.z : 0) - S.vz) * a;
    } else {
      S.unseenFor += dt; S.seenFor = 0; S.track = Math.max(0, S.track - dt * 2);
    }
    // being hit (or hearing a nearby attack) gives a rough bearing, not an exact one
    var hurt = p.hp < S.hp - 0.5;
    var heard = !S.vis && e.input && (e.input.fire || e.input.alt) && S.unseenFor > 0.5 &&
      Math.abs(ex - p.pos.x) + Math.abs(ez - p.pos.z) < 24;
    if (hurt) S.hurtT = 0; else S.hurtT += dt;
    if (!S.vis && ((hurt && S.hurtT === 0) || (heard && S.searchT <= 0))) {
      S.lastX = ex + rnd(-3, 3); S.lastZ = ez + rnd(-3, 3); S.lastY = ey;
      S.unseenFor = Math.min(S.unseenFor, 1.4);
      S.searchT = 1.5;
    }
    S.searchT -= dt;
    S.hp = p.hp;
  }

  // ---------------------------------------------------------------- aiming
  function solve(p, tx, ty, tz, ball, high) {
    var ox = p.pos.x, oy = p.pos.y + CC.EYE, oz = p.pos.z;
    var dx = tx - ox, dy = ty - oy, dz = tz - oz;
    var d = Math.sqrt(dx * dx + dz * dz) || 0.001;
    aimOut.yaw = Math.atan2(-dx, -dz);
    var b = ball ? BALL[ball] : null;
    if (!b || !b.v) {
      aimOut.pitch = Math.atan2(dy, d);
      aimOut.t = 0;
      return aimOut;
    }
    var g = (CC.G || 14) * b.g, v2 = b.v * b.v, th;
    if (g < 0.01) th = Math.atan2(dy, d);
    else {
      var disc = v2 * v2 - g * (g * d * d + 2 * dy * v2);
      if (disc < 0) th = PI / 4;
      else th = Math.atan((v2 + (high ? 1 : -1) * Math.sqrt(disc)) / (g * d));
    }
    aimOut.pitch = th;
    aimOut.t = d / (b.v * Math.max(0.2, Math.cos(th)));
    return aimOut;
  }

  // aim solution for weapon w against the perceived target
  function aimWeapon(p, e, w, k) {
    var tx = S.vis ? e.pos.x : S.lastX, ty = S.vis ? e.pos.y : S.lastY, tz = S.vis ? e.pos.z : S.lastZ;
    var lead = S.vis ? k.lead : 0;
    var px = tx, pz = tz, py = ty + (e.height || 1.2) * 0.45, t = 0, i;
    var high = !S.vis && w.kind === 'arc' && w.ball !== 'slug';
    var ground = height(tx, tz);
    var wet = depth(tx, tz);
    if (w.kind === 'strike') {
      px = tx + S.vx * w.delay * lead; pz = tz + S.vz * w.delay * lead;
      py = height(px, pz) + depth(px, pz) + 0.05;
      return solve(p, px, py, pz, null);
    }
    if (w.kind === 'ground' || w.kind === 'flat') {
      var d = Math.sqrt((tx - p.pos.x) * (tx - p.pos.x) + (tz - p.pos.z) * (tz - p.pos.z));
      t = d / w.speed;
      px = tx + S.vx * t * lead; pz = tz + S.vz * t * lead;
      py = w.kind === 'ground' ? height(px, pz) + 0.1 : ty + 0.8;
      return solve(p, px, py, pz, null);
    }
    // splash weapons aim at the feet (or water surface), others at the chest
    if (w.ball === 'sodium' && wet > 0.05) py = ground + wet;
    else if (w.ball === 'nitro' || w.ball === 'sodium' || w.ball === 'frost' || w.ball === 'fireball') py = ty + 0.25;
    solve(p, px, py, pz, w.ball, high);
    for (i = 0; i < 2 && aimOut.t > 0; i++) {
      t = aimOut.t;
      px = tx + S.vx * t * lead; pz = tz + S.vz * t * lead;
      solve(p, px, py, pz, w.ball, high);
    }
    return aimOut;
  }

  function turnToward(p, yaw, pitch, k, dt) {
    var max = k.turn * dt, a = 1 - Math.exp(-k.gain * dt);
    p.yaw = wrap(p.yaw + clamp(wrap(yaw - p.yaw) * a, -max, max));
    p.pitch = clamp(p.pitch + clamp((pitch - p.pitch) * a, -max * 0.7, max * 0.7), -1.45, 1.45);
  }

  function updateError(p, k, dt) {
    S.errT -= dt;
    var mag = k.err * (k.errMin + (1 - k.errMin) * Math.exp(-S.track / k.errDecay));
    if (S.hurtT < 0.4) mag *= 1.5;
    if (p.shock > 0) mag *= 2;
    if (S.errT <= 0) {
      S.errT = rnd(0.25, 0.6);
      S.errYawT = rnd(-1, 1);
      S.errPitchT = rnd(-0.6, 0.6);
    }
    var a = 1 - Math.exp(-7 * dt);
    S.errYaw += (S.errYawT * mag - S.errYaw) * a;
    S.errPitch += (S.errPitchT * mag - S.errPitch) * a;
  }

  // ---------------------------------------------------------------- choosing
  function need(w) {
    var c = CC.crabById && CC.crabById[w.crab];
    var a = c && (w.alt ? c.alt : c.primary);
    if (!a || typeof a.cost !== 'number') return w.need;
    return w.hold || w.kind === 'magnet' ? Math.min(a.cost, 15) : a.cost;
  }
  function cooldown(w) {
    var c = CC.crabById && CC.crabById[w.crab];
    var a = c && (w.alt ? c.alt : c.primary);
    return a && typeof a.cooldown === 'number' ? a.cooldown : 0.5;
  }
  function has(p, id) { return p.crabs ? p.crabs.indexOf(id) : -1; }
  function curId(p) { return p.crabs && p.crabs[p.cur]; }

  function rushReady(p) { return !(p.boost > 0) && !(p.cds && p.cds.tempo && p.cds.tempo[1] > 0); }
  function targetWet(e) {
    return (e.wet || 0) > 0.3 || depth(e.pos.x, e.pos.z) > 0.1;
  }
  function shockRisk(p, e) {
    return depth(p.pos.x, p.pos.z) > 0.06 && depth(e.pos.x, e.pos.z) > 0.06;
  }

  function score(p, e, id, d) {
    var k = skill(), s = 0, wet = S.vis && targetWet(e), hidden = !S.vis;
    var en = p.energy == null ? 100 : p.energy;
    if (id === 'ember') s = d < 9 ? 10 : d < 12 ? 5 : d < 28 ? 4 : 1;
    else if (id === 'tide') s = d < 15 ? 6 : d < 18 ? 4 : 0;
    else if (id === 'fault') s = (d < 22 ? 6 : 4) + (hidden ? 2 : 0) + (e.onGround && d < 21 ? 1 : -1);
    else if (id === 'volt') s = (d < 25 ? 6.5 : 2) + (wet ? 6 : 0) - (shockRisk(p, e) ? 9 : 0);
    else if (id === 'alka') s = (d < 7 ? 0 : d < 26 ? 6 : 2) + (wet && d > 8 ? 5 : 0) + (hidden ? 2 : 0);
    else if (id === 'magna') s = (d > 18 ? 8 : d > 11 ? 5 : 3.5) + (S.steel ? 2 : 0);
    else if (id === 'rime') s = (d < 26 ? 6 : 3) + (wet ? 4 : 0);
    else if (id === 'gale') s = d < 12 ? 7 : d < 16 ? 4 : 1;
    else if (id === 'orbit') s = d < 22 ? 6 : 3;
    else if (id === 'haiku') s = CC.pals.army(p) > 39 ? 1 : d < 24 ? 8 : 5; // build the swarm, then let someone else fight
    else if (id === 'sonnet') s = d < 11 ? 8 : d < 15 ? 4 : 1;
    else if (id === 'bloom') s = (d < 9 ? 8 : 4) + (p.hp < 25 ? 2 : 0);
    else if (id === 'lumen') s = d < 26 ? 6 : 2;
    else if (id === 'slick' || id === 'jelly' || id === 'shade' || id === 'comet' || id === 'jinx' || id === 'boom' || id === 'echo') s = d < 24 ? 6.3 : 3;
    else if (id === 'titan') s = (d < 9 ? 8 : 4) + Math.min(5, (p.grown || 0) * 0.7);
    else if (id === 'tempo') s = rushReady(p) ? 11 : -3; // wind up, then hand over to a real fighter
    if (wet && id === 'ember') s -= 3;
    var w = WEAPONS[id];
    if (w && en < Math.min(need(w[0]), need(w[1]))) s -= 5;
    // type matchup matters as much as range
    var foe = e.crabs && e.crabs[e.cur];
    if (foe && k !== SKILL.easy) s += (CC.effect(id, foe) - 1) * 9 - (CC.effect(foe, id) - 1) * 6;
    return s + (S.bias[id] || 0);
  }

  function requestSwap(p, idx) {
    if (idx < 0 || idx === p.cur || S.swapT > 0 || p.swapWait > 0 || p.swapCd > 0) return false;
    if (CC.swapBlock(p, idx)) { // too far away: run back to the trainer first
      S.swapWant = idx; S.gx = p.human.pos.x; S.gz = p.human.pos.z; setState('home'); return false;
    }
    S.swapReq = idx;
    S.swapT = 2.5;
    S.firing = 0; S.magT = 0; S.tap = 0; S.weapon = null;
    S.pause = Math.max(S.pause, 0.35);
    return true;
  }

  function chooseCrab(p, e, d, k, dt) {
    S.biasT -= dt;
    if (S.biasT <= 0) {
      S.biasT = rnd(4, 9);
      var spread = k === SKILL.easy ? 6 : 2.2;
      for (var id in WEAPONS) S.bias[id] = Math.random() * spread;
    }
    S.pickT -= dt;
    if (S.pickT > 0 || S.combo || S.magT > 0 || !p.crabs || p.swapCd > 0 || p.swapWait > 0) return;
    S.pickT = 0.5;
    var cur = curId(p), curS = cur ? score(p, e, cur, d) : -99, best = -99, bi = -1;
    for (var i = 0; i < p.crabs.length; i++) {
      if (i !== p.cur && p.hpOf && p.hpOf[i] <= 0) continue; // fainted
      var s = score(p, e, p.crabs[i], d) - (i === p.cur && p.hp < 14 ? 3 : 0);
      if (s > best) { best = s; bi = i; }
    }
    // hysteresis: only swap for a clear gain, and not too often (big gains override)
    if (bi >= 0 && bi !== p.cur && best > curS + (!CC.swapBlock(p, bi) ? 5 : 9) && S.swapT < 0.7 - k.swapMin) {
      requestSwap(p, bi);
    }
  }

  function chooseWeapon(p, e, d, k) {
    var id = curId(p), w = WEAPONS[id];
    if (!w) return null;
    var a = w[0], b = w[1], r = Math.random(), easy = k === SKILL.easy, pick = a;
    var wet = S.vis && targetWet(e);
    if (id === 'ember') pick = d < a.range ? a : b;
    else if (id === 'tide') pick = d < b.range && r < 0.28 ? b : a;
    else if (id === 'fault') pick = e.onGround && d > b.min && d < b.range && r < (S.vis ? 0.25 : 0.5) ? b : a;
    else if (id === 'volt') pick = !S.vis || d > a.range || (r < 0.25 && d > b.min) ? b : a;
    else if (id === 'alka') pick = (wet && d > b.min && !easy) || (r < 0.15 && d > b.min && d < b.range) ? b : a;
    else if (id === 'magna') pick = (S.steel || d < 9) && r < 0.35 ? b : a;
    else if (id === 'rime') pick = d > b.min && d < b.range && (wet || r < 0.25) ? b : a;
    else if (id === 'gale' || id === 'orbit' || id === 'sonnet' || id === 'bloom' || id === 'lumen' || id === 'slick' || id === 'jelly' || id === 'shade' || id === 'comet' || id === 'jinx' || id === 'boom' || id === 'echo' || id === 'titan') pick = d > b.min && d < b.range && r < (id === 'lumen' ? 0.12 : 0.32) ? b : a; // Supernova takes 6 seconds, so not too often
    else if (id === 'haiku') pick = CC.pals.army(p) > 17 ? b : a; // gather a crowd, then fuse it
    else if (id === 'tempo') pick = rushReady(p) ? b : a;
    var en = p.energy == null ? 100 : p.energy;
    if (d > pick.range || d < pick.min || en < need(pick)) {
      pick = pick === a ? b : a;
      if (d > pick.range || d < pick.min || en < need(pick)) return null;
    }
    if (id === 'volt' && shockRisk(p, e)) return null;
    return pick;
  }

  // ---------------------------------------------------------------- attacking
  function attack(p, e, d, k, dt) {
    var i = p.input, en = p.energy == null ? 100 : p.energy;
    S.grabT = (S.grabT === undefined ? 4 : S.grabT) - dt;
    if (p.hold) { // throw it once lined up
      S.holdT = (S.holdT || 0) + dt;
      if ((S.vis && d < 13 && Math.abs(wrap(Math.atan2(-(S.lastX - p.pos.x), -(S.lastZ - p.pos.z)) - p.yaw)) < 0.12) || S.holdT > 5) { i.grab = true; S.grabT = rnd(5, 10); }
      return;
    }
    if (S.grabT <= 0 && k !== SKILL.easy) { S.grabT = 0.6; S.holdT = 0; if (S.vis && d > 3 && d < 14 && !(S.magT > 0) && CC.weapons.reachable(p)) { i.grab = true; return; } }
    S.pause -= dt;
    var canSee = S.vis && S.reactLeft <= 0;
    var blind = !S.vis && k.blind && S.unseenFor < 2.5;

    // magnet: hold to grab, release to fling
    if (S.magT > 0) {
      S.magT -= dt;
      if (S.magT > 0 && en > 2) i.alt = true;
      else { S.magT = 0; S.pause = rnd(k.pause[0], k.pause[1]); S.weapon = null; }
      return;
    }

    if (S.tap > 0) {
      S.tap -= dt;
      if (S.tapAlt) i.alt = true; else i.fire = true;
      return;
    }
    if (S.swapT > 0.35 || p.nova > 0) return; // keeps its aim on you while the big beam charges and fires
    var w = S.weapon;
    if (w && (w.crab !== curId(p) || S.firing <= 0)) w = S.weapon = null;

    if (!w) {
      if (S.pause > 0 || (!canSee && !blind)) return;
      w = chooseWeapon(p, e, d, k);
      if (!w) { S.pause = 0.25; return; }
      if (blind && !(w.kind === 'arc' && w.ball !== 'slug') && w.kind !== 'strike') { S.pause = 0.2; return; }
      S.weapon = w;
      S.firing = w.hold ? rnd(k.burst[0], k.burst[1]) : 0.9;
    }

    S.firing -= dt;
    if (d > w.range + 1.5 || d < w.min - 1 || en < (w.hold ? 3 : need(w))) { S.weapon = null; S.pause = 0.2; return; }

    aimWeapon(p, e, w, k);
    var off = Math.abs(wrap(aimOut.yaw + S.errYaw - p.yaw));
    var offP = Math.abs(aimOut.pitch + S.errPitch - p.pitch);
    var tol = Math.atan2(w.hold ? 1.3 : 0.8, Math.max(1, d)) + 0.02;
    if (off > tol || offP > tol + 0.05) return;
    if (!canSee && !blind) { if (!S.vis) S.weapon = null; return; }

    // nor through its own trainer, nor a blast right next to them
    var hu = p.human;
    if (hu && hu.alive && k !== SKILL.easy) {
      var hx = hu.pos.x - p.pos.x, hz = hu.pos.z - p.pos.z, hl = Math.hypot(hx, hz) || 1, al = (-Math.sin(p.yaw) * hx - Math.cos(p.yaw) * hz);
      var near = w.ball === 'nitro' || w.ball === 'sodium' || w.ball === 'frost' ? 5.5 : w.crab === 'orbit' && w.alt || w.crab === 'bloom' && w.alt ? 5 : w.crab === 'comet' && w.alt ? 10 : 0;
      if (hl < d + 1 && al > 0 && w.crab !== 'sonnet' && Math.sqrt(Math.max(0, hl * hl - al * al)) < 1.1 || near && Math.hypot(hu.pos.x - e.pos.x, hu.pos.z - e.pos.z) < near) { S.weapon = null; S.pause = 0.25; S.strafeT = Math.min(S.strafeT, 0.2); return; }
    }

    // never fire a blast weapon into something right in front of itself
    if (w.kind === 'arc' || w.kind === 'strike') {
      var cp = Math.cos(p.pitch);
      var ox = p.pos.x, oy = p.pos.y + CC.EYE, oz = p.pos.z;
      var reach = w.ball === 'slug' ? 2 : w.kind === 'strike' ? Math.min(d - 2, 12) : Math.min(4.5, d - 1);
      if (reach > 0.5 && cast(ox, oy, oz, -Math.sin(p.yaw) * cp, Math.sin(p.pitch), -Math.cos(p.yaw) * cp, reach) < reach) {
        S.weapon = null; S.pause = 0.3; S.strafeT = 0; return;
      }
    }

    if (w.kind === 'magnet') { S.magT = rnd(1, 1.6); i.alt = true; return; }
    if (w.alt) i.alt = true; else i.fire = true;
    if (w.hold) {
      if (S.firing <= 0) { S.weapon = null; S.pause = rnd(k.pause[0], k.pause[1]) * 0.8; }
    } else {
      // one short tap per shot
      S.tap = 0.07; S.tapAlt = w.alt;
      S.weapon = null;
      S.pause = (w.crab === 'tempo' && w.alt ? 0.4 : cooldown(w)) / CC.haste(p) + rnd(k.pause[0], k.pause[1]);
    }
  }

  // wet them with the jet, then shock them
  function combo(p, e, d, k, dt) {
    S.comboCd -= dt;
    var ti = has(p, 'tide'), vi = has(p, 'volt');
    var en = p.energy == null ? 100 : p.energy;
    if (!S.combo) {
      if (k.combo && S.comboCd <= 0 && S.vis && ti >= 0 && vi >= 0 && p.cur === ti && p.hpOf[vi] > 0 && !CC.swapBlock(p, vi) && d < 15 && en >= 45 &&
          !targetWet(e) && !shockRisk(p, e) && S.magT <= 0) {
        S.combo = 1; S.comboT = 4.5; S.weapon = null; S.pause = 0;
      }
      return;
    }
    S.comboT -= dt;
    var done = S.comboT <= 0 || (!S.vis && S.unseenFor > 1) || en < 12;
    if (S.combo === 1) {
      if (targetWet(e)) { S.combo = 2; S.weapon = null; S.pause = 0; }
      else if (p.cur !== ti) S.comboT = 0;
      else if (!S.weapon && S.vis && d < 17) { S.weapon = WEAPONS.tide[0]; S.firing = 1.1; S.pause = 0; }
    } else if (S.combo === 2) {
      if (p.cur !== vi) { if (!(p.swapWait > 0) && !requestSwap(p, vi)) S.comboT = 0; }
      else if (!S.weapon && S.vis && d < 25 && !shockRisk(p, e) && en >= need(WEAPONS.volt[0])) {
        S.weapon = WEAPONS.volt[0]; S.firing = 0.9; S.pause = 0; S.combo = 3;
      }
    } else if (!S.weapon) done = true;
    if (done) { S.combo = 0; S.comboCd = k.comboCd; }
  }

  // ---------------------------------------------------------------- places
  // nearest point on rings around p that is wet (want=1) or dry (want=0)
  function findSpot(p, want) {
    for (var r = 2; r <= 16; r += 2) {
      var n = 8 + r, a0 = Math.random() * TAU;
      for (var j = 0; j < n; j++) {
        var a = a0 + j * TAU / n;
        var x = p.pos.x + Math.cos(a) * r, z = p.pos.z + Math.sin(a) * r;
        if (!CC.inside(x, z, 1)) continue;
        var dp = depth(x, z), h = height(x, z);
        if (h < p.pos.y - 2.5) continue;
        if (want ? (dp > 0.12 && dp < 1.1 && charge(x, z) <= 0) : (dp < 0.04)) { S.gx = x; S.gz = z; return true; }
      }
    }
    return false;
  }

  function findCover(p) {
    var bl = CC.bodies && CC.bodies.blocks;
    if (!bl) return false;
    var best = 16 * 16, found = false;
    for (var i = 0; i < bl.length; i++) {
      var b = bl[i];
      if (!b || b.alive === false) continue;
      var dx = b.x - S.lastX, dz = b.z - S.lastZ, L = Math.sqrt(dx * dx + dz * dz) || 1;
      if (L < 5) continue;
      var x = b.x + dx / L * 1.7, z = b.z + dz / L * 1.7;
      var q = (x - p.pos.x) * (x - p.pos.x) + (z - p.pos.z) * (z - p.pos.z);
      if (q < best && CC.inside(x, z, 1) && depth(x, z) < 0.6 && b.y > height(b.x, b.z)) {
        best = q; S.gx = x; S.gz = z; found = true;
      }
    }
    return found;
  }

  function findWild(p, max) {
    var list = CC.wild, best = max, out = null;
    if (!list) return null;
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (!c.alive) continue;
      var d = Math.sqrt((c.x - p.pos.x) * (c.x - p.pos.x) + (c.z - p.pos.z) * (c.z - p.pos.z));
      if (d < best) { best = d; out = c; }
    }
    return out;
  }

  function setState(s) { if (S.state !== s) { S.state = s; S.stateT = 0; } }

  function decide(p, e, d, k) {
    var here = depth(p.pos.x, p.pos.z);
    var en = p.energy == null ? 100 : p.energy;
    if (en < 14) S.lowEnergy = true; else if (en > 40) S.lowEnergy = false;

    var eVolt = curId(e) === 'volt' && d < 30 && (S.vis || S.unseenFor < 1.5) && k !== SKILL.easy;
    if (here > 0.06 && (charge(p.pos.x, p.pos.z) > 0 || eVolt)) {
      if (S.state === 'flee' && S.stateT < 1.5) return;
      if (findSpot(p, 0)) { setState('flee'); return; }
    } else if (S.state === 'flee' && here > 0.04 && S.stateT < 2) return;

    if ((p.burn || 0) > 0.8 && !eVolt) {
      if (S.state === 'douse') return;
      if (findSpot(p, 1)) { setState('douse'); return; }
    }

    if (S.state === 'home' && S.stateT < 5 && p.swapCd <= 0 && !(p.swapWait > 0) && p.hpOf[S.swapWant] > 0) {
      S.gx = p.human.pos.x; S.gz = p.human.pos.z;
      if (CC.swapBlock(p, S.swapWant)) return;
    }
    if (S.state === 'cover') {
      if (S.stateT < 7 && p.hp > 0 && p.hp < p.maxHp * 0.75 && !(S.vis && d < 7)) return;
      S.coverCd = 7;
    } else if (p.hp < k.coverHp && S.hurtT < 1.5 && S.coverCd <= 0 && d > 6) {
      if (findCover(p)) { setState('cover'); return; }
      S.coverCd = 2;
    }

    if ((p.nets || 0) > 0 && p.crabs && p.crabs.length < 4 && S.wildCd <= 0) {
      if (S.state === 'wild' && S.wild && S.wild.alive && S.stateT < 9 && !(S.vis && d < 9)) return;
      var safe = !S.vis || d > 16 || p.crabs.length < 2;
      var w = safe ? findWild(p, S.vis ? 14 : 26) : null;
      if (w) { S.wild = w; setState('wild'); return; }
      if (S.state === 'wild') S.wildCd = 5;
    }

    setState(S.lowEnergy ? 'reposition' : 'engage');
  }

  // ---------------------------------------------------------------- movement
  // is heading (dx,dz) walkable? 0 no, 1 yes, 2 yes with a jump
  function probe(p, dx, dz, wetOk) {
    var x = p.pos.x, y = p.pos.y, z = p.pos.z;
    var x1 = x + dx * 1.1, z1 = z + dz * 1.1, x2 = x + dx * 2.4, z2 = z + dz * 2.4;
    if (!CC.inside(x1, z1, 0.5) && x1 * x1 + z1 * z1 > x * x + z * z) return 0;
    var res = 1;
    var h1 = height(x1, z1), h2 = height(x2, z2), hm = height(x + dx * 0.6, z + dz * 0.6);
    var low = Math.min(h1, hm);
    if (low < y - 1.7) {
      // a narrow crack can be jumped; a wide one or a drop cannot
      if (h2 > y - 0.6 && p.onGround) res = 2; else return 0;
    } else if (h2 < y - 2.6) return 0;
    if (h1 - y > 0.55) { if (h1 - y > 1.25) return 0; res = 2; }
    var d1 = depth(x1, z1);
    if (CC.map === 'hell' && d1 > 0.03 && depth(x, z) < 0.03) return 0;
    if (d1 > 0.04 && charge(x1, z1) > 0) return 0;
    if (!wetOk && d1 > 0.9 && d1 > depth(x, z)) return 0;
    if (fire(x1, z1) > 0.3 && fire(x, z) <= 0.3 && !wetOk) return 0;
    if (cast(x, y + 1.25, z, dx, 0, dz, 1.5) < 1.5) return 0;
    if (cast(x, y + 0.4, z, dx, 0, dz, 1.3) < 1.3) res = 2;
    return res;
  }

  function steer(p, wx, wz) {
    var base = Math.atan2(wz, wx);
    var wetOk = S.state === 'douse';
    // keep turning the same way round an obstacle
    var side = S.steerOff < 0 ? -1 : 1;
    for (var i = 0; i < STEER.length; i++) {
      var off = STEER[i] * side;
      var a = base + off, dx = Math.cos(a), dz = Math.sin(a);
      var r = probe(p, dx, dz, wetOk);
      if (r) {
        S.moveX = dx; S.moveZ = dz; S.steerJump = r === 2; S.steerOff = off;
        if (i > 2) S.strafe = -S.strafe;
        return;
      }
    }
    S.moveX = 0; S.moveZ = 0; S.steerJump = false;
  }

  function movement(p, e, d, k, dt) {
    var i = p.input;
    var wx = 0, wz = 0, sprint = false;
    var dx = S.lastX - p.pos.x, dz = S.lastZ - p.pos.z, L = Math.sqrt(dx * dx + dz * dz) || 1;
    var fx = dx / L, fz = dz / L;

    S.strafeT -= dt;
    if (S.strafeT <= 0) {
      S.strafeT = rnd(0.35, 1.7);
      var r = Math.random();
      S.strafe = r > k.strafe ? 0 : (Math.random() < 0.65 ? -(S.strafe || 1) : (S.strafe || 1));
    }

    if (S.state === 'flee' || S.state === 'douse' || S.state === 'cover' || S.state === 'home') {
      var gx = S.gx - p.pos.x, gz = S.gz - p.pos.z, g = Math.sqrt(gx * gx + gz * gz);
      if (g > 0.5) { wx = gx / g; wz = gz / g; sprint = k.sprint; }
      else if (S.state === 'cover') { wx = -fz * S.strafe * 0.3; wz = fx * S.strafe * 0.3; }
      if (S.state === 'flee' && p.onGround) S.jumpHold = Math.max(S.jumpHold, 0.05);
    } else if (S.state === 'wild' && S.wild) {
      var cx = S.wild.x - p.pos.x, cz = S.wild.z - p.pos.z, c = Math.sqrt(cx * cx + cz * cz) || 1;
      if (c > 5) { wx = cx / c; wz = cz / c; sprint = k.sprint; }
    } else if (!S.vis && S.unseenFor > 0.7) {
      // hunt the last seen spot, then wander the area around it
      if (L < 3 || (S.searchX === 0 && S.searchZ === 0)) {
        if (L < 3) {
          // after a while without contact, footsteps give away the rough area
          var trail = S.unseenFor > 7;
          S.searchX = trail ? clamp(e.pos.x + rnd(-6, 6), -27, 27) : rnd(-22, 22);
          S.searchZ = trail ? clamp(e.pos.z + rnd(-6, 6), -27, 27) : rnd(-22, 22); S.lastX = S.searchX; S.lastZ = S.searchZ; }
      }
      wx = fx - fz * S.strafe * 0.25; wz = fz + fx * S.strafe * 0.25;
      sprint = k.sprint && L > 12;
    } else {
      var id = curId(p), pref = PREF[id] || 12;
      var approach = d > pref + 2.5 ? 1 : d < pref - 3 ? -1 : 0;
      if (S.state === 'reposition') approach = d < 20 ? -0.8 : 0;
      if (S.combo === 1 && d > 12) approach = 1;
      wx = fx * approach - fz * S.strafe * (approach ? 0.6 : 1);
      wz = fz * approach + fx * S.strafe * (approach ? 0.6 : 1);
      sprint = k.sprint && approach > 0 && d > pref + 9;
      // backed against the wall: strafe instead
      if (approach < 0 && (Math.abs(p.pos.x) > 27 || Math.abs(p.pos.z) > 27)) {
        wx = -fz * (S.strafe || 1); wz = fx * (S.strafe || 1);
      }
    }

    if (S.escapeT > 0) {
      S.escapeT -= dt;
      wx = Math.cos(S.escapeA); wz = Math.sin(S.escapeA);
    }

    var W2 = Math.sqrt(wx * wx + wz * wz);
    S.wantMove = W2 > 0.2;
    S.steerT -= dt;
    if (W2 > 0.05) {
      if (S.steerT <= 0) { S.steerT = 0.12; steer(p, wx / W2, wz / W2); }
    } else { S.moveX = 0; S.moveZ = 0; S.steerJump = false; S.steerT = 0; }

    // stuck detection
    S.checkT -= dt;
    if (S.checkT <= 0) {
      S.checkT = 0.8;
      var mx = p.pos.x - S.px, mz = p.pos.z - S.pz;
      if (S.wantMove && mx * mx + mz * mz < 0.25) {
        S.stuckT++;
        S.escapeT = 0.8; S.escapeA = Math.random() * TAU; S.jumpHold = 0.15; S.steerT = 0;
      } else S.stuckT = 0;
      S.px = p.pos.x; S.pz = p.pos.z;
    }

    S.hopT -= dt;
    if (S.hopT <= 0) {
      S.hopT = rnd(1.2, 3);
      if (Math.random() < k.hop && S.vis) S.jumpHold = 0.12;
    }
    if (S.steerJump && p.onGround) S.jumpHold = Math.max(S.jumpHold, 0.12);
    if (S.jumpHold > 0) { S.jumpHold -= dt; i.jump = true; }
    if (S.steerJump) sprint = true;
    var away = CC.dodge(p); if (away) { S.moveX = away.x; S.moveZ = away.z; sprint = true; }

    var sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    i.mz = clamp(S.moveX * -sy + S.moveZ * -cy, -1, 1);
    i.mx = clamp(S.moveX * cy + S.moveZ * -sy, -1, 1);
    i.sprint = sprint;
  }

  // ---------------------------------------------------------------- main
  function think(p, enemy, dt) {
    if (!p) return;
    if (p.botMind) S = p.botMind; else reset(p);
    var i = p.input || (p.input = {});
    idle(i);
    if (!(dt > 0) || !enemy || !p.alive || (CC.state && CC.state !== 'play' && CC.state !== 'menu')) return;
    if (!isFinite(p.yaw)) p.yaw = 0;
    if (!isFinite(p.pitch)) p.pitch = 0;
    var k = skill();
    S.t += dt; S.stateT += dt; S.swapT -= dt; S.coverCd -= dt; S.netCd -= dt; S.wildCd -= dt;

    if (enemy.alive === false) return;
    perceive(p, enemy, dt, k);
    updateError(p, k, dt);

    var dx = S.lastX - p.pos.x, dz = S.lastZ - p.pos.z;
    var d = Math.sqrt(dx * dx + dz * dz);

    S.steelT -= dt;
    if (S.steelT <= 0) {
      S.steelT = 1; S.steel = false;
      var list = CC.bodies && CC.bodies.list;
      if (list && has(p, 'magna') >= 0) {
        for (var n = 0; n < list.length; n++) {
          var b = list[n];
          if (b.alive !== false && b.mat === 'steel' &&
              Math.abs(b.pos.x - p.pos.x) + Math.abs(b.pos.z - p.pos.z) < 11) { S.steel = true; break; }
        }
      }
    }

    S.thinkT -= dt;
    if (S.thinkT <= 0) { S.thinkT = 0.2; decide(p, enemy, d, k); }

    var st = S.state;
    if (st === 'wild' && (!S.wild || !S.wild.alive)) { S.wild = null; st = 'engage'; setState(st); }

    if (st === 'home' && !CC.swapBlock(p, S.swapWant)) { S.swapT = 0; requestSwap(p, S.swapWant); setState('engage'); }
    else if (st !== 'wild' && st !== 'home') {
      chooseCrab(p, enemy, d, k, dt);
      if (st === 'engage') combo(p, enemy, d, k, dt);
      else if (S.combo) { S.combo = 0; S.comboCd = k.comboCd; }
    }

    movement(p, enemy, d, k, dt);

    // look
    var yaw, pitch;
    if (st === 'wild') {
      var c = S.wild;
      var wy = height(c.x, c.z) + 0.4;
      solve(p, c.x, wy, c.z, null);
      yaw = aimOut.yaw; pitch = aimOut.pitch;
      S.weapon = null; S.magT = 0;
      turnToward(p, yaw, pitch, k, dt);
      var cd = Math.sqrt((c.x - p.pos.x) * (c.x - p.pos.x) + (c.z - p.pos.z) * (c.z - p.pos.z));
      if (cd < 6.8 && S.netCd <= 0 && S.stateT > k.react && Math.abs(wrap(yaw - p.yaw)) < 0.09 &&
          Math.abs(pitch - p.pitch) < 0.12) {
        i.net = true;
        S.netCd = 1.2 + k.react;
      }
    } else {
      var w = S.weapon || (S.magT > 0 ? WEAPONS.magna[1] : null) || WEAPONS[curId(p)] && WEAPONS[curId(p)][0];
      var known = S.vis || S.unseenFor < 3;
      if (known && w) {
        aimWeapon(p, enemy, w, k);
        yaw = aimOut.yaw + S.errYaw; pitch = aimOut.pitch + S.errPitch;
      } else if (S.moveX || S.moveZ) {
        // look toward where it thinks you are, sweeping
        yaw = Math.atan2(-dx, -dz) + Math.sin(S.t * 1.7) * 0.7; pitch = -0.05;
      } else {
        yaw = p.yaw + 1.2; pitch = -0.05;
      }
      if (!isFinite(yaw)) yaw = p.yaw;
      if (!isFinite(pitch)) pitch = 0;
      turnToward(p, yaw, pitch, k, dt);
      if (st !== 'flee') attack(p, enemy, d, k, dt);
    }

    i.swap = S.swapReq;
    S.swapReq = -1;
  }

  CC.bot = {
    reset: reset,
    think: think,
    ballistics: BALL,
    get debug() { return S; }
  };
})();
