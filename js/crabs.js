window.CC = window.CC || {};
(function () {
'use strict';
var CC = window.CC;

var IDS = ['ember', 'tide', 'fault', 'volt', 'alka', 'magna', 'rime', 'gale', 'orbit', 'tempo'];
var FALLBACK = {
  ember: ['#ff5a2c', '#ffc23d'], tide: ['#1c8fe0', '#a8f0ff'], fault: ['#a4714a', '#e0b04a'],
  volt: ['#ffd21f', '#4a3cff'], alka: ['#39c25a', '#e8ff6a'], magna: ['#8d9bb0', '#e0314a'],
  opus: ['#d97757', '#faf0e2'], fable: ['#5a1512', '#ff6a1f'],
  rime: ['#7fcdf0', '#f4fdff'], gale: ['#e6edf0', '#1fb39c'], orbit: ['#6d4cc2', '#f3a6ff'], tempo: ['#ff6fa8', '#ffe9a8']
};
function colorsOf(id) {
  var d = CC.crabById && CC.crabById[id], f = FALLBACK[id] || FALLBACK.ember;
  return [(d && d.color) || f[0], (d && d.color2) || f[1]];
}
function safeId(id) { return FALLBACK[id] ? id : 'ember'; }

/* ---------------- shared materials and caches ---------------- */
var MATS = null, geoCache = {}, matCache = {};
function mats() {
  if (MATS) return MATS;
  MATS = {
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.06 }),
    flat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05, flatShading: true }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.38 })
  };
  // colours are authored in sRGB; the renderer works in linear light
  for (var k in MATS) MATS[k].onBeforeCompile = linearVertexColors;
  return MATS;
}
function linearVertexColors(sh) {
  sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#ifdef USE_COLOR\n diffuseColor.rgb *= pow( vColor, vec3( 2.2 ) );\n#endif');
}
function linear(m) { m.color.convertSRGBToLinear(); m.emissive.convertSRGBToLinear(); return m; }
function glowMat(hex, base) {
  var m = new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: base, roughness: 0.35 });
  return linear(m);
}
function glassMat(hex, opacity) {
  var k = hex + '|' + opacity;
  if (!matCache[k]) matCache[k] = linear(new THREE.MeshStandardMaterial({
    color: hex, emissive: hex, emissiveIntensity: 0.18, transparent: true, opacity: opacity,
    roughness: 0.05, metalness: 0.1, depthWrite: false
  }));
  return matCache[k];
}

/* ---------------- geometry merging ---------------- */
var _m = null, _q, _p, _s, _e, _a, _b, _d, _up, _c;
function tmp() {
  if (_m) return;
  _m = new THREE.Matrix4(); _q = new THREE.Quaternion(); _p = new THREE.Vector3(); _s = new THREE.Vector3();
  _e = new THREE.Euler(); _a = new THREE.Vector3(); _b = new THREE.Vector3(); _d = new THREE.Vector3();
  _up = new THREE.Vector3(0, 1, 0); _c = new THREE.Color();
}
function Builder() { tmp(); this.p = []; this.n = []; this.c = []; }
// colour: hex string/number, or fn(x, y, z, THREE.Color)
Builder.prototype.push = function (geo, color, matrix) {
  var g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  var P = g.attributes.position.array, N = g.attributes.normal.array, i;
  var fn = typeof color === 'function';
  if (!fn) _c.set(color);
  for (i = 0; i < P.length; i += 3) {
    if (fn) color(P[i], P[i + 1], P[i + 2], _c);
    this.p.push(P[i], P[i + 1], P[i + 2]);
    this.n.push(N[i], N[i + 1], N[i + 2]);
    this.c.push(_c.r, _c.g, _c.b);
  }
  g.dispose();
  return this;
};
Builder.prototype.add = function (geo, color, pos, rot, scale) {
  _p.set(0, 0, 0); if (pos) _p.set(pos[0], pos[1], pos[2]);
  _e.set(0, 0, 0); if (rot) _e.set(rot[0], rot[1], rot[2]);
  _q.setFromEuler(_e);
  _s.set(1, 1, 1);
  if (typeof scale === 'number') _s.set(scale, scale, scale);
  else if (scale) _s.set(scale[0], scale[1], scale[2]);
  _m.compose(_p, _q, _s);
  return this.push(geo, color, _m);
};
// tapered rod from a to b (radius r0 at a, r1 at b)
Builder.prototype.rod = function (a, b, r0, r1, color, seg) {
  _a.set(a[0], a[1], a[2]); _b.set(b[0], b[1], b[2]); _d.subVectors(_b, _a);
  var len = _d.length() || 1e-4;
  var g = new THREE.CylinderGeometry(r1, r0, len, seg || 8, 1);
  _q.setFromUnitVectors(_up, _d.multiplyScalar(1 / len));
  _p.addVectors(_a, _b).multiplyScalar(0.5); _s.set(1, 1, 1);
  _m.compose(_p, _q, _s);
  this.push(g, color, _m); g.dispose();
  return this;
};
Builder.prototype.ball = function (pos, r, color, scale, rot, seg) {
  var g = new THREE.SphereGeometry(r, seg || 12, Math.max(6, ((seg || 12) * 0.7) | 0));
  this.add(g, color, pos, rot, scale); g.dispose();
  return this;
};
Builder.prototype.box = function (pos, size, color, rot) {
  var g = new THREE.BoxGeometry(size[0], size[1], size[2]);
  this.add(g, color, pos, rot); g.dispose();
  return this;
};
Builder.prototype.cone = function (pos, r, h, color, rot, seg) {
  var g = new THREE.ConeGeometry(r, h, seg || 8);
  this.add(g, color, pos, rot); g.dispose();
  return this;
};
Builder.prototype.tube = function (pts, r, color, segs, radial) {
  var v = [], i;
  for (i = 0; i < pts.length; i++) v.push(new THREE.Vector3(pts[i][0], pts[i][1], pts[i][2]));
  var g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v), segs || pts.length * 4, r, radial || 5, false);
  this.push(g, color); g.dispose();
  return this;
};
Builder.prototype.geo = function () {
  if (!this.p.length) return null;
  var g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
};

function mesh(geo, mat, parent, shadow) {
  var m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow !== false;
  parent.add(m);
  return m;
}
function group(parent, x, y, z) {
  var g = new THREE.Group();
  g.position.set(x || 0, y || 0, z || 0);
  if (parent) parent.add(g);
  return g;
}

