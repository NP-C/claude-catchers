// Voxel art: every crab is a little Clawd with its power on its back. Also the trainers, and the shapes used by trees, rocks and clouds.
(function () {
'use strict';
var CC = window.CC;
var IDS = ['ember', 'tide', 'fault', 'volt', 'alka', 'magna', 'rime', 'gale', 'orbit', 'tempo', 'haiku', 'sonnet', 'bloom', 'lumen', 'slick', 'jelly', 'shade', 'comet', 'jinx', 'boom', 'titan', 'echo'];
var LOOKS = {
  ember: ['#e2683f', '#ffc46b'], tide: ['#5b93c9', '#bfe3f5'], fault: ['#a67c58', '#d9b36c'], volt: ['#eab84a', '#5a4fcf'], alka: ['#7fa65a', '#dcef8a'],
  magna: ['#8c95a3', '#c8503f'], rime: ['#93cde0', '#f3fbfd'], gale: ['#ece7da', '#3fa08f'], orbit: ['#7d67b8', '#edb3e6'], tempo: ['#d9809a', '#f6dfa6'],
  haiku: ['#f0a98f', '#fff1dc'], sonnet: ['#5a6fc0', '#ffd27a'], bloom: ['#86cf9c', '#f58fb0'], lumen: ['#fbe9a0', '#ffffff'],
  slick: ['#5f5470', '#e8b04a'], jelly: ['#f28bb8', '#ffe0ee'], shade: ['#574b85', '#c3adff'], comet: ['#46598f', '#ffe9a8'],
  jinx: ['#8a4fb0', '#ffd45e'], boom: ['#3f3d49', '#ff7a2a'], titan: ['#c98a55', '#f3e3c0'], echo: ['#3f8f8a', '#bdf5ec'],
  sonata: ['#3a4590', '#ffd27a'], legion: ['#f0a98f', '#fff1dc'],
  opus: ['#d97757', '#faf9f5'], fable: ['#5a1f22', '#ff6a1f']
};
var INK = '#1f1e1d', U = 0.07;
function num(v, d) { v = +v; return isFinite(v) ? v : d; }
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function safeId(id) { return LOOKS[id] ? id : 'ember'; }
function hash(x, y, z) { var v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); }
function shade(hex, l, s) { return '#' + new THREE.Color(hex).offsetHSL(0, s || 0, l).getHexString(); }

/* ---------------- voxels ---------------- */
var DIR = [ // normal, then the two axes of the face, wound to face outwards
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]];
function Vox() { this.m = new Map(); }
function key(x, y, z) { return (x + 128) + (y + 128) * 256 + (z + 128) * 65536; }
Vox.prototype.set = function (x, y, z, c) { this.m.set(key(x, y, z), [x, y, z, c]); return this; };
Vox.prototype.has = function (x, y, z) { return this.m.has(key(x, y, z)); };
Vox.prototype.box = function (x, y, z, w, h, d, c) { for (var i = 0; i < w; i++) for (var j = 0; j < h; j++) for (var k = 0; k < d; k++) this.set(x + i, y + j, z + k, c); return this; };
Vox.prototype.cut = function (x, y, z, w, h, d) { for (var i = 0; i < w; i++) for (var j = 0; j < h; j++) for (var k = 0; k < d; k++) this.m.delete(key(x + i, y + j, z + k)); return this; };
Vox.prototype.both = function (x, y, z, w, h, d, c) { return this.box(x, y, z, w, h, d, c).box(-x - w, y, z, w, h, d, c); }; // mirrored left and right
// Hidden faces are skipped, corners are darkened where voxels meet, and each voxel gets a slightly different tone.
Vox.prototype.geo = function (u, o) {
  o = o || {}; var self = this, P = [], N = [], C = [], I = [], col = new THREE.Color(), cache = {}, ao = o.ao === undefined ? 0.16 : o.ao, jit = o.jit === undefined ? 0.055 : o.jit, cx = o.x || 0, cy = o.y || 0, cz = o.z || 0;
  this.m.forEach(function (v) {
    var x = v[0], y = v[1], z = v[2], c = cache[v[3]]; if (!c) { col.set(v[3]).convertSRGBToLinear(); c = cache[v[3]] = [col.r, col.g, col.b]; }
    var tone = 1 + (hash(x, y, z) - 0.5) * 2 * jit;
    for (var f = 0; f < 6; f++) {
      var n = DIR[f][0], a = DIR[f][1], b = DIR[f][2]; if (self.has(x + n[0], y + n[1], z + n[2])) continue;
      var base = P.length / 3, occ = [];
      for (var q = 0; q < 4; q++) {
        var s = q === 1 || q === 2 ? 1 : 0, t = q > 1 ? 1 : 0, sa = s ? 1 : -1, tb = t ? 1 : -1;
        P.push((x + (n[0] > 0 ? 1 : 0) + a[0] * s + b[0] * t - cx) * u, (y + (n[1] > 0 ? 1 : 0) + a[1] * s + b[1] * t - cy) * u, (z + (n[2] > 0 ? 1 : 0) + a[2] * s + b[2] * t - cz) * u); N.push(n[0], n[1], n[2]);
        var X = x + n[0], Y = y + n[1], Z = z + n[2], e = self.has(X + a[0] * sa, Y + a[1] * sa, Z + a[2] * sa) ? 1 : 0, g = self.has(X + b[0] * tb, Y + b[1] * tb, Z + b[2] * tb) ? 1 : 0;
        var k = e && g ? 3 : e + g + (self.has(X + a[0] * sa + b[0] * tb, Y + a[1] * sa + b[1] * tb, Z + a[2] * sa + b[2] * tb) ? 1 : 0); occ.push(k);
        var l = tone * (1 - k * ao); C.push(c[0] * l, c[1] * l, c[2] * l);
      }
      if (occ[0] + occ[2] > occ[1] + occ[3]) I.push(base + 1, base + 2, base + 3, base + 1, base + 3, base); else I.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  });
  var G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); G.setIndex(I); return G;
};

