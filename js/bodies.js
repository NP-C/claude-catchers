/* bodies.js: small impulse-based rigid body engine, destructible cover, rendering. */
window.CC = window.CC || {};
(function () {
  'use strict';
  var CC = window.CC;

  CC.spawns = [{ x: 0, z: 25, yaw: 0 }, { x: 0, z: -25, yaw: Math.PI }];

  var MAX_BODIES = 900, MAX_BLOCKS = 2600, VMAX = 80, WMAX = 30;
  var ITER = 10, POS_ITER = 4, SLOP = 0.01, MARGIN = 0.004, BLOCK_SIZE = 1.5;
  var STEP_DT = 1 / 60;

  // density: gameplay kg/m3; sg: relative to water (decides float/sink)
  var MATS = {
    wood:   { density: 40,  sg: 0.6,  mu: 0.6,  e: 0.22, hp: 80,   sound: 'thud',  dust: 0xc9a06a, conductive: false },
    steel:  { density: 200, sg: 7.8,  mu: 0.45, e: 0.18, hp: 4000, sound: 'clang', dust: 0xaab4bb, conductive: true },
    stone:  { density: 90,  sg: 2.4,  mu: 0.75, e: 0.14, hp: 180,  sound: 'rock',  dust: 0xd9ab74, conductive: false },
    sodium: { density: 50,  sg: 0.97, mu: 0.5,  e: 0.2,  hp: 30,   sound: 'thud',  dust: 0xdddddd, conductive: true },
    glass:  { density: 60,  sg: 2.5,  mu: 0.3,  e: 0.35, hp: 20,   sound: 'glass', dust: 0xcfefff, conductive: false },
    ice:    { density: 50,  sg: 0.92, mu: 0.06, e: 0.1,  hp: 60,   sound: 'glass', dust: 0xe9fff8, conductive: false }
  };
  var MAT_NAMES = Object.keys(MATS);
  var GROUND_MU = 0.7;

  var list = [], blocks = [];
  var uidNext = 1, frame = 0, simT = 0;
  var fxBudget = 4, sndBudget = 3;

  // ---------------------------------------------------------------- helpers
  function G() { return CC.G || 14; }
  function height(x, z) { return CC.world.height(x, z); }
  function waterDepth(x, z) { return CC.world.waterDepth ? CC.world.waterDepth(x, z) : 0; }
  var tmpN = { x: 0, y: 1, z: 0 };
  var nrmVec = null;
  function groundNormal(x, z) {
    if (CC.world.normal) {
      var out = nrmVec || tmpN;
      var r = CC.world.normal(x, z, out) || out;
      tmpN.x = r.x; tmpN.y = r.y; tmpN.z = r.z;
    } else { tmpN.x = 0; tmpN.y = 1; tmpN.z = 0; }
    var l = Math.sqrt(tmpN.x * tmpN.x + tmpN.y * tmpN.y + tmpN.z * tmpN.z);
    if (!(l > 1e-6)) { tmpN.x = 0; tmpN.y = 1; tmpN.z = 0; } else { tmpN.x /= l; tmpN.y /= l; tmpN.z /= l; }
    return tmpN;
  }
  var wv = { x: 0, y: 0, z: 0 };
  function waterVel(x, z) {
    wv.x = 0; wv.z = 0;
    if (CC.world.waterVel) CC.world.waterVel(x, z, wv);
    return wv;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rnd() { return Math.random(); }

  function fx(name, a, b, c, d, e) {
    var f = CC.fx;
    if (f && typeof f[name] === 'function') f[name](a, b, c, d, e);
  }
  var sndOpt = { x: 0, y: 0, z: 0, vol: 1, rate: 1 };
  function sound(name, x, y, z, vol) {
    if (sndBudget < 1 || !CC.audio || !CC.audio.play) return;
    sndBudget--;
    sndOpt.x = x; sndOpt.y = y; sndOpt.z = z; sndOpt.vol = clamp(vol, 0.1, 1); sndOpt.rate = 0.85 + rnd() * 0.3;
    CC.audio.play(name, sndOpt);
  }
  function impactFx(x, y, z, speed, mat, onGround) {
    if (speed < 3.5 || fxBudget < 1) return;
    fxBudget--;
    var m = MATS[mat] || MATS.stone;
    fx('dust', x, y, z, Math.min(14, 3 + speed | 0), onGround ? 0xd9b380 : m.dust);
    if (mat === 'steel' && speed > 6) fx('sparks', x, y, z, 8, 0xffd27a);
    sound(m.sound, x, y, z, speed / 18);
  }
  function splashFx(x, y, z, size, speed) {
    if (speed < 1.5 || fxBudget < 1) return;
    fxBudget--;
    fx('splash', x, y, z, size);
    sound('splash', x, y, z, speed / 14);
  }

  function setR(c) {
    var q = c.quat, x = q.x, y = q.y, z = q.z, w = q.w, R = c.R;
    R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - z * w); R[2] = 2 * (x * z + y * w);
    R[3] = 2 * (x * y + z * w); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - x * w);
    R[6] = 2 * (x * z - y * w); R[7] = 2 * (y * z + x * w); R[8] = 1 - 2 * (x * x + y * y);
    // world half extents of the AABB
    if (c.shape === 'sphere') { c.ex = c.ey = c.ez = c.radius; }
    else {
      c.ex = Math.abs(R[0]) * c.hx + Math.abs(R[1]) * c.hy + Math.abs(R[2]) * c.hz;
      c.ey = Math.abs(R[3]) * c.hx + Math.abs(R[4]) * c.hy + Math.abs(R[5]) * c.hz;
      c.ez = Math.abs(R[6]) * c.hx + Math.abs(R[7]) * c.hy + Math.abs(R[8]) * c.hz;
    }
    // world inverse inertia = R diag R^T
    var I = c.iI, a = c.ilx, b = c.ily, d = c.ilz;
    I[0] = a * R[0] * R[0] + b * R[1] * R[1] + d * R[2] * R[2];
    I[1] = I[3] = a * R[0] * R[3] + b * R[1] * R[4] + d * R[2] * R[5];
    I[2] = I[6] = a * R[0] * R[6] + b * R[1] * R[7] + d * R[2] * R[8];
    I[4] = a * R[3] * R[3] + b * R[4] * R[4] + d * R[5] * R[5];
    I[5] = I[7] = a * R[3] * R[6] + b * R[4] * R[7] + d * R[5] * R[8];
    I[8] = a * R[6] * R[6] + b * R[7] * R[7] + d * R[8] * R[8];
  }

  // local sample points (unit cube coords): 8 corners then 6 face centres
  var SAMPLES = [];
  (function () {
    var i;
    for (i = 0; i < 8; i++) SAMPLES.push((i & 1) ? 1 : -1, (i & 2) ? 1 : -1, (i & 4) ? 1 : -1);
    SAMPLES.push(1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1);
  })();

  // ---------------------------------------------------------------- bodies
  function toVec(v, dx, dy, dz) {
    var out = new THREE.Vector3(dx || 0, dy || 0, dz || 0);
    if (v) { if (Array.isArray(v)) out.set(v[0], v[1], v[2]); else out.set(v.x || 0, v.y || 0, v.z || 0); }
    return out;
  }

  function recycle() {
    var i, b, pick = -1;
    for (i = 0; i < list.length; i++) { b = list[i]; if (b.tag === 'debris') { pick = i; break; } }
    if (pick < 0) for (i = 0; i < list.length; i++) { if (!list[i].onHit) { pick = i; break; } }
    if (pick < 0) pick = 0;
    remove(list[pick]);
  }

  function spawn(o) {
    if (list.length >= MAX_BODIES) recycle();
    var mat = MATS[o.mat] ? o.mat : 'stone', m = MATS[mat];
    var shape = o.shape === 'sphere' ? 'sphere' : 'box';
    var sx, sy, sz, radius = 0;
    if (shape === 'sphere') {
      var s = o.r !== undefined ? o.r : (typeof o.size === 'number' ? o.size : (o.size ? o.size[0] : 0.3));
      radius = Math.max(0.04, s); sx = sy = sz = radius * 2;
    } else {
      var sz0 = o.size === undefined ? 0.8 : o.size;
      if (typeof sz0 === 'number') sx = sy = sz = sz0; else { sx = sz0[0]; sy = sz0[1]; sz = sz0[2]; }
    }
    var hx = sx / 2, hy = sy / 2, hz = sz / 2;
    var vol = shape === 'sphere' ? 4.18879 * radius * radius * radius : sx * sy * sz;
    var mass = o.mass || Math.max(0.2, vol * m.density * (o.tag === 'barrel' ? 0.5 : 1));
    var b = {
      uid: uidNext++, isBlock: false, shape: shape, mat: mat, size: shape === 'sphere' ? radius : [sx, sy, sz],
      pos: toVec(o.pos), vel: toVec(o.vel), spin: toVec(o.spin), quat: new THREE.Quaternion(),
      mass: mass, invMass: 1 / mass, radius: radius,
      hx: hx, hy: hy, hz: hz, minH: Math.min(hx, hy, hz),
      r: shape === 'sphere' ? radius : Math.sqrt(hx * hx + hy * hy + hz * hz),
      ilx: 0, ily: 0, ilz: 0, ex: 0, ey: 0, ez: 0,
      R: new Float64Array(9), iI: new Float64Array(9),
      alive: true, conductive: m.conductive, hot: o.hot || 0, burning: 0, burnT: 0, char: 0, charge: o.charge || 0,
      life: o.life === undefined ? Infinity : o.life, age: 0,
      owner: o.owner === undefined ? null : o.owner, hurt: !!o.hurt, hitMask: 0,
      tag: o.tag || null, onHit: o.onHit || null, hitDone: false,
      hp: o.hp || m.hp, awake: true, sleepT: 0, contacts: 0, inWater: false, wasWet: false,
      sup: [null, null, null], supPos: new Float64Array(9), sleepH: new Float64Array(5), sleepS: 0, sleepFrame: 0, pw: null,
      stamp: 0, pvx: 0, pvy: 0, pvz: 0, pwx: 0, pwy: 0, pwz: 0, swept: false, inList: 0, color: o.color || 0
    };
    if (b.owner !== null && CC.mint) b.pw = CC.mint(b.owner); // the strength it was fired with
    if (o.quat) b.quat.copy(o.quat);
    if (shape === 'sphere') { b.ilx = b.ily = b.ilz = 1 / (0.4 * mass * radius * radius); }
    else {
      b.ilx = 3 / (mass * (hy * hy + hz * hz));
      b.ily = 3 / (mass * (hx * hx + hz * hz));
      b.ilz = 3 / (mass * (hx * hx + hy * hy));
    }
    clampVel(b);
    setR(b);
    list.push(b);
    return b;
  }

  function remove(b) {
    if (!b || !b.alive) return;
    b.alive = false; b.awake = false;
    var i = list.indexOf(b);
    if (i >= 0) list.splice(i, 1);
  }

  function wake(b) {
    if (!b || b.isBlock || !b.alive) return;
    b.awake = true; b.sleepT = 0;
  }
  function wakeNear(x, y, z, r) {
    for (var i = 0; i < list.length; i++) {
      var b = list[i], dx = b.pos.x - x, dy = b.pos.y - y, dz = b.pos.z - z, R = r + b.r;
      if (dx * dx + dy * dy + dz * dz < R * R) wake(b);
    }
  }

  function clampVel(b) {
    var v = b.vel, w = b.spin;
    var s = v.x * v.x + v.y * v.y + v.z * v.z;
    if (s > VMAX * VMAX) { var k = VMAX / Math.sqrt(s); v.x *= k; v.y *= k; v.z *= k; }
    s = w.x * w.x + w.y * w.y + w.z * w.z;
    if (s > WMAX * WMAX) { var k2 = WMAX / Math.sqrt(s); w.x *= k2; w.y *= k2; w.z *= k2; }
  }

  // impulse (jx,jy,jz) at offset (rx,ry,rz) from the centre
  function applyImpulse(b, jx, jy, jz, rx, ry, rz) {
    var im = b.invMass, I = b.iI;
    b.vel.x += jx * im; b.vel.y += jy * im; b.vel.z += jz * im;
    var tx = ry * jz - rz * jy, ty = rz * jx - rx * jz, tz = rx * jy - ry * jx;
    b.spin.x += I[0] * tx + I[1] * ty + I[2] * tz;
    b.spin.y += I[3] * tx + I[4] * ty + I[5] * tz;
    b.spin.z += I[6] * tx + I[7] * ty + I[8] * tz;
  }

  function impulse(b, J, at) {
    if (!b || b.isBlock || !b.alive || !J) return;
    if (!isFinite(J.x + J.y + J.z)) return;
    wake(b);
    var rx = 0, ry = 0, rz = 0;
    if (at) {
      rx = at.x - b.pos.x; ry = at.y - b.pos.y; rz = at.z - b.pos.z;
      var l = Math.sqrt(rx * rx + ry * ry + rz * rz);
      if (l > b.r) { var k = b.r / l; rx *= k; ry *= k; rz *= k; }
    }
    applyImpulse(b, J.x, J.y, J.z, rx, ry, rz);
    clampVel(b);
  }

  // ---------------------------------------------------------------- blocks
  var IDENT_Q = null, ZERO_V = null;
  function addBlock(x, y, z, half, mat) {
    var m = MATS[mat];
    IDENT_Q = IDENT_Q || new THREE.Quaternion();
    ZERO_V = ZERO_V || new THREE.Vector3();
    var c = {
      uid: uidNext++, isBlock: true, shape: 'box', mat: mat, x: x, y: y, z: z, half: half, hp: m.hp, maxHp: m.hp, alive: true,
      pos: new THREE.Vector3(x, y, z), vel: ZERO_V, spin: ZERO_V, quat: IDENT_Q, awake: false,
      invMass: 0, mass: Infinity, hx: half, hy: half, hz: half, minH: half, r: half * 1.7321, radius: 0,
      ex: half, ey: half, ez: half, ilx: 0, ily: 0, ilz: 0, R: new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), iI: new Float64Array(9),
      conductive: m.conductive, hot: 0, burning: 0, burnT: 0, char: 0, charge: 0, hitDone: true, onHit: null, stamp: 0, tag: null,
      pvx: 0, pvy: 0, pvz: 0, pwx: 0, pwy: 0, pwz: 0
    };
    blocks.push(c);
    return c;
  }

  function blockSupported(c) {
    if (c.float) return true;
    var bottom = c.y - c.half, h = c.half, i, o;
    for (i = 0; i < blocks.length; i++) {
      o = blocks[i];
      if (o === c || !o.alive) continue;
      if (Math.abs(o.x - c.x) < h + o.half - 0.15 && Math.abs(o.z - c.z) < h + o.half - 0.15 &&
          Math.abs(o.y + o.half - bottom) < 0.16) return true;
    }
    var tol = bottom - 0.15;
    if (height(c.x, c.z) >= tol) return true;
    var q = h * 0.85, n = 0;
    if (height(c.x - q, c.z - q) >= tol) n++;
    if (height(c.x + q, c.z - q) >= tol) n++;
    if (height(c.x - q, c.z + q) >= tol) n++;
    if (height(c.x + q, c.z + q) >= tol) n++;
    return n >= 2;
  }

  // take a block away without leaving anything behind
  function dropStatic(c) { var i = blocks.indexOf(c); if (i >= 0) blocks.splice(i, 1); c.alive = false; wakeNear(c.x, c.y, c.z, c.half + 0.4); }

  function dropBlock(c) {
    if (c.prop) { CC.env.lost(c); return null; }
    var i = blocks.indexOf(c);
    if (i < 0) return null;
    blocks.splice(i, 1);
    c.alive = false;
    var s = c.half * 2 - 0.02;
    var b = spawn({ shape: 'box', size: s, pos: c.pos, mat: c.mat, tag: 'block', hurt: true });
    b.hp = c.hp; b.hot = c.hot; b.char = c.char;
    if (c.burning > 0) { b.burning = c.burning; b.burnT = c.burnT; }
    b.spin.set((rnd() - 0.5) * 0.4, 0, (rnd() - 0.5) * 0.4);
    wakeNear(c.x, c.y + c.half, c.z, c.half + 0.3);
    return b;
  }

  function checkBlocks() {
    // repeat so that a whole column drops in one go
    var again = true, guard = 0;
    while (again && guard++ < 8) {
      again = false;
      for (var i = blocks.length - 1; i >= 0; i--) {
        var c = blocks[i];
        if (c && !blockSupported(c)) { dropBlock(c); if (!c.prop || !c.alive) again = true; }
      }
    }
  }

  function chunkify(c, half, cx, cy, cz, dir, charred, quatSrc) {
    var i, s = half - 0.04, q = half / 2;
    for (i = 0; i < 8; i++) {
      var ox = (i & 1) ? q : -q, oy = (i & 2) ? q : -q, oz = (i & 4) ? q : -q;
      var k = 0.8 + rnd() * 0.2;
      var p = { x: cx + ox, y: cy + oy, z: cz + oz };
      var v = { x: ox * 4 + (rnd() - 0.5) * 1.5, y: oy * 3 + rnd() * 2, z: oz * 4 + (rnd() - 0.5) * 1.5 };
      if (dir) {
        var dl = Math.sqrt(dir.x * dir.x + dir.y * dir.y + dir.z * dir.z) || 1;
        v.x += dir.x / dl * 4; v.y += dir.y / dl * 3; v.z += dir.z / dl * 4;
      }
      var ch = spawn({
        shape: 'box', size: [s * k, s * (0.75 + rnd() * 0.25), s * k], pos: p, vel: v, mat: c.mat, tag: 'debris',
        spin: { x: (rnd() - 0.5) * 8, y: (rnd() - 0.5) * 8, z: (rnd() - 0.5) * 8 }
      });
      ch.char = charred || 0;
    }
  }

  function breakBlock(c, dir) {
    if (c.prop) { CC.env.lost(c); return; }
    var i = blocks.indexOf(c);
    if (i < 0) return;
    blocks.splice(i, 1);
    c.alive = false; c.hp = 0;
    chunkify(c, c.half, c.x, c.y, c.z, dir, c.char);
    fx('dust', c.x, c.y, c.z, 24, MATS[c.mat].dust);
    sound(c.mat === 'wood' ? 'crack' : 'rock', c.x, c.y, c.z, 1);
    wakeNear(c.x, c.y, c.z, c.half + 0.6);
    checkBlocks();
  }

  function breakBody(b, dir) {
    var p = b.pos, half = Math.max(b.hx, b.hy, b.hz), ch = b.char;
    remove(b);
    chunkify(b, half, p.x, p.y, p.z, dir, ch);
    fx('dust', p.x, p.y, p.z, 16, MATS[b.mat].dust);
    sound(b.mat === 'wood' ? 'crack' : 'rock', p.x, p.y, p.z, 0.8);
    wakeNear(p.x, p.y, p.z, half + 0.6);
  }

  function hitBlock(c, dmg, dir, owner) {
    if (!c || !c.alive || !(dmg > 0)) return false;
    if (c.prop) { CC.env.hit(c, dmg, dir, owner); return false; }
    if (c.mat === 'steel') dmg *= 0.05;
    c.hp -= dmg;
    if (c.hp <= 0) {
      if (c.isBlock) breakBlock(c, dir); else breakBody(c, dir);
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- fire & heat
  function ignite(o) {
    if (!o || !o.alive) return;
    if (o.mat === 'wood') {
      if (o.burning <= 0) { o.burning = o.burnT = (o.isBlock ? 9 : o.tag === 'debris' ? 3.5 : 7) + rnd() * 2; wake(o); }
      o.hot = 1;
    } else {
      o.hot = 1;
    }
  }

  var burnNext = [];
  function burnAndHeat(o, dt) {
    var x = o.pos.x, y = o.pos.y, z = o.pos.z;
    var depth = waterDepth(x, z);
    var wet = depth > 0.08 && y - o.ey < height(x, z) + depth;
    if (CC.world.fireAt && !wet && (frame + o.uid) % 6 === 0 && y - o.ey - height(x, z) < 0.6 && CC.world.fireAt(x, z) > 0.25) {
      if (o.mat === 'wood') ignite(o); else o.hot = Math.min(1, o.hot + 0.12);
    }
    if (o.burning > 0) {
      if (wet) {
        o.burning = 0; o.hot = 0;
        fx('steam', x, y + o.ey, z, 1);
        sound('steam', x, y, z, 0.4);
        return;
      }
      o.burning -= dt;
      o.hot = 1;
      o.char = Math.min(1, o.char + dt / (o.burnT || 7));
      if ((frame + o.uid) % 5 === 0 && CC.fx && CC.fx.flame) {
        tmpPos.set(x + (rnd() - 0.5) * o.ex * 1.6, y + o.ey * (rnd() - 0.2), z + (rnd() - 0.5) * o.ez * 1.6);
        tmpVel.set((rnd() - 0.5) * 0.4, 1.2 + rnd(), (rnd() - 0.5) * 0.4);
        CC.fx.flame(tmpPos, tmpVel, 0.25 + o.minH * 0.5);
        if ((frame + o.uid) % 25 === 0 && CC.fx.smoke) CC.fx.smoke(tmpPos, tmpVel, 0.6, true);
      }
      if ((frame + o.uid) % 45 === 0 && rnd() < 0.35) burnNext.push(o);
      if (o.burning <= 0) burnOut(o);
    } else if (o.hot > 0) {
      var cool = 0.1;
      if (wet) {
        cool = 1.5;
        if (o.hot > 0.4 && (frame + o.uid) % 10 === 0) fx('steam', x, height(x, z) + depth, z, 0.5);
      }
      o.hot = Math.max(0, o.hot - cool * dt);
    }
  }

  function burnOut(o) {
    o.burning = 0; o.hot = 0.2; o.char = 1;
    if (o.isBlock) breakBlock(o, null);
    else if (o.tag !== 'log' && o.minH > 0.3) breakBody(o, null);
    else { fx('dust', o.pos.x, o.pos.y, o.pos.z, 8, 0x333333); wakeNear(o.pos.x, o.pos.y, o.pos.z, o.r + 0.2); remove(o); }
  }

  function spreadFire(src) {
    var i, o;
    for (i = 0; i < list.length + blocks.length; i++) {
      o = i < list.length ? list[i] : blocks[i - list.length];
      if (o === src || o.mat !== 'wood' || o.burning > 0 || !o.alive) continue;
      if (Math.abs(o.pos.x - src.pos.x) < src.ex + o.ex + 0.15 && Math.abs(o.pos.y - src.pos.y) < src.ey + o.ey + 0.15 &&
          Math.abs(o.pos.z - src.pos.z) < src.ez + o.ez + 0.15) { ignite(o); return; }
    }
  }

  // ---------------------------------------------------------------- sleeping
  function sleep(b) {
    b.awake = false;
    b.vel.set(0, 0, 0); b.spin.set(0, 0, 0);
    var x = b.pos.x, z = b.pos.z, h = b.sleepH;
    h[0] = height(x, z); h[1] = height(x - b.ex, z - b.ez); h[2] = height(x + b.ex, z - b.ez);
    h[3] = height(x - b.ex, z + b.ez); h[4] = height(x + b.ex, z + b.ez);
    var d = waterDepth(x, z);
    b.sleepS = d > 0.03 ? h[0] + d : -1e9;
    for (var i = 0; i < 3; i++) {
      var s = b.sup[i];
      if (s) { b.supPos[i * 3] = s.pos.x; b.supPos[i * 3 + 1] = s.pos.y; b.supPos[i * 3 + 2] = s.pos.z; }
    }
  }

  function checkSleeper(b) {
    var x = b.pos.x, z = b.pos.z, h = b.sleepH, i;
    if (Math.abs(height(x, z) - h[0]) > 0.04 || Math.abs(height(x - b.ex, z - b.ez) - h[1]) > 0.06 ||
        Math.abs(height(x + b.ex, z - b.ez) - h[2]) > 0.06 || Math.abs(height(x - b.ex, z + b.ez) - h[3]) > 0.06 ||
        Math.abs(height(x + b.ex, z + b.ez) - h[4]) > 0.06) return wake(b);
    var d = waterDepth(x, z);
    var s = d > 0.03 ? height(x, z) + d : -1e9;
    var bottom = b.pos.y - b.ey;
    if (s > bottom || b.sleepS > bottom) {
      // water arrived, left or changed level
      if (b.sleepS < -1e8 ? d > 0.12 : Math.abs(s - b.sleepS) > 0.06) return wake(b);
      var v = waterVel(x, z);
      if (s > bottom && v.x * v.x + v.z * v.z > 0.25) return wake(b);
    }
    for (i = 0; i < 3; i++) {
      var o = b.sup[i];
      if (!o) continue;
      if (!o.alive || Math.abs(o.pos.x - b.supPos[i * 3]) + Math.abs(o.pos.y - b.supPos[i * 3 + 1]) +
          Math.abs(o.pos.z - b.supPos[i * 3 + 2]) > 0.08) return wake(b);
    }
  }

  // ---------------------------------------------------------------- forces
  function forces(b, dt) {
    var v = b.vel;
    v.y -= G() * dt;
    b.inWater = false;
    var x = b.pos.x, z = b.pos.z;
    var d0 = waterDepth(x, z);
    if (d0 <= 0.02) { b.wasWet = false; return; }
    if (b.pos.y - b.ey > height(x, z) + d0 + 0.05) { b.wasWet = false; return; }
    var sg = MATS[b.mat].sg, R = b.R;
    var n = b.shape === 'sphere' ? 1 : 8, i, total = 0;
    var flow = waterVel(x, z), fvx = flow.x, fvz = flow.z;
    for (i = 0; i < n; i++) {
      var rx = 0, ry = 0, rz = 0, thick;
      if (n === 8) {
        var sx = SAMPLES[i * 3] * b.hx * 0.6, sy = SAMPLES[i * 3 + 1] * b.hy * 0.6, sz = SAMPLES[i * 3 + 2] * b.hz * 0.6;
        rx = R[0] * sx + R[1] * sy + R[2] * sz; ry = R[3] * sx + R[4] * sy + R[5] * sz; rz = R[6] * sx + R[7] * sy + R[8] * sz;
        thick = b.ey * 0.8;
      } else thick = b.radius * 2;
      var px = x + rx, py = b.pos.y + ry, pz = z + rz;
      var d = n === 1 ? d0 : waterDepth(px, pz);
      if (d <= 0.02) continue;
      var sub = clamp((height(px, pz) + d - py) / thick + 0.5, 0, 1);
      if (sub <= 0) continue;
      sub /= n; total += sub;
      var w = b.spin;
      var cvx = v.x + w.y * rz - w.z * ry - fvx, cvy = v.y + w.z * rx - w.x * rz, cvz = v.z + w.x * ry - w.y * rx - fvz;
      var k = 2.6 * sub * dt * b.mass;
      var lift = G() / sg * sub * dt * b.mass;
      applyImpulse(b, -cvx * k, lift - cvy * k, -cvz * k, rx, ry, rz);
    }
    if (total > 0) {
      b.inWater = true;
      var damp = 1 - Math.min(0.5, 1.2 * total * dt);
      b.spin.multiplyScalar(damp);
      if (!b.wasWet) {
        var sp = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
        splashFx(x, height(x, z) + d0, z, 0.4 + b.r, sp);
        b.wasWet = true;
        if (b.onHit && !b.hitDone) pushHit(b, 'ground', sp, x, height(x, z) + d0, z, 0, 1, 0, true);
      }
    } else b.wasWet = false;
  }

  // ---------------------------------------------------------------- hit events
  var hits = [], nHits = 0;
  function pushHit(b, other, speed, x, y, z, nx, ny, nz, water) {
    b.hitDone = true;
    var h = hits[nHits] || (hits[nHits] = {});
    nHits++;
    h.body = b; h.other = other; h.speed = speed; h.x = x; h.y = y; h.z = z; h.nx = nx; h.ny = ny; h.nz = nz; h.water = water;
  }
  function fireHits() {
    for (var i = 0; i < nHits; i++) {
      var h = hits[i], b = h.body;
      if (!b.alive) continue;
      CC.withPower(b.pw, function () { b.onHit(b, { speed: h.speed, x: h.x, y: h.y, z: h.z, nx: h.nx, ny: h.ny, nz: h.nz, other: h.other, water: h.water }); });
    }
    nHits = 0;
  }

  // ---------------------------------------------------------------- ray primitives
  var rn = { x: 0, y: 0, z: 0 };
  // ray vs oriented box expanded by pad; returns t or -1, normal in rn. d must be unit.
  function rayBox(ox, oy, oz, dx, dy, dz, c, pad, max) {
    var R = c.R, px = ox - c.pos.x, py = oy - c.pos.y, pz = oz - c.pos.z;
    var tmin = 0, tmax = max, axis = -1, sign = 0, i;
    for (i = 0; i < 3; i++) {
      var o = R[i] * px + R[3 + i] * py + R[6 + i] * pz;
      var d = R[i] * dx + R[3 + i] * dy + R[6 + i] * dz;
      var e = (i === 0 ? c.hx : i === 1 ? c.hy : c.hz) + pad;
      if (Math.abs(d) < 1e-9) { if (Math.abs(o) > e) return -1; continue; }
      var t1 = (-e - o) / d, t2 = (e - o) / d, s = -1;
      if (t1 > t2) { var t = t1; t1 = t2; t2 = t; s = 1; }
      if (t1 > tmin) { tmin = t1; axis = i; sign = s; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
    if (axis < 0) { rn.x = -dx; rn.y = -dy; rn.z = -dz; return 0; }
    rn.x = R[axis] * sign; rn.y = R[3 + axis] * sign; rn.z = R[6 + axis] * sign;
    return tmin;
  }
  function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r, max) {
    var mx = ox - cx, my = oy - cy, mz = oz - cz;
    var b = mx * dx + my * dy + mz * dz, c = mx * mx + my * my + mz * mz - r * r;
    if (c > 0 && b > 0) return -1;
    var disc = b * b - c;
    if (disc < 0) return -1;
    var t = -b - Math.sqrt(disc);
    if (t < 0) t = 0;
    if (t > max) return -1;
    var nx = mx + dx * t, ny = my + dy * t, nz = mz + dz * t, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    rn.x = nx / l; rn.y = ny / l; rn.z = nz / l;
    return t;
  }
  // vertical capsule with axis from y0 to y1
  function rayCapsule(ox, oy, oz, dx, dy, dz, cx, cz, y0, y1, r, max) {
    var best = -1, bx = 0, by = 0, bz = 0;
    var mx = ox - cx, mz = oz - cz;
    var a = dx * dx + dz * dz, b = mx * dx + mz * dz, c = mx * mx + mz * mz - r * r;
    if (a > 1e-9 && b * b - a * c >= 0) {
      var t = (-b - Math.sqrt(b * b - a * c)) / a;
      if (t < 0 && c < 0) t = 0;
      var y = oy + dy * t;
      if (t >= 0 && t <= max && y >= y0 && y <= y1) {
        best = t; var l = Math.sqrt((mx + dx * t) * (mx + dx * t) + (mz + dz * t) * (mz + dz * t)) || 1;
        bx = (mx + dx * t) / l; bz = (mz + dz * t) / l;
      }
    }
    for (var i = 0; i < 2; i++) {
      var ts = raySphere(ox, oy, oz, dx, dy, dz, cx, i ? y1 : y0, cz, r, max);
      if (ts >= 0 && (best < 0 || ts < best)) { best = ts; bx = rn.x; by = rn.y; bz = rn.z; }
    }
    rn.x = bx; rn.y = by; rn.z = bz;
    return best;
  }

  function raycast(o, d, max) {
    max = max === undefined ? 100 : max;
    var l = Math.sqrt(d.x * d.x + d.y * d.y + d.z * d.z);
    if (!(l > 0)) return null;
    var dx = d.x / l, dy = d.y / l, dz = d.z / l;
    var best = max, obj = null, nx = 0, ny = 0, nz = 0, i, n = list.length + blocks.length;
    for (i = 0; i < n; i++) {
      var c = i < list.length ? list[i] : blocks[i - list.length];
      if (c.held != null) continue; // a carried ball does not block anyone's aim
      var t = c.shape === 'sphere'
        ? raySphere(o.x, o.y, o.z, dx, dy, dz, c.pos.x, c.pos.y, c.pos.z, c.radius, best)
        : rayBox(o.x, o.y, o.z, dx, dy, dz, c, 0, best);
      if (t >= 0 && t <= best) { best = t; obj = c; nx = rn.x; ny = rn.y; nz = rn.z; }
    }
    if (!obj) return null;
    return {
      t: best, x: o.x + dx * best, y: o.y + dy * best, z: o.z + dz * best, nx: nx, ny: ny, nz: nz,
      body: obj.isBlock ? null : obj, block: obj.isBlock ? obj : null
    };
  }

  // ---------------------------------------------------------------- players
  function isOwner(b, p) { return b.owner !== null && (b.owner === p || b.owner === p.id); }
  function playerBit(p, i) { return 1 << (p.isHuman ? p.side + 2 : p.id !== undefined ? p.id : i); } // trainers count separately from crabs

  // Your own shots pass through each other, and through your own junk, until they hit something. At 25x speed they used to jam in front of you
  function inFlight(b) { return b.onHit && !b.hitDone && b.age < 1.2; }
  function sameVolley(b, o) { return b.owner !== null && o.owner === b.owner && (inFlight(b) || inFlight(o) || b.age < 0.15 && o.age < 0.15); }

  function hurtPlayer(b, p, i, speed, nx, ny, nz) {
    var bit = playerBit(p, i);
    if (!b.hurt || (b.hitMask & bit) || speed < 5) return;
    b.hitMask |= bit;
    var flung = b.flung > CC.time - 2.5, dmg = flung ? clamp(5 + Math.sqrt(b.mass) * 0.5, 6, 13) : clamp(speed * Math.sqrt(b.mass) * 0.07, 1, 9);
    if (p.vel) {
      var k = Math.min(10, b.mass * speed / 160);
      p.vel.x -= nx * k; p.vel.z -= nz * k; p.vel.y += Math.max(0, -ny) * k + Math.min(3, k * 0.3);
    }
    if (CC.damage) CC.damage(p, dmg, { owner: b.owner, kind: 'impact', debris: true, pw: b.pw, flung: flung, atk: b.mat === 'steel' ? 'magna' : 'fault', x: b.pos.x, y: b.pos.y, z: b.pos.z });
    if (!p.isRemote && !(p.safe > 0)) { // metal carries heat and current with it
      if (b.hot > 0.35 && !(p.wet > 0.6)) { p.burn = Math.max(p.burn || 0, 2); p.burnOwner = b.owner; }
      if (b.charge > 0.05) p.shock = Math.max(p.shock || 0, 0.7);
    }
    if (flung && CC.foam) { if (b.charge > 0.05) CC.foam.react(b.owner, 'live', 'Electrified metal!', '#ffd21f'); else if (b.hot > 0.35) CC.foam.react(b.owner, 'hot', 'Red-hot metal!', '#ff5a2c'); }
  }

  // slow-ish contacts between bodies and players (fast ones are handled by the sweep)
  function playerTouch(b) {
    var ps = CC.targets();
    if (!ps) return;
    var sp2 = b.vel.x * b.vel.x + b.vel.y * b.vel.y + b.vel.z * b.vel.z;
    var wants = b.onHit && !b.hitDone;
    if (!wants && !(b.hurt && sp2 > 25)) return;
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i];
      if (!p || p.alive === false || (isOwner(b, p) && b.age < 0.25)) continue;
      var r = p.radius || 0.4, h = p.height || 1.8;
      var cy = clamp(b.pos.y, p.pos.y + r, p.pos.y + h - r);
      var nx = b.pos.x - p.pos.x, ny = b.pos.y - cy, nz = b.pos.z - p.pos.z;
      var d = Math.sqrt(nx * nx + ny * ny + nz * nz), lim = r + b.minH + 0.05;
      if (d >= lim) continue;
      if (d > 1e-6) { nx /= d; ny /= d; nz /= d; } else { nx = 0; ny = 1; nz = 0; }
      var sp = Math.sqrt(sp2);
      if (b.onHit && !b.hitDone) pushHit(b, p, sp, b.pos.x - nx * b.minH, b.pos.y - ny * b.minH, b.pos.z - nz * b.minH, nx, ny, nz, false);
      var into = -(b.vel.x * nx + b.vel.y * ny + b.vel.z * nz);
      if (into > 0) {
        hurtPlayer(b, p, i, sp, nx, ny, nz);
        b.vel.x += nx * into * 1.2; b.vel.y += ny * into * 1.2; b.vel.z += nz * into * 1.2;
      }
    }
  }

  // closest point of collider c to a sphere; returns penetration depth (>0) with normal in rn
  function sphereVs(c, x, y, z, r) {
    var dx = x - c.pos.x, dy = y - c.pos.y, dz = z - c.pos.z;
    if (c.shape === 'sphere') {
      var d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d >= r + c.radius) return -1;
      if (d > 1e-6) { rn.x = dx / d; rn.y = dy / d; rn.z = dz / d; } else { rn.x = 0; rn.y = 1; rn.z = 0; }
      return r + c.radius - d;
    }
    var R = c.R;
    var lx = R[0] * dx + R[3] * dy + R[6] * dz, ly = R[1] * dx + R[4] * dy + R[7] * dz, lz = R[2] * dx + R[5] * dy + R[8] * dz;
    var qx = clamp(lx, -c.hx, c.hx), qy = clamp(ly, -c.hy, c.hy), qz = clamp(lz, -c.hz, c.hz);
    var ex = lx - qx, ey = ly - qy, ez = lz - qz, d2 = ex * ex + ey * ey + ez * ez, depth;
    if (d2 > 1e-10) {
      if (d2 >= r * r) return -1;
      var l = Math.sqrt(d2); ex /= l; ey /= l; ez /= l; depth = r - l;
    } else {
      var fx0 = c.hx - Math.abs(lx), fy0 = c.hy - Math.abs(ly), fz0 = c.hz - Math.abs(lz);
      ex = ey = ez = 0;
      if (fy0 <= fx0 && fy0 <= fz0) { ey = ly < 0 ? -1 : 1; depth = fy0 + r; }
      else if (fx0 <= fz0) { ex = lx < 0 ? -1 : 1; depth = fx0 + r; }
      else { ez = lz < 0 ? -1 : 1; depth = fz0 + r; }
    }
    rn.x = R[0] * ex + R[1] * ey + R[2] * ez; rn.y = R[3] * ex + R[4] * ey + R[5] * ez; rn.z = R[6] * ex + R[7] * ey + R[8] * ez;
    return depth;
  }

  function collidePlayer(p) {
    if (!p || !p.pos) return;
    var r = p.radius || 0.4, h = p.height || 1.8, pos = p.pos, vel = p.vel;
    var n = list.length + blocks.length;
    for (var pass = 0; pass < 2; pass++) {
      for (var i = 0; i < n; i++) {
        var c = i < blocks.length ? blocks[i] : list[i - blocks.length];
        if (!c || c.held != null || (c.onHit && !c.hitDone)) continue; // a shot in flight lands through its own hit check
        var dx = c.pos.x - pos.x, dz = c.pos.z - pos.z, lim = c.r + r;
        if (dx * dx + dz * dz > lim * lim) continue;
        if (c.pos.y - c.ey > pos.y + h || c.pos.y + c.ey < pos.y - 0.06) continue;
        if (!c.isBlock && c.r < 0.3) { // pebbles and slugs just get kicked
          if (pass === 0 && vel && sphereVs(c, pos.x, pos.y + r, pos.z, r) > 0 && vel.x * vel.x + vel.z * vel.z > 1) {
            wake(c); c.vel.x = vel.x * 1.1; c.vel.z = vel.z * 1.1; c.vel.y = Math.max(c.vel.y, 1);
          }
          continue;
        }
        for (var k = 0; k < 4; k++) {
          var sy = r + (h - 2 * r) * k / 3;
          var depth = sphereVs(c, pos.x, pos.y + sy, pos.z, r);
          if (depth <= -0.0001) {
            // standing exactly on top still counts as ground
            if (k === 0 && (!vel || vel.y <= 0.01) && sphereVs(c, pos.x, pos.y + sy - 0.04, pos.z, r) > 0 && rn.y > 0.65) p.onGround = true;
            continue;
          }
          var nx = rn.x, ny = rn.y, nz = rn.z, share = 1;
          if (!c.isBlock) {
            var into = vel ? -(vel.x * nx + vel.z * nz) : 0;
            if (c.mass < 150 && ny < 0.65) {
              share = c.mass / (c.mass + 80);
              if (c.awake || into > 0.3) {
                wake(c);
                c.pos.x -= nx * depth * (1 - share); c.pos.z -= nz * depth * (1 - share);
                var want = into * 80 / (80 + c.mass) + 0.2;
                var cur = -(c.vel.x * nx + c.vel.z * nz);
                if (cur < want) { c.vel.x -= nx * (want - cur); c.vel.z -= nz * (want - cur); }
              } else share = 1;
            }
          }
          if (ny > 0.65) {
            // lift straight up so players do not slide off edges
            pos.y += depth / ny;
            p.onGround = true;
            if (vel && vel.y < 0) vel.y = 0;
          } else {
            pos.x += nx * depth * share; pos.y += ny * depth * share; pos.z += nz * depth * share;
            if (vel) {
              var vn = vel.x * nx + vel.y * ny + vel.z * nz;
              if (vn < 0) { vel.x -= nx * vn * share; vel.y -= ny * vn * share; vel.z -= nz * vn * share; }
            }
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- swept motion
  function sweep(b, dt) {
    var v = b.vel, speed = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
    var dist = speed * dt, rs = b.minH;
    var dx = v.x / speed, dy = v.y / speed, dz = v.z / speed;
    var ox = b.pos.x, oy = b.pos.y, oz = b.pos.z;
    var best = dist + 1e-6, other = null, nx = 0, ny = 0, nz = 0, water = false, pi = -1, i, t;

    var ps = CC.targets();
    if (ps) for (i = 0; i < ps.length; i++) {
      var p = ps[i];
      if (!p || p.alive === false || (isOwner(b, p) && b.age < 0.25)) continue;
      if (b.hitMask & playerBit(p, i)) continue;
      var pr = p.radius || 0.4, ph = p.height || 1.8;
      t = rayCapsule(ox, oy, oz, dx, dy, dz, p.pos.x, p.pos.z, p.pos.y + pr, p.pos.y + ph - pr, pr + rs, best);
      if (t >= 0 && t < best) { best = t; other = p; pi = i; nx = rn.x; ny = rn.y; nz = rn.z; }
    }
    var mx = ox + dx * dist * 0.5, my = oy + dy * dist * 0.5, mz = oz + dz * dist * 0.5;
    var n = b.held != null ? 0 : list.length + blocks.length, fresh = CC.time - 1;
    for (i = 0; i < n; i++) {
      var c = i < list.length ? list[i] : blocks[i - list.length];
      if (c === b || c.held != null || b.flung > fresh && c.flung > fresh) continue;
      var lim = dist * 0.5 + c.r + rs, cx = c.pos.x - mx, cy = c.pos.y - my, cz = c.pos.z - mz;
      if (cx * cx + cy * cy + cz * cz > lim * lim) continue;
      // projectiles from the same volley leaving the muzzle together ignore each other
      if (!c.isBlock && sameVolley(b, c)) continue;
      t = c.shape === 'sphere'
        ? raySphere(ox, oy, oz, dx, dy, dz, c.pos.x, c.pos.y, c.pos.z, c.radius + rs, best)
        : rayBox(ox, oy, oz, dx, dy, dz, c, rs, best);
      // ignore things we already overlap: the contact solver handles those
      if (t > 0 && t < best) { best = t; other = c; nx = rn.x; ny = rn.y; nz = rn.z; pi = -1; }
    }
    // ground and water, marched along the segment
    var steps = Math.max(1, Math.ceil(dist / 0.2)), prev = 0;
    var wet = b.wasWet;
    for (i = 1; i <= steps; i++) {
      t = dist * i / steps;
      if (prev >= best) break;
      var x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      var gh = height(x, z), wd = waterDepth(x, z);
      var hitG = y - rs < gh, hitW = !wet && wd > 0.05 && y - rs < gh + wd && b.onHit && !b.hitDone;
      if (hitG || hitW) {
        var lo = prev, hi = t;
        for (var k = 0; k < 6; k++) {
          var m = (lo + hi) * 0.5, x2 = ox + dx * m, y2 = oy + dy * m, z2 = oz + dz * m;
          var g2 = height(x2, z2), w2 = hitW ? waterDepth(x2, z2) : 0;
          if (y2 - rs < g2 + (w2 > 0.05 ? w2 : 0)) hi = m; else lo = m;
        }
        if (hi < best) {
          best = hi; other = 'ground'; water = !!hitW; pi = -1;
          if (water) { nx = 0; ny = 1; nz = 0; }
          else { var gn = groundNormal(ox + dx * hi, oz + dz * hi); nx = gn.x; ny = gn.y; nz = gn.z; }
        }
        break;
      }
      prev = t;
    }
    if (other === null) return false;

    b.pos.x = ox + dx * best; b.pos.y = oy + dy * best; b.pos.z = oz + dz * best;
    var cpx = b.pos.x - nx * rs, cpy = b.pos.y - ny * rs, cpz = b.pos.z - nz * rs;
    if (water) {
      cpy = height(cpx, cpz) + waterDepth(cpx, cpz);
      splashFx(cpx, cpy, cpz, 0.4 + b.r, speed);
      b.wasWet = true;
    } else impactFx(cpx, cpy, cpz, speed, other !== 'ground' && other.mat ? other.mat : b.mat, other === 'ground');

    if (b.onHit && !b.hitDone) {
      b.hitDone = true;
      CC.withPower(b.pw, function () { b.onHit(b, { speed: speed, x: cpx, y: cpy, z: cpz, nx: nx, ny: ny, nz: nz, other: other, water: water }); });
      if (!b.alive) return true;
    }
    if (water) return true; // carries on into the water next step
    // the callback may have changed things; respond with the current velocity
    var vn = v.x * nx + v.y * ny + v.z * nz;
    var mat = MATS[b.mat];
    if (pi >= 0) {
      hurtPlayer(b, other, pi, speed, nx, ny, nz);
      b.hitMask |= playerBit(other, pi);
      if (vn < 0) { v.x -= nx * vn * 1.2; v.y -= ny * vn * 1.2; v.z -= nz * vn * 1.2; }
      v.multiplyScalar(0.35);
    } else if (vn < 0) {
      if (other !== 'ground' && !other.isBlock && other.alive) {
        wake(other);
        var rvn = vn - (other.vel.x * nx + other.vel.y * ny + other.vel.z * nz);
        if (rvn < 0) {
          var j = -(1 + mat.e) * rvn / (b.invMass + other.invMass);
          v.x += nx * j * b.invMass; v.y += ny * j * b.invMass; v.z += nz * j * b.invMass;
          impulseAt(other, -nx * j, -ny * j, -nz * j, cpx, cpy, cpz);
        }
      } else {
        var e = 1 + mat.e;
        v.x -= nx * vn * e; v.y -= ny * vn * e; v.z -= nz * vn * e;
        var keep = other === 'ground' ? 0.8 : 0.9;
        v.x *= keep; v.z *= keep;
      }
    }
    clampVel(b);
    return true;
  }
  function impulseAt(b, jx, jy, jz, x, y, z) {
    applyImpulse(b, jx, jy, jz, x - b.pos.x, y - b.pos.y, z - b.pos.z);
    clampVel(b);
  }

  // ---------------------------------------------------------------- contacts
  var contacts = [], nC = 0;
  function addContact(A, B, px, py, pz, nx, ny, nz, depth) {
    var c = contacts[nC];
    if (!c) c = contacts[nC] = { A: null, B: null, px: 0, py: 0, pz: 0, nx: 0, ny: 1, nz: 0, depth: 0,
      ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, tx: 0, ty: 0, tz: 0, ux: 0, uy: 0, uz: 0,
      mn: 0, mt: 0, utm: 0, mu: 0, Pn: 0, Pt: 0, Pu: 0, bias: 0, pbias: 0, Pp: 0, imA: 0, imB: 0,
      an: new Float64Array(6), at: new Float64Array(6), au: new Float64Array(6) };
    nC++;
    c.A = A; c.B = B; c.px = px; c.py = py; c.pz = pz; c.nx = nx; c.ny = ny; c.nz = nz; c.depth = depth;
  }

  function terrainContacts(b) {
    var x = b.pos.x, y = b.pos.y, z = b.pos.z;
    var h0 = height(x, z);
    // well above the ground: cannot touch (leave slack for steep slopes)
    if (y - b.r - h0 > 1.2) return;
    if (y < h0 - b.minH * 0.5) { // terrain rose over the centre: pop back up
      b.pos.y = y = h0 + b.minH * 0.5;
      if (b.vel.y < 0) b.vel.y = 0;
    }
    var n;
    if (b.shape === 'sphere') {
      var r = b.radius;
      n = groundNormal(x, z);
      var d = r - (y - h0) * n.y;
      if (d > -MARGIN) addContact(b, null, x - n.x * r, y - n.y * r, z - n.z * r, n.x, n.y, n.z, d);
      // side probes for walls of cracks and craters
      for (var k = 0; k < 4; k++) {
        var ox = k === 0 ? 0.8 : k === 1 ? -0.8 : 0, oz = k === 2 ? 0.8 : k === 3 ? -0.8 : 0;
        var sx = x + ox * r, sz = z + oz * r, sy = y - 0.6 * r;
        var h = height(sx, sz);
        if (h > sy) {
          n = groundNormal(sx, sz);
          if (n.y < 0.85) addContact(b, null, sx, sy, sz, n.x, n.y, n.z, Math.min((h - sy) * n.y, r * 0.5));
        }
      }
      return;
    }
    var R = b.R, hx = b.hx, hy = b.hy, hz = b.hz;
    var count = b.minH < 0.22 ? 8 : 14;
    for (var i = 0; i < count; i++) {
      var lx = SAMPLES[i * 3] * hx, ly = SAMPLES[i * 3 + 1] * hy, lz = SAMPLES[i * 3 + 2] * hz;
      var px = x + R[0] * lx + R[1] * ly + R[2] * lz;
      var py = y + R[3] * lx + R[4] * ly + R[5] * lz;
      var pz = z + R[6] * lx + R[7] * ly + R[8] * lz;
      if (py > y + b.minH * 0.5) continue;
      var gh = height(px, pz);
      if (py - gh < MARGIN) {
        n = groundNormal(px, pz);
        addContact(b, null, px, py, pz, n.x, n.y, n.z, Math.min((gh - py) * n.y, 0.5));
      }
    }
  }

  function sphereContact(S, B) { // S is a sphere, B anything
    var d = sphereVs(B, S.pos.x, S.pos.y, S.pos.z, S.radius + MARGIN);
    if (d <= 0) return 0;
    var r = S.radius;
    addContact(S, B, S.pos.x - rn.x * r, S.pos.y - rn.y * r, S.pos.z - rn.z * r, rn.x, rn.y, rn.z, d - MARGIN);
    return 1;
  }

  // box-box: separating axis test + face clipping
  var poly = new Float64Array(48), poly2 = new Float64Array(48);
  function clipPlane(inp, n, out, ax, ay, az, offset) {
    var m = 0;
    for (var i = 0; i < n; i++) {
      var j = (i + 1) % n;
      var x0 = inp[i * 3], y0 = inp[i * 3 + 1], z0 = inp[i * 3 + 2], x1 = inp[j * 3], y1 = inp[j * 3 + 1], z1 = inp[j * 3 + 2];
      var d0 = x0 * ax + y0 * ay + z0 * az - offset, d1 = x1 * ax + y1 * ay + z1 * az - offset;
      if (d0 <= 0 && m < 16) { out[m * 3] = x0; out[m * 3 + 1] = y0; out[m * 3 + 2] = z0; m++; }
      if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0)) {
        var t = d0 / (d0 - d1);
        if (m < 16) { out[m * 3] = x0 + (x1 - x0) * t; out[m * 3 + 1] = y0 + (y1 - y0) * t; out[m * 3 + 2] = z0 + (z1 - z0) * t; m++; }
      }
    }
    return m;
  }
  function ext(c, i) { return i === 0 ? c.hx : i === 1 ? c.hy : c.hz; }
  function projR(c, x, y, z) {
    var R = c.R;
    return c.hx * Math.abs(R[0] * x + R[3] * y + R[6] * z) + c.hy * Math.abs(R[1] * x + R[4] * y + R[7] * z) +
      c.hz * Math.abs(R[2] * x + R[5] * y + R[8] * z);
  }

  function boxContact(A, B) {
    var RA = A.R, RB = B.R;
    var dx = A.pos.x - B.pos.x, dy = A.pos.y - B.pos.y, dz = A.pos.z - B.pos.z;
    var best = 1e9, type = 0, bi = 0, bj = 0, bx = 0, by = 0, bz = 0, i, j, s, o, x, y, z;
    for (i = 0; i < 6; i++) {
      var c = i < 3 ? B : A, a = i % 3; // B's faces first so they win ties
      x = c.R[a]; y = c.R[3 + a]; z = c.R[6 + a];
      s = dx * x + dy * y + dz * z;
      o = ext(c, a) + projR(i < 3 ? A : B, x, y, z) - Math.abs(s);
      if (o < -MARGIN) return 0;
      if (o < best - 0.001) {
        best = o; type = i < 3 ? 1 : 2; bi = a;
        var sg = s < 0 ? -1 : 1; bx = x * sg; by = y * sg; bz = z * sg;
      }
    }
    var faceBest = best;
    for (i = 0; i < 3; i++) for (j = 0; j < 3; j++) {
      var ax = RA[i], ay = RA[3 + i], az = RA[6 + i], cx = RB[j], cy = RB[3 + j], cz = RB[6 + j];
      x = ay * cz - az * cy; y = az * cx - ax * cz; z = ax * cy - ay * cx;
      var l = Math.sqrt(x * x + y * y + z * z);
      if (l < 0.02) continue;
      x /= l; y /= l; z /= l;
      s = dx * x + dy * y + dz * z;
      o = projR(A, x, y, z) + projR(B, x, y, z) - Math.abs(s);
      if (o < -MARGIN) return 0;
      if (o < best && o < faceBest * 0.9 - 0.005) {
        best = o; type = 3; bi = i; bj = j;
        var sg2 = s < 0 ? -1 : 1; bx = x * sg2; by = y * sg2; bz = z * sg2;
      }
    }
    if (type === 3) {
      var pax = A.pos.x, pay = A.pos.y, paz = A.pos.z, pbx = B.pos.x, pby = B.pos.y, pbz = B.pos.z, k, sn, e;
      for (k = 0; k < 3; k++) {
        if (k !== bi) {
          sn = bx * RA[k] + by * RA[3 + k] + bz * RA[6 + k]; e = (sn > 0 ? -1 : 1) * ext(A, k);
          pax += RA[k] * e; pay += RA[3 + k] * e; paz += RA[6 + k] * e;
        }
        if (k !== bj) {
          sn = bx * RB[k] + by * RB[3 + k] + bz * RB[6 + k]; e = (sn > 0 ? 1 : -1) * ext(B, k);
          pbx += RB[k] * e; pby += RB[3 + k] * e; pbz += RB[6 + k] * e;
        }
      }
      var ux = RA[bi], uy = RA[3 + bi], uz = RA[6 + bi], vx = RB[bj], vy = RB[3 + bj], vz = RB[6 + bj];
      var wx = pax - pbx, wy = pay - pby, wz = paz - pbz;
      var uv = ux * vx + uy * vy + uz * vz, uw = ux * wx + uy * wy + uz * wz, vw = vx * wx + vy * wy + vz * wz;
      var den = 1 - uv * uv, ta = 0, tb = 0;
      if (den > 1e-6) { ta = (uv * vw - uw) / den; tb = (vw - uv * uw) / den; }
      ta = clamp(ta, -ext(A, bi), ext(A, bi)); tb = clamp(tb, -ext(B, bj), ext(B, bj));
      addContact(A, B, (pax + ux * ta + pbx + vx * tb) / 2, (pay + uy * ta + pby + vy * tb) / 2, (paz + uz * ta + pbz + vz * tb) / 2, bx, by, bz, best);
      return 1;
    }
    // reference face on B (type 1) or A (type 2)
    var ref = type === 1 ? B : A, inc = type === 1 ? A : B;
    var fx0 = type === 1 ? bx : -bx, fy0 = type === 1 ? by : -by, fz0 = type === 1 ? bz : -bz; // ref -> incident
    var RI = inc.R, RR = ref.R, ia = 0, idot = 0;
    for (i = 0; i < 3; i++) {
      var dt0 = RI[i] * fx0 + RI[3 + i] * fy0 + RI[6 + i] * fz0;
      if (Math.abs(dt0) > Math.abs(idot)) { idot = dt0; ia = i; }
    }
    var isg = idot > 0 ? -1 : 1, i1 = (ia + 1) % 3, i2 = (ia + 2) % 3, ei = ext(inc, ia) * isg;
    var fcx = inc.pos.x + RI[ia] * ei, fcy = inc.pos.y + RI[3 + ia] * ei, fcz = inc.pos.z + RI[6 + ia] * ei;
    var e1 = ext(inc, i1), e2 = ext(inc, i2);
    for (i = 0; i < 4; i++) {
      var s1 = (i === 0 || i === 3) ? e1 : -e1, s2 = i < 2 ? e2 : -e2;
      poly[i * 3] = fcx + RI[i1] * s1 + RI[i2] * s2;
      poly[i * 3 + 1] = fcy + RI[3 + i1] * s1 + RI[3 + i2] * s2;
      poly[i * 3 + 2] = fcz + RI[6 + i1] * s1 + RI[6 + i2] * s2;
    }
    var np = 4, src = poly, dst = poly2;
    for (i = 1; i <= 2 && np > 0; i++) {
      var k2 = (bi + i) % 3, tx = RR[k2], ty = RR[3 + k2], tz = RR[6 + k2];
      var c0 = ref.pos.x * tx + ref.pos.y * ty + ref.pos.z * tz, ek = ext(ref, k2) + 0.002;
      np = clipPlane(src, np, dst, tx, ty, tz, c0 + ek);
      var sw = src; src = dst; dst = sw;
      np = clipPlane(src, np, dst, -tx, -ty, -tz, -c0 + ek);
      sw = src; src = dst; dst = sw;
    }
    var plane = ref.pos.x * fx0 + ref.pos.y * fy0 + ref.pos.z * fz0 + ext(ref, bi), added = 0;
    for (i = 0; i < np && added < 8; i++) {
      var px = src[i * 3], py = src[i * 3 + 1], pz = src[i * 3 + 2];
      var sep = px * fx0 + py * fy0 + pz * fz0 - plane;
      if (sep <= MARGIN) {
        addContact(A, B, px, py, pz, bx, by, bz, Math.min(-sep, 0.5));
        added++;
      }
    }
    return added;
  }

  function narrow(A, B) {
    if (A.shape === 'sphere') return sphereContact(A, B);
    if (B.shape === 'sphere') return sphereContact(B, A);
    return boxContact(A, B);
  }

  // ---------------------------------------------------------------- broadphase
  var CELL = 2, GW = 48, OFF = 48;
  var head = new Int32Array(GW * GW), nodeNext = new Int32Array(8192), nodeObj = new Array(8192), nNodes = 0;
  var stampNext = 1;
  function cellIdx(v) { var i = Math.floor((v + OFF) / CELL); return i < 0 ? 0 : i >= GW ? GW - 1 : i; }
  function gridInsert(c) {
    var x0 = cellIdx(c.pos.x - c.ex), x1 = cellIdx(c.pos.x + c.ex), z0 = cellIdx(c.pos.z - c.ez), z1 = cellIdx(c.pos.z + c.ez);
    for (var z = z0; z <= z1; z++) for (var x = x0; x <= x1; x++) {
      if (nNodes >= 8192) return;
      var k = z * GW + x;
      nodeObj[nNodes] = c; nodeNext[nNodes] = head[k]; head[k] = nNodes + 1; nNodes++;
    }
  }

  var awake = [], simT0 = 0;
  function addSupport(a, o) {
    if (a.sup[0] === o || a.sup[1] === o || a.sup[2] === o) return;
    for (var i = 0; i < 3; i++) if (!a.sup[i]) { a.sup[i] = o; return; }
  }

  function collide() {
    var i, b;
    head.fill(0); nNodes = 0; nC = 0; simT0 = CC.time - 1;
    for (i = 0; i < blocks.length; i++) gridInsert(blocks[i]);
    for (i = 0; i < list.length; i++) gridInsert(list[i]);
    for (i = 0; i < awake.length; i++) {
      b = awake[i];
      b.contacts = 0; b.sup[0] = b.sup[1] = b.sup[2] = null;
    }
    for (i = 0; i < awake.length; i++) {
      b = awake[i];
      if (!b.alive) continue;
      var before = nC;
      terrainContacts(b);
      if (nC > before) {
        b.contacts++;
        if (b.onHit && !b.hitDone) hitFromContact(b, 'ground', contacts[before], 1);
      }
      var stamp = stampNext++;
      var x0 = cellIdx(b.pos.x - b.ex), x1 = cellIdx(b.pos.x + b.ex), z0 = cellIdx(b.pos.z - b.ez), z1 = cellIdx(b.pos.z + b.ez);
      for (var z = z0; z <= z1; z++) for (var x = x0; x <= x1; x++) {
        for (var n = head[z * GW + x]; n; n = nodeNext[n - 1]) {
          var o = nodeObj[n - 1];
          if (o === b || o.stamp === stamp || !o.alive) continue;
          if (b.held != null || o.held != null || b.flung > simT0 && o.flung > simT0) continue; // carried by a magnet or a wave: it passes through things
          o.stamp = stamp;
          if (!o.isBlock && o.awake && o.inList === frame && o.uid < b.uid) continue; // handled from the other side
          if (Math.abs(o.pos.x - b.pos.x) > o.ex + b.ex + MARGIN || Math.abs(o.pos.y - b.pos.y) > o.ey + b.ey + MARGIN ||
              Math.abs(o.pos.z - b.pos.z) > o.ez + b.ez + MARGIN) continue;
          // fresh projectiles from one volley do not collide with each other
          if (!o.isBlock && sameVolley(b, o)) continue;
          var k0 = nC;
          if (!narrow(b, o)) continue;
          var ct = contacts[k0];
          b.contacts++;
          if (!o.isBlock) {
            o.contacts++;
            if (!o.awake) {
              var rx = b.vel.x, ry = b.vel.y, rz = b.vel.z;
              if (rx * rx + ry * ry + rz * rz > 0.8) wake(o);
            }
          }
          // remember who holds whom up (normal points towards ct.A)
          var up = ct.A === b ? ct.ny : -ct.ny;
          if (up > 0.4) addSupport(b, o);
          else if (up < -0.4 && !o.isBlock && o.awake) addSupport(o, b);
          if (b.onHit && !b.hitDone) hitFromContact(b, o, ct, ct.A === b ? 1 : -1);
          if (o.onHit && !o.hitDone) hitFromContact(o, b, ct, ct.A === o ? 1 : -1);
        }
      }
    }
  }

  function hitFromContact(b, other, c, sign) {
    var vx = b.vel.x, vy = b.vel.y, vz = b.vel.z;
    if (other !== 'ground' && !other.isBlock) { vx -= other.vel.x; vy -= other.vel.y; vz -= other.vel.z; }
    pushHit(b, other, Math.sqrt(vx * vx + vy * vy + vz * vz), c.px, c.py, c.pz, c.nx * sign, c.ny * sign, c.nz * sign, false);
  }

  // ---------------------------------------------------------------- solver
  // effective mass along (nx,ny,nz); caches I^-1 (r x n) for both bodies in out
  function prepAxis(c, nx, ny, nz, out) {
    var k = c.imA + c.imB, cx, cy, cz, I;
    if (c.imA) {
      cx = c.ay * nz - c.az * ny; cy = c.az * nx - c.ax * nz; cz = c.ax * ny - c.ay * nx; I = c.A.iI;
      out[0] = I[0] * cx + I[1] * cy + I[2] * cz; out[1] = I[3] * cx + I[4] * cy + I[5] * cz; out[2] = I[6] * cx + I[7] * cy + I[8] * cz;
      k += cx * out[0] + cy * out[1] + cz * out[2];
    } else out[0] = out[1] = out[2] = 0;
    if (c.imB) {
      cx = c.by * nz - c.bz * ny; cy = c.bz * nx - c.bx * nz; cz = c.bx * ny - c.by * nx; I = c.B.iI;
      out[3] = I[0] * cx + I[1] * cy + I[2] * cz; out[4] = I[3] * cx + I[4] * cy + I[5] * cz; out[5] = I[6] * cx + I[7] * cy + I[8] * cz;
      k += cx * out[3] + cy * out[4] + cz * out[5];
    } else out[3] = out[4] = out[5] = 0;
    return k > 1e-9 ? 1 / k : 0;
  }

  // relative velocity of A against B at the contact
  var rvx = 0, rvy = 0, rvz = 0;
  function relVel(c) {
    var A = c.A, v = A.vel, w = A.spin;
    rvx = v.x + w.y * c.az - w.z * c.ay; rvy = v.y + w.z * c.ax - w.x * c.az; rvz = v.z + w.x * c.ay - w.y * c.ax;
    var B = c.B;
    if (B && c.imB) {
      v = B.vel; w = B.spin;
      rvx -= v.x + w.y * c.bz - w.z * c.by; rvy -= v.y + w.z * c.bx - w.x * c.bz; rvz -= v.z + w.x * c.by - w.y * c.bx;
    }
  }
  function push(c, P, nx, ny, nz, cache) {
    var A = c.A, k;
    if (c.imA) {
      k = P * c.imA;
      A.vel.x += nx * k; A.vel.y += ny * k; A.vel.z += nz * k;
      A.spin.x += cache[0] * P; A.spin.y += cache[1] * P; A.spin.z += cache[2] * P;
    }
    if (c.imB) {
      var B = c.B; k = P * c.imB;
      B.vel.x -= nx * k; B.vel.y -= ny * k; B.vel.z -= nz * k;
      B.spin.x -= cache[3] * P; B.spin.y -= cache[4] * P; B.spin.z -= cache[5] * P;
    }
  }

  function solve(dt) {
    var i, c, it;
    for (i = 0; i < nC; i++) {
      c = contacts[i];
      var A = c.A, B = c.B;
      c.imA = A.awake ? A.invMass : 0;
      c.imB = B && !B.isBlock && B.awake ? B.invMass : 0;
      c.ax = c.px - A.pos.x; c.ay = c.py - A.pos.y; c.az = c.pz - A.pos.z;
      if (B) { c.bx = c.px - B.pos.x; c.by = c.py - B.pos.y; c.bz = c.pz - B.pos.z; }
      var nx = c.nx, ny = c.ny, nz = c.nz, tx, ty, tz;
      if (Math.abs(nx) < 0.57) { tx = 0; ty = nz; tz = -ny; } else { tx = ny; ty = -nx; tz = 0; }
      var l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
      tx /= l; ty /= l; tz /= l;
      c.tx = tx; c.ty = ty; c.tz = tz;
      c.ux = ny * tz - nz * ty; c.uy = nz * tx - nx * tz; c.uz = nx * ty - ny * tx;
      c.mn = prepAxis(c, nx, ny, nz, c.an);
      c.mt = prepAxis(c, tx, ty, tz, c.at);
      c.mu = Math.sqrt(MATS[A.mat].mu * (B ? MATS[B.mat].mu : GROUND_MU));
      c.utm = prepAxis(c, c.ux, c.uy, c.uz, c.au);
      relVel(c);
      var vn = rvx * nx + rvy * ny + rvz * nz;
      var e = B ? Math.min(MATS[A.mat].e, MATS[B.mat].e) : MATS[A.mat].e;
      c.bias = vn < -2.5 ? -e * vn : 0;
      c.pbias = c.depth > SLOP ? Math.min(2.5, (c.depth - SLOP) * 0.2 / dt) : 0;
      c.Pn = c.Pt = c.Pu = c.Pp = 0;
      if (vn < -3.5 && (i === 0 || contacts[i - 1].A !== A)) impactFx(c.px, c.py, c.pz, -vn, B && B.mat ? B.mat : A.mat, !B);
    }
    for (it = 0; it < ITER; it++) {
      for (i = 0; i < nC; i++) {
        c = contacts[i];
        relVel(c);
        var vn2 = rvx * c.nx + rvy * c.ny + rvz * c.nz;
        var dP = (c.bias - vn2) * c.mn, P0 = c.Pn;
        c.Pn = Math.max(0, P0 + dP);
        dP = c.Pn - P0;
        if (dP) push(c, dP, c.nx, c.ny, c.nz, c.an);
        var max = c.mu * c.Pn;
        relVel(c);
        var vt = rvx * c.tx + rvy * c.ty + rvz * c.tz;
        P0 = c.Pt; c.Pt = clamp(P0 - vt * c.mt, -max, max);
        if (c.Pt !== P0) push(c, c.Pt - P0, c.tx, c.ty, c.tz, c.at);
        relVel(c);
        var vu = rvx * c.ux + rvy * c.uy + rvz * c.uz;
        P0 = c.Pu; c.Pu = clamp(P0 - vu * c.utm, -max, max);
        if (c.Pu !== P0) push(c, c.Pu - P0, c.ux, c.uy, c.uz, c.au);
      }
    }
    // split impulse: push apart penetrations without adding real velocity
    for (it = 0; it < POS_ITER; it++) {
      for (i = 0; i < nC; i++) {
        c = contacts[i];
        if (!c.pbias && !c.Pp) continue;
        var a = c.A, b = c.B, an = c.an;
        var pvn = 0;
        if (c.imA) pvn += (a.pvx + a.pwy * c.az - a.pwz * c.ay) * c.nx + (a.pvy + a.pwz * c.ax - a.pwx * c.az) * c.ny + (a.pvz + a.pwx * c.ay - a.pwy * c.ax) * c.nz;
        if (c.imB) pvn -= (b.pvx + b.pwy * c.bz - b.pwz * c.by) * c.nx + (b.pvy + b.pwz * c.bx - b.pwx * c.bz) * c.ny + (b.pvz + b.pwx * c.by - b.pwy * c.bx) * c.nz;
        var d = (c.pbias - pvn) * c.mn, p0 = c.Pp;
        c.Pp = Math.max(0, p0 + d);
        d = c.Pp - p0;
        if (!d) continue;
        if (c.imA) {
          a.pvx += c.nx * d * c.imA; a.pvy += c.ny * d * c.imA; a.pvz += c.nz * d * c.imA;
          a.pwx += an[0] * d; a.pwy += an[1] * d; a.pwz += an[2] * d;
        }
        if (c.imB) {
          b.pvx -= c.nx * d * c.imB; b.pvy -= c.ny * d * c.imB; b.pvz -= c.nz * d * c.imB;
          b.pwx -= an[3] * d; b.pwy -= an[4] * d; b.pwz -= an[5] * d;
        }
      }
    }
  }

  function integrate(b, dt) {
    var v = b.vel, w = b.spin, p = b.pos, q = b.quat;
    if (!b.swept) {
      clampVel(b);
      p.x += (v.x + b.pvx) * dt; p.y += (v.y + b.pvy) * dt; p.z += (v.z + b.pvz) * dt;
      var wx = w.x + b.pwx, wy = w.y + b.pwy, wz = w.z + b.pwz;
      var hx = wx * dt * 0.5, hy = wy * dt * 0.5, hz = wz * dt * 0.5;
      var qx = q.x, qy = q.y, qz = q.z, qw = q.w;
      var nx = qx + hx * qw + hy * qz - hz * qy;
      var ny = qy + hy * qw + hz * qx - hx * qz;
      var nz = qz + hz * qw + hx * qy - hy * qx;
      var nw = qw - hx * qx - hy * qy - hz * qz;
      var il = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
      q.set(nx * il, ny * il, nz * il, nw * il);
    }
    b.pvx = b.pvy = b.pvz = b.pwx = b.pwy = b.pwz = 0;
    setR(b);
    if (!isFinite(p.x + p.y + p.z + v.x + v.y + v.z + w.x + w.y + w.z + q.w) ||
        p.y < -30 || Math.abs(p.x) > 45 || Math.abs(p.z) > 45) { remove(b); return; }
    var sp = v.x * v.x + v.y * v.y + v.z * v.z, sw = w.x * w.x + w.y * w.y + w.z * w.z;
    if (b.contacts) {
      // rolling resistance and settling
      if (b.shape === 'sphere') w.multiplyScalar(0.98);
      if (sp < 0.3 && sw < 0.8) { v.multiplyScalar(0.94); w.multiplyScalar(0.92); }
    }
    if ((b.contacts || b.inWater) && sp < 0.08 && sw < 0.15) {
      b.sleepT += dt;
      if (b.sleepT > 0.6) sleep(b);
    } else b.sleepT = Math.max(0, b.sleepT - dt * 2);
  }

  // ---------------------------------------------------------------- step
  function byHeight(a, b) { return a.pos.y - b.pos.y; }

  function step(dt) {
    dt = dt || STEP_DT;
    var i, b;
    frame++; simT += dt;
    fxBudget = Math.min(6, fxBudget + dt * 25);
    sndBudget = Math.min(4, sndBudget + dt * 14);

    // ageing, fire, support checks
    for (i = list.length - 1; i >= 0; i--) {
      b = list[i];
      if (!b) continue;
      b.age += dt; if (b.charge > 0) b.charge = Math.max(0, b.charge - dt / 6);
      if (b.age >= b.life) { wakeNear(b.pos.x, b.pos.y, b.pos.z, b.r + 0.2); remove(b); continue; }
      if (b.mat === 'wood' || b.hot > 0 || (frame + b.uid) % 6 === 0) burnAndHeat(b, dt);
      if (b.alive && !b.awake && (frame + b.uid) % 6 === 0) checkSleeper(b);
    }
    for (i = blocks.length - 1; i >= 0; i--) {
      var c = blocks[i];
      if (c && (c.mat === 'wood' || c.hot > 0 || (frame + c.uid) % 6 === 0)) burnAndHeat(c, dt);
    }
    if (frame % 6 === 0) checkBlocks();
    for (i = 0; i < burnNext.length; i++) spreadFire(burnNext[i]);
    burnNext.length = 0;

    awake.length = 0;
    for (i = 0; i < list.length; i++) if (list[i].awake) awake.push(list[i]);

    var ne = awake.length;
    for (i = 0; i < ne; i++) {
      b = awake[i];
      if (!b.alive) continue;
      b.swept = false;
      forces(b, dt);
      clampVel(b);
      setR(b);
      var v = b.vel, travel2 = (v.x * v.x + v.y * v.y + v.z * v.z) * dt * dt;
      var lim = b.onHit || b.hurt ? b.minH * 0.5 : b.minH;
      if (travel2 > lim * lim) b.swept = sweep(b, dt);
    }
    // water-entry callbacks queued by forces
    if (nHits) fireHits();

    // drop removed, include anything woken by the sweep
    awake.length = 0;
    for (i = 0; i < list.length; i++) {
      b = list[i];
      if (!b.awake) continue;
      b.inList = frame;
      awake.push(b);
    }
    awake.sort(byHeight);
    collide();
    // bodies woken by contact still need to be integrated
    for (i = 0; i < list.length; i++) { b = list[i]; if (b.awake && b.inList !== frame) { b.inList = frame; b.swept = false; awake.push(b); } }
    solve(dt);
    for (i = 0; i < awake.length; i++) {
      b = awake[i];
      if (!b.alive) continue;
      integrate(b, dt);
      if (b.alive) playerTouch(b);
      b.swept = false;
    }
    if (nHits) fireHits();
  }

  // ---------------------------------------------------------------- blast
  function falloff(x) { return x >= 1 ? 0 : (1 - x) / (1 + 3 * x * x); }

  function blast(x, y, z, radius, imp) {
    if (!(radius > 0) || !(imp >= 0)) return;
    var i, b;
    var snapshot = list.slice();
    // blocks first, so fresh chunks are not thrown twice
    var bl = blocks.slice();
    for (i = 0; i < bl.length; i++) {
      var c = bl[i];
      if (!c.alive) continue;
      var qx = clamp(x, c.x - c.half, c.x + c.half) - x, qy = clamp(y, c.y - c.half, c.y + c.half) - y, qz = clamp(z, c.z - c.half, c.z + c.half) - z;
      var dq = Math.sqrt(qx * qx + qy * qy + qz * qz);
      if (dq >= radius) continue;
      var dmg = imp * falloff(dq / radius) * 0.5;
      if (c.mat === 'wood' && dq < radius * 0.3 && c.hot > 0.5) ignite(c);
      hitBlock(c, dmg, { x: c.x - x, y: c.y - y + 0.5, z: c.z - z });
    }
    for (i = 0; i < snapshot.length; i++) {
      b = snapshot[i];
      if (!b.alive) continue;
      var dx = b.pos.x - x, dy = b.pos.y - y, dz = b.pos.z - z;
      var d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      var ds = Math.max(0, d - b.minH);
      if (ds >= radius) continue;
      var f = falloff(ds / radius);
      if (b.tag === 'block' && hitBlock(b, imp * f * 0.5, { x: dx, y: dy + 0.5, z: dz })) continue;
      if (d < 1e-4) { dx = 0; dy = 1; dz = 0; d = 1; }
      dx /= d; dy = dy / d + 0.45; dz /= d;
      var l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      var J = imp * f * clamp(b.r / 0.7, 0.25, 2);
      J = Math.min(J, b.mass * 45);
      wake(b);
      applyImpulse(b, dx / l * J, dy / l * J, dz / l * J,
        (rnd() - 0.5) * b.hx, (rnd() - 0.5) * b.hy, (rnd() - 0.5) * b.hz);
      clampVel(b);
    }
    // newly made chunks near the centre get the push too
    for (i = 0; i < list.length; i++) {
      b = list[i];
      if (b.age !== 0 || b.tag !== 'debris' || snapshot.indexOf(b) >= 0) continue;
      var ex = b.pos.x - x, ey = b.pos.y - y, ez = b.pos.z - z, e = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1;
      var dv = Math.min(18, imp * falloff(e / radius) / 60);
      b.vel.x += ex / e * dv; b.vel.y += (ey / e + 0.4) * dv; b.vel.z += ez / e * dv;
      clampVel(b);
    }
  }

  // ---------------------------------------------------------------- conductors
  function nearestConductor(x, y, z, r, exclude) {
    var best = r * r, obj = null, bx = 0, by = 0, bz = 0, i, n = list.length + blocks.length;
    for (i = 0; i < n; i++) {
      var c = i < list.length ? list[i] : blocks[i - list.length];
      if (!c.conductive || !c.alive || (exclude && exclude.has(c))) continue;
      // nearest point of the (bounding) box
      var px = clamp(x, c.pos.x - c.ex, c.pos.x + c.ex), py = clamp(y, c.pos.y - c.ey, c.pos.y + c.ey), pz = clamp(z, c.pos.z - c.ez, c.pos.z + c.ez);
      var d = (px - x) * (px - x) + (py - y) * (py - y) + (pz - z) * (pz - z);
      if (d <= best) { best = d; obj = c; bx = px; by = py; bz = pz; }
    }
    if (!obj) return null;
    return { body: obj.isBlock ? null : obj, block: obj.isBlock ? obj : null, x: bx, y: by, z: bz };
  }

  // ---------------------------------------------------------------- arena
  function mulberry(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // one half of the arena: x, z, height, material. Each entry is mirrored (x,z) -> (-x,-z).
  var STACKS = [
    [-3.5, 3.5, 2, 'stone'], [5.5, 7.5, 1, 'wood'], [0.5, 13, 2, 'stone'], [-10, 13, 3, 'wood'], [11, 16, 2, 'stone'],
    [-18, 8, 2, 'stone'], [20, 5, 1, 'steel'], [9, 1.5, 3, 'wood'], [-7.5, 21, 1, 'wood'], [14.5, 25, 2, 'stone'],
    [-21, 21, 1, 'stone'], [25, 15, 2, 'wood']
  ];
  var WALLS = [[-15, -2.5, 'stone']]; // two blocks side by side
  var PYLON = [15, -8];
  var LOOSE = [
    [2.8, 2, 'crate'], [-6, 9, 'barrel'], [4, 17.5, 'crate'], [-13, 17, 'crate'], [17, 11, 'barrel'], [-23, 2.5, 'crate'], [9, 22, 'crate']
  ];

  function footprintHeights(x, z, q) {
    var a = height(x, z), b = height(x - q, z - q), c = height(x + q, z - q), d = height(x - q, z + q), e = height(x + q, z + q);
    footprintHeights.min = Math.min(a, b, c, d, e);
    footprintHeights.max = Math.max(a, b, c, d, e);
  }

  function buildColumn(x, z, n, half, mat) {
    footprintHeights(x, z, half * 0.85);
    var base = footprintHeights.min - 0.02;
    for (var i = 0; i < n; i++) addBlock(x, base + half + i * half * 2, z, half, mat);
  }

  function buildTinted(x, z, n, half, mat, color) { var k = blocks.length; buildColumn(x, z, n, half, mat); for (; k < blocks.length; k++) blocks[k].color = color; }

  function reset(seed) {
    var i, j;
    for (i = 0; i < list.length; i++) { list[i].alive = false; list[i].awake = false; }
    for (i = 0; i < blocks.length; i++) blocks[i].alive = false;
    list.length = 0; blocks.length = 0; awake.length = 0; burnNext.length = 0; nHits = 0; nC = 0; frame = 0;
    nodeObj.fill(null);
    if (CC.map !== 'island') { CC.env.reset(seed === undefined ? 1 : seed); return; }
    var rand = mulberry((seed === undefined ? 1 : seed) * 7919 + 17);
    var half = BLOCK_SIZE / 2;
    function jit() { return (rand() - 0.5) * 1.2; }
    for (i = 0; i < STACKS.length; i++) {
      var s = STACKS[i], x = s[0] + jit(), z = s[1] + jit();
      var n = s[2];
      if (n > 1 && s[3] !== 'steel' && rand() < 0.2) n--;
      buildColumn(x, z, n, half, s[3]);
      buildColumn(-x, -z, n, half, s[3]);
    }
    for (i = 0; i < WALLS.length; i++) {
      var w = WALLS[i], wx = w[0] + jit() * 0.5, wz = w[1] + jit() * 0.5;
      for (j = 0; j < 2; j++) {
        buildColumn(wx, wz + j * BLOCK_SIZE, 1, half, w[2]);
        buildColumn(-wx, -(wz + j * BLOCK_SIZE), 1, half, w[2]);
      }
    }
    for (j = -1; j <= 1; j += 2) buildColumn(PYLON[0] * j, PYLON[1] * j, 6, 0.4, 'steel');
    for (i = 0; i < LOOSE.length; i++) {
      var l = LOOSE[i], lx = l[0] + jit(), lz = l[1] + jit(), yaw = rand() * Math.PI;
      for (j = 1; j >= -1; j -= 2) {
        var barrel = l[2] === 'barrel';
        var size = barrel ? [0.8, 1.1, 0.8] : [0.9, 0.9, 0.9];
        var px = lx * j, pz = lz * j;
        footprintHeights(px, pz, size[0] / 2);
        var b = spawn({
          shape: 'box', size: size, mat: barrel ? 'steel' : 'wood', tag: barrel ? 'barrel' : 'crate',
          pos: { x: px, y: footprintHeights.max + size[1] / 2 + 0.005, z: pz }
        });
        var ay = yaw + (j < 0 ? Math.PI : 0);
        b.quat.set(0, Math.sin(ay / 2), 0, Math.cos(ay / 2));
        setR(b);
        sleep(b);
      }
    }
    CC.env.reset(seed === undefined ? 1 : seed);
  }

  // ---------------------------------------------------------------- rendering
  var meshes = {}, meshList = [], m4 = null, tmpS = null, tmpC = null, tmpPos = null, tmpVel = null;

  function canvasTex(draw) {
    if (typeof document === 'undefined') return null;
    var cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    var g = cv.getContext && cv.getContext('2d');
    if (!g) return null;
    draw(g, mulberry(91));
    var t = new THREE.CanvasTexture(cv);
    t.anisotropy = 4;
    return t;
  }
  function speckle(g, r, n, a, b) {
    for (var i = 0; i < n; i++) {
      g.fillStyle = r() < 0.5 ? a : b;
      g.fillRect(r() * 128, r() * 128, 1 + r() * 2.5, 1 + r() * 2.5);
    }
  }
  var DRAW = {
    wood: function (g, r) {
      var cols = ['#c58a4b', '#b87c40', '#cf9656', '#ad733b'], i, k;
      for (i = 0; i < 4; i++) {
        g.fillStyle = cols[i]; g.fillRect(i * 32, 0, 32, 128);
        g.strokeStyle = 'rgba(90,50,20,0.35)'; g.lineWidth = 1;
        for (k = 0; k < 5; k++) {
          var x = i * 32 + 4 + r() * 24;
          g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + (r() - 0.5) * 12, 64, x + (r() - 0.5) * 4, 128); g.stroke();
        }
        g.fillStyle = 'rgba(60,32,12,0.7)'; g.fillRect(i * 32, 0, 2, 128);
      }
      g.fillStyle = '#7a4c27';
      g.fillRect(0, 0, 128, 14); g.fillRect(0, 114, 128, 14); g.fillRect(0, 0, 12, 128); g.fillRect(116, 0, 12, 128);
      g.strokeStyle = '#7a4c27'; g.lineWidth = 12; g.beginPath(); g.moveTo(8, 120); g.lineTo(120, 8); g.stroke();
      g.fillStyle = '#3a2a1c';
      [[7, 7], [121, 7], [7, 121], [121, 121]].forEach(function (p) { g.beginPath(); g.arc(p[0], p[1], 3, 0, 7); g.fill(); });
    },
    steel: function (g, r) {
      var gr = g.createLinearGradient(0, 0, 128, 128);
      gr.addColorStop(0, '#b9c6cd'); gr.addColorStop(0.5, '#7f9099'); gr.addColorStop(1, '#a6b4bc');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      speckle(g, r, 160, 'rgba(255,255,255,0.18)', 'rgba(30,45,55,0.18)');
      g.strokeStyle = '#4d5d66'; g.lineWidth = 6; g.strokeRect(3, 3, 122, 122);
      g.lineWidth = 2; g.beginPath(); g.moveTo(0, 64); g.lineTo(128, 64); g.stroke();
      for (var i = 0; i < 6; i++) {
        [12, 54, 74, 116].forEach(function (y) {
          var x = 12 + i * 20.8;
          g.fillStyle = '#4d5d66'; g.beginPath(); g.arc(x + 1, y + 1, 4, 0, 7); g.fill();
          g.fillStyle = '#d5dfe4'; g.beginPath(); g.arc(x - 0.5, y - 0.5, 2.8, 0, 7); g.fill();
        });
      }
    },
    stone: function (g, r) {
      var cols = ['#d9a870', '#c78f5c', '#e6bd85', '#b87b52', '#d29c68', '#a96f4f'], y = 0, i = 0;
      g.fillStyle = cols[0]; g.fillRect(0, 0, 128, 128);
      while (y < 128) {
        var h = 9 + r() * 20;
        g.fillStyle = cols[i++ % cols.length];
        g.beginPath(); g.moveTo(0, y);
        for (var x = 0; x <= 128; x += 16) g.lineTo(x, y + (r() - 0.5) * 6);
        g.lineTo(128, y + h + 6); g.lineTo(0, y + h + 6); g.fill();
        y += h;
      }
      speckle(g, r, 420, 'rgba(255,240,210,0.3)', 'rgba(80,40,30,0.25)');
      g.strokeStyle = 'rgba(90,55,40,0.55)'; g.lineWidth = 5; g.strokeRect(1, 1, 126, 126);
    },
    sodium: function (g, r) {
      g.fillStyle = '#d8d8cf'; g.fillRect(0, 0, 128, 128);
      speckle(g, r, 260, '#f6f6ee', '#a9a89c');
      for (var i = 0; i < 14; i++) { g.fillStyle = 'rgba(150,140,110,0.3)'; g.beginPath(); g.arc(r() * 128, r() * 128, 4 + r() * 12, 0, 7); g.fill(); }
    },
    glass: function (g) {
      g.fillStyle = '#bfeee6'; g.fillRect(0, 0, 128, 128);
      g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 8;
      g.beginPath(); g.moveTo(16, 70); g.lineTo(70, 16); g.stroke();
      g.lineWidth = 3; g.beginPath(); g.moveTo(30, 90); g.lineTo(90, 30); g.stroke();
    },
    ice: function (g, r) {
      g.fillStyle = '#c4ecfa'; g.fillRect(0, 0, 128, 128);
      speckle(g, r, 120, '#ffffff', '#9fd6ee');
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1.5;
      for (var i = 0; i < 10; i++) {
        var x = r() * 128, y = r() * 128;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 50, y + (r() - 0.5) * 50); g.stroke();
      }
    }
  };
  var BASE = { wood: 0xb98048, steel: 0x97a6ae, stone: 0xd3a06c, sodium: 0xd8d8cf, glass: 0xbfeee6, ice: 0xc4ecfa };

  // instance colours above 1 glow (hot steel, embers)
  function glowPatch(shader) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance += max( vColor.rgb - vec3( 1.0 ), vec3( 0.0 ) ) * 0.8;\n#endif');
  }

  function makeMesh(key, geo, mat, cap) {
    var mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = mat.opacity > 0.7;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    for (var i = 0; i < cap; i++) mesh.setColorAt(i, tmpC.setRGB(1, 1, 1));
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.userData.cap = cap;
    meshes[key] = mesh;
    meshList.push(mesh);
    return mesh;
  }

  function init(scene) {
    IDENT_Q = IDENT_Q || new THREE.Quaternion();
    ZERO_V = ZERO_V || new THREE.Vector3();
    nrmVec = new THREE.Vector3(0, 1, 0);
    tmpPos = new THREE.Vector3(); tmpVel = new THREE.Vector3();
    m4 = new THREE.Matrix4(); tmpS = new THREE.Vector3(); tmpC = new THREE.Color();
    var i;
    for (i = 0; i < meshList.length; i++) if (meshList[i].parent) meshList[i].parent.remove(meshList[i]);
    meshes = {}; meshList = [];
    if (!scene || !THREE.InstancedMesh) return;
    var boxG = new THREE.BoxGeometry(1, 1, 1);
    var sphG = new THREE.IcosahedronGeometry(0.5, 1);
    var cylG = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
    for (i = 0; i < MAT_NAMES.length; i++) {
      var name = MAT_NAMES[i], tex = canvasTex(DRAW[name]);
      if (tex) tex.encoding = THREE.sRGBEncoding;
      var opt = { color: tex ? 0xffffff : BASE[name], map: tex };
      if (name === 'glass') { opt.transparent = true; opt.opacity = 0.55; }
      if (name === 'ice') { opt.transparent = true; opt.opacity = 0.85; }
      var mb = new THREE.MeshStandardMaterial(opt);
      mb.roughness = name === 'steel' || name === 'glass' || name === 'ice' ? 0.4 : 0.85;
      mb.metalness = name === 'steel' ? 0.35 : 0;
      mb.onBeforeCompile = glowPatch;
      var ms = mb.clone();
      ms.flatShading = true; ms.onBeforeCompile = glowPatch;
      scene.add(makeMesh('box:' + name, boxG, mb, MAX_BODIES + MAX_BLOCKS));
      scene.add(makeMesh('sphere:' + name, sphG, ms, MAX_BODIES));
      if (name === 'steel') scene.add(makeMesh('barrel:steel', cylG, mb, MAX_BODIES));
    }
  }

  function draw(o) {
    if (o.hidden) return;
    var kind = o.tag === 'barrel' ? 'barrel' : o.shape;
    var mesh = meshes[kind + ':' + o.mat] || meshes[o.shape + ':' + o.mat];
    if (!mesh || mesh.count >= mesh.userData.cap) return;
    var i = mesh.count++;
    var s = 1;
    if (o.life !== undefined && o.life !== Infinity && o.tag === 'debris') s = clamp((o.life - o.age) / 1.5, 0.05, 1);
    tmpS.set(o.hx * 2 * s, o.hy * 2 * s, o.hz * 2 * s);
    m4.compose(o.pos, o.quat, tmpS);
    mesh.setMatrixAt(i, m4);
    var k = 1 - o.char * 0.82;
    // slight per-object tint so stacks read as separate blocks
    var v = 0.9 + ((o.uid * 37) % 11) / 55;
    var r = k * v, g = k * v, b = k * v;
    if (o.tag === 'barrel' && o.hot <= 0) { r *= 1.0; g *= 0.55; b *= 0.42; }
    if (o.burning > 0) {
      var f = 0.7 + 0.3 * Math.sin(simT * 17 + o.uid);
      r += 1.1 * f; g += 0.25 * f;
    } else if (o.hot > 0) {
      var h = o.hot;
      r += h * 1.8; g += h * h * 0.8; b += h * h * h * 0.25;
    }
    if (o.color) { tmpC.setHex(o.color); r *= tmpC.r; g *= tmpC.g; b *= tmpC.b; }
    mesh.setColorAt(i, tmpC.setRGB(r, g, b));
  }

  function sync() {
    var i;
    if (!meshList.length) return;
    for (i = 0; i < meshList.length; i++) meshList[i].count = 0;
    for (i = 0; i < blocks.length; i++) draw(blocks[i]);
    for (i = 0; i < list.length; i++) draw(list[i]);
    for (i = 0; i < meshList.length; i++) {
      var m = meshList[i];
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
  }

  CC.bodies = {
    init: init, reset: reset, step: step, sync: sync,
    spawn: spawn, remove: remove, list: list, impulse: impulse, blast: blast,
    blocks: blocks, hitBlock: hitBlock, raycast: raycast, collidePlayer: collidePlayer,
    ignite: ignite, addBlock: addBlock, loosen: dropBlock, dropStatic: dropStatic, column: buildTinted, nearestConductor: nearestConductor,
    wake: wake, wakeNear: wakeNear, MATS: MATS
  };
})();