function shade(hex, l, s, h) {
  var c = new THREE.Color(hex);
  c.offsetHSL(h || 0, s || 0, l || 0);
  return c.getHex();
}
function smooth(a, b, x) {
  var t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/* ---------------- crab shell ---------------- */
var SH = { a: 0.5, b: 0.23, c: 0.36, y: 0.37 };
function topY(x, z, lift) {
  var k = 1 - (x * x) / (SH.a * SH.a) - (z * z) / (SH.c * SH.c);
  return SH.y + SH.b * Math.sqrt(Math.max(0.02, k)) + (lift || 0);
}
function onShell(list, lift) {
  var out = [], i, x, z, j, t;
  for (i = 0; i < list.length - 1; i++) {
    for (j = 0; j < 3; j++) {
      t = j / 3;
      x = list[i][0] + (list[i + 1][0] - list[i][0]) * t;
      z = list[i][1] + (list[i + 1][1] - list[i][1]) * t;
      out.push([x, topY(x, z, lift), z]);
    }
  }
  x = list[list.length - 1][0]; z = list[list.length - 1][1];
  out.push([x, topY(x, z, lift), z]);
  return out;
}
// quaternion-free helper: euler that tilts +y onto the shell normal at (x,z)
function shellTilt(x, z) {
  var nx = x / (SH.a * SH.a), nz = z / (SH.c * SH.c), y = topY(x, z) - SH.y, ny = y / (SH.b * SH.b);
  var l = Math.hypot(nx, ny, nz);
  return [Math.asin(nz / l), 0, -Math.atan2(nx, ny)];
}

function shellGeometry() {
  var g = new THREE.SphereGeometry(1, 36, 22);
  var P = g.attributes.position, i, x, y, z, r;
  for (i = 0; i < P.count; i++) {
    x = P.getX(i); y = P.getY(i); z = P.getZ(i);
    // scalloped front-side rim
    r = 1 + 0.045 * Math.max(0, Math.cos(Math.atan2(x, -z) * 14)) * (1 - smooth(0.0, 0.45, Math.abs(y))) * (z < 0.3 ? 1 : 0.3);
    P.setXYZ(i, x * SH.a * r, SH.y + (y > 0 ? y * SH.b : y * SH.b * 0.62), z * SH.c * r);
  }
  g.computeVertexNormals();
  return g;
}

function paintShell(b, id, c1, c2) {
  var main = new THREE.Color(c1), dark = new THREE.Color(shade(c1, -0.17, 0.02)),
    light = new THREE.Color(shade(c1, 0.1)), accent = new THREE.Color(c2),
    belly = new THREE.Color('#fff0d2'), rim = new THREE.Color(shade(c1, -0.27));
  var spots = [[-0.22, 0.1, 0.07], [0.24, 0.02, 0.055], [0.04, 0.2, 0.06], [-0.07, -0.08, 0.04], [0.3, 0.17, 0.035], [-0.33, -0.05, 0.035]];
  var g = shellGeometry();
  b.push(g, function (x, y, z, out) {
    var h = (y - SH.y) / SH.b, i, d;
    if (h < -0.22) { out.copy(belly).lerp(main, smooth(-0.45, -0.22, h) * 0.8); return; }
    if (h < 0.1) { out.copy(rim).lerp(dark, smooth(-0.1, 0.1, h)); return; }
    out.copy(dark).lerp(main, smooth(0.1, 0.55, h)).lerp(light, smooth(0.7, 1, h));
    if (id === 'magna') { // red and white poles
      if (x > 0.14) out.lerp(accent, 0.92);
      else if (x < -0.14) out.lerp(belly, 0.75);
    } else if (id !== 'fault' && id !== 'volt') {
      for (i = 0; i < spots.length; i++) {
        d = Math.hypot(x - spots[i][0], z - spots[i][1]);
        if (d < spots[i][2]) out.lerp(accent, 1 - smooth(spots[i][2] * 0.65, spots[i][2], d));
      }
    }
  });
  g.dispose();
}

/* ---------------- element features ---------------- */
function featureGeometry(id, c1, c2, B, G, Gl) {
  // B: painted static parts, G: glowing parts, Gl: glass parts
  var i, j, s, a, x, z;
  var cream = '#fff3da', ink = '#15323b';
  if (id === 'opus') { // the spark, glowing on its shell
    var cy = topY(0, 0.05, 0.03);
    for (i = 0; i < 11; i++) { a = i * Math.PI * 2 / 11; s = 0.2 + (i % 3) * 0.035; G.rod([Math.sin(a) * 0.03, cy + 0.03, 0.05 + Math.cos(a) * 0.03], [Math.sin(a) * s, topY(Math.sin(a) * s, 0.05 + Math.cos(a) * s, 0.02) + 0.02, 0.05 + Math.cos(a) * s], 0.024, 0.016, c2, 6); }
    G.ball([0, cy + 0.03, 0.05], 0.05, c2, [1, 0.5, 1]);
    for (s = -1; s <= 1; s += 2) for (i = 0; i < 3; i++) { x = s * (0.33 + i * 0.03); z = -0.1 + i * 0.13; B.ball([x, topY(x, z, 0), z], 0.05 - i * 0.006, '#b85c3e', [1, 0.8, 1], null, 9); }
  } else if (id === 'fable') { // horns, spines and lava showing through the cracks
    [[[0, -0.2], [-0.05, -0.1], [0.03, -0.01], [-0.04, 0.09], [0.02, 0.18]], [[-0.04, -0.09], [-0.14, -0.04], [-0.19, 0.04], [-0.31, 0.03], [-0.4, 0.09]], [[0.03, -0.01], [0.13, -0.07], [0.22, -0.04], [0.31, -0.12], [0.39, -0.08]], [[0.03, 0.02], [0.12, 0.08], [0.22, 0.08], [0.3, 0.15]], [[-0.19, 0.04], [-0.23, -0.1], [-0.31, -0.15]]].forEach(function (q) { G.tube(onShell(q, 0.004), 0.016, c2, undefined, 4); });
    for (s = -1; s <= 1; s += 2) {
      var hy = topY(s * 0.27, -0.08, -0.03), h1 = [s * 0.4, hy + 0.17, -0.12], h2 = [s * 0.42, hy + 0.36, -0.2], h3 = [s * 0.33, hy + 0.5, -0.27];
      B.rod([s * 0.27, hy, -0.08], h1, 0.075, 0.058, '#1d1012', 8); B.rod(h1, h2, 0.058, 0.036, '#1d1012', 8); G.rod(h2, h3, 0.036, 0.004, c2, 8); B.ball(h1, 0.058, '#1d1012', null, null, 8); B.ball(h2, 0.037, '#1d1012', null, null, 8);
    }
    for (i = 0; i < 5; i++) { x = (i - 2) * 0.12; z = 0.2 - Math.abs(i - 2) * 0.03; B.rod([x, topY(x, z, -0.02), z], [x * 1.25, topY(x, z, 0) + 0.2 - Math.abs(i - 2) * 0.035, z + 0.09], 0.045, 0.003, '#1d1012', 6); }
  } else if (id === 'ember') {
    var cracks = [
      [[0, -0.2], [-0.05, -0.1], [0.03, -0.01], [-0.04, 0.09], [0.02, 0.18]],
      [[-0.04, -0.09], [-0.14, -0.04], [-0.19, 0.04], [-0.31, 0.03], [-0.4, 0.09]],
      [[0.03, -0.01], [0.13, -0.07], [0.22, -0.04], [0.31, -0.12], [0.39, -0.08]],
      [[-0.04, 0.09], [-0.12, 0.16], [-0.13, 0.25]],
      [[0.03, 0.02], [0.12, 0.08], [0.22, 0.08], [0.3, 0.15]],
      [[-0.19, 0.04], [-0.23, -0.1], [-0.31, -0.15]]
    ];
    for (i = 0; i < cracks.length; i++) G.tube(onShell(cracks[i], 0.004), 0.013, c2, undefined, 4);
    var vents = [[-0.2, 0.19, 0.1], [0.2, 0.19, 0.1], [0, 0.27, 0.075]];
    for (i = 0; i < vents.length; i++) {
      x = vents[i][0]; z = vents[i][1]; s = vents[i][2];
      var y0 = topY(x, z, -0.04);
      B.rod([x, y0, z], [x * 1.12, y0 + s * 1.5, z + 0.035], s * 0.85, s * 0.5, shade(c1, -0.3, -0.15), 9);
      B.add(new THREE.TorusGeometry(s * 0.52, s * 0.14, 6, 14), ink, [x * 1.12, y0 + s * 1.5, z + 0.035], [Math.PI / 2 + 0.2, 0, 0]);
      G.ball([x * 1.12, y0 + s * 1.48, z + 0.035], s * 0.45, c2, [1, 0.4, 1]);
    }
  } else if (id === 'tide') {
    // curling wave crest over the back half
    var NU = 20, NV = 12, pos = [], idx = [];
    for (i = 0; i <= NU; i++) {
      var u = i / NU * 2 - 1, hw = Math.cos(u * 1.25);
      var bx = u * 0.34, bz = 0.02 + u * u * 0.14, by = topY(bx, bz, -0.03);
      for (j = 0; j <= NV; j++) {
        var v = j / NV;
        a = v * 3.9;
        var rad = 0.135 * hw * (1 - v * 0.45);
        // rises from the shell, rolls backwards and curls under
        pos.push(bx, by + Math.sin(a * 0.82) * rad * 1.55, bz + (1 - Math.cos(a * 0.82)) * rad * 0.95);
      }
    }
    for (i = 0; i < NU; i++) for (j = 0; j < NV; j++) {
      var k = i * (NV + 1) + j, l = k + NV + 1;
      idx.push(k, k + 1, l, l, k + 1, l + 1, k, l, k + 1, l, l + 1, k + 1);
    }
    // two sides with their own vertices so normals do not cancel
    var crest = new THREE.Color(c1).lerp(new THREE.Color(c2), 0.35), foam = new THREE.Color('#e9fff8');
    var sideIdx = [idx.filter(function (_, n) { return n % 12 < 6; }), idx.filter(function (_, n) { return n % 12 >= 6; })];
    for (s = 0; s < 2; s++) {
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(sideIdx[s]); g.computeVertexNormals();
      var ni = g.toNonIndexed(), cols = [], n = ni.attributes.position.count;
      var src = sideIdx[s], tc = new THREE.Color();
      for (i = 0; i < n; i++) {
        var vv = (src[i] % (NV + 1)) / NV;
        tc.set(shade(c1, -0.04)).lerp(crest, smooth(0, 0.6, vv)).lerp(foam, smooth(0.66, 0.9, vv));
        cols.push(tc.r, tc.g, tc.b);
      }
      var P = ni.attributes.position.array, N = ni.attributes.normal.array;
      for (i = 0; i < n * 3; i++) { B.p.push(P[i]); B.n.push(N[i]); B.c.push(cols[i]); }
      g.dispose(); ni.dispose();
    }
    for (i = 1; i < NU; i += 2) {
      k = (i * (NV + 1) + NV) * 3;
      B.ball([pos[k], pos[k + 1], pos[k + 2]], 0.028 + (i % 3) * 0.008, '#f4fffc', null, null, 8);
    }
    G.tube(onShell([[-0.36, -0.08], [-0.24, -0.15], [-0.12, -0.09], [0, -0.16], [0.12, -0.09], [0.24, -0.15], [0.36, -0.08]], 0.004), 0.013, c2, 40, 5);
  } else if (id === 'fault') {
    var rock = new THREE.DodecahedronGeometry(1, 0);
    var plates = [
      [0, 0.02, 0.15], [-0.22, 0.07, 0.13], [0.23, 0.05, 0.135], [-0.12, -0.14, 0.1], [0.13, -0.15, 0.095],
      [-0.12, 0.21, 0.11], [0.14, 0.22, 0.105], [-0.36, -0.03, 0.09], [0.37, -0.04, 0.085], [-0.3, 0.18, 0.08], [0.32, 0.17, 0.08]
    ];
    for (i = 0; i < plates.length; i++) {
      x = plates[i][0]; z = plates[i][1]; s = plates[i][2];
      var t = shellTilt(x, z);
      B.add(rock, shade(c1, ((i * 7) % 5 - 2) * 0.055, -0.08), [x, topY(x, z, -0.005), z], [t[0], i * 1.7, t[2]], [s, s * 0.45, s * 0.92]);
    }
    rock.dispose();
    var crystals = [[0.02, 0.1, 0.055, 0.3, 0.25, -0.05], [-0.09, 0.14, 0.042, 0.2, 0.5, 0.45], [0.11, 0.15, 0.038, 0.19, 0.55, -0.5],
      [-0.02, 0.21, 0.035, 0.16, 0.95, 0.1], [-0.27, 0.05, 0.03, 0.13, 0.1, 0.7], [0.28, 0.02, 0.028, 0.12, 0, -0.75]];
    for (i = 0; i < crystals.length; i++) {
      var cr = crystals[i];
      x = cr[0]; z = cr[1];
      var y = topY(x, z, 0.01), r = cr[2], h = cr[3], rx = cr[4], rz = cr[5];
      var dx = -Math.sin(rz), dy = Math.cos(rz) * Math.cos(rx), dz = Math.cos(rz) * Math.sin(rx);
      var tipx = x + dx * h, tipy = y + dy * h, tipz = z + dz * h;
      G.rod([x, y, z], [tipx, tipy, tipz], r * 0.75, r, c2, 6);
      G.rod([tipx, tipy, tipz], [tipx + dx * r * 1.6, tipy + dy * r * 1.6, tipz + dz * r * 1.6], r, 0.002, c2, 6);
    }
  } else if (id === 'volt') {
    var copper = '#d9783a';
    for (s = -1; s <= 1; s += 2) {
      x = s * 0.22; z = 0.14;
      var base = topY(x, z, -0.02), tx = s * 0.3, ty = base + 0.3, tz = 0.21;
      B.rod([x, base, z], [x, base + 0.05, z], 0.085, 0.065, ink, 12);
      B.rod([x, base, z], [tx, ty, tz], 0.022, 0.018, '#c9d0da');
      for (i = 0; i < 5; i++) {
        var f = 0.18 + i * 0.15;
        B.add(new THREE.TorusGeometry(0.066 - i * 0.006, 0.017, 6, 16), i % 2 ? shade(copper, 0.08) : copper,
          [x + (tx - x) * f, base + (ty - base) * f, z + (tz - z) * f], [Math.PI / 2 + 0.2, -s * 0.22, 0]);
      }
      G.ball([tx, ty + 0.035, tz], 0.055, '#bfe9ff', null, null, 12);
    }
    var bolt = [[-0.02, -0.19], [0.07, -0.08], [-0.03, -0.01], [0.06, 0.07], [-0.02, 0.2]];
    G.tube(onShell(bolt, 0.006), 0.019, c2, undefined, 4);
    for (s = -1; s <= 1; s += 2) { // bold side stripes
      B.tube(onShell([[s * 0.47, -0.02], [s * 0.3, -0.1], [s * 0.34, 0.01], [s * 0.13, -0.07]], 0.0), 0.022, c2, undefined, 5);
      B.tube(onShell([[s * 0.42, 0.15], [s * 0.34, 0.07], [s * 0.33, 0.19], [s * 0.2, 0.27]], 0.0), 0.018, c2, undefined, 5);
    }
  } else if (id === 'alka') {
    var leather = '#6b3f2a';
    var strapA = [[-0.47, 0.02], [-0.3, 0.07], [-0.1, 0.1], [0.1, 0.1], [0.3, 0.07], [0.47, 0.02]];
    var strapB = [[-0.42, -0.13], [-0.25, -0.02], [0, 0.03], [0.25, -0.02], [0.42, -0.13]];
    B.tube(onShell(strapA, 0.006), 0.022, leather, 40, 5);
    B.tube(onShell(strapB, 0.004), 0.017, shade(leather, 0.08), 32, 5);
    B.box([0, topY(0, 0.03, 0.022), 0.03], [0.09, 0.025, 0.065], '#e9c063');
    var flasks = [[-0.21, 0.14, 1.0, 0.3, c2], [0.02, 0.19, 1.22, 0.0, '#ff7ad1'], [0.23, 0.13, 0.95, -0.32, '#5ee8ff']];
    for (i = 0; i < flasks.length; i++) {
      x = flasks[i][0]; z = flasks[i][1]; s = flasks[i][2];
      var roll = flasks[i][3], y1 = topY(x, z, 0.0);
      var ux = -Math.sin(roll), uy = Math.cos(roll);
      var P0 = [x, y1, z], P1 = [x + ux * 0.14 * s, y1 + uy * 0.14 * s, z], P2 = [x + ux * 0.24 * s, y1 + uy * 0.24 * s, z];
      Gl.rod(P0, P1, 0.095 * s, 0.034 * s, '#ffffff', 14);
      Gl.rod(P1, P2, 0.034 * s, 0.034 * s, '#ffffff', 10);
      B.rod(P2, [P2[0] + ux * 0.045, P2[1] + uy * 0.045, z], 0.038 * s, 0.044 * s, '#c99a5b', 10);
      B.add(new THREE.TorusGeometry(0.036 * s, 0.009 * s, 5, 12), '#e9fff8', P2, [Math.PI / 2, roll, 0]);
      B.add(new THREE.TorusGeometry(0.088 * s, 0.017 * s, 5, 16), leather, [x + ux * 0.02, y1 + uy * 0.02, z], [Math.PI / 2, roll, 0]);
      var liquid = [x + ux * 0.085 * s, y1 + uy * 0.085 * s, z];
      if (i === 0) G.rod([x + ux * 0.008, y1 + uy * 0.008, z], liquid, 0.082 * s, 0.047 * s, flasks[i][4], 14);
      else B.rod([x + ux * 0.008, y1 + uy * 0.008, z], liquid, 0.082 * s, 0.047 * s, flasks[i][4], 14);
      G.ball([x + ux * 0.11 * s, y1 + uy * 0.11 * s, z + 0.01], 0.016 * s, c2, null, null, 6);
    }
  } else if (id === 'rime') {
    var spikes = [[0, 0.13, 0.075, 0.34, 0.2, 0], [-0.13, 0.13, 0.058, 0.26, 0.25, 0.4], [0.13, 0.13, 0.058, 0.25, 0.25, -0.42], [-0.26, 0.08, 0.045, 0.18, 0.1, 0.75],
      [0.26, 0.08, 0.045, 0.18, 0.1, -0.75], [-0.06, 0.25, 0.045, 0.2, 0.8, 0.2], [0.09, 0.25, 0.04, 0.17, 0.85, -0.25]];
    for (i = 0; i < spikes.length; i++) {
      var sp = spikes[i]; x = sp[0]; z = sp[1];
      var sy = topY(x, z, -0.02), ex = -Math.sin(sp[5]), ey = Math.cos(sp[5]) * Math.cos(sp[4]), ez = Math.cos(sp[5]) * Math.sin(sp[4]), hh = sp[3];
      var m1 = [x + ex * hh * 0.7, sy + ey * hh * 0.7, z + ez * hh * 0.7];
      (i % 2 ? G : B).rod([x, sy, z], m1, sp[2] * 0.8, sp[2], i % 2 ? '#d8f6ff' : '#a9e4fb', 5);
      (i % 2 ? G : B).rod(m1, [x + ex * hh * 1.25, sy + ey * hh * 1.25, z + ez * hh * 1.25], sp[2], 0.002, i % 2 ? '#d8f6ff' : '#e9fbff', 5);
    }
    for (i = 0; i < 9; i++) { a = -1.5 + i * 0.375; x = Math.sin(a) * 0.36; z = -0.03 + Math.cos(a) * 0.1; B.ball([x, topY(x, z, 0), z], 0.05 + (i % 3) * 0.012, '#ffffff', [1.3, 0.5, 1.1], null, 8); }
  } else if (id === 'gale') {
    var sw = []; // a curl of wind rising off the back
    for (i = 0; i <= 34; i++) { a = i * 0.42; s = 0.2 - i * 0.0046; sw.push([Math.cos(a) * s, topY(0, 0.12, 0.02) + i * 0.0115, 0.12 + Math.sin(a) * s]); }
    B.tube(sw, 0.026, c2, 90, 6);
    B.tube(sw.map(function (q) { return [q[0] * 0.55, q[1] + 0.05, 0.12 + (q[2] - 0.12) * 0.55]; }), 0.016, '#ffffff', 80, 5);
    for (s = -1; s <= 1; s += 2) for (i = 0; i < 3; i++) // little wing feathers
      B.add(new THREE.SphereGeometry(1, 8, 6), i % 2 ? '#ffffff' : c2, [s * (0.4 + i * 0.05), 0.5 + i * 0.075, 0.16 + i * 0.03], [0.5, 0, s * (-0.9 + i * 0.25)], [0.045, 0.2 - i * 0.02, 0.022]);
    G.tube(onShell([[-0.34, -0.1], [-0.2, -0.17], [-0.05, -0.1], [0.1, -0.17], [0.3, -0.1]], 0.004), 0.013, c2, 32, 5);
  } else if (id === 'orbit') {
    var py = topY(0, 0.1, 0.2); // a small dark planet
    B.ball([0, py, 0.1], 0.15, function (px, qy, pz, out) { out.set(Math.sin((qy - py) * 60) > 0.2 ? '#2b1658' : '#40217d'); }, null, null, 18);
    G.add(new THREE.TorusGeometry(0.235, 0.016, 6, 36), c2, [0, py, 0.1], [1.25, 0.3, 0]);
    B.add(new THREE.CylinderGeometry(0.07, 0.12, 0.08, 10), '#2b1658', [0, topY(0, 0.1, 0.02), 0.1]);
    var stars = [[-0.3, -0.05], [0.31, 0.02], [-0.2, -0.16], [0.18, -0.15], [-0.36, 0.1], [0.36, 0.13], [0, -0.2]];
    for (i = 0; i < stars.length; i++) G.ball([stars[i][0], topY(stars[i][0], stars[i][1], 0.002), stars[i][1]], 0.014 + (i % 3) * 0.006, c2, [1, 0.6, 1], null, 6);
  } else if (id === 'tempo') { // a wind-up alarm clock
    var ty = topY(0, 0.12, 0.17), ink = '#5a2340';
    B.add(new THREE.CylinderGeometry(0.2, 0.2, 0.11, 24), c1, [0, ty, 0.12], [Math.PI / 2 - 0.42, 0, 0]);
    var face = function (dx, dy, out) { return [dx, ty + dy * 0.913 + out * 0.408, 0.12 - dy * 0.408 + out * 0.913]; };
    B.add(new THREE.CylinderGeometry(0.168, 0.168, 0.02, 24), '#fffaf0', face(0, 0, 0.056), [Math.PI / 2 - 0.42, 0, 0]);
    G.add(new THREE.TorusGeometry(0.185, 0.02, 8, 30), c2, face(0, 0, 0.055), [-0.42, 0, 0]);
    for (i = 0; i < 12; i++) { a = i * Math.PI / 6; B.ball(face(Math.sin(a) * 0.138, Math.cos(a) * 0.138, 0.068), i % 3 ? 0.008 : 0.015, ink, null, null, 6); }
    B.rod(face(0, 0, 0.074), face(0.05, 0.075, 0.074), 0.013, 0.01, ink, 6);
    B.rod(face(0, 0, 0.078), face(-0.035, 0.115, 0.078), 0.009, 0.007, '#e0314a', 6);
    B.ball(face(0, 0, 0.078), 0.018, ink, null, null, 8);
    for (s = -1; s <= 1; s += 2) { G.ball(face(s * 0.12, 0.215, 0), 0.062, c2, [1, 0.8, 1], null, 10); B.rod(face(s * 0.08, 0.16, 0), face(s * 0.12, 0.2, 0), 0.014, 0.014, ink, 6); }
    B.rod(face(0, 0, -0.05), face(0, 0, -0.14), 0.018, 0.018, '#d9b45a', 6);
    for (s = -1; s <= 1; s += 2) B.add(new THREE.TorusGeometry(0.04, 0.015, 6, 14), '#d9b45a', face(s * 0.045, 0, -0.16), [-0.42, 0, 0]);
  } else { // magna
    var steel = '#c3cbd8', dk = '#59657a';
    var plate = [[-0.25, 0.13, 0.11], [0.25, 0.13, 0.11], [0, -0.08, 0.1]];
    for (i = 0; i < plate.length; i++) {
      x = plate[i][0]; z = plate[i][1]; s = plate[i][2];
      var tl = shellTilt(x, z);
      B.add(new THREE.CylinderGeometry(s, s * 1.08, 0.045, 6), i === 2 ? steel : dk, [x, topY(x, z, -0.004), z], tl);
      B.add(new THREE.CylinderGeometry(s * 0.36, s * 0.36, 0.028, 6), '#e8ecf4', [x, topY(x, z, 0.028), z], tl);
    }
    for (i = 0; i < 11; i++) {
      a = -1.45 + i * 0.29;
      x = Math.sin(a) * 0.4; z = Math.cos(a) * 0.285;
      B.ball([x, topY(x, z, 0.006), z], 0.024, '#eef2fa', null, null, 8);
    }
    // central horseshoe crest standing on the back
    var cy = topY(0, 0.14, 0.11);
    B.add(new THREE.TorusGeometry(0.11, 0.042, 8, 18, Math.PI), c2, [0, cy, 0.14], [-0.12, 0, 0]);
    for (s = -1; s <= 1; s += 2) {
      B.rod([s * 0.11, cy, 0.14], [s * 0.11, cy - 0.11, 0.155], 0.042, 0.042, c2, 10);
      G.ball([s * 0.11, cy - 0.12, 0.155], 0.03, '#7fe3ff', null, null, 8);
    }
    G.tube(onShell([[-0.14, -0.2], [-0.14, 0], [-0.14, 0.26]], 0.004), 0.01, '#7fe3ff', 20, 4);
    G.tube(onShell([[0.14, -0.2], [0.14, 0], [0.14, 0.26]], 0.004), 0.01, '#7fe3ff', 20, 4);
  }
}

/* ---------------- crab parts (cached per id + colours) ---------------- */
var LEG_Z = [-0.02, 0.13, 0.27];
function crabGeo(id) {
  var cc = colorsOf(id), c1 = cc[0], c2 = cc[1], key = 'crab|' + id + '|' + c1 + '|' + c2;
  if (geoCache[key]) return geoCache[key];
  var G = { c1: c1, c2: c2, legs: [], claws: [], eyes: [] };
  var dark = shade(c1, -0.17), darker = shade(c1, -0.28), light = shade(c1, 0.11), belly = '#fff0d2', ink = '#15323b';
  var tipCol = id === 'magna' ? '#eef2fa' : (id === 'volt' ? c2 : shade(c2, 0.04));
  var B = new Builder(), Gw = new Builder(), Gl = new Builder(), i, s, x, z, a;

  paintShell(B, id, c1, c2);
  featureGeometry(id, c1, c2, B, Gw, Gl);
  // rim teeth
  for (s = -1; s <= 1; s += 2) for (i = 0; i < 4; i++) {
    a = 0.75 + i * 0.34;
    x = s * Math.sin(a) * SH.a * 0.99; z = -Math.cos(a) * SH.c * 0.99;
    B.cone([x, SH.y + 0.015, z], 0.035 - i * 0.003, 0.085, i % 2 ? light : c2, [-Math.cos(a) * 1.45, 0, -s * Math.sin(a) * 1.45], 6);
  }
  // face: mouth, cheeks, smile
  B.tube([[-0.09, 0.33, -0.35], [-0.045, 0.3, -0.368], [0, 0.29, -0.372], [0.045, 0.3, -0.368], [0.09, 0.33, -0.35]], 0.011, ink, 16, 5);
  for (s = -1; s <= 1; s += 2) B.ball([s * 0.16, 0.34, -0.325], 0.036, '#ff8d8d', [1.3, 0.75, 0.5], [0, -s * 0.3, 0]);
  G.body = B.geo(); G.glow = Gw.geo(); G.glass = Gl.geo();

  // eyes: stalk (with lid) and swivelling eyeball
  for (s = -1; s <= 1; s += 2) {
    var st = new Builder();
    st.rod([0, -0.03, 0], [s * 0.025, 0.19, -0.015], 0.043, 0.033, dark, 9);
    st.ball([0, 0.005, 0], 0.055, darker, [1, 0.7, 1]);
    var ball = new Builder();
    ball.ball([0, 0, 0], 0.108, '#fdfdf6', null, null, 20);
    ball.ball([0, 0.004, -0.077], 0.062, ink, [1, 1.08, 0.62], null, 16);
    ball.ball([-0.022, 0.03, -0.114], 0.019, '#ffffff', null, null, 8);
    ball.ball([0.022, -0.02, -0.114], 0.009, '#ffffff', null, null, 6);
    var lid = new THREE.SphereGeometry(0.117, 18, 6, 0, Math.PI * 2, 0, 0.85);
    ball.add(lid, c1, [0, 0, 0], [0.38, 0, s * 0.18]);
    lid.dispose();
    G.eyes.push({ stalk: st.geo(), ball: ball.geo(), side: s });
  }

  // claws
  for (s = -1; s <= 1; s += 2) {
    var arm = new Builder();
    var elbow = [s * 0.2, 0.015, -0.14];
    arm.rod([0, 0, 0], elbow, 0.062, 0.078, dark, 10);
    arm.ball([0, 0, 0], 0.072, darker);
    arm.ball(elbow, 0.086, light);
    var palm = new Builder(), jaw = new Builder(), jawPos, palmGlow = new Builder();
    if (id === 'magna') {
      var R = 0.11, L = 0.17, bend = -0.07;
      var half = function (bd, q) { // q: +1 or -1 prong
        var t = new THREE.TorusGeometry(R, 0.056, 10, 10, Math.PI / 2);
        if (q < 0) t.rotateZ(Math.PI / 2);
        t.rotateX(Math.PI / 2);
        var zoff = bd === palm ? bend - R : -R;
        bd.add(t, c2, [0, 0, zoff]);
        t.dispose();
        bd.rod([q * R, 0, zoff], [q * R, 0, zoff - L], 0.056, 0.056, c2, 12);
        bd.rod([q * R, 0, zoff - L], [q * R, 0, zoff - L - 0.085], 0.059, 0.059, '#eef2fa', 12);
      };
      half(palm, -s); half(jaw, s);
      palm.rod([0, 0, 0.0], [0, 0, bend + 0.0], 0.06, 0.07, '#59657a');
      palm.ball([0, 0.045, bend - 0.005], 0.035, '#eef2fa');
      palmGlow.ball([-s * R, 0, bend - R - L - 0.09], 0.036, '#7fe3ff', null, null, 8);
      jawPos = [0, 0, bend];
    } else {
      var palmCol = function (px, py, pz, out) {
        out.set(dark);
        if (py > -0.03) out.set(c1);
        if (py > 0.075) out.set(light);
        if (pz < -0.2) out.lerp(_c2.set(tipCol), smooth(-0.2, -0.27, pz) * 0.7);
      };
      var _c2 = new THREE.Color();
      palm.ball([s * 0.01, 0, -0.125], 0.15, palmCol, [0.92, 0.8, 1.15], null, 20);
      // fixed lower finger, curved
      palm.rod([0, -0.045, -0.23], [-s * 0.004, -0.07, -0.34], 0.078, 0.052, c1, 10);
      palm.ball([-s * 0.004, -0.07, -0.34], 0.052, c1);
      palm.rod([-s * 0.004, -0.07, -0.34], [-s * 0.02, -0.035, -0.445], 0.052, 0.006, tipCol, 10);
      for (i = 0; i < 3; i++) palm.cone([-s * 0.006, -0.015 - i * 0.004, -0.27 - i * 0.045], 0.017, 0.04, belly, null, 5);
      // moving upper finger (pivot at the knuckle)
      jaw.ball([0, 0.01, -0.02], 0.072, light, [1, 0.9, 1.1]);
      jaw.rod([0, 0.015, -0.03], [0, 0.04, -0.14], 0.07, 0.05, light, 10);
      jaw.ball([0, 0.04, -0.14], 0.05, light);
      jaw.rod([0, 0.04, -0.14], [-s * 0.016, -0.005, -0.25], 0.05, 0.006, tipCol, 10);
      for (i = 0; i < 2; i++) jaw.cone([0, -0.03, -0.07 - i * 0.055], 0.016, 0.04, belly, [Math.PI, 0, 0], 5);
      // knuckle bumps in the element colour
      for (i = 0; i < 3; i++) palm.ball([s * (0.05 - i * 0.045), 0.108 + (i === 1 ? 0.012 : 0), -0.07 - i * 0.03], 0.027, c2, null, null, 8);
      if (id === 'ember') {
        palmGlow.tube([[s * 0.06, 0.1, -0.03], [s * 0.02, 0.122, -0.09], [s * 0.06, 0.115, -0.14], [s * 0.01, 0.112, -0.2]], 0.009, c2, 12, 4);
      } else if (id === 'volt') {
        for (i = 0; i < 2; i++) palm.add(new THREE.TorusGeometry(0.082 - i * 0.006, 0.015, 6, 18), '#d9783a', [0, 0, 0.012 - i * 0.035]);
        palmGlow.ball([s * 0.075, 0.095, -0.12], 0.03, '#bfe9ff', null, null, 8);
      } else if (id === 'fault') {
        var rk = new THREE.DodecahedronGeometry(1, 0);
        palm.add(rk, shade(c1, -0.07, -0.08), [s * 0.02, 0.095, -0.1], [0.3, s, 0.2], [0.105, 0.05, 0.12]);
        rk.dispose();
        palmGlow.cone([s * 0.07, 0.14, -0.08], 0.028, 0.1, c2, [0.3, 0, -s * 0.5], 6);
      }
      jawPos = [0, 0.055, -0.215];
    }
    G.claws.push({ side: s, arm: arm.geo(), elbow: elbow, palm: palm.geo(), jaw: jaw.geo(), jawPos: jawPos, glow: palmGlow.geo() });
  }

  // legs: hip-relative upper and knee-relative lower segments
  for (s = -1; s <= 1; s += 2) for (i = 0; i < 3; i++) {
    var hip = [s * (0.39 - i * 0.035), 0.31, LEG_Z[i]];
    var knee = [s * (0.24 - i * 0.008), 0.1, (i - 0.8) * 0.06];
    var foot = [s * (0.12 - i * 0.005), -(hip[1] + knee[1]) + 0.012, (i - 0.8) * 0.05];
    var up = new Builder(), lo = new Builder();
    up.rod([-s * 0.05, -0.01, 0], knee, 0.05, 0.036, dark, 7);
    up.ball(knee, 0.044, light, null, null, 9);
    lo.rod([0, 0, 0], [foot[0] * 0.6, foot[1] * 0.45, foot[2] * 0.6], 0.036, 0.032, c1, 7);
    lo.ball([foot[0] * 0.6, foot[1] * 0.45, foot[2] * 0.6], 0.034, c2, null, null, 8);
    lo.rod([foot[0] * 0.6, foot[1] * 0.45, foot[2] * 0.6], foot, 0.032, 0.005, darker, 7);
    G.legs.push({ side: s, i: i, hip: hip, knee: knee, up: up.geo(), lo: lo.geo() });
  }

  // extras that move on their own
  var X = new Builder(), Xg = new Builder();
  if (id === 'ember' || id === 'fable') {
    var vents = id === 'fable' ? [[-0.33, topY(-0.27, -0.08, 0) + 0.5, -0.27, 1.1], [0.33, topY(0.27, -0.08, 0) + 0.5, -0.27, 1.1], [0, topY(0, 0.27, 0.05), 0.25, 1.4]] : [[-0.224, topY(-0.2, 0.19, 0.11), 0.225, 1], [0.224, topY(0.2, 0.19, 0.11), 0.225, 1], [0, topY(0, 0.27, 0.07), 0.305, 0.75]];
    G.flames = [];
    for (i = 0; i < 3; i++) {
      var fl = new Builder(), k = vents[i][3];
      fl.cone([0, 0.07 * k, 0], 0.042 * k, 0.14 * k, c2, null, 7);
      fl.ball([0, 0.012, 0], 0.042 * k, c2, null, null, 8);
      fl.cone([0.02 * k, 0.045 * k, 0.012], 0.022 * k, 0.09 * k, c2, [0, 0, -0.4], 6);
      G.flames.push({ geo: fl.geo(), pos: vents[i] });
    }
  } else if (id === 'tide') {
    X.ball([0, 0, 0], 0.028, '#ffffff', [1, 1, 1]);
    G.bubbleShine = X.geo();
    var bb = new THREE.SphereGeometry(0.135, 20, 14);
    G.bubble = new Builder().add(bb, '#ffffff').geo(); bb.dispose();
  } else if (id === 'volt') {
    var zz = [[-0.27, 0, 0], [-0.17, 0.05, 0], [-0.1, -0.035, 0.01], [-0.01, 0.04, -0.01], [0.08, -0.045, 0.01], [0.17, 0.03, 0], [0.27, 0, 0]];
    for (i = 0; i < zz.length - 1; i++) Xg.rod(zz[i], zz[i + 1], 0.009, 0.009, '#bfe9ff', 4);
    G.arc = Xg.geo();
  } else if (id === 'magna') {
    for (i = 0; i < 3; i++) {
      a = i * Math.PI * 2 / 3;
      X.add(new THREE.TorusGeometry(0.033, 0.015, 5, 6), i === 1 ? c2 : '#dfe5ee', [Math.cos(a) * 0.43, 0.04 * Math.sin(a * 2), Math.sin(a) * 0.3], [1.2, a, 0]);
    }
    G.orbit = X.geo();
  } else if (id === 'orbit') {
    for (i = 0; i < 3; i++) { a = i * Math.PI * 2 / 3; X.add(new THREE.DodecahedronGeometry(0.036 + i * 0.008, 0), ['#c9b6ff', '#f3a6ff', '#8f7bd0'][i], [Math.cos(a) * 0.44, 0.05 * Math.sin(a * 2), Math.sin(a) * 0.34], [a, a, 0]); }
    G.orbit = X.geo();
  } else if (id === 'tempo') {
    for (i = 0; i < 4; i++) { a = i * Math.PI / 2; X.ball([Math.cos(a) * 0.44, 0.03 * Math.sin(a * 2), Math.sin(a) * 0.34], 0.022, i % 2 ? c2 : '#ffffff', null, null, 8); }
    G.orbit = X.geo();
  }
  G.glowColor = id === 'volt' ? '#9a8cff' : (id === 'magna' ? '#7fe3ff' : c2);
  geoCache[key] = G;
  return G;
}

/* ---------------- crab instance ---------------- */
function make(id, scale) {
  tmp();
  id = safeId(id);
  var G = crabGeo(id), M = mats(), i, p;
  var root = new THREE.Group(); root.name = 'crab-' + id;
  var inner = group(root);
  var paint = id === 'magna' ? M.metal : M.paint;
  var bodyMat = id === 'fault' ? M.flat : paint;
  var baseGlow = id === 'fault' ? 0.22 : (id === 'magna' || id === 'volt' ? 0.55 : 0.4);
  var glow = glowMat(G.glowColor, baseGlow);
  var S = { id: id, legs: [], eyes: [], claws: [], flames: [], glow: glow, baseGlow: baseGlow, inner: inner, peek: false, seed: (make.n = (make.n || 0) + 1) * 1.73 };

  var rig = group(inner); S.rig = rig;
  mesh(G.body, bodyMat, rig);
  if (G.glow) mesh(G.glow, glow, rig, false);
  if (G.glass) { var gm = mesh(G.glass, glassMat('#cfefff', 0.34), rig, false); gm.renderOrder = 2; }

  for (i = 0; i < G.eyes.length; i++) {
    var e = G.eyes[i];
    var st = group(rig, e.side * 0.15, topY(0.15, -0.23, -0.025), -0.23);
    mesh(e.stalk, paint, st);
    var ball = group(st, e.side * 0.028, 0.245, -0.017);
    mesh(e.ball, M.paint, ball);
    S.eyes.push({ stalk: st, ball: ball, side: e.side });
  }
  for (i = 0; i < G.claws.length; i++) {
    var c = G.claws[i];
    var sh = group(rig, c.side * 0.34, 0.33, -0.21);
    mesh(c.arm, paint, sh);
    var cl = group(sh, c.elbow[0], c.elbow[1], c.elbow[2]);
    cl.rotation.order = 'YXZ';
    cl.rotation.set(0, c.side * 0.2, -c.side * (id === 'magna' ? 0.35 : 0.6));
    mesh(c.palm, paint, cl);
    var jaw = group(cl, c.jawPos[0], c.jawPos[1], c.jawPos[2]);
    mesh(c.jaw, paint, jaw);
    if (c.glow) mesh(c.glow, glow, cl, false);
    S.claws.push({ sh: sh, cl: cl, jaw: jaw, side: c.side, z: sh.position.z });
  }
  for (i = 0; i < G.legs.length; i++) {
    p = G.legs[i];
    var hip = group(inner, p.hip[0], p.hip[1], p.hip[2]);
    mesh(p.up, paint, hip);
    var knee = group(hip, p.knee[0], p.knee[1], p.knee[2]);
    mesh(p.lo, paint, knee);
    // alternating tripod gait
    S.legs.push({ hip: hip, knee: knee, side: p.side, phase: ((p.i + (p.side > 0 ? 1 : 0)) % 2) * Math.PI + p.i * 0.35, yaw: (1 - p.i) * 0.12 * p.side });
  }
  if (G.flames) for (i = 0; i < G.flames.length; i++) {
    p = G.flames[i];
    var f = group(rig, p.pos[0], p.pos[1], p.pos[2]);
    mesh(p.geo, glow, f, false);
    S.flames.push(f);
  }
  if (G.bubble) {
    S.bubble = group(rig, 0.02, 0.75, 0.2);
    var bm = mesh(G.bubble, glassMat(G.c2, 0.36), S.bubble, false); bm.renderOrder = 2;
    mesh(G.bubbleShine, glow, S.bubble, false).position.set(-0.055, 0.07, 0.085);
  }
  if (G.arc) { S.arc = group(rig, 0, topY(0.22, 0.14, 0.315), 0.21); mesh(G.arc, glow, S.arc, false); S.arc.visible = false; }
  if (G.orbit) { S.orbit = group(rig, 0, 0.68, 0.06); mesh(G.orbit, M.metal, S.orbit); }

  var muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.37, -0.82);
  inner.add(muzzle);

  root.scale.setScalar(scale === undefined ? 1 : scale);
  root.userData = {
    id: id, muzzle: muzzle, parts: S,
    anim: function (t, o) { animCrab(S, t, o); }
  };
  animCrab(S, 0, null);
  return root;
}