/* ---------------- shapes for the scenery ---------------- */
// balls: [x, y, z, radius]; tones from dark (bottom) to light (top)
function crown(balls, u, tones, seed) {
  var v = new Vox(), lo = 1e9, hi = -1e9, B = balls.map(function (b) { return b.map(function (n) { return n / u; }); });
  B.forEach(function (b) { lo = Math.min(lo, b[1] - b[3]); hi = Math.max(hi, b[1] + b[3]); });
  B.forEach(function (b) {
    var r = Math.ceil(b[3]) + 1;
    for (var x = -r; x <= r; x++) for (var y = -r; y <= r; y++) for (var z = -r; z <= r; z++) {
      var X = Math.round(b[0]) + x, Y = Math.round(b[1]) + y, Z = Math.round(b[2]) + z;
      if (x * x + y * y * 1.25 + z * z > b[3] * b[3] * (0.82 + hash(X + seed, Y, Z) * 0.36)) continue;
      v.set(X, Y, Z, tones[Math.max(0, Math.min(tones.length - 1, Math.floor(((Y - lo) / (hi - lo) * 0.9 + (hash(X, Y + seed, Z) - 0.5) * 0.5) * tones.length)))]);
    }
  });
  return v.geo(u, { ao: 0.13, jit: 0.04 });
}
function boulder(tones, seed) { return crown([[0, 0, 0, 0.95], [0.35, -0.2, 0.2, 0.7], [-0.4, -0.25, -0.15, 0.65]], 0.3, tones || ['#dcdcdc', '#efefef', '#ffffff'], seed || 3); }
function cloud() { return crown([[0, 0, 0, 1], [0.5, -0.2, 0.1, 0.7], [-0.55, -0.2, -0.1, 0.7]], 0.4, ['#e9e4dc', '#f6f1ea', '#ffffff'], 5); }
// a stepped tower, one unit high and about one unit in radius, centred
function tower(steps, tones, seed) {
  var P = [], g = new THREE.BufferGeometry(), N = [], C = [], c = new THREE.Color();
  for (var i = 0; i < steps; i++) {
    var r = (1 - i / steps) * 0.78 + 0.1, ox = (hash(i, seed, 1) - 0.5) * 0.28 * (i ? 1 : 0), oz = (hash(i, seed, 2) - 0.5) * 0.28 * (i ? 1 : 0), b = new THREE.BoxGeometry(r * (1.5 + hash(i, seed, 3) * 0.5), 1 / steps, r * (1.5 + hash(i, seed, 4) * 0.5)).toNonIndexed();
    b.translate(ox, -0.5 + (i + 0.5) / steps, oz); P.push.apply(P, b.attributes.position.array); N.push.apply(N, b.attributes.normal.array); c.set(tones[i % tones.length]).convertSRGBToLinear(); for (var k = 0; k < b.attributes.position.count; k++) C.push(c.r, c.g, c.b);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g;
}
CC.vox = { Vox: Vox, crown: crown, boulder: boulder, cloud: cloud, tower: tower };

/* ---------------- materials ---------------- */
var MATS = null;
function mats() {
  return MATS || (MATS = {
    paint: CC.rim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }), 0.8), metal: CC.rim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35 }), 1),
    ice: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0, transparent: true, opacity: 0.88 }), glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, transparent: true, opacity: 0.4, depthWrite: false })
  });
}
function mesh(geo, mat, parent, shadow) { var m = new THREE.Mesh(geo, mat); m.castShadow = shadow !== false; m.receiveShadow = shadow !== false; parent.add(m); return m; }
function group(parent, x, y, z) { var g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); parent.add(g); return g; }

