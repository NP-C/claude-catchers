window.CC = window.CC || {};
(function () {
'use strict';
var CC = window.CC;

// ---------------------------------------------------------------- constants
var N = 129, CELL = 0.5, HALF = 32, NN = N * N, AREA = CELL * CELL;
var SEA = -0.3, HMIN = -40, HMAX = 40, peak = 9; // peak: the highest ground so far, so rays stay cheap
function lim(y) { y = clamp(y, HMIN, HMAX); if (y > peak) peak = y; return y; }
var SIM_DT = 1 / 30;
var FISSURE_SPEED = 48;
var FIRE_LONG = 2.5, SINK = 0.05, SINK_MAX = 1.4; // fires last this much longer, and burn this many metres a second into the ground
var MAXGAS = 24, BUBBLES = 8, GAS_LIFE = 14;

// ---------------------------------------------------------------- state
var h = new Float32Array(NN);        // ground
var orig = new Float32Array(NN);     // ground as generated
var lip = new Float32Array(NN);      // fissure lip already applied
var d = new Float64Array(NN);        // water depth
var qx = new Float64Array(NN);       // flux k -> k+1 (m3/s)
var qz = new Float64Array(NN);       // flux k -> k+N
var scl = new Float64Array(NN);      // outflow limiter
var wet = new Float32Array(NN), scorch = new Float32Array(NN), ash = new Float32Array(NN); // ash: volcanic rock, for good
var fire = new Float32Array(NN), fireOwn = new Array(NN);
var charge = new Float32Array(NN), chargeOwn = new Array(NN);
var colKey = new Int32Array(NN);
var noiseJ = new Float32Array(NN);   // per-vertex colour jitter
var snow = new Float32Array(NN), molten = new Float32Array(NN), sunk = new Float32Array(NN); // ice on raised mountains, glowing melted ground, how far fire has eaten in
var fireList = [], chargeList = [], moltenList = [], sinkT = 0;
var queue = new Int32Array(NN), seen = new Uint8Array(NN);
var tips = [], opening = [], gas = [];

var flat = 0.8; // the height a bass drop levels the ground to
var simAcc = 0, calm = 0, asleep = false;
var scanT = 0, flameAcc = 0, smokeAcc = 0, sparkAcc = 0, gasAcc = 0, steamAcc = 0, visT = 0;
var steamX = 0, steamZ = 0;

var W = {};
CC.world = W;
W.gas = gas;
W.SEA = SEA;
W.N = N;
W.CELL = CELL;

// ---------------------------------------------------------------- helpers
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function smooth(a, b, v) { var t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function mulberry(a) {
  a = a >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
var vrng = mulberry(99);             // visuals only
function hash2(ix, iz, s) {
  var n = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(s, 2147483647);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, z, s) {
  var ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  return lerp(lerp(hash2(ix, iz, s), hash2(ix + 1, iz, s), fx),
              lerp(hash2(ix, iz + 1, s), hash2(ix + 1, iz + 1, s), fx), fz);
}
function emit(name, data) { if (CC.bus && CC.bus.emit) CC.bus.emit(name, data); }
function wake() { asleep = false; calm = 0; waterDirty = true; }
function cellI(x) { return clamp(Math.round((x + HALF) / CELL), 0, N - 1); }

// call fn(k, dist, wx, wz) for every vertex within r of (x,z)
var bI0 = 0, bI1 = 0, bJ0 = 0, bJ1 = 0;
function bounds(x, z, r) {
  bI0 = Math.max(0, Math.ceil((x - r + HALF) / CELL));
  bI1 = Math.min(N - 1, Math.floor((x + r + HALF) / CELL));
  bJ0 = Math.max(0, Math.ceil((z - r + HALF) / CELL));
  bJ1 = Math.min(N - 1, Math.floor((z + r + HALF) / CELL));
}
function forDisc(x, z, r, fn) {
  bounds(x, z, r);
  var i0 = bI0, i1 = bI1, j0 = bJ0, j1 = bJ1, n = 0;
  for (var j = j0; j <= j1; j++) {
    var wz = -HALF + j * CELL;
    for (var i = i0; i <= i1; i++) {
      var wx = -HALF + i * CELL, dist = Math.hypot(wx - x, wz - z);
      if (dist <= r) { fn(j * N + i, dist, wx, wz); n++; }
    }
  }
  if (!n && Math.abs(x) <= HALF && Math.abs(z) <= HALF) {
    var ci = cellI(x), cj = cellI(z);
    fn(cj * N + ci, 0, -HALF + ci * CELL, -HALF + cj * CELL);
  }
}

// ---------------------------------------------------------------- queries
function height(x, z) {
  var gx = clamp((x + HALF) / CELL, 0, N - 1), gz = clamp((z + HALF) / CELL, 0, N - 1);
  var i = gx | 0, j = gz | 0;
  if (i > N - 2) i = N - 2;
  if (j > N - 2) j = N - 2;
  var fx = gx - i, fz = gz - j, k = j * N + i;
  if (fx + fz <= 1) return h[k] + (h[k + 1] - h[k]) * fx + (h[k + N] - h[k]) * fz;
  var D = h[k + N + 1];
  return D + (h[k + N] - D) * (1 - fx) + (h[k + 1] - D) * (1 - fz);
}
function sample(a, x, z) {
  var gx = clamp((x + HALF) / CELL, 0, N - 1), gz = clamp((z + HALF) / CELL, 0, N - 1);
  var i = gx | 0, j = gz | 0;
  if (i > N - 2) i = N - 2;
  if (j > N - 2) j = N - 2;
  var fx = gx - i, fz = gz - j, k = j * N + i;
  return lerp(lerp(a[k], a[k + 1], fx), lerp(a[k + N], a[k + N + 1], fx), fz);
}
function waterDepth(x, z) {
  if (x < -HALF || x > HALF || z < -HALF || z > HALF) return Math.max(0, SEA - height(x, z));
  return sample(d, x, z);
}
function setV(out, x, y, z) { out.x = x; out.y = y; out.z = z; return out; }

W.height = height;
W.waterDepth = waterDepth;
W.surface = function (x, z) { return height(x, z) + waterDepth(x, z); };
W.normal = function (x, z, out) {
  out = out || new THREE.Vector3();
  var e = 0.25;
  var nx = height(x - e, z) - height(x + e, z), nz = height(x, z - e) - height(x, z + e), ny = 2 * e;
  var l = Math.sqrt(nx * nx + ny * ny + nz * nz);
  return setV(out, nx / l, ny / l, nz / l);
};
function cellVelX(k, i) {
  return ((i > 0 ? qx[k - 1] : 0) + (i < N - 1 ? qx[k] : 0)) * 0.5 / (CELL * Math.max(d[k], 0.12));
}
function cellVelZ(k, j) {
  return ((j > 0 ? qz[k - N] : 0) + (j < N - 1 ? qz[k] : 0)) * 0.5 / (CELL * Math.max(d[k], 0.12));
}
W.waterVel = function (x, z, out) {
  out = out || new THREE.Vector3();
  var i = cellI(x), j = cellI(z), k = j * N + i;
  if (d[k] < 0.005 || Math.abs(x) > HALF || Math.abs(z) > HALF) return setV(out, 0, 0, 0);
  return setV(out, clamp(cellVelX(k, i), -9, 9), 0, clamp(cellVelZ(k, j), -9, 9));
};

function cast(o, dir, max, water) {
  var dx = dir.x, dy = dir.y, dz = dir.z, l = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (!l) return null;
  dx /= l; dy /= l; dz /= l;
  if (max === undefined) max = 100;
  var t = 0, prev = 0, roof = water ? peak + rained + heaving : peak; // rain can lift the water above the highest ground
  for (var n = 0; n < 2000; n++) {
    var x = o.x + dx * t, y = o.y + dy * t, z = o.z + dz * t;
    if (dy >= 0 && y > roof + 0.5) return null;
    var g = height(x, z), s = g;
    if (water) { var w = waterDepth(x, z); if (w > 0.05) s = g + w; }
    if (y <= s) {
      var lo = prev, hi = t;
      for (var b = 0; b < 14; b++) {
        var m = (lo + hi) * 0.5, mx = o.x + dx * m, mz = o.z + dz * m, ms = height(mx, mz);
        if (water) { var mw = waterDepth(mx, mz); if (mw > 0.05) ms += mw; }
        if (o.y + dy * m <= ms) hi = m; else lo = m;
      }
      var hx = o.x + dx * hi, hz = o.z + dz * hi;
      return { t: hi, x: hx, y: o.y + dy * hi, z: hz, water: !!water && waterDepth(hx, hz) > 0.05 };
    }
    if (t >= max) return null;
    prev = t;
    // big steps only when well above the highest possible ground
    var step = y > roof ? Math.max(0.25, (y - roof) * 0.7) : 0.2;
    t = Math.min(max, t + step);
  }
  return null;
}
W.raycast = function (o, dir, max) { return cast(o, dir, max, false); };
W.raycastWater = function (o, dir, max) { return cast(o, dir, max, true); };

// ---------------------------------------------------------------- generation
function generate(seed) {
  var rng = mulberry((seed | 0) * 2654435761 + 12345);
  var s1 = (rng() * 1e6) | 0, s2 = (rng() * 1e6) | 0, s3 = (rng() * 1e6) | 0;
  var pools = [], tries = 0, p, q, ok;
  while (pools.length < 3 && tries++ < 400) {
    p = { x: (rng() - 0.5) * 40, z: 3 + rng() * 15, r: 2.6 + rng() * 1.7, depth: 0.32 + rng() * 0.26, ph: rng() * 6.28 };
    ok = Math.hypot(p.x, p.z - 25) > 9 + p.r * 1.6 && Math.hypot(p.x, p.z) > p.r * 1.7 && Math.abs(p.x) + p.r * 1.6 < 27;
    for (var a = 0; ok && a < pools.length; a++) {
      q = pools[a];
      if (Math.hypot(p.x - q.x, p.z - q.z) < (p.r + q.r) * 1.6 || Math.hypot(p.x + q.x, p.z + q.z) < (p.r + q.r) * 1.6) ok = false;
    }
    if (ok) pools.push(p);
  }
  function base(x, z) {
    return 0.95 + (vnoise(x / 15 + 40, z / 15 + 40, s1) - 0.5) * 2.1 +
      (vnoise(x / 6.5 + 40, z / 6.5 + 40, s2) - 0.5) * 0.7 + (vnoise(x / 2.4 + 40, z / 2.4 + 40, s3) - 0.5) * 0.12;
  }
  function land(x, z) { return clamp((base(x, z) + base(-x, -z)) * 0.5, 0.12, 2.2); }
  for (a = 0; a < pools.length; a++) {
    p = pools[a];
    p.b = clamp(land(p.x, p.z), 0.45, 1.3);
    p.level = p.b - 0.07;
  }
  d.fill(0);
  for (var k = 0; k <= (NN - 1) / 2; k++) {
    var i = k % N, j = (k / N) | 0, x = -HALF + i * CELL, z = -HALF + j * CELL;
    var v = land(x, z), water = 0;
    var sd = Math.min(Math.hypot(x, z - 25), Math.hypot(x, z + 25));
    var flat = 1 - smooth(6.2, 10, sd);
    v = lerp(v, 0.7, flat);
    for (a = 0; a < pools.length; a++) {
      p = pools[a];
      for (var sg = 1; sg >= -1; sg -= 2) {
        var ux = x * sg - p.x, uz = z * sg - p.z, rr = Math.hypot(ux, uz);
        if (rr > p.r * 2) continue;
        var warp = rr * (1 + 0.17 * Math.sin(3 * Math.atan2(uz, ux) + p.ph));
        v = lerp(v, p.b, 1 - smooth(p.r, p.r * 1.55, warp));
        if (warp < p.r) v -= p.depth * Math.pow(1 - (warp / p.r) * (warp / p.r), 0.7);
        if (warp < p.r * 1.15 && v < p.level) water = p.level - v;
      }
    }
    // shore: slopes under the sea, but stays flat around the spawns
    var m = Math.max(Math.abs(x), Math.abs(z));
    var start = lerp(27.8, 31.1, 1 - smooth(6.1, 8, sd));
    v = lerp(v, -1.7, smooth(start, 32, m));
    if (m > 26 && v < SEA) water = SEA - v;
    var mk = NN - 1 - k;
    h[k] = h[mk] = v;
    d[k] = water; d[mk] = water;
  }
  orig.set(h);
  for (k = 0; k < NN; k++) {
    noiseJ[k] = hash2(k % N, (k / N) | 0, s3) - 0.5;
    wet[k] = d[k] > 0.01 ? 1 : 0;
  }
}

// ---- the grove: a small bowl with a stream, a pond and two dammed tarns on the slopes
var open = '', hell = false, grove = false, LEVEL = 0.34, fuel = new Float32Array(NN), fuel0 = new Float32Array(NN), fuelT = 0;
function streamZ(x) { return 1.3 * Math.sin(x * 0.32) * (1 - smooth(11, 14, Math.abs(x))); }
function generateGrove(seed) {
  var rng = mulberry((seed | 0) * 40503 + 77), s1 = (rng() * 1e6) | 0, s2 = (rng() * 1e6) | 0;
  d.fill(0);
  for (var k = 0; k <= (NN - 1) / 2; k++) {
    var x = -HALF + (k % N) * CELL, z = -HALF + ((k / N) | 0) * CELL, r = Math.hypot(x, z), water = 0;
    var n = (vnoise(x / 6 + 40, z / 6 + 40, s1) + vnoise(-x / 6 + 40, -z / 6 + 40, s1)) * 0.5 - 0.5;
    var v = 0.72 + n * 0.5 + 6.2 * smooth(14.2, 24, r) + smooth(16, 30, r) * n * 3;
    // stream and pond
    var sd = Math.abs(z - streamZ(x)), inStream = 1 - smooth(13, 15.2, r);
    v = lerp(v, -0.12, (1 - smooth(0.5, 2.3, sd)) * inStream);
    v = lerp(v, -0.55, 1 - smooth(1.2, 4.4, r));
    if ((sd < 2.6 || r < 5) && r < 15.5 && v < LEVEL) water = LEVEL - v;
    // tarns, each behind an earth bank
    var td = Math.hypot(Math.abs(x) - 19.8, z);
    if (td < 6) {
      v = lerp(v, Math.max(v, 3.35), 1 - smooth(4.2, 5.4, td));
      v = lerp(v, 1.75, 1 - smooth(2.1, 3.5, td));
      if (td < 3.6 && v < 3.05) water = 3.05 - v;
    }
    var mk = NN - 1 - k;
    h[k] = h[mk] = v; d[k] = d[mk] = water;
    var f = vnoise(x / 3.2 + 90, z / 3.2 + 90, s2) + vnoise(-x / 3.2 + 90, -z / 3.2 + 90, s2);
    fuel0[k] = fuel0[mk] = f > 1.02 && r > 4 && r < 23 && !water && sd > 2.1 && td > 5 && Math.hypot(x, Math.abs(z) - 12) > 2.5 ? Math.min(1, (f - 1.02) * 5) : 0;
  }
  orig.set(h); fuel.set(fuel0);
  for (k = 0; k < NN; k++) { noiseJ[k] = hash2(k % N, (k / N) | 0, s2) - 0.5; wet[k] = d[k] > 0.01 ? 1 : 0; }
}
// ---- hell: black rock around pools of lava. Lava is the water sim with other colours, so craters fill with it
var LAVA = 0.2;
function generateHell(seed) {
  var rng = mulberry((seed | 0) * 7717 + 5), s1 = (rng() * 1e6) | 0;
  d.fill(0); fuel0.fill(0);
  for (var k = 0; k <= (NN - 1) / 2; k++) {
    var x = -HALF + (k % N) * CELL, z = -HALF + ((k / N) | 0) * CELL, r = Math.hypot(x, z);
    var n = (vnoise(x / 4 + 40, z / 4 + 40, s1) + vnoise(-x / 4 + 40, -z / 4 + 40, s1)) * 0.5 - 0.5;
    var v = 0.62 + n * 0.7 + (6 + n * 7) * smooth(18.4, 24, r), pool = 1e9;
    [[0, 0, 3.4], [10.5, 1.5, 2.8], [-10.5, -1.5, 2.8], [-7.2, 11, 2.3], [7.2, -11, 2.3]].forEach(function (q) { pool = Math.min(pool, Math.hypot(x - q[0], z - q[1]) - q[2]); });
    pool += n * 1.2; v = lerp(v, -0.75, 1 - smooth(-0.9, 1, pool));
    var mk = NN - 1 - k; h[k] = h[mk] = v; d[k] = d[mk] = pool < 1.5 && v < LAVA ? LAVA - v : 0;
  }
  orig.set(h); for (k = 0; k < NN; k++) { noiseJ[k] = hash2(k % N, (k / N) | 0, s1) - 0.5; wet[k] = d[k] > 0.01 ? 1 : 0; }
}
// ---- red canyon: a river gorge you cross on three rock bridges, which break for good. Moonlit reef: ankle-deep water nearly everywhere
function generateOpen(seed) {
  var reef = open === 'reef', rng = mulberry((seed | 0) * 6151 + 19), s1 = (rng() * 1e6) | 0, level = reef ? 0.3 : -0.75, rim = reef ? 19.4 : 20.4;
  d.fill(0); fuel0.fill(0);
  for (var k = 0; k <= (NN - 1) / 2; k++) {
    var x = -HALF + (k % N) * CELL, z = -HALF + ((k / N) | 0) * CELL, r = Math.hypot(x, z), v;
    var n = (vnoise(x / 5 + 40, z / 5 + 40, s1) + vnoise(-x / 5 + 40, -z / 5 + 40, s1)) * 0.5 - 0.5;
    var home = 1 - smooth(2.5, 5, Math.hypot(x, Math.abs(z) - (reef ? 15 : 16)));
    if (reef) {
      v = lerp(0.08 + n * 1.5, -0.7, 1 - smooth(1.5, 5, r)); v = lerp(v, 0.55, home); v += (3.4 + n * 5) * smooth(rim, 25, r);
    } else {
      v = 0.8 + n * 0.8; // two mesas a side with a ramp up from your own end
      [[11, 8.5], [-11, 8.5]].forEach(function (q) { var a = z < 0 ? -1 : 1, m = Math.hypot(x * a - q[0], (z * a - q[1]) * 1.2); v += 1.5 * (1 - smooth(2.4, 5.6, m)); });
      var gorge = Math.abs(z - Math.sin(x * 0.28) * 1.6), bridge = Math.min(Math.abs(x), Math.abs(Math.abs(x) - 10.5));
      var cutIn = (1 - smooth(1, 4.2, gorge)) * smooth(0.9, 1.9, bridge); v = lerp(v, -1.5, cutIn);
      v = lerp(v, 0.75, home); v += (7 + n * 5) * smooth(rim, 25, r);
    }
    var mk = NN - 1 - k; h[k] = h[mk] = v; d[k] = d[mk] = v < level && r < 23 ? level - v : 0;
  }
  orig.set(h); for (k = 0; k < NN; k++) { noiseJ[k] = hash2(k % N, (k / N) | 0, s1) - 0.5; wet[k] = d[k] > 0.01 ? 1 : 0; }
}
// Raise every pool, and flood any low ground, by this much
W.lava = function (up) {
  if (!hell) return;
  for (var k = 0; k < NN; k++) { var x = -HALF + (k % N) * CELL, z = -HALF + ((k / N) | 0) * CELL; if (x * x + z * z < 400 && h[k] < LAVA + up && d[k] > 0.004) d[k] = Math.max(d[k], LAVA + up - h[k]); }
  wake();
};
// Tall grass still standing here, 0..1
W.grass = function (x, z) { return grove ? fuel[cellI(z) * N + cellI(x)] : 0; };
// Open a channel between two points, sloping from y0 to y1
W.cut = function (x0, z0, x1, z1, half, y0, y1) {
  var dx = x1 - x0, dz = z1 - z0, L = dx * dx + dz * dz, i0 = N, i1 = 0, j0 = N, j1 = 0;
  for (var k = 0; k < NN; k++) {
    var i = k % N, j = (k / N) | 0, x = -HALF + i * CELL, z = -HALF + j * CELL, t = clamp(((x - x0) * dx + (z - z0) * dz) / L, 0, 1);
    var off = Math.hypot(x - x0 - dx * t, z - z0 - dz * t); if (off > half * 1.5) continue;
    var y = lerp(y0, y1, t) + Math.pow(Math.max(0, off / half - 0.5), 2) * 1.6;
    if (y < h[k]) { h[k] = y; i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
  }
  markT(i0, j0, i1, j1); wake();
};

W.reset = function (seed) {
  if (seed === undefined) seed = 1;
  grove = CC.map === 'grove'; hell = CC.map === 'hell'; open = CC.map === 'canyon' || CC.map === 'reef' ? CC.map : ''; fuel.fill(0);
  if (open) generateOpen(seed); else if (hell) generateHell(seed); else if (grove) generateGrove(seed); else generate(seed);
  var sum = 0, cnt = 0; if (CC.inside) for (var c = 0; c < NN; c++) if (d[c] < 0.01 && CC.inside(-HALF + (c % N) * CELL, -HALF + ((c / N) | 0) * CELL, 2)) { sum += h[c]; cnt++; } flat = cnt ? sum / cnt : 0.8;
  theme();
  qx.fill(0); qz.fill(0); lip.fill(0); scorch.fill(0); ash.fill(0); snow.fill(0); molten.fill(0); sunk.fill(0); moltenList.length = 0; sinkT = 0; fire.fill(0); charge.fill(0); colKey.fill(0);
  fireList.length = 0; chargeList.length = 0; tips.length = 0; opening.length = 0; gas.length = 0;
  rained = 0; peak = 9; heaving = 0; px = null; volBase = -1; flooded = false; simAcc = 0; asleep = false; calm = 0; flameAcc = smokeAcc = sparkAcc = gasAcc = steamAcc = 0;
  markT(0, 0, N - 1, N - 1);
  waterDirty = true;
};

// ---------------------------------------------------------------- terrain edits
var dI0 = N, dI1 = -1, dJ0 = N, dJ1 = -1;   // geometry dirty rect
var cJ0 = N, cJ1 = -1;                       // colour dirty rows
var waterDirty = true;
function markT(i0, j0, i1, j1) {
  if (i0 > i1 || j0 > j1) return;
  dI0 = Math.min(dI0, Math.max(0, i0 - 1)); dJ0 = Math.min(dJ0, Math.max(0, j0 - 1));
  dI1 = Math.max(dI1, Math.min(N - 1, i1 + 1)); dJ1 = Math.max(dJ1, Math.min(N - 1, j1 + 1));
}
function markDisc(x, z, r) { bounds(x, z, r); markT(bI0, bJ0, bI1, bJ1); wake(); }

W.dig = function (x, z, r, depth) {
  if (!(r > 0) || !isFinite(x + z + depth)) return;
  forDisc(x, z, r * 1.6, function (k, dist) {
    var u = dist / r, dy = 0;
    if (u < 1) dy -= depth * (1 - u * u);
    var e = (u - 1.08) / 0.24;
    dy += depth * 0.2 * Math.exp(-e * e);
    h[k] = lim(h[k] + dy);
  });
  markDisc(x, z, r * 1.6);
};
W.raise = function (x, z, r, amt) {
  if (!(r > 0) || !isFinite(x + z + amt)) return;
  forDisc(x, z, r, function (k, dist) {
    var u = dist / r;
    h[k] = lim(h[k] + amt * (1 - u * u) * (1 - u * u));
  });
  markDisc(x, z, r);
};
// Earth dropped here piles up: the taller the heap already is, the wider the next load spreads
W.pile = function (x, z, amt) { var r = 1.5 + 0.3 * clamp(height(x, z) - sample(orig, x, z), 0, 5); W.raise(x, z, r, amt); };
// A mountain of ice: the ground goes up and turns white
W.frostUp = function (x, z, r, amt) { W.raise(x, z, r, amt); forDisc(x, z, r, function (k, dist) { snow[k] = Math.min(1, snow[k] + 1.6 * (1 - dist / r)); scorch[k] = 0; }); };
// The deepest dug spot within r, measured from the ground as it was at the start
W.deepest = function (x, z, r) { var out = { x: x, z: z, depth: 0 }; forDisc(x, z, r, function (k, dist, wx, wz) { var q = orig[k] - h[k]; if (q > out.depth) { out.depth = q; out.x = wx; out.z = wz; } }); return out; };
// Swell towards a cone with a crater in the top. k: how much of its full height it has reached
W.flatten = function (x, z, r0, r1, k) { // level the ground in this ring. Water that gets filled in goes; lava pools stay
  forDisc(x, z, r1, function (c, dist, wx, wz) {
    if (dist < r0 || !CC.inside(wx, wz, -0.4) || hell && d[c] > 0.004) return;
    var dy = (flat - h[c]) * k; h[c] += dy; if (dy > 0 && d[c] > 0) d[c] = Math.max(0, d[c] - dy); scorch[c] *= 1 - k; snow[c] *= 1 - k; ash[c] *= 1 - k; sunk[c] = 0;
  });
  markDisc(x, z, r1);
};
W.level = function () { return flat; };
W.cone = function (x, z, r, top, k) {
  forDisc(x, z, r, function (c, dist) {
    var lip = 2, u = Math.max(dist, lip), y = orig[c] + top * k * Math.pow(1 - (u - lip) / (r - lip), 1.25) * (1 + noiseJ[c] * 0.12); if (dist < lip) y -= 1.5 * k * (1 - dist * dist / lip / lip);
    if (h[c] < y || dist < lip) h[c] = lim(h[c] + (y - h[c]) * 0.16); scorch[c] = Math.max(scorch[c], Math.min(1, (1 - dist / r) * 3.5) * k); ash[c] = Math.max(ash[c], Math.min(1, (1 - dist / r) * 5 + noiseJ[c]) * k); snow[c] = 0;
  });
  markDisc(x, z, r);
};
// Heat that eats the ground away and leaves it glowing, then black glass. floor: never melt below this height
W.melt = function (x, z, r, depth, floor) {
  if (!(r > 0) || !isFinite(x + z + depth)) return;
  if (floor === undefined) floor = HMIN;
  forDisc(x, z, r, function (k, dist) {
    var u = dist / r, f = 1 - u * u;
    if (h[k] > floor) h[k] = Math.max(HMIN, floor, h[k] - depth * f * (snow[k] > 0.2 ? 1.8 : 1));
    snow[k] = 0; scorch[k] = 1;
    if (d[k] < 0.05) { if (molten[k] <= 0) moltenList.push(k); molten[k] = Math.max(molten[k], f); }
  });
  markDisc(x, z, r);
};
W.moltenAt = function (x, z) { return molten[cellI(z) * N + cellI(x)]; };
W.scorch = function (x, z, r, amt) {
  forDisc(x, z, r, function (k, dist) { scorch[k] = Math.min(1, scorch[k] + (amt || 0.7) * (1 - 0.6 * dist / r)); });
};

// ---------------------------------------------------------------- fissures
function carve(s, open) {
  var hw = s.hw * (0.55 + 0.45 * open), depth = s.depth * open, R = hw + 0.7;
  forDisc(s.x, s.z, R, function (k, dist, wx, wz) {
    var jag = noiseJ[k];
    var w = hw * (1 + jag * 0.5);
    if (dist < w) {
      var f = Math.pow(clamp((w - dist) / Math.max(0.15, w - 0.24), 0, 1), 0.75);
      var target = Math.max(HMIN, s.base - depth * f * (1 + jag * 0.3));
      if (target < h[k]) h[k] = target;
    } else if (dist < w + 0.6 && h[k] > s.base - 0.35) {
      var side = (wx - s.x) * -s.dz + (wz - s.z) * s.dx;
      var t = 1 - (dist - w) / 0.6;
      var want = (side > 0 ? 0.34 : 0.09) * open * t * (1 + jag);
      if (want > lip[k]) { h[k] = lim(h[k] + want - lip[k]); lip[k] = want; }
    }
  });
  bounds(s.x, s.z, R);
  markT(bI0, bJ0, bI1, bJ1);
}
function makeTip(x, z, dx, dz, length, owner, rng, branch, was) { // was: the ground before this crack, so a second one on the same spot starts from the bottom of the first
  return { x: x, z: z, dx: dx, dz: dz, hx: dx, hz: dz, left: length, total: length, owner: owner, rng: rng,
    branch: branch, since: 0.8, was: was, nextBranch: 2 + rng() * 2.5, carry: 0 };
}
W.fissure = function (x, z, dx, dz, length, owner) {
  var l = Math.hypot(dx, dz);
  if (!l || !isFinite(x + z + l + length) || tips.length > 24) return;
  var seed = (Math.round(x * 97) * 31 + Math.round(z * 89) * 17 + Math.round(dx / l * 1000) * 7 + Math.round(dz / l * 1000)) | 0;
  tips.push(makeTip(x, z, dx / l, dz / l, Math.min(length || 12, 60), owner, mulberry(seed), false, h.slice()));
  wake();
};
var STEP_F = 0.3;
function advanceFissures(dt) {
  for (var t = tips.length - 1; t >= 0; t--) {
    var f = tips[t];
    f.carry += FISSURE_SPEED * dt * (f.branch ? 0.6 : 1);
    while (f.carry >= STEP_F && f.left > 0) {
      f.carry -= STEP_F; f.left -= STEP_F;
      var turn = (f.rng() - 0.5) * 0.95;
      var c = Math.cos(turn), s = Math.sin(turn);
      var nx = f.dx * c - f.dz * s, nz = f.dx * s + f.dz * c;
      // pull back toward the aimed heading
      nx = nx * 0.75 + f.hx * 0.25; nz = nz * 0.75 + f.hz * 0.25;
      var nl = Math.hypot(nx, nz);
      f.dx = nx / nl; f.dz = nz / nl;
      f.x += f.dx * STEP_F; f.z += f.dz * STEP_F;
      if (Math.abs(f.x) > 31 || Math.abs(f.z) > 31) { f.left = 0; break; }
      var taper = smooth(0, Math.min(3, f.total * 0.4), f.left) * 0.65 + 0.35;
      var top = sample(orig, f.x, f.z), base = Math.min(top, sample(f.was, f.x, f.z)), wide = Math.min(1.1, (top - base) * 0.13); // the deeper it already is, the wider it opens
      var seg = { x: f.x, z: f.z, dx: f.dx, dz: f.dz, base: base, age: 0,
        hw: ((f.branch ? 0.48 : 0.82) + (f.branch ? 0 : wide)) * taper * (0.85 + f.rng() * 0.3),
        depth: (f.branch ? 1.3 : 3 + f.rng()) * taper };
      opening.push(seg);
      carve(seg, 0.25);
      wake();
      if (!f.branch) {
        f.since += STEP_F;
        if (f.since >= 0.8) {
          f.since -= 0.8;
          emit('fissure', { x: f.x, z: f.z, dx: f.dx, dz: f.dz, width: seg.hw * 2, owner: f.owner });
          if (CC.fx && CC.fx.dust) CC.fx.dust(f.x, height(f.x + f.dz, f.z - f.dx) + 0.2, f.z, 8, 0xc08a58);
        }
        f.nextBranch -= STEP_F;
        if (f.nextBranch <= 0 && tips.length < 24) {
          f.nextBranch = 2.2 + f.rng() * 2.8;
          var a = (f.rng() < 0.5 ? -1 : 1) * (0.7 + f.rng() * 0.6);
          var bx = f.dx * Math.cos(a) - f.dz * Math.sin(a), bz = f.dx * Math.sin(a) + f.dz * Math.cos(a);
          tips.push(makeTip(f.x, f.z, bx, bz, 1.2 + f.rng() * 2.2, f.owner, mulberry((f.rng() * 1e9) | 0), true, f.was));
        }
      }
    }
    if (f.left <= 0) tips.splice(t, 1);
  }
  // already-cut segments keep ripping wider and deeper
  var n = 0;
  for (var i = 0; i < opening.length; i++) {
    var g = opening[i];
    var before = (g.age / 0.09) | 0;
    g.age += dt;
    var open = Math.min(1, 0.25 + g.age / 0.2);
    if (((g.age / 0.09) | 0) !== before || open >= 1) { carve(g, open); wake(); }
    if (open < 1) opening[n++] = g;
  }
  opening.length = n;
}

// ---------------------------------------------------------------- water
var volBase = -1, flooded = false, floodN = 0, rained = 0; // rained: metres of rain the permanent storm has poured on every spot
W.rain = function (metres) { if (hell || !(metres > 0)) return; rained += metres; for (var k = 0; k < NN; k++) d[k] += metres; wake(); };
W.rained = function () { return rained; };
// Hellstorm: the sea itself heaves. Real water moves, so whatever floats moves with it
var heaving = 0, hx = new Float32Array(N), hz = new Float32Array(N), hd = new Float32Array(2 * N), px = null, pz = null, pd = null;
W.heave = function (t, amp) {
  var i, j, k = 0; for (i = 0; i < N; i++) { var c = i * CELL - HALF; hx[i] = Math.sin(c * 0.3 + t * 1.9); hz[i] = Math.cos(c * 0.19 - t * 1.2); } for (i = 0; i < 2 * N; i++) hd[i] = 0.7 * Math.sin((i * CELL - 2 * HALF) * 0.21 + t * 2.4);
  if (px) for (j = 0; j < N; j++) for (i = 0; i < N; i++, k++) if (d[k] > 0.6) d[k] = Math.max(0.3, d[k] + amp * (hx[i] * hz[j] + hd[i + j] - px[i] * pz[j] - pd[i + j]));
  px = px || new Float32Array(N); pz = pz || new Float32Array(N); pd = pd || new Float32Array(2 * N); px.set(hx); pz.set(hz); pd.set(hd); heaving = amp * 3; wake();
};
// The whole world turns to hell while it lasts
var saved = null;
W.scorch = function (on) {
  if (!R || !R.sky || !!saved === !!on) return; var sky = R.sky.material.uniforms, u = R.waterMat.uniforms, fog = R.scene.fog, L = [[sky.uTop.value, 0x12040a], [sky.uHor.value, 0xb8300c], [fog.color, 0x5e160a], [R.scene.background, 0x5e160a], [W.hemi.color, 0xff9a6a], [W.hemi.groundColor, 0xc23a12], [W.sun.color, 0xffa070]], U = [[u.uShallow.value, 0xffb52e], [u.uDeep.value, 0xf2480c], [u.uFoam.value, 0xffe27a], [u.uSky.value, 0xff5a1f]];
  if (on) { saved = { c: L.concat(U).map(function (e) { return e[0].clone(); }), near: fog.near, far: fog.far, sun: W.sun.intensity, lava: u.uLava.value }; L.forEach(function (e) { e[0].set(e[1]); }); U.forEach(function (e) { e[0].copy(col(e[1])); }); fog.near = 14; fog.far = 80; W.sun.intensity = 0.62; u.uLava.value = 1; }
  else { L.concat(U).forEach(function (e, i) { e[0].copy(saved.c[i]); }); fog.near = saved.near; fog.far = saved.far; W.sun.intensity = saved.sun; u.uLava.value = saved.lava; saved = null; }
};
function simulate(dt) {
  var C = dt * (CC.G || 14), maxq = 0, i, j, k, a, b, q, He;
  for (j = 0; j < N; j++) {
    for (i = 0; i < N; i++) {
      k = j * N + i; a = d[k];
      if (i < N - 1) {
        b = d[k + 1];
        if (a > 0 || b > 0) {
          He = (a > b ? a : b) * 0.7; He = He < 0.08 ? 0.08 : He > 2 ? 2 : He;
          q = qx[k] * 0.993 + C * He * (h[k] + a - h[k + 1] - b);
          if (a < 0.025 && b < 0.025) q *= 0.8;
          if ((q > 0 && a <= 0) || (q < 0 && b <= 0)) q = 0;
          qx[k] = q > 5 ? 5 : q < -5 ? -5 : q;
        } else qx[k] = 0;
      }
      if (j < N - 1) {
        b = d[k + N];
        if (a > 0 || b > 0) {
          He = (a > b ? a : b) * 0.7; He = He < 0.08 ? 0.08 : He > 2 ? 2 : He;
          q = qz[k] * 0.993 + C * He * (h[k] + a - h[k + N] - b);
          if (a < 0.025 && b < 0.025) q *= 0.8;
          if ((q > 0 && a <= 0) || (q < 0 && b <= 0)) q = 0;
          qz[k] = q > 5 ? 5 : q < -5 ? -5 : q;
        } else qz[k] = 0;
      }
    }
  }
  // never let a cell give away more than it holds
  for (j = 0; j < N; j++) {
    for (i = 0; i < N; i++) {
      k = j * N + i;
      var out = 0;
      if (i < N - 1 && qx[k] > 0) out += qx[k];
      if (i > 0 && qx[k - 1] < 0) out -= qx[k - 1];
      if (j < N - 1 && qz[k] > 0) out += qz[k];
      if (j > 0 && qz[k - N] < 0) out -= qz[k - N];
      out *= dt;
      scl[k] = out > d[k] * AREA ? d[k] * AREA / out : 1;
    }
  }
  var K = dt / AREA;
  for (j = 0; j < N; j++) {
    for (i = 0; i < N; i++) {
      k = j * N + i;
      if (i < N - 1) {
        q = qx[k];
        if (q !== 0) {
          q *= q > 0 ? scl[k] : scl[k + 1];
          qx[k] = q; d[k] -= q * K; d[k + 1] += q * K;
          if (q > maxq) maxq = q; else if (-q > maxq) maxq = -q;
        }
      }
      if (j < N - 1) {
        q = qz[k];
        if (q !== 0) {
          q *= q > 0 ? scl[k] : scl[k + N];
          qz[k] = q; d[k] -= q * K; d[k + N] += q * K;
          if (q > maxq) maxq = q; else if (-q > maxq) maxq = -q;
        }
      }
    }
  }
  // water stays for the whole match; only a flood beyond about 30 cm over the arena slowly soaks away
  if (rained > 0) flooded = false; else if (volBase >= 0 && ++floodN > 60) { floodN = 0; flooded = W.volume() > volBase + 0.3 * 3.14 * CC.ARENA * CC.ARENA; }
  if (flooded) { b = 1 - 0.02 * dt; for (k = 0; k < NN; k++) d[k] *= b; }
  for (k = 0; k < NN; k++) {
    a = d[k];
    if (a < 0.0002 && a !== 0) d[k] = 0;
  }
  waterDirty = true;
  if (maxq < 0.0015) { if (++calm > 45) { asleep = true; qx.fill(0); qz.fill(0); } } else calm = 0;
}

W.addWater = function (x, z, r, volume) {
  if (!(volume > 0) || !isFinite(x + z + volume)) return;
  if (hell) { if (vrng() < 0.12) emit('steam', { x: x, y: W.surface(x, z) + 0.1, z: z, amount: 0.12 }); W.douse(x, z, r); return; } // water boils away at once
  if (volBase < 0) volBase = W.volume();
  r = Math.max(r || 0.5, 0.3);
  var sum = 0;
  forDisc(x, z, r, function (k, dist) { sum += 1.05 - dist / r > 0.05 ? 1.05 - dist / r : 0.05; });
  if (!sum) return;
  forDisc(x, z, r, function (k, dist) {
    var w = 1.05 - dist / r > 0.05 ? 1.05 - dist / r : 0.05;
    d[k] += volume * w / sum / AREA;
  });
  wake();
};
W.pushWater = function (x, z, r, dx, dz, speed) {
  var l = Math.hypot(dx, dz);
  if (!l || !isFinite(x + z + speed)) return;
  dx /= l; dz /= l;
  var any = false;
  r = Math.max(r || 0.5, 0.3);
  forDisc(x, z, r, function (k, dist) {
    var dep = d[k];
    if (dep < 0.01) return;
    var target = speed * CELL * Math.min(dep, 1.5), w = (1 - 0.6 * dist / r) * 0.7;
    var i = k % N, j = (k / N) | 0, m = Math.abs(target);
    if (i < N - 1) qx[k] = clamp(qx[k] + dx * target * w, -Math.max(m, Math.abs(qx[k])), Math.max(m, Math.abs(qx[k])));
    if (j < N - 1) qz[k] = clamp(qz[k] + dz * target * w, -Math.max(m, Math.abs(qz[k])), Math.max(m, Math.abs(qz[k])));
    any = true;
  });
  if (any) wake();
};
function boilRaw(x, z, r, volume) {
  r = Math.max(r || 0.5, 0.3);
  var have = 0;
  forDisc(x, z, r, function (k) { have += d[k] * AREA; });
  if (have <= 1e-6) return 0;
  var frac = Math.min(1, volume / have);
  forDisc(x, z, r, function (k) { d[k] *= 1 - frac; if (d[k] < 1e-6) d[k] = 0; });
  wake();
  return have * frac;
}
W.boil = function (x, z, r, volume) {
  if (hell) return 0;
  if (!(volume > 0) || !isFinite(x + z + volume)) return 0;
  var y = W.surface(x, z), amount = boilRaw(x, z, r, volume);
  if (amount > 0) emit('steam', { x: x, y: y, z: z, amount: amount });
  return amount;
};
W.volume = function () {
  var s = 0;
  for (var k = 0; k < NN; k++) s += d[k];
  return s * AREA;
};

// ---------------------------------------------------------------- fire
function quench(k) {
  if (hell) return;
  // water eats the flame and boils off a little
  var take = Math.min(d[k], 0.008);
  d[k] -= take;
  steamAcc += take * AREA;
  steamX = -HALF + (k % N) * CELL; steamZ = -HALF + ((k / N) | 0) * CELL;
  wake();
}
W.addFire = function (x, z, r, seconds, owner) {
  if (!(seconds > 0) || !isFinite(x + z)) return;
  r = Math.max(r || 0.5, 0.3); if (seconds < 12 && !(CC.players && CC.players[owner] && CC.players[owner].boss)) seconds *= FIRE_LONG;
  forDisc(x, z, r, function (k, dist) {
    if (d[k] > 0.05) { quench(k); return; }
    var t = seconds * (1 - 0.45 * dist / r) * (0.85 + vrng() * 0.3);
    if (fire[k] <= 0) { if (t <= 0) return; fireList.push(k); }
    if (t > fire[k]) fire[k] = t;
    fireOwn[k] = owner;
  });
};
W.fireAt = function (x, z) {
  if (Math.abs(x) > HALF || Math.abs(z) > HALF) return 0;
  var v = fire[cellI(z) * N + cellI(x)];
  return v > 0 ? Math.min(1, 0.3 + v) : 0;
};
W.fireCells = fireList; W.cellArea = AREA;
var cellOut = { x: 0, y: 0, z: 0, fire: 0 };
W.cell = function (k) { cellOut.x = -HALF + (k % N) * CELL; cellOut.z = -HALF + ((k / N) | 0) * CELL; cellOut.y = h[k]; cellOut.fire = fire[k]; return cellOut; };
W.fireOwner = function (x, z) {
  var k = cellI(z) * N + cellI(x);
  return fire[k] > 0 ? fireOwn[k] : null;
};
W.douse = function (x, z, r) {
  var n = 0;
  forDisc(x, z, Math.max(r || 0.5, 0.3), function (k) { if (fire[k] > 0) { fire[k] = 0; n++; } });
  if (n) emit('steam', { x: x, y: W.surface(x, z) + 0.2, z: z, amount: Math.min(1, n * 0.03) });
};
function stepFire(dt) {
  var n = 0, q, m;
  for (q = 0, m = 0; q < moltenList.length; q++) { var c = moltenList[q]; molten[c] = d[c] > 0.05 ? 0 : molten[c] - dt / 14; if (molten[c] > 0) moltenList[m++] = c; else molten[c] = 0; }
  moltenList.length = m;
  if ((sinkT += dt) > 0.5) { // whatever burns long enough sinks into a charred hollow, and ice melts away much faster
    var i0 = N, i1 = -1, j0 = N, j1 = -1;
    for (q = 0; q < fireList.length; q++) {
      var s = fireList[q], ice = snow[s] > 0; if (fire[s] <= 0 || !ice && sunk[s] >= SINK_MAX) continue;
      var by = (ice ? 0.35 : SINK) * sinkT; h[s] = Math.max(HMIN, h[s] - by); if (ice) snow[s] = Math.max(0, snow[s] - 0.25 * sinkT); else sunk[s] += by;
      var si = s % N, sj = (s / N) | 0; if (si < i0) i0 = si; if (si > i1) i1 = si; if (sj < j0) j0 = sj; if (sj > j1) j1 = sj;
    }
    sinkT = 0; if (i1 >= 0) { markT(i0, j0, i1, j1); wake(); }
  }
  for (var a = 0; a < fireList.length; a++) {
    var k = fireList[a];
    if (fire[k] > 0 && d[k] > 0.05) { quench(k); fire[k] = 0; }
    if (fire[k] > 0) {
      fire[k] -= dt;
      if (grove && fuel[k] > 0) { // tall grass feeds the fire and passes it on, a little faster downwind
        fuel[k] = Math.max(0, fuel[k] - dt * 0.4);
        if (fuel[k] > 0 && fire[k] < 0.5) fire[k] = 0.5;
        if (vrng() < dt * 4) {
          var nk = k + [1, 1, -1, N, -N, N + 1, 1 - N][(vrng() * 7) | 0];
          if (nk > 0 && nk < NN && fuel[nk] > 0.15 && fire[nk] <= 0 && d[nk] < 0.02 && wet[nk] < 0.35) { fire[nk] = 0.9; fireOwn[nk] = fireOwn[k]; fireList.push(nk); }
        }
      }
      scorch[k] = Math.min(1, scorch[k] + dt * 0.45);
    }
    if (fire[k] > 0) fireList[n++] = k; else fire[k] = 0;
  }
  fireList.length = n;
  if (steamAcc > 0.004) {
    emit('steam', { x: steamX, y: W.surface(steamX, steamZ), z: steamZ, amount: steamAcc });
    steamAcc = 0;
  }
}

// ---------------------------------------------------------------- electricity
W.electrify = function (x, z, seconds, owner) {
  if (hell) return 0;
  if (!(seconds > 0) || !isFinite(x + z) || Math.abs(x) > HALF + 0.5 || Math.abs(z) > HALF + 0.5) return 0;
  var start = -1, best = 1e9;
  forDisc(x, z, 1.1, function (k, dist) { if (d[k] > 0.06 && dist < best) { best = dist; start = k; } });
  if (start < 0) return 0;
  seen.fill(0);
  var head = 0, tail = 0;
  function push(k) { if (!seen[k] && d[k] > 0.06 && tail < 900) { seen[k] = 1; queue[tail++] = k; } }
  push(start);
  while (head < tail) {
    var k = queue[head++], i = k % N, j = (k / N) | 0;
    if (charge[k] <= 0) chargeList.push(k);
    if (seconds > charge[k]) charge[k] = seconds;
    chargeOwn[k] = owner;
    if (i > 0) push(k - 1);
    if (i < N - 1) push(k + 1);
    if (j > 0) push(k - N);
    if (j < N - 1) push(k + N);
  }
  waterDirty = true;
  scanT = 1;
  return tail;
};
W.chargeAt = function (x, z) {
  if (Math.abs(x) > HALF || Math.abs(z) > HALF) return 0;
  var k = cellI(z) * N + cellI(x);
  return charge[k] > 0 && d[k] > 0.02 ? Math.min(1, 0.35 + charge[k]) : 0;
};
W.chargeOwner = function (x, z) {
  var k = cellI(z) * N + cellI(x);
  return charge[k] > 0 ? chargeOwn[k] : null;
};
function stepCharge(dt) {
  if (!chargeList.length) return;
  var n = 0;
  for (var a = 0; a < chargeList.length; a++) {
    var k = chargeList[a];
    charge[k] -= dt;
    if (charge[k] > 0 && d[k] > 0.02) chargeList[n++] = k; else charge[k] = 0;
  }
  if (n !== chargeList.length) { chargeList.length = n; waterDirty = true; scanT = 1; }
  gasAcc += dt;
  if (gasAcc >= 0.5 && n) {
    gasAcc = 0;
    var pockets = 1 + Math.min(2, (n / 250) | 0);
    for (var p = 0; p < pockets; p++) {
      var c = chargeList[(vrng() * n) | 0];
      var cx = -HALF + (c % N) * CELL, cz = -HALF + ((c / N) | 0) * CELL;
      W.addGas(cx, h[c] + d[c] + 0.35, cz, 0.1 + Math.min(0.2, n / 2000));
    }
  }
}

// ---------------------------------------------------------------- hydrogen
W.addGas = function (x, y, z, amount) {
  if (!(amount > 0) || !isFinite(x + y + z)) return;
  var i, g, old = 0;
  for (i = 0; i < gas.length; i++) {
    g = gas[i];
    var dx = g.x - x, dy = g.y - y, dz = g.z - z;
    if (dx * dx + dy * dy + dz * dz < 2.6) {
      var f = amount / (g.amount + amount);
      g.x += dx * -f; g.y += dy * -f; g.z += dz * -f;
      g.amount = Math.min(4, g.amount + amount);
      g.age *= 1 - f;
      return;
    }
    if (g.age > gas[old].age) old = i;
  }
  g = { x: x, y: y, z: z, amount: Math.min(4, amount), age: 0 };
  if (gas.length < MAXGAS) gas.push(g); else gas[old] = g;
};
W.takeGasNear = function (x, y, z, r) {
  var got = [];
  for (var i = gas.length - 1; i >= 0; i--) {
    var g = gas[i], dx = g.x - x, dy = g.y - y, dz = g.z - z;
    if (dx * dx + dy * dy + dz * dz <= r * r) { got.push(g); gas.splice(i, 1); }
  }
  return got;
};
function stepGas(dt) {
  for (var i = gas.length - 1; i >= 0; i--) {
    var g = gas[i];
    g.age += dt;
    g.y += 0.22 * dt;
    g.x += (0.18 + 0.1 * Math.sin(g.age * 0.9 + i)) * dt;
    g.z += 0.12 * Math.cos(g.age * 0.7 + i * 2) * dt;
    var floor = height(g.x, g.z) + 0.3;
    if (g.y < floor) g.y = floor;
    if (g.age > GAS_LIFE - 4) g.amount *= 1 - dt * 0.5;
    if (g.age > GAS_LIFE || g.amount < 0.02) gas.splice(i, 1);
  }
}

W.step = function (dt) {
  if (!(dt > 0)) return;
  if (dt > 0.1) dt = 0.1;
  if (tips.length || opening.length) advanceFissures(dt);
  simAcc += dt;
  if (simAcc >= SIM_DT - 1e-6) {
    simAcc = Math.min(simAcc - SIM_DT, SIM_DT);
    if (!asleep) simulate(SIM_DT);
  }
  stepFire(dt);
  stepCharge(dt);
  stepGas(dt);
};

// ================================================================ visuals
var R = null;                        // render objects, created by init
function col(hex) {
  var c = new THREE.Color(hex);
  if (R && R.linear) c.convertSRGBToLinear();
  return c;
}

var WATER_VS = [
  'attribute float aDepth; attribute float aFlow; attribute float aCharge;',
  'varying float vDepth; varying float vFlow; varying float vCharge; varying vec3 vW;',
  'uniform float uTime;',
  '#include <fog_pars_vertex>',
  'void main(){',
  '  vec3 p = position;',
  '  float m = max(abs(p.x), abs(p.z));',
  '  float sw = smoothstep(32.0, 46.0, m);',
  '  p.y += sw * 0.14 * (sin(p.x*0.21 + uTime*1.1) + sin(p.z*0.17 - uTime*0.9));',
  '  p.y += min(aDepth, 0.3) * 0.05 * sin(p.x*2.3 + p.z*1.7 + uTime*2.6) * (1.0 - sw);',
  '  vec4 wp = modelMatrix * vec4(p, 1.0);',
  '  vW = wp.xyz; vDepth = aDepth; vFlow = aFlow; vCharge = aCharge;',
  '  vec4 mvPosition = viewMatrix * wp;',
  '  gl_Position = projectionMatrix * mvPosition;',
  '  #include <fog_vertex>',
  '}'].join('\n');

var WATER_FS = [
  'uniform float uLava; uniform float uTime; uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uFoam; uniform vec3 uSky; uniform vec3 uSun; uniform vec3 uZap;',
  'varying float vDepth; varying float vFlow; varying float vCharge; varying vec3 vW;',
  '#include <fog_pars_fragment>',
  'float hs(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }',
  'float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);',
  '  return mix(mix(hs(i), hs(i+vec2(1,0)), f.x), mix(hs(i+vec2(0,1)), hs(i+vec2(1,1)), f.x), f.y); }',
  'void main(){',
  '  if (vDepth < 0.004) discard;',
  '  vec2 p = vW.xz; float t = uTime;',
  '  float a1 = p.x*1.7 + p.y*0.9 + t*1.9, a2 = p.y*2.3 - p.x*1.1 + t*2.4, a3 = (p.x+p.y)*4.1 - t*3.1;',
  '  vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); if (n.y < 0.0) n = -n;',
  '  float rip = 0.05 + min(vFlow, 3.0)*0.04;',
  '  n = normalize(n + vec3(cos(a1)*1.0 - cos(a2)*0.7 + cos(a3)*0.5, 0.0, cos(a1)*0.6 + cos(a2) + cos(a3)*0.5) * rip);',
  '  vec3 v = normalize(cameraPosition - vW);',
  '  float fres = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);',
  '  float k = smoothstep(0.02, 1.3, vDepth);',
  '  vec3 c = mix(uShallow, uDeep, k);',
  '  c *= 0.82 + 0.25 * clamp(dot(n, uSun), 0.0, 1.0);',
  '  c = mix(c, uSky, fres * 0.6);',
  '  float spec = pow(clamp(dot(reflect(-uSun, n), v), 0.0, 1.0), 90.0);',
  '  vec2 pp = floor(p*6.0)/6.0;', // foam and glints sit on a grid of small squares, like the ground
  '  float nz = ns(pp*2.6 + vec2(t*0.35, -t*0.27)) * 0.6 + ns(pp*6.0 - vec2(t*0.8, t*0.5)) * 0.4;',
  '  float edge = 1.0 - smoothstep(0.015, 0.11 + 0.03*sin(t*1.6 + p.x + p.y), vDepth);',
  '  float foam = max(edge * smoothstep(0.3, 0.62, nz), smoothstep(1.3, 3.4, vFlow) * smoothstep(0.38, 0.7, nz));',
  '  c = mix(c, uFoam, clamp(foam, 0.0, 1.0));',
  '  float ca = 1.0 - abs(ns(p*1.5 + vec2(t*0.3, t*0.18) + ns(p*0.9 - t*0.2)) * 2.0 - 1.0); ca *= 1.0 - abs(ns(p*2.1 - vec2(t*0.24, t*0.33)) * 2.0 - 1.0);',
  '  c += uFoam * pow(ca, 5.0) * 0.42 * (1.0 - k*0.6);', // light dancing on the bottom
  '  float gl = step(0.985, hs(floor(p*7.0) + floor(t*2.5 + hs(floor(p*7.0))*9.0)));',
  '  c += vec3(spec) + uFoam * gl * (0.25 + fres) * 0.8;',
  '  float alpha = mix(0.5, 0.92, smoothstep(0.0, 1.0, vDepth));',
  '  alpha = max(alpha, foam*0.9) * smoothstep(0.004, 0.035, vDepth);',
  '  if (vCharge > 0.01) {',
  '    float arc = 1.0 - abs(ns(p*3.0 + floor(t*14.0)*7.31) * 2.0 - 1.0);',
  '    float g = vCharge * (0.25 + 0.15*sin(t*31.0 + p.x*3.0) + pow(arc, 10.0) * 1.3);',
  '    c += uZap * g; alpha = max(alpha, vCharge * 0.85);',
  '  }',
  '  if (uLava > 0.5) {', // slow crust with bright cracks
  '    float m = ns(p*0.9 + vec2(t*0.05, t*0.04)) * 0.6 + ns(p*2.3 - vec2(t*0.07, 0.0)) * 0.4;',
  '    float crack = 1.0 - smoothstep(0.0, 0.16, abs(m - 0.5));',
  '    c = mix(uDeep * (0.55 + 0.25 * sin(t*0.8 + p.x)), uShallow * 1.25, crack); c = mix(c, uFoam, pow(crack, 5.0) * 0.7 + edge * 0.35); alpha = smoothstep(0.004, 0.03, vDepth);',
  '  }',
  '  gl_FragColor = vec4(c, alpha);',
  '  #include <tonemapping_fragment>',
  '  #include <encodings_fragment>',
  '  #include <fog_fragment>',
  '}'].join('\n');

function dyn(arr, size) {
  var a = new THREE.BufferAttribute(arr, size);
  a.setUsage(THREE.DynamicDrawUsage);
  return a;
}
function gridIndex() {
  var idx = new Uint16Array((N - 1) * (N - 1) * 6), n = 0;
  for (var j = 0; j < N - 1; j++) for (var i = 0; i < N - 1; i++) {
    var k = j * N + i;
    idx[n++] = k; idx[n++] = k + N; idx[n++] = k + 1;
    idx[n++] = k + N; idx[n++] = k + N + 1; idx[n++] = k + 1;
  }
  return idx;
}

function buildTerrain(scene) {
  var geo = new THREE.BufferGeometry(), pos = new Float32Array(NN * 3);
  for (var k = 0; k < NN; k++) { pos[k * 3] = -HALF + (k % N) * CELL; pos[k * 3 + 2] = -HALF + ((k / N) | 0) * CELL; }
  R.tPos = dyn(pos, 3); R.tNor = dyn(new Float32Array(NN * 3), 3); R.tCol = dyn(new Float32Array(NN * 3), 3);
  geo.setAttribute('position', R.tPos); geo.setAttribute('normal', R.tNor); geo.setAttribute('color', R.tCol);
  geo.setIndex(new THREE.BufferAttribute(gridIndex(), 1));
  var mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, flatShading: true });
  R.shade = { value: 0.2 };
  mat.onBeforeCompile = function (s) { s.uniforms.uWind = CC.wind; s.uniforms.uShade = R.shade; // the ground is made of little square tiles, each a slightly different tone
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTile;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTile = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTile;\nuniform float uWind, uShade;\nfloat tileH(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }\nfloat cloudN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(tileH(vec3(i, 1.0)), tileH(vec3(i + vec2(1, 0), 1.0)), f.x), mix(tileH(vec3(i + vec2(0, 1), 1.0)), tileH(vec3(i + vec2(1, 1), 1.0)), f.x), f.y); }')
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ float far = 1.0 - smoothstep(12.0, 42.0, length(vTile - cameraPosition)); vec3 q = floor(vTile * vec3(4.0, 3.0, 4.0) + 0.013); q.y *= 0.37; float a = tileH(q), b = tileH(floor(q / 3.0) + 9.0); diffuseColor.rgb *= 1.0 + far * ((a - 0.5) * 0.17 + (b - 0.5) * 0.1); vec2 cp = floor(vTile.xz * 2.0) / 2.0; float cl = cloudN(cp * 0.09 + vec2(uWind * 0.05, uWind * 0.03)) * 0.65 + cloudN(cp * 0.21 + vec2(uWind * 0.07, 0.0)) * 0.35; diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.78, 0.9), smoothstep(0.48, 0.66, cl) * uShade); }'); // clouds drift over
  };
  var mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true; mesh.castShadow = true; mesh.frustumCulled = false;
  mesh.name = 'terrain';
  scene.add(mesh);
  R.terrain = mesh;
}