function num(v, d) { v = +v; return isFinite(v) ? v : d; }
function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

function animCrab(S, t, o) {
  t = num(t, 0);
  var walk = o ? clamp01(num(o.walk, 0)) : 0, fire = o ? clamp01(num(o.fire, 0)) : 0;
  var look = o ? o.look : undefined, tt = t + S.seed, i;
  var breathe = Math.sin(tt * 2.1);

  S.rig.position.y = breathe * 0.008 + Math.abs(Math.sin(t * 15)) * 0.03 * walk;
  S.rig.position.z = fire * 0.02;
  S.rig.rotation.z = Math.sin(t * 15) * 0.05 * walk;
  S.rig.rotation.x = fire * 0.05;
  S.rig.scale.set(1 + breathe * 0.006, 1 + breathe * 0.015, 1);

  for (i = 0; i < S.legs.length; i++) {
    var L = S.legs[i], ph = t * 15 + L.phase;
    var swing = Math.sin(ph) * walk, lift = Math.max(0, Math.cos(ph)) * walk;
    var fidget = Math.max(0, Math.sin(tt * 1.1 + i * 2.3) - 0.93) * (1 - walk);
    L.hip.rotation.y = L.yaw + swing * 0.34;
    L.hip.rotation.z = L.side * (lift * 0.38 + fidget * 2.2);
    L.knee.rotation.z = -L.side * (lift * 0.3 + fidget * 1.5 - swing * 0.12);
    if (S.peek) { L.hip.rotation.z += L.side * 0.2; L.knee.rotation.z += L.side * 0.22; }
  }

  var yaw = Math.sin(tt * 0.67) * 0.35 + Math.sin(tt * 1.9) * 0.1, pit = Math.sin(tt * 0.93) * 0.1;
  if (typeof look === 'number' && isFinite(look)) { yaw = look; pit = 0; }
  else if (look && typeof look === 'object') { yaw = num(look.x, 0); pit = num(look.y, 0); }
  yaw *= 1 - fire; pit *= 1 - fire;
  // held crabs sometimes glance back over their shoulder at their trainer
  var peek = 0;
  if (S.peek) {
    var cyc = (tt % 9) / 9;
    peek = smooth(0.74, 0.79, cyc) * (1 - smooth(0.9, 0.95, cyc)) * clamp01(1 - fire * 5) * (1 - walk);
  }
  for (i = 0; i < S.eyes.length; i++) {
    var E = S.eyes[i];
    E.ball.rotation.y = yaw + Math.sin(tt * 2.9 + i) * 0.04 + peek * E.side * -2.75;
    E.ball.rotation.x = pit;
    // blink by squashing the eyeball
    var blink = Math.max(0, Math.sin(tt * 0.9) - 0.985) / 0.015;
    E.ball.scale.y = 1 - blink * 0.85;
    E.stalk.rotation.z = -E.side * 0.08 + Math.sin(tt * 1.6 + i * 2) * 0.05 + Math.sin(t * 15 + i) * 0.1 * walk;
    E.stalk.rotation.x = breathe * 0.03 - fire * 0.22;
  }

  var snap = 0.5 + 0.5 * Math.sin(t * 28);
  for (i = 0; i < S.claws.length; i++) {
    var C = S.claws[i];
    var idle = 0.28 + Math.sin(tt * 1.4 + i * 2.6) * 0.1 + Math.max(0, Math.sin(tt * 0.55 + i * 3) - 0.92) * 4;
    var open = idle * (1 - fire) + fire * (0.08 + snap * 0.68);
    if (S.id === 'magna') C.jaw.rotation.y = -C.side * open * 0.75;
    else C.jaw.rotation.x = open;
    C.sh.position.z = C.z - fire * 0.07;
    C.sh.rotation.x = Math.sin(tt * 1.7 + i) * 0.035 + fire * 0.06 + Math.sin(t * 15 + i * 3.14) * 0.07 * walk;
    C.sh.rotation.y = C.side * (Math.sin(tt * 0.8 + i) * 0.03 - fire * 0.06);
  }

  S.glow.emissiveIntensity = S.baseGlow + Math.sin(tt * 3.3) * 0.08 + fire * 1.3;
  for (i = 0; i < S.flames.length; i++) {
    var fl = 0.55 + 0.25 * Math.sin(tt * 13 + i * 2.1) + 0.12 * Math.sin(tt * 23 + i * 5) + fire * 1.1;
    S.flames[i].scale.set(0.85 + fire * 0.35, fl, 0.85 + fire * 0.35);
    S.flames[i].rotation.z = Math.sin(tt * 7 + i) * 0.18;
  }
  if (S.bubble) {
    var b = 1 + Math.sin(tt * 2.7) * 0.04 + fire * 0.18;
    S.bubble.scale.set(b, 2 - b + fire * 0.3, b);
    S.bubble.position.y = 0.75 + Math.sin(tt * 1.8) * 0.025;
  }
  if (S.arc) {
    S.arc.visible = fire > 0.05 || Math.sin(tt * 2.3) + Math.sin(tt * 3.7) > 1.6;
    var fr = Math.floor(tt * 30);
    S.arc.rotation.x = fr * 2.4;
    S.arc.scale.set(1, 0.6 + (fr % 3) * 0.35 + fire * 0.4, 1);
  }
  if (S.orbit) S.orbit.rotation.y = tt * (1.2 + fire * 6);
}