/* ---------------- the crabs ---------------- */
// Grid: x left/right around 0, y up from the ground, z back (the crab looks along -z). Body: 14 wide, 8 high, 8 deep, on 3-high legs.
var defs = {};
function def(id) {
  if (defs[id]) return defs[id];
  var L = CC.crabById && CC.crabById[id] ? [CC.crabById[id].color, CC.crabById[id].color2] : LOOKS[id], c = L[0], c2 = L[1], dark = shade(c, -0.09), lite = shade(c, 0.07), deep = shade(c, -0.18), eye = INK;
  var b = new Vox(), g = new Vox(), D = { id: id, c: c, dark: dark, body: b, glow: g, extra: [] }; // extra: parts that move, {v, at:[x,y,z], kind, mat}
  b.box(-7, 3, -4, 14, 8, 8, c); b.box(-7, 3, -4, 14, 1, 8, dark); b.box(-6, 10, -3, 12, 1, 6, lite);
  var claw = c, clawD = dark;
  function add(kind, at, mat, fn) { var v = new Vox(); fn(v); D.extra.push({ kind: kind, at: at, mat: mat, v: v }); }
  function flame(at, s, cols) { add('flame', at, 'glow', function (v) { v.box(-s, 0, -s, 2 * s, 2, 2 * s, cols[0]); v.box(-s + (s > 1 ? 1 : 0), 2, -s + (s > 1 ? 1 : 0), s > 1 ? 2 * s - 2 : 1, s + 1, s > 1 ? 2 * s - 2 : 1, cols[1]); v.set(0, s + 3, 0, cols[2]); if (s > 1) v.set(-1, s + 2, 1, cols[1]).set(1, 2, -1, cols[0]).set(-2, 2, 0, cols[0]); }); }
  if (id === 'ember') {
    b.box(-3, 11, -2, 6, 1, 5, deep).box(-2, 5, 4, 4, 5, 1, deep); g.box(-1, 5, 5, 2, 4, 1, '#ff9a3c').box(-2, 8, 5, 1, 1, 1, '#ff7a2a').box(1, 6, 5, 1, 1, 1, '#ff7a2a').both(3, 10, 3, 2, 1, 1, '#ff9a3c').both(5, 7, 4, 1, 3, 1, '#ff7a2a');
    flame([0, 12, 0], 2, ['#ff7a2a', '#ffb03c', '#ffe08a']); flame([-3, 11, 2], 1, ['#ff7a2a', '#ffb03c', '#ffe08a']); flame([3, 11, 2], 1, ['#ff7a2a', '#ffb03c', '#ffe08a']); clawD = deep;
  } else if (id === 'tide') {
    b.box(-7, 3, -4, 14, 2, 1, c2).box(-1, 11, -2, 2, 2, 6, c2).box(-1, 13, 0, 2, 1, 4, c2).box(-1, 5, 4, 2, 6, 2, c2).both(4, 9, 4, 2, 1, 1, c2).both(4, 6, 4, 2, 1, 1, c2); // a fin and a pale belly
    add('bubble', [-4, 14, 0], 'glass', function (v) { v.box(-2, -2, -2, 4, 4, 4, '#dff5ff'); }); add('bubble', [4, 13, 2], 'glass', function (v) { v.box(-1, -1, -1, 2, 2, 2, '#dff5ff'); });
  } else if (id === 'fault') {
    var r1 = '#8b8478', r2 = '#a39b8c', r3 = '#6f695f', moss = '#8ea85e';
    b.box(-7, 10, -3, 5, 3, 5, r1).box(-5, 13, -2, 3, 1, 3, moss).box(-1, 11, -1, 5, 3, 5, r2).box(0, 14, 0, 3, 1, 2, moss).box(4, 10, -3, 4, 2, 4, r3).box(-5, 5, 4, 5, 5, 1, r2).box(1, 4, 4, 5, 6, 1, r1).box(2, 8, 5, 3, 2, 1, r3);
    g.box(-1, 5, 4, 2, 5, 1, c2).box(0, 10, 4, 1, 1, 1, c2); claw = r2; clawD = r1;
  } else if (id === 'volt') {
    b.both(3, 11, 0, 1, 4, 1, c2).box(-7, 6, -4, 14, 1, 8, c2).box(-6, 6, -4, 12, 1, 1, c); g.both(2, 15, -1, 3, 3, 3, '#a8f4ff'); // coils and a bolt
    [[1, 10], [0, 9], [-1, 8], [-2, 7], [-1, 7], [0, 7], [1, 7], [0, 6], [-1, 5], [-2, 4]].forEach(function (p) { g.box(p[0], p[1], 4, 2, 1, 1, '#fff6c2'); });
    add('arc', [0, 16, 0], 'glow', function (v) { for (var i = -2; i < 2; i++) v.set(i, i & 1, 0, '#d8fbff'); }); clawD = c2;
  } else if (id === 'alka') {
    b.box(-3, 11, -1, 6, 1, 5, deep).box(-6, 11, -4, 12, 1, 1, '#4c463d').both(2, 11, -4, 4, 2, 2, '#4c463d').both(3, 11, -5, 2, 2, 1, '#bfe3f5'); g.box(-2, 12, 0, 4, 3, 3, c2).box(-1, 15, 1, 1, 1, 1, '#f4ffc8').set(1, 13, 3, '#ffffff').box(-3, 5, 4, 2, 2, 1, c2).box(1, 7, 4, 3, 2, 1, c2).box(0, 4, 4, 1, 1, 1, c2); // a flask, and spills down the back
    add('glass', [0, 12, 1], 'glass', function (v) { v.box(-3, 0, -2, 6, 5, 5, '#e6f7ee').box(-1, 5, -1, 3, 3, 3, '#e6f7ee'); }); add('bubble', [1, 19, 1], 'glow', function (v) { v.box(-1, -1, -1, 1, 1, 1, c2); });
  } else if (id === 'magna') {
    b.both(6, 9, -4, 1, 2, 8, dark).both(5, 5, 4, 1, 1, 1, '#d6dce3').both(5, 9, 4, 1, 1, 1, '#d6dce3').both(5, 3, -5, 1, 1, 1, '#d6dce3'); // rivets
    b.box(-5, 11, 0, 10, 3, 3, c2).both(2, 14, 0, 3, 3, 3, c2).both(2, 17, 0, 3, 2, 3, '#eef1f4'); D.metal = true; claw = c2; clawD = '#dfe4e9';
  } else if (id === 'rime') {
    b.box(-7, 11, -4, 14, 1, 7, c2).box(-7, 10, 4, 5, 1, 1, c2).box(1, 9, 4, 4, 2, 1, c2).box(-7, 10, -5, 3, 1, 1, c2).box(4, 10, -5, 3, 1, 1, c2);
    add('ice', [0, 11, 0], 'ice', function (v) { v.box(-1, 0, 0, 3, 5, 3, '#c9f0fb').box(0, 5, 1, 1, 3, 1, '#eefcff').box(-5, 0, 1, 2, 4, 2, '#b3e4f4').box(-5, 4, 1, 1, 1, 1, '#eefcff').box(4, 0, 0, 2, 3, 2, '#b3e4f4').box(4, 3, 1, 1, 2, 1, '#eefcff').box(-3, -5, 4, 2, 3, 2, '#c9f0fb').box(2, -6, 4, 2, 4, 2, '#c9f0fb'); }); claw = '#bfe6f3';
  } else if (id === 'gale') {
    b.box(-7, 5, -4, 14, 1, 8, c2).box(-6, 5, -4, 12, 1, 1, c).box(-1, 11, -1, 2, 3, 2, c2).both(4, 8, 4, 3, 1, 2, c2).both(5, 9, 4, 3, 1, 2, c2); // a propeller and two little wings
    [[-2, 9], [-1, 10], [0, 10], [1, 9], [1, 8], [0, 7], [-1, 8]].forEach(function (p) { b.set(p[0], p[1], 4, c2); });
    add('spin', [0, 14, 0], 'paint', function (v) { v.box(-1, 0, -1, 2, 1, 2, '#e8b45a').box(-8, 0, -1, 7, 1, 2, c2).box(1, 0, -1, 7, 1, 2, '#5cc0ae'); }); clawD = c2;
  } else if (id === 'orbit') {
    [[-5, 9, 4], [3, 5, 4], [5, 8, 4], [-2, 6, 4], [1, 10, 4], [-6, 5, 4], [-4, 11, 1], [4, 11, 0], [0, 11, 2]].forEach(function (p) { g.set(p[0], p[1], p[2], c2); }); // stars
    g.box(-2, 13, -2, 4, 4, 4, c2); add('orbit', [0, 15, 0], 'paint', function (v) { for (var i = -7; i < 7; i++) for (var k = -7; k < 7; k++) { var l = Math.hypot(i + 0.5, k + 0.5); if (l > 4.6 && l < 6.9) v.set(i, 0, k, l > 5.8 ? '#f6dfa6' : '#d9a9d6'); } v.box(5, -1, -1, 3, 3, 3, '#f6dfa6'); }); D.tilt = true;
  } else if (id === 'tempo') {
    var gold = '#d9a94c'; for (var i = -4; i < 4; i++) for (var j = 0; j < 8; j++) { var q = Math.hypot(i + 0.5, j - 3.5); if (q < 4.3) b.set(i, j + 3, 4, q > 3.2 ? gold : c2).set(i, j + 3, 5, q > 3.2 ? gold : c2); } // a clock on its back
    b.box(-3, 11, -2, 6, 1, 5, gold).box(-3, 17, -2, 6, 1, 5, gold).both(2, 12, -2, 1, 5, 1, gold).both(2, 12, 2, 1, 5, 1, gold); g.box(-1, 12, 0, 2, 2, 1, c2).box(-1, 15, 0, 2, 2, 1, c2).box(0, 14, 0, 1, 1, 1, c2);
    add('hand', [0, 7, 6], 'paint', function (v) { v.box(0, 0, 0, 1, 3, 1, INK); }); add('hand2', [0, 7, 6], 'paint', function (v) { v.box(0, 0, 0, 1, 2, 1, '#c8503f'); });
  } else if (id === 'haiku') { // three tiny Clawds along for the ride
    var small = function (tint) { return function (v) { v.box(-2, 1, -1, 4, 3, 3, tint).both(2, 2, 0, 1, 1, 1, tint).both(1, 0, -1, 1, 1, 3, shade(tint, -0.1)).set(-2, 3, -1, INK).set(-2, 2, -1, INK).set(1, 3, -1, INK).set(1, 2, -1, INK); }; };
    add('bubble', [0, 11, -2], 'paint', small('#d97757')); add('bubble', [-4, 11, 1], 'paint', small('#6a9bcc')); add('bubble', [4, 11, 1], 'paint', small('#8fae6a'));
    b.box(-7, 5, -4, 14, 1, 1, c2).box(-3, 4, 4, 6, 6, 2, c2).box(-2, 8, 6, 4, 1, 1, clawD); claw = c2; // a little backpack
  } else if (id === 'sonnet') {
    var cup = '#2f3a70'; b.both(7, 6, -2, 1, 5, 4, cup).both(6, 11, -1, 1, 2, 2, cup).box(-6, 13, -1, 12, 1, 2, cup); g.both(7, 8, -1, 1, 1, 2, c2); // headphones, and a speaker on its back
    for (var si = -3; si < 3; si++) for (var sj = 0; sj < 6; sj++) { var sq = Math.hypot(si + 0.5, sj - 2.5); b.set(si, sj + 4, 4, sq < 3.2 ? sq < 1.2 ? c2 : cup : c); }
    add('bubble', [3, 17, 1], 'glow', function (v) { v.box(-2, -2, 0, 2, 2, 1, c2).box(-1, 0, 0, 1, 4, 1, c2).box(0, 3, 0, 3, 1, 1, c2).box(2, 0, 0, 1, 3, 1, c2).box(1, -1, 0, 2, 2, 1, c2); }); claw = c2; clawD = cup;
  } else if (id === 'bloom') {
    b.box(-6, 11, -3, 12, 1, 6, '#5fae74').box(-1, 12, 0, 1, 3, 1, '#4f8f5c').both(5, 10, 3, 2, 1, 2, '#5fae74').box(-4, 6, 4, 2, 2, 1, c2).box(2, 5, 4, 2, 2, 1, '#fff1dc').box(-1, 8, 4, 2, 2, 1, '#ffe48a'); // a flower on its head, more on its back
    add('sway', [0, 15, 0], 'paint', function (v) { v.box(-2, 0, -2, 4, 1, 4, '#ffe48a').box(-2, 1, -2, 4, 1, 4, '#f7c94f').both(2, 0, -2, 3, 1, 4, c2).box(-2, 0, 2, 4, 1, 3, c2).box(-2, 0, -5, 4, 1, 3, c2).both(2, 1, -4, 2, 1, 2, '#ffb7cd').both(2, 1, 2, 2, 1, 2, '#ffb7cd'); });
    add('sway', [-5, 12, 2], 'paint', function (v) { v.box(-1, 0, -1, 2, 1, 2, '#fff1dc').set(0, 1, 0, '#ffe48a'); }); clawD = '#5fae74';
  } else if (id === 'lumen') {
    b.box(-7, 6, -4, 14, 1, 8, c2).box(-6, 6, -4, 12, 1, 1, c); ['#e58a72', '#f2c66b', '#8fcf8a', '#6fb6e0', '#a98be0'].forEach(function (q, i) { g.box(-5 + i * 2, 5, 4, 2, 5, 1, q); }); // a rainbow on its back
    g.box(-1, 12, -1, 3, 3, 3, '#fff3b8'); add('spin', [0, 13, 0], 'glow', function (v) { for (var i = 0; i < 8; i++) { var a = i * 0.785; v.set(Math.round(Math.cos(a) * 4), 0, Math.round(Math.sin(a) * 4), '#ffc84a').set(Math.round(Math.cos(a) * 5), 0, Math.round(Math.sin(a) * 5), '#ffe48a'); } }); claw = '#ffffff'; clawD = '#ffd75a';
  } else if (id === 'slick') { // a barrel, dripping
    b.box(-3, 11, -2, 6, 7, 5, '#c8503f').box(-3, 12, -2, 6, 1, 5, '#8f3a30').box(-3, 16, -2, 6, 1, 5, '#8f3a30').box(-2, 18, -1, 4, 1, 3, '#1b1722').box(1, 12, 3, 2, 5, 1, '#1b1722').box(-7, 9, -5, 3, 2, 1, '#1b1722').box(5, 8, -5, 2, 3, 1, '#1b1722').box(-5, 5, 4, 3, 6, 1, '#1b1722').box(0, 7, 4, 4, 4, 1, '#1b1722');
    g.box(-1, 13, -3, 2, 3, 1, c2); add('bubble', [2, 20, 0], 'paint', function (v) { v.box(-1, -1, -1, 2, 2, 2, '#1b1722'); }); clawD = '#1b1722'; claw = c2;
  } else if (id === 'jelly') { // see-through jelly on top, with a cherry
    b.box(-7, 5, -4, 14, 1, 8, c2).box(-6, 5, -4, 12, 1, 1, c).box(-1, 17, -1, 3, 3, 3, '#d8434f').box(0, 20, 0, 1, 2, 1, '#5fae74');
    add('glass', [0, 11, 0], 'glass', function (v) { v.box(-5, 0, -3, 10, 3, 7, '#ff9fc8').box(-4, 3, -2, 8, 3, 5, '#ffc1dc'); }); g.box(-3, 12, 0, 1, 1, 1, '#ffffff').box(2, 13, 1, 1, 1, 1, '#ffffff'); claw = c2; clawD = c;
  } else if (id === 'shade') { // a hood and a crescent moon
    b.box(-6, 11, -4, 12, 2, 8, deep).box(-5, 13, -2, 10, 2, 6, deep).box(-3, 15, 0, 6, 2, 4, deep).box(-1, 17, 2, 2, 2, 2, deep).both(6, 4, 3, 2, 7, 2, deep).box(-7, 3, 4, 14, 8, 1, deep);
    [[-1, 9], [0, 9], [-2, 8], [-1, 8], [-2, 7], [-2, 6], [-1, 5], [-1, 6], [0, 5], [1, 5]].forEach(function (p) { g.set(p[0], p[1], 5, c2); }); add('bubble', [5, 19, 0], 'glow', function (v) { v.box(-1, -1, -1, 2, 2, 2, c2); }); add('bubble', [-5, 18, 1], 'glow', function (v) { v.box(0, 0, 0, 1, 1, 1, '#eee4ff'); }); clawD = c2;
  } else if (id === 'comet') { // a star with a long tail
    [[-5, 9, 4], [3, 5, 4], [5, 8, 4], [-3, 5, 4], [1, 9, 4], [-6, 11, 1], [6, 11, -2]].forEach(function (p) { g.set(p[0], p[1], p[2], '#ffffff'); });
    g.box(-2, 13, -3, 4, 4, 4, c2).box(-1, 12, -2, 2, 6, 2, c2).box(-3, 14, -2, 6, 2, 2, c2).box(-1, 14, 1, 3, 3, 3, '#ffc46b').box(0, 15, 4, 2, 2, 3, '#ff9a5c').box(0, 16, 7, 1, 1, 3, '#e2683f'); claw = c2; clawD = '#ffc46b';
  } else if (id === 'jinx') { // a jester's hat, a die on its back and two odd halves
    b.box(0, 3, -4, 7, 8, 8, '#d98a3f').box(0, 3, -4, 7, 1, 8, '#b56f2f').box(0, 10, -3, 6, 1, 6, '#e8a05a').box(-5, 11, -2, 10, 2, 5, c2);
    b.box(-7, 13, -1, 4, 3, 3, c).box(-9, 14, -1, 2, 2, 3, c).box(3, 13, -1, 4, 3, 3, '#3fa08f').box(7, 14, -1, 2, 2, 3, '#3fa08f').box(-1, 13, 0, 2, 4, 2, '#c8503f'); g.box(-10, 12, -1, 2, 2, 2, c2).box(8, 12, -1, 2, 2, 2, c2).box(-1, 17, 0, 2, 2, 2, c2);
    b.box(-3, 4, 4, 6, 6, 2, '#faf9f5').box(-2, 5, 6, 1, 1, 1, INK).box(1, 5, 6, 1, 1, 1, INK).box(-2, 8, 6, 1, 1, 1, INK).box(1, 8, 6, 1, 1, 1, INK); add('bubble', [5, 20, 0], 'paint', function (v) { v.box(-1, -2, 0, 3, 4, 1, '#faf9f5').box(0, -1, -1, 1, 2, 1, '#c8503f'); }); claw = c2; clawD = '#3fa08f';
  } else if (id === 'boom') { // a round bomb with a lit fuse on top
    b.box(-3, 11, -2, 6, 6, 6, '#24222b').box(-4, 12, -1, 8, 4, 4, '#24222b').box(-2, 12, -3, 4, 4, 8, '#24222b').box(-1, 17, 0, 2, 1, 2, '#8c95a3').box(0, 18, 1, 1, 2, 1, '#c9a070').box(-7, 5, -4, 14, 1, 8, c2).box(-6, 5, -4, 12, 1, 1, c); g.box(-3, 14, -3, 1, 2, 1, '#ffffff');
    [-4, -1, 2].forEach(function (x) { b.box(x, 4, 4, 2, 6, 1, '#d8432f').box(x, 10, 4, 1, 1, 1, '#c9a070'); }); flame([0, 20, 1], 1, ['#ff7a2a', '#ffb03c', '#ffe08a']); claw = c2; clawD = '#24222b';
  } else if (id === 'titan') { // stone plates and a bronze crown
    b.box(-7, 11, -4, 14, 1, 8, deep).both(3, 12, -4, 3, 2, 2, c2).both(3, 12, 2, 3, 2, 2, c2).box(-1, 12, -4, 2, 3, 2, c2).both(6, 6, -3, 2, 6, 6, deep).both(6, 11, -2, 2, 2, 4, c2).box(-5, 4, 4, 10, 6, 1, deep).box(-3, 5, 5, 6, 4, 1, c2);
    g.box(-1, 6, 6, 2, 2, 1, '#ffb03c').box(-1, 15, -4, 2, 1, 1, '#ffd45e'); claw = deep; clawD = c2;
  } else if (id === 'echo') { // a satellite dish, and rings of its own outline
    b.box(-1, 11, 0, 2, 3, 2, dark); for (var ei = -5; ei < 5; ei++) for (var ej = 0; ej < 9; ej++) { var el = Math.hypot(ei + 0.5, ej - 4); if (el < 5) b.set(ei, ej + 13, el > 3.4 ? 0 : 1, el > 4 ? c2 : '#e8f7f4'); } g.box(-1, 16, -2, 2, 2, 3, '#7fe0d4');
    [[-6, 0], [-4, 1], [-2, 2]].forEach(function (p) { g.box(p[0], 4 + p[1], 4, 1, 7 - p[1] * 2, 1, c2).box(-p[0] - 1, 4 + p[1], 4, 1, 7 - p[1] * 2, 1, c2); }); add('bubble', [-6, 15, 1], 'glow', function (v) { v.box(-1, -1, 0, 1, 3, 1, '#7fe0d4').box(1, -2, 0, 1, 5, 1, '#bdf5ec'); }); claw = c2; clawD = dark;
  } else if (id === 'sonata') { // Sonnet with a crown, gold cups and speakers
    var ink2 = '#1c2250', gd = '#ffd27a'; b.both(7, 5, -3, 2, 6, 6, gd).both(8, 6, -2, 2, 4, 4, ink2).both(6, 11, -1, 1, 3, 2, ink2).box(-6, 14, -1, 12, 1, 2, ink2).box(-7, 3, -4, 14, 1, 8, ink2);
    b.box(-4, 15, -2, 8, 2, 5, gd).both(3, 17, -2, 1, 2, 1, gd).both(3, 17, 2, 1, 2, 1, gd).box(-1, 17, -2, 2, 3, 1, gd); g.box(-1, 15, -3, 2, 1, 1, '#ff6fa8').both(9, 7, -1, 1, 2, 2, '#ff6fa8');
    for (var qi = -6; qi < 6; qi++) for (var qj = 0; qj < 7; qj++) { var qx = Math.abs(qi + 0.5) - 3, ql = Math.hypot(qx, qj - 3); b.set(qi, qj + 4, 4, ql < 2.7 ? ql < 1 ? gd : ink2 : c); }
    [[-5, 20], [5, 19], [0, 23]].forEach(function (p, i) { add('bubble', [p[0], p[1], 1], 'glow', function (v) { var k = i % 2 ? '#ff6fa8' : '#ffd27a'; v.box(-2, -2, 0, 2, 2, 1, k).box(-1, 0, 0, 1, 4, 1, k).box(0, 3, 0, 2, 1, 1, k); }); }); claw = gd; clawD = ink2;
  } else if (id === 'legion') { // a whole pile of little Clawds holding on
    var tot = function (tint) { return function (v) { v.box(-2, 1, -1, 4, 3, 3, tint).both(2, 2, 0, 1, 1, 1, tint).both(1, 0, -1, 1, 1, 3, shade(tint, -0.1)).set(-2, 3, -1, INK).set(-2, 2, -1, INK).set(1, 3, -1, INK).set(1, 2, -1, INK); }; };
    b.box(-7, 5, -4, 14, 1, 8, c2).box(-6, 5, -4, 12, 1, 1, c); [[0, 11, -2, '#d97757'], [-4, 11, 1, '#6a9bcc'], [4, 11, 1, '#8fae6a'], [0, 11, 2, '#e8b45a'], [-2, 15, 0, '#faf3e6'], [3, 15, 0, '#d9809a'], [0, 19, 0, '#d97757'], [-8, 8, 0, '#8fae6a'], [8, 8, 0, '#e8b45a']].forEach(function (p) { add('bubble', [p[0], p[1], p[2]], 'paint', tot(p[3])); });
    b.box(-4, 4, 4, 8, 6, 1, c2).box(-3, 5, 5, 6, 1, 1, '#c8503f').box(-3, 7, 5, 6, 1, 1, '#c8503f'); claw = c2; clawD = '#d97757';
  } else if (id === 'opus') {
    b.box(-7, 11, -4, 14, 1, 8, c2).box(-5, 12, -2, 6, 1, 5, c2).box(2, 12, -3, 4, 1, 4, c2).box(-6, 10, -5, 4, 1, 1, c2).box(3, 10, -5, 3, 1, 1, c2).box(-5, 10, 4, 6, 1, 1, c2).box(-4, 9, 4, 2, 1, 1, c2).box(3, 10, 4, 3, 1, 1, c2); // snow settled on it
  } else if (id === 'fable') {
    var horn = '#2a1214'; b.both(4, 11, -2, 3, 3, 3, horn).both(5, 14, -2, 2, 2, 2, horn); g.both(5, 16, -2, 1, 2, 1, '#ffb03c');
    [[-5, 9], [-4, 8], [-4, 7], [-3, 6], [2, 10], [2, 9], [3, 8], [4, 8], [4, 7], [0, 6], [-1, 5], [1, 5]].forEach(function (p) { g.set(p[0], p[1], 4, c2).set(p[0], p[1] - 1, -5, p[1] < 8 ? c2 : horn); });
    b.box(-1, 11, -3, 2, 2, 7, horn); flame([0, 13, 0], 2, ['#ff4a1a', '#ff8a2a', '#ffd06a']); flame([-3, 11, 3], 1, ['#ff4a1a', '#ff8a2a', '#ffd06a']); flame([3, 11, 3], 1, ['#ff4a1a', '#ff8a2a', '#ffd06a']); eye = '#ffb03c'; claw = '#8e2f22'; clawD = horn;
  }
  D.eyeGlow = id === 'fable';
  D.eye = new Vox().box(-1, -2, 0, 2, 4, 1, eye); D.mad = new Vox().box(-1, -2, 0, 2, 2, 1, eye).set(0, 0, 0, eye); D.hurt = new Vox().set(-1, -2, 0, eye).set(0, -1, 0, eye).set(0, 0, 0, eye).set(-1, 1, 0, eye);
  D.arm = new Vox().box(0, -1, -1, 3, 3, 3, c); // sticks out sideways like Clawd's
  D.palm = new Vox().box(0, -1, -2, 5, 4, 4, claw).box(3, 3, -2, 2, 3, 4, claw).box(3, 6, -1, 1, 1, 2, clawD).box(0, -1, -2, 5, 1, 4, clawD); D.jaw = new Vox().box(0, 0, -2, 2, 3, 4, clawD).box(1, 3, -1, 1, 1, 2, clawD);
  D.leg = new Vox().box(-1, -3, -1, 2, 4, 2, dark);
  return (defs[id] = D);
}
var geos = {};
function geoOf(id) {
  if (geos[id]) return geos[id]; var D = def(id), G = {}, flat = { ao: 0, jit: 0 };
  ['body', 'arm', 'palm', 'jaw', 'leg'].forEach(function (k) { G[k] = D[k].geo(U); }); G.glow = D.glow.m.size ? D.glow.geo(U, { ao: 0.05, jit: 0.05 }) : null;
  ['eye', 'mad', 'hurt'].forEach(function (k) { G[k] = D[k].geo(U, flat); });
  G.extra = D.extra.map(function (e) { return e.v.geo(U, { x: e.kind === 'hand' || e.kind === 'hand2' ? 0.5 : 0, ao: e.mat === 'glow' ? 0 : 0.12 }); });
  return (geos[id] = G);
}