function colorVertex(k) {
  var P = R.pal, y = h[k], i = k % N, j = (k / N) | 0, jit = noiseJ[k];
  var sx = h[i < N - 1 ? k + 1 : k] - h[i > 0 ? k - 1 : k];
  var sz = h[j < N - 1 ? k + N : k] - h[j > 0 ? k - N : k];
  var slope = Math.sqrt(sx * sx + sz * sz) / (2 * CELL);
  var r, g, b, t;
  function mix(c, a) { r += (c.r - r) * a; g += (c.g - g) * a; b += (c.b - b) * a; }
  r = P.sand.r; g = P.sand.g; b = P.sand.b;
  if (grove || hell || open) mix(P.pale, clamp(0.35 + jit * 0.5 + (y - 1) * 0.12, 0, 0.8)); else mix(P.pale, clamp((y - 0.9) * 0.7, 0, 0.8));
  var w = Math.max(wet[k], 1 - smooth(SEA + 0.12, SEA + 0.6, y));
  mix(P.wet, w * 0.95);
  if (y < SEA - 0.2) mix(P.bed, smooth(SEA - 0.2, -1.7, y) * 0.8);
  // exposed rock: dug, deep or steep
  var dug = orig[k] - y;
  var rock = Math.max(smooth(0.3, 0.95, dug), smooth(0.9, 1.7, slope), smooth(-1.8, -2.6, y));
  if (rock > 0) {
    var band = Math.floor((y + jit * 0.22 + 20) * 2.3) & 3;
    var sc = P.strata[band];
    var dark = clamp(1 - Math.max(0, -y - 0.2) * 0.17, 0.28, 1) * (1 - w * 0.2);
    r += (sc.r * dark - r) * rock; g += (sc.g * dark - g) * rock; b += (sc.b * dark - b) * rock;
  }
  t = 1 + jit * (0.09 + rock * 0.2);
  r *= t; g *= t; b *= t;
  if (snow[k] > 0) { t = 0.9 + jit * 0.2; mix({ r: 0.72 * t, g: 0.88 * t, b: 0.97 * t }, Math.min(0.92, snow[k])); }
  if (scorch[k] > 0) mix(P.burnt, scorch[k] * 0.82);
  if (ash[k] > 0) { t = 0.05 + (Math.floor((y + jit * 0.5 + 20) * 1.7) & 1) * 0.022 + jit * 0.03; mix({ r: t * 1.12, g: t * 0.94, b: t }, Math.min(0.97, ash[k])); }
  if (molten[k] > 0) mix({ r: 1.5, g: 0.3 + 0.35 * molten[k], b: 0.04 }, Math.min(0.95, molten[k] * 1.4));
  if (fire[k] > 0) mix(P.ember, Math.min(0.6, fire[k]));
  if (charge[k] > 0) mix(P.zap, 0.45);
  var c = R.tCol.array;
  c[k * 3] = r; c[k * 3 + 1] = g; c[k * 3 + 2] = b;
}
function updateVertexKey(k) {
  var key = 1 + ((wet[k] * 12) | 0) + 16 * ((scorch[k] * 12) | 0) + 256 * (fire[k] > 0 ? 1 + ((Math.min(fire[k], 0.6) * 8) | 0) : 0) +
    4096 * (charge[k] > 0 ? 1 : 0) + 8192 * ((snow[k] * 7) | 0) + 65536 * ((molten[k] * 12 + 0.9) | 0) + 1048576 * ((ash[k] * 7) | 0);
  if (key === colKey[k]) return false;
  colKey[k] = key;
  return true;
}