/* ---------------- trainer ---------------- */
var SKIN = '#f0b58a', PANTS = '#2d4a5c', BOOT = '#5a3a30', GLOVE = '#33454f';
function trainerGeo(hex) {
  var key = 'trainer|' + hex;
  if (geoCache[key]) return geoCache[key];
  var G = {}, dark = shade(hex, -0.18), light = shade(hex, 0.14), B, s;
  // torso: origin at the hips
  B = new Builder();
  B.ball([0, 0.04, 0], 0.17, PANTS, [1.05, 0.75, 0.8]);
  B.rod([0, 0.04, 0], [0, 0.5, 0], 0.16, 0.21, hex, 14);
  B.ball([0, 0.49, 0], 0.215, hex, [1.08, 0.62, 0.8], null, 16);
  B.add(new THREE.TorusGeometry(0.163, 0.028, 6, 20), BOOT, [0, 0.08, 0], [Math.PI / 2, 0, 0], [1, 0.85, 1]);
  B.box([0, 0.08, -0.155], [0.085, 0.07, 0.03], '#e9c063');
  B.rod([0, 0.53, 0], [0, 0.66, 0], 0.065, 0.062, SKIN);
  B.box([0, 0.32, -0.17], [0.026, 0.4, 0.03], '#fff3da');
  // backpack
  B.box([0, 0.33, 0.24], [0.32, 0.36, 0.17], dark);
  B.ball([0, 0.51, 0.24], 0.16, dark, [1, 0.55, 0.55]);
  B.box([0, 0.24, 0.345], [0.23, 0.16, 0.06], light);
  B.rod([-0.19, 0.57, 0.24], [0.19, 0.57, 0.24], 0.065, 0.065, '#f2d3a0', 12);
  for (s = -1; s <= 1; s += 2) {
    B.box([s * 0.11, 0.42, -0.16], [0.045, 0.3, 0.035], BOOT, [0.08, 0, 0]);
    B.box([s * 0.11, 0.575, 0.01], [0.045, 0.035, 0.34], BOOT);
    B.ball([s * 0.17, 0.24, 0.26], 0.05, '#ff5a3c', [0.7, 1, 1]);
  }
  G.torso = B.geo();
  // head: origin at the neck
  B = new Builder();
  B.ball([0, 0.13, 0], 0.15, SKIN, [1, 1.05, 0.98], null, 18);
  B.ball([0, 0.135, 0.028], 0.152, '#5a3426', [1.04, 1.02, 0.98], null, 16);
  B.ball([0, 0.105, -0.03], 0.135, SKIN, null, null, 16);
  for (s = -1; s <= 1; s += 2) {
    B.ball([s * 0.052, 0.13, -0.16], 0.022, '#15323b', [1, 1.3, 0.5], null, 8);
    B.ball([s * 0.148, 0.11, 0.0], 0.032, SKIN, [0.6, 1, 0.8]);
  }
  B.ball([0, 0.095, -0.165], 0.022, shade(SKIN, -0.07));
  B.tube([[-0.04, 0.052, -0.145], [0, 0.04, -0.158], [0.04, 0.052, -0.145]], 0.008, '#8a3b32', 10, 4);
  var dome = new THREE.SphereGeometry(0.165, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  B.add(dome, hex, [0, 0.185, 0.005], [0.08, 0, 0], [1, 0.82, 1]); dome.dispose();
  B.add(new THREE.CylinderGeometry(0.12, 0.12, 0.022, 18), dark, [0, 0.19, -0.135], [-0.06, 0, 0]);
  B.ball([0, 0.232, -0.145], 0.048, '#fff3da', [1, 0.75, 0.45]);
  B.ball([0, 0.322, 0.0], 0.025, '#fff3da');
  G.head = B.geo();
  // arms: origin at shoulder, hanging along -y; forearm origin at elbow
  B = new Builder();
  B.ball([0, 0, 0], 0.085, hex);
  B.rod([0, 0, 0], [0, -0.28, 0], 0.075, 0.058, hex, 10);
  B.add(new THREE.TorusGeometry(0.058, 0.018, 6, 14), light, [0, -0.24, 0], [Math.PI / 2, 0, 0]);
  G.upper = B.geo();
  B = new Builder();
  B.ball([0, 0, 0], 0.058, SKIN);
  B.rod([0, 0, 0], [0, -0.25, 0], 0.052, 0.042, SKIN, 10);
  B.rod([0, -0.19, 0], [0, -0.26, 0], 0.056, 0.056, dark, 10);
  B.ball([0, -0.3, 0], 0.062, GLOVE, [0.9, 1.05, 1.1]);
  B.ball([0, -0.29, -0.06], 0.028, GLOVE);
  G.fore = B.geo();
  // legs: origin at hip; shin origin at knee
  B = new Builder();
  B.ball([0, 0, 0], 0.1, PANTS);
  B.rod([0, 0, 0], [0, -0.42, 0], 0.095, 0.07, PANTS, 10);
  G.thigh = B.geo();
  B = new Builder();
  B.ball([0, 0, 0], 0.072, PANTS);
  B.rod([0, 0, 0], [0, -0.34, 0], 0.068, 0.058, PANTS, 10);
  B.rod([0, -0.28, 0], [0, -0.4, 0], 0.076, 0.08, BOOT, 12);
  B.ball([0, -0.41, -0.055], 0.085, BOOT, [1, 0.7, 1.55]);
  B.box([0, -0.455, -0.045], [0.13, 0.03, 0.23], '#c08a58');
  B.add(new THREE.TorusGeometry(0.074, 0.016, 5, 14), hex, [0, -0.285, 0], [Math.PI / 2, 0, 0]);
  G.shin = B.geo();
  geoCache[key] = G;
  return G;
}

var HIP_Y = 0.9;
function trainer(colorHex) {
  tmp();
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

  var cache = {}, current = null;
  var st = { last: null, phase: 0, run: 0, air: 0, dead: 0, t: 0 };
  function setCrab(id) {
    id = safeId(id);
    if (current && current.userData.id === id) return;
    if (current) current.visible = false;
    if (!cache[id]) { cache[id] = make(id, 0.42); hold.add(cache[id]); }
    current = cache[id];
    current.visible = true;
  }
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
    if (current) current.userData.parts && animCrab(current.userData.parts, t, crabOpts(run, fire));
  }
  root.userData = { setCrab: setCrab, anim: anim, muzzle: muzzle };
  setCrab('ember');
  anim(0, null);
  st.last = null;
  return root;
}
var CO = { walk: 0, fire: 0, look: undefined };
function crabOpts(walk, fire) { CO.walk = walk * 0.35; CO.fire = fire; return CO; }