function make(id, scale) {
  id = safeId(id); var D = def(id), G = geoOf(id), M = mats(), i, s, root = new THREE.Group(); root.name = 'crab-' + id;
  var glow = new THREE.MeshBasicMaterial({ vertexColors: true }), paint = D.metal ? M.metal : M.paint, inner = group(root), rig = group(inner);
  var S = { id: id, rig: rig, glow: glow, legs: [], eyes: [], claws: [], extra: [], seed: (make.n = (make.n || 0) + 1) * 1.73 };
  mesh(G.body, paint, rig); if (G.glow) mesh(G.glow, glow, rig, false);
  var eyeMat = D.eyeGlow ? glow : M.paint;
  for (s = -1; s <= 1; s += 2) {
    var e = group(rig, s * 3.5 * U, 7.5 * U, -4 * U - 0.018), set = [G.eye, G.mad, G.hurt].map(function (g, k) { var m = mesh(g, eyeMat, e, false); if (k && s > 0) m.scale.x = -1; m.visible = !k; return m; });
    set.forEach(function (m) { m.scale.z = 0.5; if (m.scale.x < 0) m.material = eyeMat === glow ? flip(glow) : flip(M.paint); }); S.eyes.push({ g: e, set: set });
    var sh = group(rig, s * 7 * U, 6.5 * U, -0.5 * U); if (s < 0) sh.scale.x = -1; mesh(G.arm, s < 0 ? flip(paint) : paint, sh); // the left claw is the right one mirrored
    var cl = group(sh, 2.6 * U, 0.6 * U, 0), jaw; mesh(G.palm, s < 0 ? flip(paint) : paint, cl); jaw = group(cl, 0, 3 * U, 0); mesh(G.jaw, s < 0 ? flip(paint) : paint, jaw); S.claws.push({ sh: sh, cl: cl, jaw: jaw, side: s });
  }
  for (i = 0; i < 8; i++) { var col = i % 4, back = i > 3, h = group(inner, [-6, -3, 3, 6][col] * U, 3 * U, (back ? 2.4 : -2.4) * U); mesh(G.leg, paint, h); S.legs.push({ g: h, y: 3 * U, phase: ((col + (back ? 1 : 0)) % 2) * Math.PI }); }
  D.extra.forEach(function (x, k) {
    var g = group(rig, x.at[0] * U, x.at[1] * U, x.at[2] * U), m = mesh(G.extra[k], x.mat === 'glow' ? glow : M[x.mat], g, x.mat !== 'glow' && x.mat !== 'glass'); if (x.mat === 'glass') m.renderOrder = 2;
    S.extra.push({ kind: x.kind, g: g, y: g.position.y });
  });
  var muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.37, -0.82); inner.add(muzzle);
  root.scale.setScalar(scale === undefined ? 1 : scale);
  root.userData = { id: id, muzzle: muzzle, parts: S, anim: function (t, o) { animCrab(S, t, o); } };
  animCrab(S, 0, null); return root;
}
function flip(m) { return m; } // three.js already turns mirrored meshes the right way round