// Everything planted on the ground rides up and down with it: flowers, pebbles, the woods and the spires
var rooted = [];
function settle(list) {
  rooted = list.map(function (m) { var a = m.instanceMatrix.array, off = new Float32Array(m.count); for (var i = 0; i < m.count; i++) off[i] = a[i * 16 + 13] - height(a[i * 16 + 12], a[i * 16 + 14]); return { m: m, off: off }; });
}
function follow(i0, i1, j0, j1) {
  var x0 = -HALF + (i0 - 1) * CELL, x1 = -HALF + (i1 + 1) * CELL, z0 = -HALF + (j0 - 1) * CELL, z1 = -HALF + (j1 + 1) * CELL;
  rooted.forEach(function (r) {
    var a = r.m.instanceMatrix.array, hit = false;
    for (var i = 0; i < r.off.length; i++) {
      var x = a[i * 16 + 12], z = a[i * 16 + 14]; if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      a[i * 16 + 13] = height(x, z) + r.off[i] - (r.m === R.flowers && scorch[cellI(z) * N + cellI(x)] > 0.5 ? 1 : 0); hit = true; // burnt flowers are gone
    }
    if (hit) r.m.instanceMatrix.needsUpdate = true;
  });
}
function flushTerrain() {
  var j, i, k;
  if (dJ1 >= 0) {
    var pos = R.tPos.array, nor = R.tNor.array;
    for (j = dJ0; j <= dJ1; j++) for (i = dI0; i <= dI1; i++) {
      k = j * N + i;
      pos[k * 3 + 1] = h[k];
      var nx = (h[i > 0 ? k - 1 : k] - h[i < N - 1 ? k + 1 : k]), nz = (h[j > 0 ? k - N : k] - h[j < N - 1 ? k + N : k]);
      var ny = 2 * CELL, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nor[k * 3] = nx / l; nor[k * 3 + 1] = ny / l; nor[k * 3 + 2] = nz / l;
      colorVertex(k);
    }
    upload(R.tPos, dJ0, dJ1);
    upload(R.tNor, dJ0, dJ1);
    cJ0 = Math.min(cJ0, dJ0); cJ1 = Math.max(cJ1, dJ1); follow(dI0, dI1, dJ0, dJ1);
    dI0 = N; dJ0 = N; dI1 = -1; dJ1 = -1;
  }
  if (cJ1 >= 0) { upload(R.tCol, cJ0, cJ1); cJ0 = N; cJ1 = -1; }
}
function upload(attr, j0, j1) {
  attr.updateRange.offset = j0 * N * 3;
  attr.updateRange.count = (j1 - j0 + 1) * N * 3;
  attr.needsUpdate = true;
}