/* ---------------- first-person viewmodel ---------------- */
function handGeo(hex) {
  var key = 'hand|' + hex;
  if (geoCache[key]) return geoCache[key];
  var B = new Builder(), i;
  var g = '#3d5561', gd = '#2b3d47', pad = '#e9c063', dark = shade(hex, -0.16);
  // palm cradles the belly (crab frame: belly around y=.23)
  B.ball([0.01, 0.095, 0.06], 0.25, g, [1.12, 0.46, 1.0], null, 24);
  // four fingers curl up the left side
  for (i = 0; i < 4; i++) {
    var z = -0.14 + i * 0.125, r = 0.062 - Math.abs(i - 1.3) * 0.006;
    var a = [-0.19, 0.08, z], b = [-0.4, 0.1, z - 0.01], c = [-0.5, 0.215, z - 0.015], d = [-0.49, 0.33 - (i === 3 ? 0.03 : 0), z - 0.02];
    B.rod(a, b, r * 1.15, r, g, 10); B.ball(b, r, gd);
    B.rod(b, c, r, r * 0.95, g, 10); B.ball(c, r * 0.95, gd);
    B.rod(c, d, r * 0.95, r * 0.82, g, 10); B.ball(d, r * 0.82, pad);
  }
  // thumb up the right side, toward the player
  B.rod([0.16, 0.08, 0.2], [0.39, 0.12, 0.16], 0.095, 0.07, g, 12); B.ball([0.39, 0.12, 0.16], 0.07, gd);
  B.rod([0.39, 0.12, 0.16], [0.475, 0.27, 0.09], 0.07, 0.056, g, 12); B.ball([0.475, 0.27, 0.09], 0.056, pad);
  // wrist, cuff and sleeve running off the bottom right corner
  B.rod([0.04, 0.06, 0.17], [0.23, -0.08, 0.42], 0.16, 0.135, g, 16);
  B.rod([0.2, -0.058, 0.38], [0.29, -0.124, 0.5], 0.168, 0.168, gd, 18);
  B.ball([0.245, -0.03, 0.44], 0.055, pad, [1, 0.6, 1]);
  B.rod([0.27, -0.11, 0.47], [0.95, -0.62, 1.2], 0.155, 0.25, hex, 18);
  B.rod([0.27, -0.11, 0.47], [0.36, -0.178, 0.567], 0.18, 0.188, dark, 18);
  B.rod([0.43, -0.23, 0.642], [0.47, -0.26, 0.685], 0.192, 0.196, '#fff3da', 18);
  return (geoCache[key] = B.geo());
}