function animCrab(S, t, o) {
  t = num(t, 0); o = o || {}; var walk = clamp01(num(o.walk, 0)), fire = clamp01(num(o.fire, 0)), hurt = !!o.hurt, tt = t + S.seed, i, breathe = Math.sin(tt * 2.1), step = t * 15;
  S.rig.position.y = breathe * 0.01 + Math.abs(Math.sin(step)) * 0.055 * walk; S.rig.position.z = -fire * 0.05;
  S.rig.rotation.z = Math.sin(step) * 0.07 * walk; S.rig.rotation.x = -fire * 0.1; S.rig.scale.set(1 - breathe * 0.008, 1 + breathe * 0.018, 1);
  for (i = 0; i < S.legs.length; i++) { var L = S.legs[i], p = step + L.phase; L.g.rotation.x = Math.sin(p) * 0.6 * walk; L.g.position.y = L.y + Math.max(0, Math.cos(p)) * 0.07 * walk; }
  var shut = tt % 4.3 < 0.13, face = hurt ? 2 : fire > 0.15 ? 1 : 0, look = Math.sin(tt * 0.67) * 0.5 + Math.sin(tt * 1.9) * 0.2;
  for (i = 0; i < 2; i++) { var E = S.eyes[i]; for (var k = 0; k < 3; k++) E.set[k].visible = k === face; E.g.scale.y = shut && !face ? 0.2 : 1; E.g.position.x = (i ? 3.5 : -3.5) * U + look * 0.03 * (1 - fire); }
  for (i = 0; i < 2; i++) { // claws up, snapping; they punch forward to attack
    var C = S.claws[i], idle = 0.12 + Math.max(0, Math.sin(tt * 0.9 + i * 2.6) - 0.8) * 1.6; C.jaw.rotation.z = idle * (1 - fire) + fire * (0.15 + 0.35 * (0.5 + 0.5 * Math.sin(t * 28)));
    C.sh.rotation.x = -fire * 1.25 + Math.sin(step + i * Math.PI) * 0.35 * walk * (1 - fire) + Math.sin(tt * 1.7 + i) * 0.06; C.sh.rotation.z = (Math.sin(tt * 1.3 + i * 1.7) * 0.07 + walk * 0.12) * (1 - fire); C.sh.position.z = -0.5 * U - fire * 0.09;
  }
  S.glow.color.setScalar(0.92 + Math.sin(tt * 3.3) * 0.08 + fire * 0.5);
  for (i = 0; i < S.extra.length; i++) {
    var x = S.extra[i], g = x.g;
    if (x.kind === 'flame') { var f = Math.floor(tt * 11 + i * 3); g.scale.set(1 + fire * 0.35, 0.85 + (f * 7 % 5) * 0.1 + fire * 0.8, 1 + fire * 0.35); g.rotation.y = (f % 4) * Math.PI / 2; }
    else if (x.kind === 'bubble') { g.position.y = x.y + Math.sin(tt * 1.8 + i * 2) * 0.05; g.rotation.y = tt * 0.7; g.scale.setScalar(1 + Math.sin(tt * 2.7 + i) * 0.05 + fire * 0.25); }
    else if (x.kind === 'arc') { var a = Math.floor(tt * 24); g.visible = fire > 0.05 || a % 5 < 2; g.scale.y = a % 2 ? 1 : -1; g.position.y = x.y + (a % 3) * 0.03; }
    else if (x.kind === 'spin') g.rotation.y = tt * (3 + walk * 6 + fire * 22);
    else if (x.kind === 'sway') { g.rotation.set(Math.sin(tt * 1.4) * 0.12 - fire * 0.4, tt * 0.3, Math.cos(tt * 1.1) * 0.12); g.scale.setScalar(1 + fire * 0.3); }
    else if (x.kind === 'orbit') { g.rotation.set(0.35, tt * (1 + fire * 7), 0.12); }
    else if (x.kind === 'hand') g.rotation.z = -tt * (1.2 + fire * 9); else if (x.kind === 'hand2') g.rotation.z = -tt * (0.1 + fire);
  }
}