// wetness, scorch, glow: recolour only vertices whose look changed
function scan(dt) {
  for (var k = 0; k < NN; k++) {
    var w = wet[k];
    if (d[k] > 0.008) wet[k] = 1;
    else if (w > 0) wet[k] = w > dt * 0.045 ? w - dt * 0.045 : 0;
    if (updateVertexKey(k)) {
      colorVertex(k);
      var j = (k / N) | 0;
      if (j < cJ0) cJ0 = j;
      if (j > cJ1) cJ1 = j;
    }
  }
}

function buildWater(scene) {
  var geo = new THREE.BufferGeometry(), pos = new Float32Array(NN * 3);
  for (var k = 0; k < NN; k++) { pos[k * 3] = -HALF + (k % N) * CELL; pos[k * 3 + 2] = -HALF + ((k / N) | 0) * CELL; }
  R.wPos = dyn(pos, 3);
  R.wDepth = dyn(new Float32Array(NN), 1); R.wFlow = dyn(new Float32Array(NN), 1); R.wCharge = dyn(new Float32Array(NN), 1);
  geo.setAttribute('position', R.wPos); geo.setAttribute('aDepth', R.wDepth);
  geo.setAttribute('aFlow', R.wFlow); geo.setAttribute('aCharge', R.wCharge);
  R.wIdx = new THREE.BufferAttribute(new Uint16Array((N - 1) * (N - 1) * 6), 1);
  R.wIdx.setUsage(THREE.DynamicDrawUsage);
  geo.setIndex(R.wIdx);
  var uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]);
  uniforms.uShallow = { value: col(0x45dcc4) };
  uniforms.uDeep = { value: col(0x0b7f92) };
  uniforms.uFoam = { value: col(0xe9fff8) };
  uniforms.uSky = { value: col(0xbfe6ee) };
  uniforms.uZap = { value: col(0x8fe9ff) };
  uniforms.uSun = { value: R.sunDir }; uniforms.uLava = { value: 0 };
  var mat = new THREE.ShaderMaterial({
    uniforms: uniforms, vertexShader: WATER_VS, fragmentShader: WATER_FS,
    transparent: true, fog: true, side: THREE.DoubleSide,
    extensions: { derivatives: true }
  });
  R.waterMat = mat;
  R.water = new THREE.Mesh(geo, mat);
  R.water.frustumCulled = false;
  R.water.renderOrder = 1;
  R.water.name = 'water';
  scene.add(R.water);
  buildSea(scene, mat);
}