var VM_X = 0.51, VM_Y = -0.43, VM_Z = -0.8;
function viewmodel() {
  tmp();
  var root = new THREE.Group(); root.name = 'viewmodel';
  // shrunk toward the eye: same picture, half the depth, so walls rarely cut it
  var shrink = group(root); shrink.scale.setScalar(0.5);
  var rig = group(shrink, VM_X, VM_Y, VM_Z);
  var model = group(rig);
  model.scale.setScalar(0.37);
  model.rotation.set(0.3, -0.1, 0.02);
  var color = (CC.me && CC.me.color) || '#ff5a3c';
  var hand = mesh(handGeo('#' + new THREE.Color(color).getHexString()), mats().paint, model, false);
  var holder = group(model, 0, 0.03, 0);
  var muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.4, -0.82);
  model.add(muzzle);

  var cache = {}, current = null, next = null, swap = 0;
  var st = { t: 0, phase: 0, speed: 0, fire: 0, alt: 0, air: 0, land: 0, lx: 0, ly: 0, hasLook: false, swayX: 0, swayY: 0, kick: 0, prevFire: 0 };
  var opts = { walk: 0, fire: 0, look: undefined };
  var fwd = new THREE.Vector3();

  function show(id) {
    if (current) current.visible = false;
    if (!cache[id]) {
      var c = make(id, 1);
      c.traverse(function (m) { if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false; } });
      c.userData.parts.peek = true;
      var claws = c.userData.parts.claws;
      for (var i = 0; i < claws.length; i++) {
        claws[i].sh.position.x = claws[i].side * 0.45;
        claws[i].sh.position.y = 0.49;
        claws[i].sh.scale.setScalar(1.35);
      }
      holder.add(c);
      cache[id] = c;
    }
    current = cache[id];
    current.visible = true;
  }
  function setCrab(id) {
    id = safeId(id);
    if (!current) { show(id); next = null; swap = 0; return; }
    if (current.userData.id === id) { next = null; return; }
    if (next === id) return;
    next = id;
    if (swap <= 0) swap = 1;
    else if (swap < 0.5) swap = 1 - swap; // was rising: drop again from the same height
  }
  function anim(dt, o) {
    dt = Math.min(0.1, Math.max(0, num(dt, 0)));
    o = o || {};
    var speed = Math.max(0, num(o.speed, 0)), fire = clamp01(num(o.fire, 0)), alt = clamp01(num(o.alt, 0));
    var ground = o.onGround !== false, k = 1 - Math.exp(-dt * 10);
    st.t += dt;
    st.speed += (Math.min(1.4, speed / 6) - st.speed) * k;
    var wasAir = st.air;
    st.air += ((ground ? 0 : 1) - st.air) * k;
    if (ground && wasAir > 0.4 && st.land < 0.01) st.land = wasAir;
    st.air = ground && st.land > 0 ? Math.min(st.air, 0.4) : st.air;
    st.land *= Math.exp(-dt * 8);
    st.phase = (st.phase + dt * (6 + st.speed * 5)) % (Math.PI * 4);
    // recoil: punch on the rising edge, then a steady shudder while held
    if (fire > st.prevFire + 0.15 || alt > st.prevFire + 0.15) st.kick = 1;
    st.prevFire = Math.max(fire, alt);
    st.kick *= Math.exp(-dt * 11);
    st.fire += (fire - st.fire) * Math.min(1, dt * 20);
    st.alt += (alt - st.alt) * Math.min(1, dt * 14);

    // look sway from the camera's own turning
    var cam = CC.camera;
    if (cam && cam.matrixWorld && dt > 0) {
      var e = cam.matrixWorld.elements;
      fwd.set(-e[8], -e[9], -e[10]).normalize();
      var yaw = Math.atan2(-fwd.x, -fwd.z), pit = Math.asin(Math.max(-1, Math.min(1, fwd.y)));
      if (st.hasLook) {
        var dy = yaw - st.lx;
        if (dy > Math.PI) dy -= Math.PI * 2; else if (dy < -Math.PI) dy += Math.PI * 2;
        st.swayX += Math.max(-0.05, Math.min(0.05, dy * 0.25));
        st.swayY += Math.max(-0.05, Math.min(0.05, -(pit - st.ly) * 0.25));
      }
      st.lx = yaw; st.ly = pit; st.hasLook = true;
    }
    var back = Math.exp(-dt * 9);
    st.swayX = Math.max(-0.07, Math.min(0.07, st.swayX * back));
    st.swayY = Math.max(-0.06, Math.min(0.06, st.swayY * back));

    var down = 0;
    if (swap > 0) {
      var was = swap;
      swap = Math.max(0, swap - dt * 3.2);
      if (next && was > 0.5 && swap <= 0.5) { show(next); next = null; }
      else if (next && swap <= 0) { swap = 1; }
      down = Math.sin(swap * Math.PI);
    } else if (next) { show(next); next = null; }

    var w = st.speed * (1 - st.air);
    var bx = Math.sin(st.phase * 0.5) * 0.022 * w, by = -Math.abs(Math.cos(st.phase * 0.5)) * 0.022 * w + Math.sin(st.t * 1.8) * 0.006;
    var shk = st.fire * 0.006;
    // keep the same spot on screen for narrow and wide windows
    var asp = cam && cam.aspect ? Math.max(0.6, Math.min(1.25, cam.aspect / 1.7)) : 1;
    rig.position.set(
      VM_X * asp + bx + st.swayX + Math.sin(st.t * 61) * shk + down * 0.12,
      VM_Y + by + st.swayY + Math.sin(st.t * 73) * shk - down * 0.55 + st.air * 0.03 - st.land * 0.07 - st.alt * 0.02,
      VM_Z + st.kick * 0.1 + st.fire * 0.025 + st.alt * 0.07
    );
    rig.rotation.set(
      st.kick * 0.16 + st.alt * 0.12 - down * 0.7 - st.swayY * 0.9,
      st.swayX * 0.9,
      -st.swayX * 0.8 + bx * 0.9 + st.alt * 0.1
    );
    if (current) {
      opts.walk = w * 0.45; opts.fire = Math.max(st.fire, st.alt * 0.7);
      animCrab(current.userData.parts, st.t, opts);
    }
  }
  root.userData = { setCrab: setCrab, anim: anim, muzzle: muzzle, hand: hand };
  setCrab('ember');
  anim(0, null);
  return root;
}