/* ---------------- trainer ---------------- */
var tgeo = {};
function trainerGeo(hex) {
  if (tgeo[hex]) return tgeo[hex];
  var T = 0.055, skin = '#efb98f', hair = '#5a3a2c', pants = '#45505c', boot = '#6b4a3a', dark = shade(hex, -0.12), lite = shade(hex, 0.1), cream = '#faf3e3', G = {}, v;
  v = new Vox().box(-4, 0, -2, 8, 11, 4, hex).box(-4, 0, -2, 8, 1, 4, boot).set(-1, 0, -3, '#e9c063').set(0, 0, -3, '#e9c063').box(-1, 1, -2, 2, 10, 1, cream).box(-4, 9, -2, 8, 2, 4, '#faf3e3').box(1, 6, -3, 2, 4, 1, cream); // jacket and scarf
  v.box(-3, 2, 2, 6, 7, 3, dark).box(-2, 2, 5, 4, 3, 1, lite).box(-4, 9, 2, 8, 2, 3, '#e6cda0').set(-1, 4, 6, '#e9c063').both(3, 1, 2, 1, 8, 1, boot); G.torso = v.geo(T); // backpack with a rolled mat
  v = new Vox().box(-4, 0, -4, 8, 7, 8, skin).box(-4, 1, 0, 8, 6, 4, hair).both(3, 4, -2, 1, 2, 3, hair).both(1, 2, -5, 1, 2, 1, INK).cut(1, 2, -5, 1, 2, 1).cut(-2, 2, -5, 1, 2, 1).both(1, 2, -4, 1, 2, 1, INK).both(2, 1, -4, 1, 1, 1, '#e59a7c').box(-1, 1, -4, 2, 1, 1, '#b5654f');
  v.box(-4, 5, -4, 8, 3, 8, hex).box(-3, 8, -3, 6, 1, 6, hex).box(-4, 5, -7, 8, 1, 3, dark).box(-1, 6, -5, 2, 2, 1, cream).box(-1, 9, -1, 2, 1, 2, cream); G.head = v.geo(T); // cap
  G.upper = new Vox().box(-1, -5, -1, 3, 6, 3, hex).box(-1, -5, -1, 3, 1, 3, dark).geo(T, { x: 0.5, z: 0.5 });
  G.fore = new Vox().box(-1, -5, -1, 3, 5, 3, skin).box(-1, -7, -1, 3, 3, 3, '#4d5a63').geo(T, { x: 0.5, z: 0.5 });
  G.thigh = new Vox().box(-2, -8, -2, 4, 9, 4, pants).geo(T * 0.97); G.shin = new Vox().box(-2, -5, -2, 4, 5, 4, pants).box(-2, -8, -2, 4, 3, 4, boot).box(-2, -8, -4, 4, 2, 2, boot).box(-2, -9, -4, 4, 1, 6, '#c8a27a').geo(T * 0.98);
  return (tgeo[hex] = G);
}
var HIP_Y = 0.9;
function trainer(colorHex) {
  var hex = colorHex === undefined || colorHex === null ? '#ff5a3c' : '#' + new THREE.Color(colorHex).getHexString();
  var G = trainerGeo(hex), mat = mats().paint, s, i;
  var root = new THREE.Group(); root.name = 'trainer';
  var fall = group(root);
  var hips = group(fall, 0, HIP_Y, 0);
  var torso = group(hips); mesh(G.torso, mat, torso);
  var head = group(torso, 0, 0.62, 0); mesh(G.head, mat, head);
  var arms = [], legs = [];
  for (s = -1; s <= 1; s += 2) {
    var sh = group(torso, s * 0.27, 0.48, 0); mesh(G.upper, mat, sh);
    var el = group(sh, 0, -0.28, 0); mesh(G.fore, mat, el);
    arms.push({ sh: sh, el: el, side: s });
    var hip = group(hips, s * 0.11, 0, 0); mesh(G.thigh, mat, hip);
    var kn = group(hip, 0, -0.42, 0); mesh(G.shin, mat, kn);
    legs.push({ hip: hip, knee: kn, side: s });
  }
  // the crab sits level on the right hand, so it lives beside the arm, not inside it
  var hold = group(torso, 0.28, 0.23, -0.46);
  var muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.16, -0.36);
  hold.add(muzzle);

  var st = { last: null, phase: 0, run: 0, air: 0, dead: 0, t: 0 };
  function anim(t, o) {
    t = num(t, 0);
    var dt = st.last === null ? 0 : Math.min(0.1, Math.max(0, t - st.last));
    var first = st.last === null;
    st.last = t;
    o = o || {};
    var speed = Math.max(0, num(o.speed, 0)), ground = o.onGround !== false;
    var pitch = Math.max(-1.5, Math.min(1.5, num(o.pitch, 0))), fire = clamp01(num(o.fire, 0));
    var hurt = clamp01(num(+o.hurt, 0)), dead = !!o.dead;
    var k = first ? 1 : 1 - Math.exp(-dt * 12);
    st.run += (Math.min(1, speed / 4) - st.run) * k;
    st.air += ((ground ? 0 : 1) - st.air) * k;
    st.phase = (st.phase + dt * (4 + Math.min(speed, 9) * 1.45)) % (Math.PI * 2);
    st.dead = dead ? Math.min(1, st.dead + dt * 1.8) : 0;

    var run = st.run * (1 - st.air), air = st.air, dd = st.dead * st.dead, live = 1 - dd;
    var ph = st.phase, breathe = Math.sin(t * 2);
    for (i = 0; i < 2; i++) {
      var L = legs[i], a = ph + (i ? Math.PI : 0), sw = Math.sin(a);
      L.hip.rotation.x = (sw * 0.85 * run + air * (i ? 0.95 : 0.25)) * live + dd * (i ? 0.25 : -0.1);
      L.knee.rotation.x = -(Math.max(0, Math.cos(a)) * 1.35 * run + 0.08 * run + air * (i ? 1.5 : 0.8)) * live - dd * (i ? 0.5 : 0.1);
      L.hip.rotation.z = L.side * (0.03 + dd * 0.16);
    }
    hips.position.y = HIP_Y + (Math.abs(Math.cos(ph)) * 0.07 - 0.04) * run + breathe * 0.006;
    torso.rotation.x = (pitch * 0.3 - run * 0.16 + hurt * 0.2) * live;
    torso.rotation.y = Math.sin(ph) * 0.12 * run;
    head.rotation.x = (pitch * 0.45 + run * 0.1 + hurt * 0.15) * live - dd * 0.2;
    head.rotation.y = -torso.rotation.y;

    // left arm swings, right arm holds the crab out
    var A = arms[0];
    A.sh.rotation.x = (-Math.sin(ph + Math.PI) * 0.8 * run + air * 0.6) * live + dd * 2.6;
    A.el.rotation.x = (0.25 + run * 0.9 + air * 0.5) * live;
    A.sh.rotation.z = -(0.13 + air * 0.6 + dd * 0.7);
    A = arms[1];
    var aim = pitch * 0.55 * live;
    A.sh.rotation.x = (0.6 + aim - fire * 0.08) * live + dd * 2.2;
    A.el.rotation.x = (0.92 + fire * 0.12) * live + dd * 0.3;
    A.sh.rotation.z = 0.08 + dd * 0.8;
    hold.position.y = 0.23 + aim * 0.3 + Math.abs(Math.cos(ph)) * 0.015 * run;
    hold.position.z = -0.46 + Math.abs(aim) * 0.07 + fire * 0.04;
    // counter the torso twist so the crab keeps pointing where the trainer aims
    hold.rotation.y = -torso.rotation.y;
    hold.rotation.x = pitch * 0.7 * live + fire * 0.08 + dd * 1.6;
    hold.position.x = 0.28 + dd * 0.25;

    fall.rotation.x = dd * 1.52;
    fall.position.y = dd * 0.36;
    fall.position.z = 0;
  }
  root.userData = { anim: anim, muzzle: muzzle };
  anim(0, null);
  st.last = null;
  return root;
}