// open sea: strips running outward from every border vertex, so it never gaps
function buildSea(scene, mat) {
  var border = [], i;
  for (i = 0; i < N - 1; i++) border.push(i);
  for (i = 0; i < N - 1; i++) border.push(i * N + N - 1);
  for (i = N - 1; i > 0; i--) border.push((N - 1) * N + i);
  for (i = N - 1; i > 0; i--) border.push(i * N);
  var scales = [1, 1.04, 1.12, 1.25, 1.45, 1.75, 2.3, 3.4, 6, 13];
  var B = border.length, S = scales.length;
  var pos = new Float32Array(B * S * 3), dep = new Float32Array(B * S), zero = new Float32Array(B * S);
  var floor = new Float32Array(B * 2 * 3);
  for (var s = 0; s < S; s++) for (i = 0; i < B; i++) {
    var k = border[i], v = s * B + i, x = -HALF + (k % N) * CELL, z = -HALF + ((k / N) | 0) * CELL;
    pos[v * 3] = x * scales[s]; pos[v * 3 + 1] = SEA; pos[v * 3 + 2] = z * scales[s];
    dep[v] = 1.7;
    if (s === 0) { floor[i * 3] = x; floor[i * 3 + 1] = -1.7; floor[i * 3 + 2] = z; }
    if (s === S - 1) { var o = (B + i) * 3; floor[o] = x * scales[s]; floor[o + 1] = -2.4; floor[o + 2] = z * scales[s]; }
  }
  var idx = [], fidx = [];
  for (i = 0; i < B; i++) {
    var n = (i + 1) % B;
    for (s = 0; s < S - 1; s++) {
      var a = s * B + i, b = s * B + n, c = a + B, e = b + B;
      idx.push(a, b, c, b, e, c);
    }
    fidx.push(i, n, B + i, n, B + n, B + i);
  }
  var geo = new THREE.BufferGeometry();
  R.seaPos = dyn(pos, 3);
  geo.setAttribute('position', R.seaPos);
  geo.setAttribute('aDepth', new THREE.BufferAttribute(dep, 1));
  geo.setAttribute('aFlow', new THREE.BufferAttribute(zero, 1));
  geo.setAttribute('aCharge', new THREE.BufferAttribute(zero, 1));
  geo.setIndex(idx);
  var sea = new THREE.Mesh(geo, mat);
  sea.frustumCulled = false; sea.renderOrder = 1; sea.name = 'sea';
  scene.add(sea);
  R.border = border;
  var fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(floor, 3));
  fg.setIndex(fidx);
  var fm = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: col(0x0e6f78), side: THREE.DoubleSide }));
  fm.frustumCulled = false; fm.name = 'seabed';
  scene.add(fm);
}