/* ---------------- 2D icons ---------------- */
var iconCache = {};
function css(hex, l) {
  var c = new THREE.Color(hex);
  if (l) c.offsetHSL(0, 0, l);
  return '#' + c.getHexString();
}
function icon(id, size) {
  id = safeId(id);
  size = Math.max(16, Math.round(num(size, 64)));
  var cc = colorsOf(id), c1 = cc[0], c2 = cc[1], key = id + '|' + size + '|' + c1 + '|' + c2;
  if (iconCache[key]) return iconCache[key];
  var cv = document.createElement('canvas');
  cv.width = cv.height = size;
  var x = cv.getContext('2d'), ink = '#15323b', PI = Math.PI, i, s;
  x.scale(size / 100, size / 100);
  x.lineJoin = 'round'; x.lineCap = 'round';

  function path(pts) {
    x.beginPath(); x.moveTo(pts[0], pts[1]);
    for (var j = 2; j < pts.length; j += 2) x.lineTo(pts[j], pts[j + 1]);
  }
  function fillStroke(fill, lw) { x.lineWidth = lw || 3; x.strokeStyle = ink; x.fillStyle = fill; x.stroke(); x.fill(); }
  function poly(pts, fill, lw) { path(pts); x.closePath(); fillStroke(fill, lw); }
  function oval(cx, cy, rx, ry, fill, lw, rot) { x.beginPath(); x.ellipse(cx, cy, rx, ry, rot || 0, 0, PI * 2); fillStroke(fill, lw); }
  function line(pts, col, w) {
    path(pts); x.strokeStyle = ink; x.lineWidth = w + 3; x.stroke();
    path(pts); x.strokeStyle = col; x.lineWidth = w; x.stroke();
  }

  // element backdrop behind the shell
  if (id === 'ember') {
    poly([26, 50, 22, 24, 34, 34, 40, 12, 50, 30, 62, 8, 66, 32, 78, 22, 74, 50], c2);
    poly([38, 46, 42, 28, 50, 38, 59, 22, 63, 46], css(c1, 0.08), 1);
  } else if (id === 'tide') {
    x.beginPath(); x.moveTo(20, 52); x.bezierCurveTo(20, 8, 66, 4, 74, 28);
    x.bezierCurveTo(62, 18, 50, 28, 60, 34); x.bezierCurveTo(70, 34, 80, 42, 80, 52); x.closePath(); fillStroke(c2);
    oval(80, 20, 10, 10, 'rgba(190,240,255,0.8)', 2);
    oval(77, 17, 2.5, 2.5, '#ffffff', 0.1);
  } else if (id === 'fault') {
    poly([28, 46, 30, 16, 38, 8, 44, 44], c2);
    poly([42, 42, 52, 6, 62, 14, 58, 44], css(c2, 0.08));
    poly([56, 46, 70, 18, 77, 24, 72, 50], c2);
  } else if (id === 'volt') {
    for (s = -1; s <= 1; s += 2) {
      line([50 + s * 17, 46, 50 + s * 29, 18], '#c9d0da', 2.5);
      for (i = 0; i < 3; i++) oval(50 + s * (20 + i * 3), 39 - i * 7, 6 - i * 0.7, 2.8, '#d9783a', 2);
      oval(50 + s * 29, 16, 5.5, 5.5, '#bfe9ff', 2.5);
    }
    line([28, 14, 40, 8, 45, 19, 55, 7, 61, 19, 72, 12], '#bfe9ff', 2);
  } else if (id === 'alka') {
    var liq = [c2, '#ff7ad1', '#5ee8ff'];
    for (i = 0; i < 3; i++) {
      x.save(); x.translate(27 + i * 23, i === 1 ? 26 : 33); x.rotate((i - 1) * 0.35);
      poly([-4, -16, 4, -16, 4, -5, 11, 13, -11, 13, -4, -5], 'rgba(225,248,255,0.95)', 2.5);
      poly([-7, 3, 7, 3, 10, 11, -10, 11], liq[i], 0.1);
      poly([-5, -20, 5, -20, 4, -15, -4, -15], '#c99a5b', 2);
      x.restore();
    }
  } else if (id === 'rime') {
    poly([24, 48, 20, 24, 33, 32, 36, 46], '#c9f0ff'); poly([76, 48, 80, 24, 67, 32, 64, 46], '#c9f0ff');
    poly([36, 46, 40, 14, 50, 4, 60, 14, 64, 46], '#eefbff'); line([50, 12, 50, 34], '#8fd3f0', 1.5);
  } else if (id === 'gale') {
    x.beginPath(); x.arc(50, 28, 19, PI * 0.9, PI * 2.6); x.strokeStyle = ink; x.lineWidth = 11; x.stroke(); x.strokeStyle = c2; x.lineWidth = 6; x.stroke();
    x.beginPath(); x.arc(52, 28, 8, PI * 0.6, PI * 2.2); x.strokeStyle = ink; x.lineWidth = 8; x.stroke(); x.strokeStyle = '#ffffff'; x.lineWidth = 4; x.stroke();
    line([14, 20, 26, 16], c2, 3); line([76, 12, 88, 9], c2, 3);
  } else if (id === 'orbit') {
    oval(50, 26, 17, 17, '#40217d'); line([39, 20, 60, 18], '#7a55c9', 2);
    x.beginPath(); x.ellipse(50, 26, 32, 8, -0.3, 0, PI * 2); x.strokeStyle = ink; x.lineWidth = 7; x.stroke(); x.strokeStyle = c2; x.lineWidth = 3.5; x.stroke();
    oval(84, 14, 4, 4, '#c9b6ff', 2); oval(18, 36, 3, 3, '#c9b6ff', 2);
  } else if (id === 'tempo') {
    oval(35, 9, 8, 6, c2, 2.5, -0.5); oval(65, 9, 8, 6, c2, 2.5, 0.5);
    oval(50, 27, 21, 21, c2); oval(50, 27, 16, 16, '#fffaf0', 2);
    x.strokeStyle = ink; x.lineWidth = 3; path([50, 16, 50, 27, 58, 31]); x.stroke();
  } else {
    x.beginPath(); x.arc(50, 30, 19, PI, 0); x.lineTo(69, 48); x.lineTo(59, 48); x.lineTo(59, 30);
    x.arc(50, 30, 9, 0, PI, true); x.lineTo(41, 48); x.lineTo(31, 48); x.closePath(); fillStroke(c2);
  }

  // legs
  for (s = -1; s <= 1; s += 2) for (i = 0; i < 3; i++) {
    line([50 + s * 24, 62 + i * 5, 50 + s * (39 - i * 3), 66 + i * 7, 50 + s * (42 - i * 7), 80 + i * 6], css(c1, -0.1), 4);
  }
  // claws
  for (s = -1; s <= 1; s += 2) {
    line([50 + s * 24, 60, 50 + s * 35, 55], css(c1, -0.08), 7);
    x.save(); x.translate(50 + s * 35, 43); x.scale(s, 1); x.rotate(0.15);
    if (id === 'magna') {
      x.beginPath(); x.arc(0, 2, 13, 0, PI); x.lineTo(-13, -13); x.lineTo(-5, -13); x.lineTo(-5, 2);
      x.arc(0, 2, 5, PI, 0, true); x.lineTo(5, -13); x.lineTo(13, -13); x.closePath(); fillStroke(c2);
      poly([-13, -13, -5, -13, -5, -6, -13, -6], '#eef2fa', 2);
      poly([5, -13, 13, -13, 13, -6, 5, -6], '#eef2fa', 2);
    } else {
      x.beginPath(); x.moveTo(-3, 13);
      x.bezierCurveTo(-18, 6, -16, -14, -4, -20); x.lineTo(-2, -5); x.lineTo(3, -2);
      x.lineTo(7, -18); x.bezierCurveTo(18, -8, 16, 11, -3, 13); x.closePath(); fillStroke(css(c1, 0.02));
      poly([-4, -20, -10, -14, -4, -11], id === 'volt' ? c2 : css(c2, 0.05), 1.5);
      poly([7, -18, 13, -11, 7, -9], id === 'volt' ? c2 : css(c2, 0.05), 1.5);
    }
    x.restore();
  }
  // shell
  var gr = x.createLinearGradient(0, 42, 0, 82);
  gr.addColorStop(0, css(c1, 0.12)); gr.addColorStop(0.55, css(c1)); gr.addColorStop(1, css(c1, -0.17));
  oval(50, 63, 29, 20, gr, 3.5);
  if (id === 'ember') { line([36, 49, 41, 54, 37, 59], c2, 1.5); line([63, 48, 59, 54, 65, 59], c2, 1.5); }
  else if (id === 'tide') line([30, 54, 36, 50, 42, 54], c2, 1.5);
  else if (id === 'fault') {
    poly([26, 58, 33, 47, 43, 51, 36, 60], css(c1, -0.08), 2);
    poly([74, 58, 67, 47, 57, 51, 64, 60], css(c1, 0.1), 2);
  } else if (id === 'volt') poly([66, 52, 57, 66, 63, 66, 58, 78, 72, 61, 65, 61, 71, 52], c2, 2);
  else if (id === 'alka') { line([23, 57, 40, 50, 60, 50, 77, 57], '#6b3f2a', 3.5); }
  else if (id === 'rime') { for (i = 0; i < 5; i++) oval(32 + i * 9, 49 + Math.abs(i - 2) * 2, 5, 3, '#ffffff', 1.2); }
  else if (id === 'gale') line([28, 60, 36, 55, 42, 60, 50, 55, 58, 60, 64, 55, 72, 60], c2, 2);
  else if (id === 'orbit') { oval(30, 60, 2, 2, c2, 0.8); oval(70, 60, 2.4, 2.4, c2, 0.8); oval(37, 75, 1.8, 1.8, c2, 0.8); oval(64, 74, 2, 2, c2, 0.8); }
  else if (id === 'tempo') { oval(30, 62, 2.5, 2.5, c2, 1); oval(70, 62, 2.5, 2.5, c2, 1); }
  else { oval(29, 62, 3, 3, '#eef2fa', 1.5); oval(71, 62, 3, 3, '#eef2fa', 1.5); oval(33, 73, 3, 3, '#eef2fa', 1.5); oval(67, 73, 3, 3, '#eef2fa', 1.5); }
  // eyes, mouth, cheeks
  for (s = -1; s <= 1; s += 2) {
    line([50 + s * 9, 50, 50 + s * 11, 39], css(c1, -0.08), 4.5);
    oval(50 + s * 11, 37, 9, 9, '#fdfdf6', 2.8);
    oval(50 + s * 10, 38, 4.6, 5, ink, 0.1);
    oval(50 + s * 10 - 1.6, 36, 1.7, 1.7, '#ffffff', 0.1);
    x.fillStyle = 'rgba(255,120,130,0.75)';
    x.beginPath(); x.ellipse(50 + s * 16, 66, 5, 3, 0, 0, PI * 2); x.fill();
  }
  x.beginPath(); x.arc(50, 63, 8, 0.25, PI - 0.25); x.strokeStyle = ink; x.lineWidth = 2.6; x.stroke();

  return (iconCache[key] = cv.toDataURL());
}

CC.crabs = { make: make, trainer: trainer, viewmodel: viewmodel, icon: icon, ids: IDS };
})();