/* ---------------- icons: the same voxels, seen from the front ---------------- */
var iconCache = {};
function icon(id, size) {
  id = safeId(id); size = Math.max(16, Math.round(num(size, 64))); var k0 = id + '|' + size; if (iconCache[k0]) return iconCache[k0];
  var D = def(id), px = {};
  function lay(v, x, y, z, flip) { v.m.forEach(function (q) { var X = Math.round((flip ? -q[0] - 1 : q[0]) + x), Y = Math.round(q[1] + y), Z = q[2] + z, k = X + ',' + Y, old = px[k]; if (!old || Z < old[2]) px[k] = [X, Y, Z, q[3]]; }); }
  lay(D.body, 0, 0, 0); lay(D.glow, 0, 0, 0); [-6, -3, 3, 6].forEach(function (x) { lay(D.leg, x, 3, -2); });
  D.extra.forEach(function (e) { if (e.kind !== 'glass' && !/hand|arc/.test(e.kind)) lay(e.v, e.at[0], e.at[1], e.at[2]); });
  [1, 0].forEach(function (f) { var s = f ? -1 : 1; lay(D.arm, 7 * s, 6, 0, f); lay(D.palm, 9 * s, 7, 0, f); lay(D.jaw, 9 * s, 10, 0, f); lay(D.eye, f ? -3 : 4, 8, -9); });
  var L = Object.keys(px).map(function (k) { return px[k]; }), x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; L.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
  var cv = document.createElement('canvas'); cv.width = cv.height = size; var g = cv.getContext('2d'), n = Math.max(x1 - x0, y1 - y0) + 3, u = Math.max(1, Math.floor(size / n)), ox = Math.round((size - (x1 - x0 + 1) * u) / 2), oy = Math.round((size - (y1 - y0 + 1) * u) / 2);
  L.forEach(function (p) { g.fillStyle = p[3]; g.fillRect(ox + (p[0] - x0) * u, oy + (y1 - p[1]) * u, u, u); });
  return (iconCache[k0] = cv.toDataURL());
}
CC.crabs = { make: make, trainer: trainer, icon: icon, ids: IDS };
})();