function updateWater() {
  var pos = R.wPos.array, dep = R.wDepth.array, flow = R.wFlow.array, ch = R.wCharge.array;
  var i, j, k;
  for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
    k = j * N + i;
    var w = d[k];
    if (w > 0.006) {
      pos[k * 3 + 1] = h[k] + w;
      dep[k] = w;
      var vx = cellVelX(k, i), vz = cellVelZ(k, j);
      // thin films report big speeds; fade them out so shores stay calm
      flow[k] = Math.sqrt(vx * vx + vz * vz) * Math.min(1, w * 12);
      ch[k] = charge[k] > 0 ? Math.min(1, charge[k] * 1.5) : 0;
    } else {
      // dry: continue the neighbouring surface into the bank so the shore stays smooth
      var sum = 0, n = 0, m;
      if (i > 0 && d[m = k - 1] > 0.006) { sum += h[m] + d[m]; n++; }
      if (i < N - 1 && d[m = k + 1] > 0.006) { sum += h[m] + d[m]; n++; }
      if (j > 0 && d[m = k - N] > 0.006) { sum += h[m] + d[m]; n++; }
      if (j < N - 1 && d[m = k + N] > 0.006) { sum += h[m] + d[m]; n++; }
      if (n && sum / n < h[k]) {
        pos[k * 3 + 1] = sum / n;
        dep[k] = 0.012;
      } else {
        pos[k * 3 + 1] = h[k] - 0.05;
        dep[k] = 0;
      }
      flow[k] = 0; ch[k] = 0;
    }
  }
  // only triangles that touch water are drawn
  var idx = R.wIdx.array, c = 0;
  for (j = 0; j < N - 1; j++) for (i = 0; i < N - 1; i++) {
    k = j * N + i;
    var A = d[k] > 0.006, B = d[k + 1] > 0.006, C = d[k + N] > 0.006, D = d[k + N + 1] > 0.006;
    if (A || B || C) { idx[c++] = k; idx[c++] = k + N; idx[c++] = k + 1; }
    if (B || C || D) { idx[c++] = k + N; idx[c++] = k + N + 1; idx[c++] = k + 1; }
  }
  R.water.geometry.setDrawRange(0, c);
  R.wIdx.updateRange.offset = 0; R.wIdx.updateRange.count = Math.max(c, 3);
  R.wIdx.needsUpdate = true;
  R.wPos.needsUpdate = R.wDepth.needsUpdate = R.wFlow.needsUpdate = R.wCharge.needsUpdate = true;
  var sp = R.seaPos.array, border = R.border;
  for (i = 0; i < border.length; i++) {
    k = border[i];
    sp[i * 3 + 1] = d[k] > 0.006 ? h[k] + d[k] : SEA;
  }
  R.seaPos.needsUpdate = true;
}

function buildSky(scene) {
  var sky = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color(0x58c4e8) }, uHor: { value: new THREE.Color(0xffe2bd) },
      uSun: { value: R.sunDir }
    },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; gl_Position.z *= 0.99999; }',
    fragmentShader: [
      'uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSun; varying vec3 vD;',
      'void main(){ vec3 d = normalize(vD);',
      '  float t = pow(clamp(d.y * 1.8, 0.0, 1.0), 0.65);',
      '  vec3 c = mix(uHor, uTop, t);',
      '  float s = max(dot(d, uSun), 0.0);',
      '  c += vec3(1.0,0.85,0.55) * (pow(s, 12.0) * 0.18 + pow(s, 180.0) * 0.4) + vec3(1.0,0.97,0.85) * smoothstep(0.9993, 0.9996, s);',
      '  gl_FragColor = vec4(c, 1.0); }'].join('\n'),
    side: THREE.BackSide, depthWrite: false, fog: false
  }));
  sky.renderOrder = -10; sky.frustumCulled = false; sky.name = 'sky';
  scene.add(sky);
  R.sky = sky;
}

function rockGeometry() {
  return R.rock || (R.rock = CC.vox.boulder());
}

function buildScenery(scene) {
  var rng = mulberry(4242), geo = rockGeometry();
  var mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, vertexColors: true });
  var mesh = new THREE.InstancedMesh(geo, mat, 260);
  var o = new THREE.Object3D(), n = 0;
  var tones = [0x6b4a45, 0x8a5f4c, 0xa0725a, 0x584148, 0xb98862];
  var green = col(0x5da861);
  function put(x, y, z, sx, sy, sz, c) {
    if (n >= 260) return;
    o.position.set(x, y, z); o.rotation.set((rng() - 0.5) * 0.25, rng() * 6.28, (rng() - 0.5) * 0.25);
    o.scale.set(sx, sy, sz); o.updateMatrix();
    mesh.setMatrixAt(n, o.matrix); mesh.setColorAt(n, c); n++;
  }
  function stack(x, z, s, levels, top) {
    var y = -1.6;
    for (var l = 0; l < levels; l++) {
      var w = s * (1 - l * 0.17) * (0.85 + rng() * 0.3), hh = s * (0.55 + rng() * 0.45);
      y += hh * 0.55;
      put(x + (rng() - 0.5) * s * 0.35, y, z + (rng() - 0.5) * s * 0.35, w, hh, w, col(tones[(l + (rng() * 2 | 0)) % tones.length]));
      y += hh * 0.5;
    }
    if (top) put(x, y - 0.1, z, s * 0.5, s * 0.22, s * 0.5, green);
  }
  // ring outside the arena
  for (var i = 0; i < 26; i++) {
    var a = i / 26 * 6.283 + rng() * 0.12, rad = 40 + rng() * 11;
    var s = 1.8 + rng() * 2.6, lv = 1 + (rng() * 3.4 | 0);
    stack(Math.cos(a) * rad, Math.sin(a) * rad, s, lv, rng() < 0.45);
    if (rng() < 0.7) stack(Math.cos(a + 0.09) * (rad - 2), Math.sin(a + 0.09) * (rad - 2), s * 0.5, 1, false);
  }
  // far islands
  for (i = 0; i < 7; i++) {
    a = i / 7 * 6.283 + rng() * 0.5; rad = 130 + rng() * 70;
    var ix = Math.cos(a) * rad, iz = Math.sin(a) * rad, sz = 9 + rng() * 12;
    put(ix, -1, iz, sz * 2, sz * 0.45, sz * 1.4, col(0xd9b98a));
    put(ix, sz * 0.25, iz, sz, sz * 0.8, sz * 0.9, green);
    stack(ix + sz, iz, sz * 0.35, 3, true);
  }
  mesh.count = n;
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.name = 'rocks';
  scene.add(mesh);

  var clouds = new THREE.InstancedMesh(CC.vox.cloud(),
    new THREE.MeshBasicMaterial({ color: col(0xfffaf2), fog: false, vertexColors: true }), 45);
  n = 0;
  for (i = 0; i < 9; i++) {
    a = rng() * 6.283; rad = 190 + rng() * 60;
    var cx = Math.cos(a) * rad, cz = Math.sin(a) * rad, cy = 45 + rng() * 45;
    for (var p = 0; p < 5; p++) {
      var cs = (p === 0 ? 12 : 6 + rng() * 5);
      o.position.set(cx + (p - 2) * 8 * -Math.sin(a), cy + rng() * 2, cz + (p - 2) * 8 * Math.cos(a));
      o.rotation.set(0, -a, 0); o.scale.set(cs, cs * 0.45, cs); o.updateMatrix();
      clouds.setMatrixAt(n++, o.matrix);
    }
  }
  clouds.frustumCulled = false; clouds.name = 'clouds';
  scene.add(clouds);
}

// ---- grove scenery: the woods around the bowl, tall grass, flowers
function buildGrove(scene) {
  var g = R.grove = new THREE.Group(), rng = mulberry(777), o = new THREE.Object3D(), i, a, r, x, z, n, s;
  g.visible = false; scene.add(g);
  function inst(geo, color, max, shadow, extra) {
    var m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: 1, flatShading: true }, extra)), max);
    m.castShadow = !!shadow; m.receiveShadow = true; m.frustumCulled = false; if (color === 0xffffff) m.setColorAt(0, col(0xffffff)); m.count = 0; g.add(m); return m; // colours are sized by count, so touch them first
  }
  function put(m, x, y, z, sx, sy, sz, ry, c) {
    if (m.count >= m.instanceMatrix.count) return;
    o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.set(sx, sy, sz); o.updateMatrix(); m.setMatrixAt(m.count, o.matrix); if (c) m.setColorAt(m.count, c); m.count++;
  }
  R.woods = { trunk: inst(new THREE.BoxGeometry(0.55, 1, 0.55), col(0x7d5f4a), 150, true), leaf: inst(CC.vox.crown([[0, 0.7, 0, 1.9], [1.1, 0, 0.4, 1.3], [-0.9, 0.1, -0.8, 1.3], [0.1, 2, 0, 1.2]], 0.68, ['#c4cbb8', '#dfe5d0', '#ffffff'], 4), 0xffffff, 150, true, { vertexColors: true, flatShading: false }), spots: [] };
  var greens = [col(0x6f9a62), col(0x7fae6b), col(0x96bd78), col(0x5f8c62), col(0xb3cc85)], pink = [col(0xefaaa8), col(0xf8c9bf), col(0xe9a06f)];
  for (i = 0; i < 150; i++) {
    a = i * 2.39996; r = 21.5 + (i / 150) * 9.6 + rng() * 0.8; x = Math.cos(a) * r; z = Math.sin(a) * r; s = 0.9 + rng() * 0.55;
    if (Math.hypot(Math.abs(x) - 19.8, z) < 5 || Math.abs(x) > 31.5 || Math.abs(z) > 31.5) continue;
    var pal = rng() < 0.16 ? pink : greens, y = 6.6, top = 4.2 * s, parts = [];
    R.woods.spots.push({ x: x, z: z, s: s });
    for (n = 0; n < 4; n++) parts.push([(rng() - 0.5) * 1.7, top + (n ? rng() * 1.1 - 0.4 : 0.8), (rng() - 0.5) * 1.7, (n ? 1.1 : 1.6) * s, pal[(rng() * pal.length) | 0], rng() * 6]);
    R.woods.spots[R.woods.spots.length - 1].parts = parts; R.woods.spots[R.woods.spots.length - 1].top = top;
  }
  CC.sway(R.woods.leaf.material, 0.12);
  // tall grass: three crossed blades per tuft
  var bl = new THREE.BufferGeometry(), p = [];
  for (i = 0; i < 5; i++) { a = i * 1.257; var bx = Math.cos(a) * 0.16, bz = Math.sin(a) * 0.16, wx = -Math.sin(a) * 0.05, wz = Math.cos(a) * 0.05; var gt = 0.5 + (i % 3) * 0.16, tx = bx * 1.5, tz = bz * 1.5; p.push(bx - wx, 0, bz - wz, bx + wx, 0, bz + wz, tx + wx, gt, tz + wz, bx - wx, 0, bz - wz, tx + wx, gt, tz + wz, tx - wx, gt, tz - wz); }
  bl.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); bl.computeVertexNormals();
  R.tufts = inst(bl, 0xffffff, 2600, false, { side: THREE.DoubleSide }); R.tuftAt = []; R.tuftCol = [col(0xb8c97a), col(0x9dba6c), col(0xd9d79a)];
  R.flowers = inst(new THREE.BoxGeometry(0.11, 0.09, 0.11), 0xffffff, 420, false); R.flowerCol = [col(0xfaf9f5), col(0xf2c66b), col(0xe58a72), col(0xa99bd6)];
  R.stones = inst(rockGeometry(), col(0xb0aa9c), 90, true, { vertexColors: true, flatShading: false });
  R.put = put;
}
// plants depend on the generated ground, so they are laid out on every reset
function plantGrove() {
  var rng = mulberry(31), k, i, x, z, W2 = R.woods, m = R.tufts;
  W2.trunk.count = W2.leaf.count = m.count = R.flowers.count = R.stones.count = 0; R.tuftAt.length = 0;
  W2.spots.forEach(function (s) {
    var y = height(s.x, s.z) - 0.2; R.put(W2.trunk, s.x, y + s.top / 2, s.z, s.s, s.top, s.s, 0);
    var q = s.parts[0]; R.put(W2.leaf, s.x, y + s.top, s.z, s.s, s.s, s.s, Math.floor(q[5]) * Math.PI / 2, CC.winter ? new THREE.Color().copy(q[4]).lerp(col(0xf6fafb), 0.72) : q[4]);
  });
  for (k = 0; k < NN; k++) if (fuel0[k] > 0) for (i = 0; i < 2; i++) {
    x = -HALF + (k % N) * CELL + (rng() - 0.5) * 0.5; z = -HALF + ((k / N) | 0) * CELL + (rng() - 0.5) * 0.5;
    if (m.count < 2600) { R.tuftAt.push({ k: k, x: x, z: z, s: 0.75 + rng() * 0.6, a: rng() * 6.28, v: -1 }); m.setColorAt(m.count, CC.winter ? col(0xe4e6d8) : R.tuftCol[(rng() * 3) | 0]); m.count++; }
  }
  if (!CC.winter) for (i = 0; i < 420; i++) {
    var a = rng() * 6.283, r = 4.6 + rng() * 15; x = Math.cos(a) * r; z = Math.sin(a) * r;
    if (waterDepth(x, z) < 0.01) R.put(R.flowers, x, height(x, z) + 0.16, z, 1, 1, 1, rng() * 6, R.flowerCol[(rng() * 4) | 0]);
  }
  for (i = 0; i < 90; i++) { // pebbles along the banks
    x = (rng() - 0.5) * 27; z = streamZ(x) + (rng() < 0.5 ? -1 : 1) * (1.7 + rng() * 0.8); if (Math.hypot(x, z) < 4.6) continue;
    var s2 = 0.1 + rng() * 0.22; R.put(R.stones, x, height(x, z) + s2 * 0.2, z, s2 * 1.4, s2, s2, rng() * 6);
  }
  [W2.trunk, W2.leaf, m, R.flowers, R.stones].forEach(function (q) { q.instanceMatrix.needsUpdate = true; if (q.instanceColor) q.instanceColor.needsUpdate = true; });
}
var tuftO = null, tuftN = 0;
function syncTufts() { // burnt grass shrinks away; the rest sways, a slice each frame
  tuftO = tuftO || new THREE.Object3D(); var m = R.tufts, L = R.tuftAt.length; if (!L) return;
  for (var c = 0; c < Math.min(L, 700); c++) {
    var i = tuftN = (tuftN + 1) % L, t = R.tuftAt[i], f = fuel[t.k] / (fuel0[t.k] || 1);
    tuftO.position.set(t.x, height(t.x, t.z) - 0.03, t.z); tuftO.rotation.set(Math.sin(visT * 1.7 + t.x) * 0.13, t.a, Math.sin(visT * 1.3 + t.z) * 0.11); tuftO.scale.setScalar(t.s * (0.05 + 0.95 * f)); tuftO.updateMatrix(); m.setMatrixAt(i, tuftO.matrix);
  }
  m.instanceMatrix.needsUpdate = true;
}
function theme() {
  if (!R || !R.grove) return;
  var g = grove, snow = grove && CC.winter, sky = R.sky.material.uniforms, u = R.waterMat.uniforms, fog = R.scene.fog;
  R.pal = R.pals[g ? 'grove' : 'island'];
  R.grove.visible = g; R.island.forEach(function (m) { m.visible = !g; });
  sky.uTop.value.set(g ? 0x86b9d6 : 0x74b7d8); sky.uHor.value.set(g ? 0xfbeedb : 0xffe6cf);
  fog.color.set(g ? 0xf3ead6 : 0xffe6cf); fog.near = g ? 26 : 70; fog.far = g ? 95 : 300;
  R.scene.background.set(g ? 0xf3ead6 : 0xffe6cf);
  W.hemi.color.set(g ? 0xe2f2d8 : 0xcdeeff); W.hemi.groundColor.set(g ? 0x7f9a5c : 0xc79a6a);
  W.sun.color.set(g ? 0xffe6b4 : 0xffefd2);
  u.uShallow.value.copy(col(g ? 0x8fcfc4 : 0x7fdccb)); u.uDeep.value.copy(col(g ? 0x3f8c94 : 0x2a86a0));
  u.uFoam.value.copy(col(hell ? 0xffe27a : 0xe9fff8)); u.uSky.value.copy(col(hell ? 0xff5a1f : 0xbfe6ee)); R.waterMat.uniforms.uLava.value = hell ? 1 : 0;
  R.clouds.forEach(function (m) { m.visible = !hell && open !== 'reef'; });
  W.sun.intensity = hell ? 0.62 : 0.88; R.hell.visible = hell || !!open; R.seams.visible = open !== 'canyon';
  if (snow) {
    R.pal = R.pals.snow; sky.uTop.value.set(0x9db8c8); sky.uHor.value.set(0xeef1ee); fog.color.set(0xe3e9ea); fog.near = 18; fog.far = 80; R.scene.background.set(0xe3e9ea);
    W.hemi.color.set(0xe6f0f6); W.hemi.groundColor.set(0xb6c0c4); W.sun.color.set(0xfff0dc); u.uShallow.value.copy(col(0xa9dbe6)); u.uDeep.value.copy(col(0x4d8ba3));
  }
  if (hell) {
    R.island.forEach(function (m) { m.visible = false; }); R.pal = R.pals.hell;
    sky.uTop.value.set(0x16060a); sky.uHor.value.set(0xa8330f); fog.color.set(0x5a1a0e); fog.near = 16; fog.far = 90; R.scene.background.set(0x5a1a0e);
    W.hemi.color.set(0xff9a6a); W.hemi.groundColor.set(0xc23a12); W.sun.color.set(0xffa070); u.uShallow.value.copy(col(0xffb52e)); u.uDeep.value.copy(col(0xf2480c));
  }
  if (open) {
    var reef = open === 'reef'; R.island.forEach(function (m) { m.visible = false; }); R.pal = R.pals[open];
    var hor = reef ? 0x3f6a94 : 0xffc48a; sky.uTop.value.set(reef ? 0x0b1430 : 0x4f9ed0); sky.uHor.value.set(hor); fog.color.set(hor); fog.near = reef ? 20 : 40; fog.far = reef ? 95 : 150; R.scene.background.set(hor);
    W.hemi.color.set(reef ? 0x9cc4f0 : 0xffe6c8); W.hemi.groundColor.set(reef ? 0x4a5f8c : 0xb8643c); W.sun.color.set(reef ? 0xc4dcff : 0xffe0b0); W.sun.intensity = reef ? 0.6 : 0.95;
    u.uShallow.value.copy(col(reef ? 0x2fa6b8 : 0x6fc0a8)); u.uDeep.value.copy(col(reef ? 0x123a78 : 0x2f7a70)); u.uSky.value.copy(col(reef ? 0x5f8fd0 : 0xffdcb0)); plantHell(open);
  } else if (hell) plantHell('');
  R.shade.value = hell || snow || open === 'reef' ? 0 : 1;
  if (g) plantGrove();
  settle(g ? [R.flowers, R.stones, R.woods.trunk, R.woods.leaf] : hell || open ? [R.spires, R.seams] : []);
}
// how the finished picture should look on this map, for post.js
W.mood = function () {
  var snow = grove && CC.winter, reef = open === 'reef';
  return { sun: R.sunDir, rays: hell ? 0 : reef ? 0.5 : snow ? 0.5 : 1.15, rayColor: reef ? 0x8fb4ff : 0xffdca0, glow: hell ? 1.5 : reef ? 1.5 : snow ? 0.7 : 1, thr: hell ? 0.72 : reef ? 0.64 : 0.8, heat: hell ? 1 : 0, sat: snow ? 1.05 : 1.12 };
};
// Spires around the rim, some with glowing seams
function buildHell(scene) {
  var g = R.hell = new THREE.Group(); g.visible = false; scene.add(g);
  function inst(geo, m, n) { var q = new THREE.InstancedMesh(geo, m, n); q.frustumCulled = false; q.castShadow = true; g.add(q); return q; }
  R.spires = inst(CC.vox.tower(7, ['#d2cbc6', '#ffffff', '#e6dfd9'], 2), new THREE.MeshStandardMaterial({ color: col(0x2b1e22), roughness: 1, vertexColors: true }), 90);
  R.seams = inst(CC.vox.tower(5, ['#ffffff', '#ffd9a8'], 6), new THREE.MeshBasicMaterial({ color: col(0xff5a14), vertexColors: true }), 30); R.seams.castShadow = false;
  // snow or embers drifting past the camera
  var n = 500, p = new Float32Array(n * 3); for (var i = 0; i < n * 3; i++) p[i] = Math.random() * 30 - 15;
  var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage));
  R.drift = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.85, depthWrite: false, fog: false })); R.drift.frustumCulled = false; scene.add(R.drift);
}
function plantHell(kind) {
  var o = new THREE.Object3D(), rng = mulberry(99), i, a, r, s, fat = kind === 'canyon' ? 2 : 1;
  R.spires.material.color.copy(col(kind === 'canyon' ? 0xb0573a : kind === 'reef' ? 0x3a4a78 : 0x2b1e22)); R.seams.material.color.copy(col(kind === 'reef' ? 0x5cf0ff : 0xff5a14));
  for (i = 0; i < 90; i++) { a = i * 2.4; r = (kind ? 22.6 : 20.6) + fat - 1 + rng() * 10; s = 2.4 + rng() * 6 + (r - 20) * 0.4; var x = Math.cos(a) * r, z = Math.sin(a) * r, y = Math.abs(x) < 32 && Math.abs(z) < 32 ? height(x, z) : 6;
    o.position.set(x, y + s * 0.38, z); o.rotation.set((rng() - 0.5) * 0.5, rng() * 6, (rng() - 0.5) * 0.5); o.scale.set((0.7 + s * 0.16) * fat, s, (0.7 + s * 0.16) * fat); o.updateMatrix(); R.spires.setMatrixAt(i, o.matrix);
    if (i % 3 === 0) { o.scale.set(0.3 + s * 0.07, s * 0.55, 0.3 + s * 0.07); o.position.y = y + s * 0.2; o.position.x *= 0.955; o.position.z *= 0.955; o.updateMatrix(); R.seams.setMatrixAt(i / 3, o.matrix); } }
  R.spires.instanceMatrix.needsUpdate = R.seams.instanceMatrix.needsUpdate = true;
}
function syncDrift(dt) {
  var on = hell || !!open || (grove && CC.winter), m = R.drift; m.visible = on; if (!on || !CC.camera) return;
  m.material.color.set(hell ? 0xffa040 : open === 'reef' ? 0x9ffcff : open ? 0xe8b080 : 0xffffff); var p = m.geometry.attributes.position, A = p.array, C = CC.camera.position, vy = hell ? 1.3 : open ? 0.12 : -1.7;
  for (var i = 0; i < A.length; i += 3) {
    A[i] += Math.sin(visT * 0.8 + i) * 0.5 * dt; A[i + 1] += vy * (0.6 + (i % 7) * 0.12) * dt; A[i + 2] += Math.cos(visT * 0.7 + i) * 0.5 * dt;
    for (var k = 0; k < 3; k++) { var c = k === 0 ? C.x : k === 1 ? C.y : C.z, e = A[i + k] - c; if (e > 15) A[i + k] -= 30; else if (e < -15) A[i + k] += 30; if (Math.abs(e) > 45) A[i + k] = c + Math.random() * 30 - 15; }
  }
  p.needsUpdate = true;
}

function buildGas(scene) {
  var mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0xd8f6ff) } },
    vertexShader: 'varying float vR; void main(){ vec4 mv = modelViewMatrix * instanceMatrix * vec4(position,1.0); vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal); vR = 1.0 - abs(dot(n, normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor; varying float vR; void main(){ gl_FragColor = vec4(uColor, 0.05 + pow(vR, 2.5) * 0.55); }',
    transparent: true, depthWrite: false
  });
  var mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), mat, MAXGAS * BUBBLES);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = 2; mesh.name = 'gas';
  scene.add(mesh);
  R.gas = mesh;
}
function updateGas() {
  var n = 0, a = R.gas.instanceMatrix.array;
  for (var i = 0; i < gas.length; i++) {
    var g = gas[i], grow = Math.min(1, 0.3 + g.age) * Math.min(1, (GAS_LIFE - g.age) / 3);
    var spread = 0.35 + 0.3 * Math.sqrt(g.amount);
    for (var b = 0; b < BUBBLES; b++) {
      var p = b * 2.399 + i, t = visT * (0.6 + (b % 3) * 0.25) + p;
      var s = (0.07 + (b % 4) * 0.028) * (1 + 0.15 * Math.sin(visT * 7 + p * 3)) * grow;
      var o = n * 16;
      a.fill(0, o, o + 16);
      a[o] = a[o + 5] = a[o + 10] = s; a[o + 15] = 1;
      a[o + 12] = g.x + Math.cos(t) * spread * ((b % 5) / 5 + 0.2);
      a[o + 13] = g.y + Math.sin(t * 1.3 + p) * spread * 0.5;
      a[o + 14] = g.z + Math.sin(t) * spread * ((b % 4) / 4 + 0.2);
      n++;
    }
  }
  R.gas.count = n;
  if (n) R.gas.instanceMatrix.needsUpdate = true;
}

W.init = function (scene) {
  R = {};
  R.linear = !!(CC.renderer && THREE.sRGBEncoding !== undefined && CC.renderer.outputEncoding === THREE.sRGBEncoding);
  R.pal = {
    sand: col(0xe3c795), pale: col(0xeed9ad), wet: col(0xc9a27a), bed: col(0x4f8f7c), burnt: col(0x2a1d18),
    ember: col(0xff6a1f), zap: col(0x9ff4ff),
    strata: [col(0x8a5f4c), col(0x6b4a45), col(0xa9744f), col(0x523c44)]
  };
  R.pals = { island: R.pal, grove: {
    sand: col(0x93b36c), pale: col(0xbccd8c), wet: col(0x7f8a5c), bed: col(0x4f8f7c), burnt: col(0x2a2419),
    ember: R.pal.ember, zap: R.pal.zap, strata: [col(0x7a5f45), col(0x5f4a3a), col(0x8f7353), col(0x4c4038)] },
    snow: { sand: col(0xb9c8d0), pale: col(0xdbe5ea), wet: col(0x8fa3ab), bed: col(0x5d8896), burnt: col(0x4a4644), ember: R.pal.ember, zap: R.pal.zap, strata: [col(0x8b8078), col(0x6d645f), col(0xa39a90), col(0x5a5350)] },
    canyon: { sand: col(0xc9744a), pale: col(0xe6a06a), wet: col(0x8a4a34), bed: col(0x6a5a48), burnt: col(0x2c1c18), ember: R.pal.ember, zap: R.pal.zap, strata: [col(0xa84e32), col(0xd08a58), col(0x8c3d2a), col(0xe0ab78)] },
    reef: { sand: col(0xa9b4cc), pale: col(0xd0d8e8), wet: col(0x6f86ac), bed: col(0x3a5a88), burnt: col(0x1c2030), ember: R.pal.ember, zap: R.pal.zap, strata: [col(0x5a6a90), col(0x44527a), col(0x7a88ac), col(0x384468)] },
    hell: { sand: col(0x4a3438), pale: col(0x6b4a48), wet: col(0x8a2a10), bed: col(0xc23a0c), burnt: col(0x120a0c), ember: R.pal.ember, zap: R.pal.zap, strata: [col(0x3a2529), col(0x2a1a1e), col(0x5a2a20), col(0x8a3014)] } };
  R.sunDir = new THREE.Vector3(0.52, 0.56, 0.44).normalize();
  R.tmpP = new THREE.Vector3(); R.tmpV = new THREE.Vector3();

  scene.fog = new THREE.Fog(0xffe2bd, 70, 300);
  scene.background = new THREE.Color(0xffe2bd);
  var hemi = new THREE.HemisphereLight(0xcdeeff, 0xc79a6a, 0.68);
  scene.add(hemi);
  var sun = new THREE.DirectionalLight(0xffefd2, 0.88);
  sun.position.copy(R.sunDir).multiplyScalar(70);
  sun.castShadow = true;
  var size = CC.settings && CC.settings.quality === 'low' ? 1024 : 2048;
  sun.shadow.mapSize.set(size, size);
  var sc = sun.shadow.camera;
  sc.left = -40; sc.right = 40; sc.top = 40; sc.bottom = -40; sc.near = 20; sc.far = 130;
  sc.updateProjectionMatrix();
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.add(sun.target);
  W.sun = sun;
  W.hemi = hemi;

  buildSky(scene);
  buildTerrain(scene);
  buildWater(scene);
  R.island = scene.children.filter(function (m) { return m.name === 'sea' || m.name === 'seabed'; });
  var had = scene.children.slice(); buildScenery(scene); scene.children.forEach(function (m) { if (had.indexOf(m) < 0 && m.name === 'rocks') R.island.push(m); });
  R.clouds = scene.children.filter(function (m) { return had.indexOf(m) < 0 && m.name !== 'rocks'; });
  R.scene = scene; buildGrove(scene); buildHell(scene);
  buildGas(scene);
  W.reset(1);
};

function ambientFx(dt) {
  var fx = CC.fx;
  if (!fx) return;
  var P = R.tmpP, V = R.tmpV, n = fireList.length, k, x, z;
  if (n) {
    flameAcc = Math.min(flameAcc + dt * Math.min(110, 6 + n * 5), 8);
    while (flameAcc >= 1) {
      flameAcc -= 1;
      k = fireList[(vrng() * n) | 0];
      x = -HALF + (k % N) * CELL + (vrng() - 0.5) * 0.45; z = -HALF + ((k / N) | 0) * CELL + (vrng() - 0.5) * 0.45;
      P.set(x, height(x, z) + 0.08, z);
      V.set((vrng() - 0.5) * 0.4, 0.9 + vrng() * 1.3, (vrng() - 0.5) * 0.4);
      if (fx.flame) fx.flame(P, V, (0.3 + vrng() * 0.35) * Math.min(1, 0.4 + fire[k]));
      smokeAcc += 0.09;
      if (smokeAcc >= 1 && fx.smoke) { smokeAcc -= 1; P.y += 0.7; V.set(0.25, 1.1, 0.1); fx.smoke(P, V, 0.6 + vrng() * 0.4, true); }
    }
  }
  n = chargeList.length;
  if (n && fx.sparks) {
    sparkAcc += dt * Math.min(16, 3 + n * 0.03);
    while (sparkAcc >= 1) {
      sparkAcc -= 1;
      k = chargeList[(vrng() * n) | 0];
      fx.sparks(-HALF + (k % N) * CELL, h[k] + d[k] + 0.05, -HALF + ((k / N) | 0) * CELL, 3, 0x8ff2ff);
    }
  }
}

W.sync = function (dt) {
  if (!R) return;
  dt = dt > 0 ? Math.min(dt, 0.1) : 0;
  visT += dt;
  scanT += dt;
  if (scanT >= 0.15) { scan(Math.min(scanT, 0.3)); scanT = 0; }
  flushTerrain();
  if (waterDirty) { updateWater(); waterDirty = false; }
  R.waterMat.uniforms.uTime.value = CC.wind.value = visT;
  if (CC.camera) R.sky.position.copy(CC.camera.position);
  updateGas();
  if (grove) syncTufts(); syncDrift(dt);
  ambientFx(dt);
};

// terrain exists even before init so queries are always safe
generate(1);
})();
