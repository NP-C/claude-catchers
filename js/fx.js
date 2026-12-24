window.CC = window.CC || {};
(function () {
  'use strict';
  var CC = window.CC;
  var fx = CC.fx = {};

  var TAU = Math.PI * 2;
  var R = Math.random;           // visuals only: never touch the seeded CC.rand
  var ready = false, scene = null, time = 0, reduced = false;
  var root = null;

  function rr(a, b) { return a + R() * (b - a); }
  function fin(v) { return v - v === 0; }           // false for NaN, Infinity, undefined
  function num(v, d) { return fin(v) ? +v : d; }
  function okXYZ(x, y, z) { return fin(x) && fin(y) && fin(z); }
  function groundAt(x, z) {
    var w = CC.world;
    if (!w || !w.height) return -1e9;
    var h = w.height(x, z);
    return h === h ? h : -1e9;
  }
  function quality() { return CC.settings && CC.settings.quality === 'low' ? 0.55 : 1; }
  function count(n) { var v = n * quality(), i = Math.floor(v); return i + (R() < v - i ? 1 : 0); }

  var tmpColor, tmpV2, tmpV3, tmpQ, tmpS, tmpAxis, tmpM;
  var fogU;                                          // shared fog / viewport uniforms
  var colR = 1, colG = 1, colB = 1;
  function parseColor(c, fallback) {
    if (c === undefined || c === null) c = fallback;
    tmpColor.set(c);
    colR = tmpColor.r; colG = tmpColor.g; colB = tmpColor.b;
  }

  // ---------------------------------------------------------------- particle atlas
  // 2x2 tiles of 128 px. R = coverage, G = shading. 0 soft, 1 puffy, 2 bubble, 3 droplet.
  function vnoise(grid, n, x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), fx_ = x - xi, fy = y - yi;
    var u = fx_ * fx_ * (3 - 2 * fx_), v = fy * fy * (3 - 2 * fy);
    var x0 = ((xi % n) + n) % n, y0 = ((yi % n) + n) % n, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
    var a = grid[y0 * n + x0], b = grid[y0 * n + x1], c = grid[y1 * n + x0], d = grid[y1 * n + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function smooth(a, b, x) { var t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
  function makeAtlas() {
    var S = 128, W = 256, data = new Uint8Array(W * W * 4), grid = new Float32Array(256), i;
    for (i = 0; i < 256; i++) grid[i] = R();
    for (var tile = 0; tile < 4; tile++) {
      var ox = (tile % 2) * S, oy = Math.floor(tile / 2) * S;
      for (var py = 0; py < S; py++) for (var px = 0; px < S; px++) {
        var x = (px + 0.5) / S * 2 - 1, y = (py + 0.5) / S * 2 - 1;
        var d = Math.sqrt(x * x + y * y), a = 0, g = 1;
        if (tile === 0) {
          a = Math.max(0, 1 - d); a = a * a * (3 - 2 * a);
        } else if (tile === 1) {
          var n = vnoise(grid, 16, px / 24, py / 24) * 0.6 + vnoise(grid, 16, px / 11 + 5, py / 11 + 3) * 0.28 +
                  vnoise(grid, 16, px / 5 + 9, py / 5 + 7) * 0.12;
          a = smooth(1.0, 0.35, d + (n - 0.5) * 0.9) * (0.65 + 0.35 * n) * smooth(1.0, 0.82, d);
          g = Math.max(0, Math.min(1, 0.78 - y * 0.28 + (n - 0.5) * 0.7));
        } else if (tile === 2) {
          var rim = smooth(0.55, 0.82, d) * (1 - smooth(0.84, 0.95, d));
          var hl = smooth(0.24, 0.05, Math.sqrt((x + 0.3) * (x + 0.3) + (y + 0.34) * (y + 0.34)));
          a = Math.min(1, rim * 0.9 + hl + smooth(0.9, 0.3, d) * 0.12);
          g = 0.8 + 0.2 * hl;
        } else {
          a = smooth(0.95, 0.45, d);
          g = Math.max(0, Math.min(1, 0.72 - y * 0.25 + 0.5 * smooth(0.45, 0.0, Math.sqrt((x + 0.2) * (x + 0.2) + (y + 0.3) * (y + 0.3)))));
        }
        var k = ((oy + py) * W + ox + px) * 4;
        data[k] = Math.round(a * 255); data[k + 1] = Math.round(g * 255); data[k + 2] = 0; data[k + 3] = 255;
      }
    }
    var t = new THREE.DataTexture(data, W, W, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  }

  // ---------------------------------------------------------------- colour ramps
  var LUT_N = 32, lut = null, RAMP = {};
  var rampDefs = {
    // stops: [t, r, g, b, a]
    fireCore: [[0, 1, 1, 0.92, 0.9], [0.3, 1, 0.93, 0.45, 0.9], [0.65, 1, 0.55, 0.08, 0.55], [1, 0.85, 0.2, 0, 0]],
    fire:     [[0, 1, 0.92, 0.5, 0.7], [0.18, 1, 0.68, 0.1, 0.95], [0.5, 0.98, 0.34, 0.02, 0.85], [0.78, 0.65, 0.09, 0.01, 0.5], [1, 0.2, 0.03, 0.02, 0]],
    fireSmoke:[[0, 0.3, 0.1, 0.05, 0], [0.3, 0.2, 0.11, 0.08, 0], [0.48, 0.19, 0.15, 0.14, 0.5], [0.75, 0.26, 0.24, 0.24, 0.32], [1, 0.38, 0.36, 0.36, 0]],
    smokeDark:[[0, 0.14, 0.12, 0.11, 0], [0.12, 0.17, 0.15, 0.14, 0.72], [0.6, 0.29, 0.27, 0.27, 0.45], [1, 0.45, 0.43, 0.43, 0]],
    smoke:    [[0, 0.72, 0.72, 0.72, 0], [0.12, 0.76, 0.76, 0.76, 0.55], [0.6, 0.84, 0.84, 0.84, 0.32], [1, 0.9, 0.9, 0.9, 0]],
    steam:    [[0, 0.95, 0.99, 1, 0], [0.15, 0.96, 0.99, 1, 0.6], [0.6, 0.93, 0.96, 0.98, 0.3], [1, 0.9, 0.94, 0.98, 0]],
    caustic:  [[0, 1, 0.82, 0.45, 0], [0.12, 1, 0.93, 0.76, 0.85], [0.45, 0.97, 0.96, 0.92, 0.65], [1, 0.9, 0.9, 0.88, 0]],
    water:    [[0, 0.82, 0.98, 1, 0.95], [0.25, 0.28, 0.8, 0.9, 0.92], [0.7, 0.36, 0.82, 0.9, 0.75], [1, 0.9, 1, 0.98, 0]],
    foam:     [[0, 1, 1, 1, 0.95], [0.5, 0.91, 1, 0.97, 0.8], [1, 0.85, 0.98, 0.96, 0]],
    mist:     [[0, 0.85, 0.97, 1, 0], [0.15, 0.85, 0.97, 1, 0.38], [1, 0.95, 1, 1, 0]],
    bubble:   [[0, 0.85, 1, 0.98, 0], [0.12, 0.85, 1, 0.98, 0.9], [0.85, 0.9, 1, 1, 0.8], [1, 1, 1, 1, 0]],
    flash:    [[0, 1, 1, 0.96, 1], [0.35, 1, 0.88, 0.5, 0.75], [1, 1, 0.5, 0.1, 0]],
    nitro:    [[0, 1, 1, 0.93, 1], [0.12, 1, 0.9, 0.42, 1], [0.35, 1, 0.52, 0.05, 0.92], [0.65, 0.72, 0.14, 0.02, 0.7], [1, 0.16, 0.07, 0.05, 0]],
    sodium:   [[0, 1, 1, 0.95, 1], [0.2, 1, 0.92, 0.4, 1], [0.5, 1, 0.66, 0.06, 0.9], [0.78, 0.95, 0.42, 0.04, 0.55], [1, 0.8, 0.5, 0.3, 0]],
    hydrogen: [[0, 1, 1, 1, 1], [0.2, 0.82, 0.94, 1, 0.92], [0.5, 0.45, 0.7, 1, 0.7], [0.8, 0.28, 0.45, 0.95, 0.38], [1, 0.3, 0.4, 0.8, 0]],
    hflash:   [[0, 1, 1, 1, 1], [0.35, 0.8, 0.93, 1, 0.7], [1, 0.35, 0.55, 1, 0]],
    ember:    [[0, 1, 0.95, 0.65, 1], [0.4, 1, 0.55, 0.06, 1], [1, 0.75, 0.12, 0, 0]],
    tint:     [[0, 1, 1, 1, 0], [0.1, 1, 1, 1, 0.9], [0.55, 1, 1, 1, 0.6], [1, 1, 1, 1, 0]],
    glint:    [[0, 1, 1, 1, 1], [0.5, 1, 1, 1, 0.8], [1, 1, 1, 1, 0]]
  };
  function buildRamps() {
    var names = Object.keys(rampDefs);
    lut = new Float32Array(names.length * LUT_N * 4);
    for (var i = 0; i < names.length; i++) {
      RAMP[names[i]] = i;
      var s = rampDefs[names[i]];
      for (var j = 0; j < LUT_N; j++) {
        var t = j / (LUT_N - 1), k = 0;
        while (k < s.length - 2 && t > s[k + 1][0]) k++;
        var a = s[k], b = s[k + 1], u = (t - a[0]) / (b[0] - a[0]);
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        for (var c = 0; c < 4; c++) lut[(i * LUT_N + j) * 4 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * u;
      }
    }
  }

  // ---------------------------------------------------------------- shaders
  var FOG_GLSL = [
    'uniform vec3 uFogColor; uniform vec3 uFog;',       // near, far, density
    'float fogAmt(float d){',
    '  if (uFog.z > 0.0) return 1.0 - exp(-uFog.z*uFog.z*d*d);',
    '  return clamp((d - uFog.x)/max(uFog.y - uFog.x, 0.001), 0.0, 1.0);',
    '}'].join('\n');

  var P_VERT = [
    'attribute vec4 aCol; attribute vec3 aDat;',        // size (m), rotation, tile
    'uniform float uHalfH;',
    'varying vec4 vCol; varying vec3 vRot; varying float vDist;',
    'void main(){',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  float depth = max(-mv.z, 0.05);',
    '  float ps = aDat.x * uHalfH * projectionMatrix[1][1] / depth;',
    '  float frac = ps / (2.0 * uHalfH);',
    '  vCol = aCol;',
    '  vCol.a *= smoothstep(0.35, 1.0, depth) * (1.0 - 0.75 * smoothstep(0.45, 1.6, frac));',
    '  gl_PointSize = min(ps, min(uHalfH * 1.2, 640.0));',
    '  vRot = vec3(cos(aDat.y), sin(aDat.y), aDat.z);',
    '  vDist = depth;',
    '  if (vCol.a < 0.004) { gl_PointSize = 0.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }',
    '}'].join('\n');

  var P_FRAG = [
    'uniform sampler2D uMap; uniform float uOcc;',
    'varying vec4 vCol; varying vec3 vRot; varying float vDist;',
    FOG_GLSL,
    'void main(){',
    '  vec2 p = gl_PointCoord - 0.5;',
    '  p = vec2(vRot.x*p.x - vRot.y*p.y, vRot.y*p.x + vRot.x*p.y);',
    '  p = clamp(p + 0.5, 0.01, 0.99);',
    '  vec2 tile = vec2(mod(vRot.z, 2.0), floor(vRot.z * 0.5 + 0.01));',
    '  vec4 t = texture2D(uMap, (p + tile) * 0.5);',
    '  float a = t.r * vCol.a;',
    '  if (a < 0.004) discard;',
    '  vec3 c = vCol.rgb * (0.55 + 0.55 * t.g);',
    '  float f = fogAmt(vDist);',
    '  c = mix(c, uFogColor, f);',
    '  a *= 1.0 - f * 0.45;',
    '  gl_FragColor = vec4(c * a, a * uOcc);',
    '}'].join('\n');

  var L_VERT = [
    'attribute vec4 aCol; attribute float aSide;',
    'varying vec4 vCol; varying float vSide; varying float vDist;',
    'void main(){',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  vDist = max(-mv.z, 0.0);',
    '  vCol = aCol; vCol.a *= smoothstep(0.25, 0.9, vDist);',
    '  vSide = aSide;',
    '}'].join('\n');

  var L_FRAG = [
    'uniform float uOcc;',
    'varying vec4 vCol; varying float vSide; varying float vDist;',
    FOG_GLSL,
    'void main(){',
    '  float e = clamp(1.0 - abs(vSide), 0.0, 1.0);',
    '  float a = vCol.a * e * (2.0 - e);',
    '  float f = fogAmt(vDist);',
    '  vec3 c = mix(vCol.rgb, uFogColor, f * 0.7);',
    '  a *= 1.0 - f * 0.4;',
    '  gl_FragColor = vec4(c * a, a * uOcc);',
    '}'].join('\n');

  var S_VERT = [
    'varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying float vDist;',
    'void main(){',
    '  vUv = uv * 2.0 - 1.0;',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
    '  vN = normalize(normalMatrix * normal); vV = -mv.xyz;',
    '  vDist = max(-mv.z, 0.0);',
    '  gl_Position = projectionMatrix * mv;',
    '}'].join('\n');

  var S_FRAG = [
    'uniform vec3 uColor; uniform float uAlpha; uniform float uShell;',
    'varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying float vDist;',
    FOG_GLSL,
    'void main(){',
    '  float m;',
    '  if (uShell > 0.5) {',
    '    float r = 1.0 - abs(dot(normalize(vN), normalize(vV)));',
    '    m = r * r * r;',
    '  } else {',
    '    float d = length(vUv);',
    '    m = smoothstep(0.55, 0.93, d) * (1.0 - smoothstep(0.93, 1.0, d));',
    '  }',
    '  float a = m * uAlpha * smoothstep(0.5, 2.5, vDist) * (1.0 - fogAmt(vDist) * 0.7);',
    '  if (a < 0.004) discard;',
    '  gl_FragColor = vec4(uColor * a, a * 0.55);',
    '}'].join('\n');

  function premultiplied(params) {
    params.transparent = true;
    params.depthWrite = false;
    params.blending = THREE.CustomBlending;
    params.blendEquation = THREE.AddEquation;
    params.blendSrc = THREE.OneFactor;
    params.blendDst = THREE.OneMinusSrcAlphaFactor;
    return new THREE.ShaderMaterial(params);
  }
  function shared(extra) {
    extra.uHalfH = fogU.uHalfH; extra.uFogColor = fogU.uFogColor; extra.uFog = fogU.uFog;
    return extra;
  }
  function dynAttr(arr, size) {
    var a = new THREE.BufferAttribute(arr, size);
    a.setUsage(THREE.DynamicDrawUsage);
    return a;
  }
  function upload(attr, n) {
    if (attr.updateRange) attr.updateRange.count = n * attr.itemSize;
    attr.needsUpdate = true;
  }

  // ---------------------------------------------------------------- particle pools
  var F_COLLIDE = 1, F_DIE = 2, F_POP = 4;
  function Pool(max, occ, map, order) {
    this.max = max; this.n = 0; this.over = 0;
    var names = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'age', 'life', 's0', 's1', 'rot', 'vrot', 'drag', 'grav', 'turb', 'phase', 'r', 'g', 'b', 'a'];
    this.fields = [];
    for (var i = 0; i < names.length; i++) this.fields.push(this[names[i]] = new Float32Array(max));
    this.ramp = new Uint8Array(max); this.tile = new Uint8Array(max); this.flags = new Uint8Array(max);
    this.fields.push(this.ramp, this.tile, this.flags);
    var g = this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.dat = new Float32Array(max * 3);
    g.setAttribute('position', this.aPos = dynAttr(this.pos, 3));
    g.setAttribute('aCol', this.aCol = dynAttr(this.col, 4));
    g.setAttribute('aDat', this.aDat = dynAttr(this.dat, 3));
    g.setDrawRange(0, 0);
    var mat = premultiplied({ uniforms: shared({ uMap: { value: map }, uOcc: { value: occ } }), vertexShader: P_VERT, fragmentShader: P_FRAG });
    this.mesh = new THREE.Points(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }
  // returns a slot index with neutral defaults; caller sets what differs
  Pool.prototype.add = function (x, y, z, vx, vy, vz, life, s0, s1, ramp, tile) {
    var i;
    if (this.n < this.max) i = this.n++;
    else { i = this.over; this.over = (this.over + 7) % this.max; }
    this.x[i] = x; this.y[i] = y; this.z[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.age[i] = 0; this.life[i] = life; this.s0[i] = s0; this.s1[i] = s1;
    this.rot[i] = R() * TAU; this.vrot[i] = (R() - 0.5) * 2;
    this.drag[i] = 0; this.grav[i] = 0; this.turb[i] = 0; this.phase[i] = R() * TAU;
    this.r[i] = 1; this.g[i] = 1; this.b[i] = 1; this.a[i] = 1;
    this.ramp[i] = ramp; this.tile[i] = tile; this.flags[i] = 0;
    return i;
  };
  Pool.prototype.update = function (dt) {
    var f = this.fields, nf = f.length, i = 0, k;
    var pos = this.pos, col = this.col, dat = this.dat;
    while (i < this.n) {
      var age = this.age[i] + dt;
      var dead = age >= this.life[i];
      if (!dead) {
        this.age[i] = age;
        var damp = 1 / (1 + this.drag[i] * dt);
        var vx = this.vx[i] * damp, vy = (this.vy[i] - this.grav[i] * dt) * damp, vz = this.vz[i] * damp;
        var x = this.x[i], y = this.y[i], z = this.z[i], tb = this.turb[i];
        if (tb !== 0) {
          var ph = this.phase[i], k2 = tb * dt;
          vx += Math.sin(y * 2.3 + time * 6.1 + ph) * k2;
          vy += Math.sin(z * 2.1 + time * 5.3 + ph * 1.7) * k2 * 0.6;
          vz += Math.cos(x * 2.2 + time * 5.7 + ph * 2.3) * k2;
        }
        x += vx * dt; y += vy * dt; z += vz * dt;
        var fl = this.flags[i];
        if (fl & F_COLLIDE) {
          var h = groundAt(x, z);
          if (y < h + 0.03) {
            if (fl & F_DIE) {
              dead = true;
              if ((fl & F_POP) && R() < 0.12) popDroplet(x, h, z);
            } else {
              y = h + 0.03; vy = vy < 0 ? -vy * 0.35 : vy; vx *= 0.7; vz *= 0.7;
            }
          }
        }
        this.x[i] = x; this.y[i] = y; this.z[i] = z;
        this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
      }
      if (dead) {
        var last = --this.n;
        if (i !== last) for (k = 0; k < nf; k++) f[k][i] = f[k][last];
        continue;       // re-process slot i (the moved particle has not been stepped yet)
      }
      var t = age / this.life[i];
      var li = (this.ramp[i] * LUT_N + ((t * (LUT_N - 1) + 0.5) | 0)) * 4;
      var i3 = i * 3, i4 = i * 4;
      pos[i3] = this.x[i]; pos[i3 + 1] = this.y[i]; pos[i3 + 2] = this.z[i];
      col[i4] = lut[li] * this.r[i]; col[i4 + 1] = lut[li + 1] * this.g[i];
      col[i4 + 2] = lut[li + 2] * this.b[i]; col[i4 + 3] = lut[li + 3] * this.a[i];
      var grow = 1 - (1 - t) * (1 - t);
      dat[i3] = this.s0[i] + (this.s1[i] - this.s0[i]) * grow;
      this.rot[i] += this.vrot[i] * dt;
      dat[i3 + 1] = this.rot[i]; dat[i3 + 2] = this.tile[i];
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    if (this.n) { upload(this.aPos, this.n); upload(this.aCol, this.n); upload(this.aDat, this.n); }
  };

  var glow = null, solid = null;
  var T_SOFT = 0, T_PUFF = 1, T_BUB = 2, T_DROP = 3;
  function popDroplet(x, y, z) {
    var i = solid.add(x, y + 0.05, z, rr(-0.8, 0.8), rr(1, 2.4), rr(-0.8, 0.8), rr(0.2, 0.4), 0.09, 0.05, RAMP.foam, T_DROP);
    solid.grav[i] = 12;
  }

  // ---------------------------------------------------------------- instanced shards
  // chunks: tumbling lit rocks. streaks: unlit slivers stretched along velocity (sparks).
  function Debris(max, streak, geo, mat) {
    this.max = max; this.n = 0; this.over = 0; this.streak = streak;
    var names = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'age', 'life', 'size', 'ax', 'ay', 'az', 'ang', 'spin', 'grav', 'r', 'g', 'b'];
    this.fields = [];
    for (var i = 0; i < names.length; i++) this.fields.push(this[names[i]] = new Float32Array(max));
    var m = this.mesh = new THREE.InstancedMesh(geo, mat, max);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    tmpColor.set(0xffffff);
    for (i = 0; i < max; i++) m.setColorAt(i, tmpColor);
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.count = 0;
  }
  Debris.prototype.add = function (x, y, z, vx, vy, vz, life, size, grav, r, g, b) {
    var i;
    if (this.n < this.max) i = this.n++;
    else { i = this.over; this.over = (this.over + 3) % this.max; }
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.age[i] = 0; this.life[i] = life; this.size[i] = size; this.grav[i] = grav;
    var ax = R() - 0.5, ay = R() - 0.5, az = R() - 0.5, l = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
    this.ax[i] = ax / l; this.ay[i] = ay / l; this.az[i] = az / l;
    this.ang[i] = R() * TAU; this.spin[i] = rr(4, 14);
    this.r[i] = r; this.g[i] = g; this.b[i] = b;
  };
  Debris.prototype.update = function (dt) {
    var f = this.fields, nf = f.length, i = 0, k;
    var m = this.mesh, mat = m.instanceMatrix.array, col = m.instanceColor.array;
    var cam = CC.camera;
    while (i < this.n) {
      var age = this.age[i] + dt;
      if (age >= this.life[i]) {
        var last = --this.n;
        if (i !== last) for (k = 0; k < nf; k++) f[k][i] = f[k][last];
        continue;
      }
      this.age[i] = age;
      var vx = this.vx[i], vy = this.vy[i] - this.grav[i] * dt, vz = this.vz[i];
      var x = this.x[i] + vx * dt, y = this.y[i] + vy * dt, z = this.z[i] + vz * dt;
      var h = groundAt(x, z), sz = this.size[i];
      var rest = this.streak ? 0.02 : sz * 0.4;
      if (y < h + rest) {
        y = h + rest;
        vy = vy < -1.2 ? -vy * 0.34 : 0;
        vx *= 0.62; vz *= 0.62; this.spin[i] *= 0.55;
      }
      this.x[i] = x; this.y[i] = y; this.z[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
      var left = 1 - age / this.life[i];
      var fade = left < 0.3 ? left / 0.3 : 1;
      var near = 1;
      if (cam) {
        var dx = x - cam.position.x, dy = y - cam.position.y, dz = z - cam.position.z;
        var d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 1) near = d2 < 0.16 ? 0 : (d2 - 0.16) / 0.84;
      }
      var o = i * 16;
      if (this.streak) {
        var sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
        var ux = 0, uy = 1, uz = 0;
        if (sp > 0.001) { ux = vx / sp; uy = vy / sp; uz = vz / sp; }
        // side = u x up (or x axis when u is vertical), third = u x side
        var sx = -uz, sy = 0, szz = ux, sl = Math.sqrt(sx * sx + szz * szz);
        if (sl < 0.001) { sx = 1; szz = 0; sl = 1; }
        sx /= sl; szz /= sl;
        var tx = uy * szz - uz * sy, ty = uz * sx - ux * szz, tz = ux * sy - uy * sx;
        var w = sz * fade * near, len = (sz + Math.min(sp, 30) * 0.028) * fade * near;
        mat[o] = sx * w; mat[o + 1] = sy * w; mat[o + 2] = szz * w; mat[o + 3] = 0;
        mat[o + 4] = ux * len; mat[o + 5] = uy * len; mat[o + 6] = uz * len; mat[o + 7] = 0;
        mat[o + 8] = tx * w; mat[o + 9] = ty * w; mat[o + 10] = tz * w; mat[o + 11] = 0;
        mat[o + 12] = x; mat[o + 13] = y; mat[o + 14] = z; mat[o + 15] = 1;
      } else {
        this.ang[i] += this.spin[i] * dt;
        tmpAxis.set(this.ax[i], this.ay[i], this.az[i]);
        tmpQ.setFromAxisAngle(tmpAxis, this.ang[i]);
        var s = sz * fade * near;
        tmpS.set(s, s * 0.75, s);
        tmpV3.set(x, y, z);
        tmpM.compose(tmpV3, tmpQ, tmpS);
        tmpM.toArray(mat, o);
      }
      col[i * 3] = this.r[i]; col[i * 3 + 1] = this.g[i]; col[i * 3 + 2] = this.b[i];
      i++;
    }
    m.count = this.n;
    if (this.n) { upload(m.instanceMatrix, this.n); upload(m.instanceColor, this.n); }
  };
  var chunks = null, streaks = null;

  // ---------------------------------------------------------------- ribbons (lightning, beams)
  var BOLTS = 72, MAIN = 32, BR = 4, BRSEG = 8;
  var MAXSEG = BOLTS * (MAIN + BR * BRSEG) * 2;
  var bolts = [], ribbon = null, rPos, rCol, rSide, rAPos, rACol, rASide, rv = 0, ribbonDrawn = 0;

  function makeBolt() {
    return { on: false, beam: false, age: 0, life: 0, jit: 0, width: 0.1, r: 1, g: 1, b: 1, nb: 0, amp: 1,
      ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0,
      main: new Float32Array((MAIN + 1) * 3), br: new Float32Array(BR * (BRSEG + 1) * 3) };
  }
  function displace(p, off, n, ax, ay, az, bx, by, bz, amp) {
    p[off] = ax; p[off + 1] = ay; p[off + 2] = az;
    p[off + n * 3] = bx; p[off + n * 3 + 1] = by; p[off + n * 3 + 2] = bz;
    for (var step = n; step > 1; step >>= 1) {
      var half = step >> 1;
      for (var i = half; i < n; i += step) {
        var a = off + (i - half) * 3, b = off + (i + half) * 3, m = off + i * 3;
        p[m] = (p[a] + p[b]) * 0.5 + (R() - 0.5) * amp;
        p[m + 1] = (p[a + 1] + p[b + 1]) * 0.5 + (R() - 0.5) * amp;
        p[m + 2] = (p[a + 2] + p[b + 2]) * 0.5 + (R() - 0.5) * amp;
      }
      amp *= 0.55;
    }
  }
  function jitter(o) {
    var dx = o.bx - o.ax, dy = o.by - o.ay, dz = o.bz - o.az;
    var len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    var amp = Math.min(len * 0.2, 2.2) * o.amp;
    displace(o.main, 0, MAIN, o.ax, o.ay, o.az, o.bx, o.by, o.bz, amp);
    for (var j = 0; j < o.nb; j++) {
      var s = (3 + Math.floor(R() * (MAIN - 8))) * 3;
      var sx = o.main[s], sy = o.main[s + 1], sz = o.main[s + 2];
      var bl = len * rr(0.12, 0.3), inv = len > 0.001 ? 1 / len : 0;
      var ex = sx + (dx * inv * 0.6 + rr(-0.9, 0.9)) * bl;
      var ey = sy + (dy * inv * 0.6 + rr(-0.9, 0.9)) * bl;
      var ez = sz + (dz * inv * 0.6 + rr(-0.9, 0.9)) * bl;
      displace(o.br, j * (BRSEG + 1) * 3, BRSEG, sx, sy, sz, ex, ey, ez, bl * 0.35);
    }
  }
  function vert(x, y, z, r, g, b, a, side) {
    var i3 = rv * 3, i4 = rv * 4;
    rPos[i3] = x; rPos[i3 + 1] = y; rPos[i3 + 2] = z;
    rCol[i4] = r; rCol[i4 + 1] = g; rCol[i4 + 2] = b; rCol[i4 + 3] = a;
    rSide[rv] = side; rv++;
  }
  var camX = 0, camY = 1.6, camZ = 0;
  var sideX = 0, sideY = 0, sideZ = 0;
  // camera facing half-width vector at point k of a polyline
  function sideAt(p, off, n, k, width) {
    var a = off + (k > 0 ? k - 1 : 0) * 3, b = off + (k < n ? k + 1 : n) * 3, m = off + k * 3;
    var tx = p[b] - p[a], ty = p[b + 1] - p[a + 1], tz = p[b + 2] - p[a + 2];
    var vx = camX - p[m], vy = camY - p[m + 1], vz = camZ - p[m + 2];
    var cx = ty * vz - tz * vy, cy = tz * vx - tx * vz, cz = tx * vy - ty * vx;
    var l = Math.sqrt(cx * cx + cy * cy + cz * cz);
    var d = Math.sqrt(vx * vx + vy * vy + vz * vz);
    var w = l > 1e-6 ? width * Math.min(1, 0.12 + d / 6) / l : 0;    // thinner near the eye
    sideX = cx * w; sideY = cy * w; sideZ = cz * w;
  }
  function strip(p, off, n, width, endScale, r, g, b, a) {
    sideAt(p, off, n, 0, width);
    var lx = sideX, ly = sideY, lz = sideZ;
    for (var k = 0; k < n; k++) {
      sideAt(p, off, n, k + 1, width * (1 + (endScale - 1) * (k + 1) / n));
      var i = off + k * 3, j = i + 3;
      var x0 = p[i], y0 = p[i + 1], z0 = p[i + 2], x1 = p[j], y1 = p[j + 1], z1 = p[j + 2];
      vert(x0 - lx, y0 - ly, z0 - lz, r, g, b, a, -1);
      vert(x0 + lx, y0 + ly, z0 + lz, r, g, b, a, 1);
      vert(x1 + sideX, y1 + sideY, z1 + sideZ, r, g, b, a, 1);
      vert(x0 - lx, y0 - ly, z0 - lz, r, g, b, a, -1);
      vert(x1 + sideX, y1 + sideY, z1 + sideZ, r, g, b, a, 1);
      vert(x1 - sideX, y1 - sideY, z1 - sideZ, r, g, b, a, -1);
      lx = sideX; ly = sideY; lz = sideZ;
    }
  }
  function updateRibbons(dt) {
    rv = 0;
    var i, j, o;
    // glow layers first for every bolt, then white cores on top
    for (i = 0; i < BOLTS; i++) {
      o = bolts[i];
      if (!o.on) continue;
      o.age += dt;
      if (o.age >= o.life) { o.on = false; continue; }
      if (!o.beam) { o.jit -= dt; if (o.jit <= 0) { jitter(o); o.jit = 0.045; } }
    }
    for (var layer = 0; layer < 2; layer++) {
      for (i = 0; i < BOLTS; i++) {
        o = bolts[i];
        if (!o.on) continue;
        var t = o.age / o.life;
        var a = 1 - t * t;
        if (!o.beam) a *= 0.75 + R() * 0.25;
        var w = layer === 0 ? o.width * 3.4 : o.width * 0.9;
        if (o.beam) w *= 1 - t * 0.7;
        var r = o.r, g = o.g, b = o.b, al = a * 0.8;
        if (layer === 1) { r = 0.6 + 0.4 * o.r; g = 0.6 + 0.4 * o.g; b = 0.6 + 0.4 * o.b; r += (1 - r) * 0.7; g += (1 - g) * 0.7; b += (1 - b) * 0.7; al = a; }
        strip(o.main, 0, MAIN, w, o.beam ? 1 : 0.7, r, g, b, al);
        for (j = 0; j < o.nb; j++) strip(o.br, j * (BRSEG + 1) * 3, BRSEG, w * 0.55, 0.15, r, g, b, al * 0.75);
      }
    }
    ribbon.geometry.setDrawRange(0, rv);
    ribbon.visible = rv > 0;
    if (rv) { upload(rAPos, rv); upload(rACol, rv); upload(rASide, rv); }
    ribbonDrawn = rv;
  }
  function freeBolt() {
    var best = bolts[0], bt = -1;
    for (var i = 0; i < BOLTS; i++) {
      var o = bolts[i];
      if (!o.on) return o;
      var t = o.age / o.life;
      if (t > bt) { bt = t; best = o; }
    }
    return best;
  }
  function startBolt(a, b, isBeam, color, width, life, branches) {
    if (!ready || !a || !b || !okXYZ(a.x, a.y, a.z) || !okXYZ(b.x, b.y, b.z)) return;
    var o = freeBolt();
    o.on = true; o.beam = isBeam; o.age = 0; o.life = Math.max(0.02, life); o.jit = 0; o.width = width; o.nb = branches;
    o.ax = a.x; o.ay = a.y; o.az = a.z; o.bx = b.x; o.by = b.y; o.bz = b.z;
    parseColor(color, 0x6fd8ff);
    o.r = colR; o.g = colG; o.b = colB;
    if (isBeam) {
      for (var i = 0; i <= MAIN; i++) {
        var u = i / MAIN;
        o.main[i * 3] = o.ax + (o.bx - o.ax) * u;
        o.main[i * 3 + 1] = o.ay + (o.by - o.ay) * u;
        o.main[i * 3 + 2] = o.az + (o.bz - o.az) * u;
      }
    }
  }
  fx.bolt = function (a, b, opt) {
    var color = opt && opt.color, width = num(opt && opt.width, 0.09), life = num(opt && opt.life, 0.16);
    var br = Math.max(0, Math.min(BR, num(opt && opt.branches, 2) | 0));
    startBolt(a, b, false, color, width, life, br);
    if (ready && b && R() < 0.5) sparkBurst(b.x, b.y, b.z, 2, 0xcff4ff, 5);
  };
  fx.beam = function (a, b, color, life) {
    startBolt(a, b, true, color, 0.06, num(life, 0.12), 0);
  };

  // ---------------------------------------------------------------- shock rings and shells
  var shocks = [], SHOCKS = 16;
  function makeShock(shell, geo) {
    var mat = premultiplied({
      uniforms: shared({ uColor: { value: new THREE.Color() }, uAlpha: { value: 0 }, uShell: { value: shell ? 1 : 0 } }),
      vertexShader: S_VERT, fragmentShader: S_FRAG, side: shell ? THREE.FrontSide : THREE.DoubleSide
    });
    var m = new THREE.Mesh(geo, mat);
    m.visible = false; m.renderOrder = 9; m.frustumCulled = false;
    return { mesh: m, on: false, shell: shell, age: 0, life: 1, r0: 0, r1: 1, a: 1 };
  }
  function shock(shell, x, y, z, r0, r1, life, color, alpha, delay) {
    var best = null, bt = -1e9;
    for (var i = 0; i < SHOCKS; i++) {
      var s = shocks[i];
      if (s.shell !== shell) continue;
      if (!s.on) { best = s; break; }
      var t = s.age / s.life;
      if (t > bt) { bt = t; best = s; }
    }
    best.on = true; best.age = -(delay || 0); best.life = life; best.r0 = r0; best.r1 = r1; best.a = alpha;
    best.mesh.position.set(x, y, z);
    best.mesh.material.uniforms.uColor.value.set(color);
    best.mesh.visible = false;
  }
  function updateShocks(dt) {
    for (var i = 0; i < SHOCKS; i++) {
      var s = shocks[i];
      if (!s.on) continue;
      s.age += dt;
      if (s.age < 0) continue;
      var t = s.age / s.life;
      if (t >= 1) { s.on = false; s.mesh.visible = false; continue; }
      var e = 1 - (1 - t) * (1 - t) * (1 - t);
      var r = Math.max(0.01, s.r0 + (s.r1 - s.r0) * e);
      s.mesh.scale.set(r, r, r);
      s.mesh.material.uniforms.uAlpha.value = s.a * (1 - t) * (1 - t * 0.3);
      s.mesh.visible = true;
    }
  }

  // ---------------------------------------------------------------- lights
  var lights = [];
  fx.flashLight = function (x, y, z, color, intensity, life) {
    if (!ready || !okXYZ(x, y, z)) return;
    intensity = num(intensity, 2);
    life = Math.max(0.02, num(life, 0.2));
    var best = null, bv = 1e9;
    for (var i = 0; i < 4; i++) {
      var l = lights[i];
      var cur = l.age < l.life ? l.peak * (1 - l.age / l.life) : 0;
      if (cur < bv) { bv = cur; best = l; }
    }
    if (bv > intensity * 1.5) return;
    best.age = 0; best.life = life; best.peak = intensity;
    best.light.position.set(x, y, z);
    parseColor(color, 0xffaa55);
    best.light.color.setRGB(colR, colG, colB);
    best.light.distance = Math.min(40, 7 + intensity * 4);
    best.light.intensity = intensity;
  };
  function updateLights(dt) {
    for (var i = 0; i < 4; i++) {
      var l = lights[i];
      if (l.age >= l.life) { l.light.intensity = 0; continue; }
      l.age += dt;
      var k = Math.max(0, 1 - l.age / l.life);
      l.light.intensity = l.peak * k * k;
    }
  }

  // ---------------------------------------------------------------- damage numbers
  var numbers = [], NUMS = 16, numNext = 0;
  function makeNumber() {
    var c = document.createElement('canvas');
    c.width = 192; c.height = 96;
    var tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    var mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false });
    var s = new THREE.Sprite(mat);
    s.visible = false; s.renderOrder = 30;
    return { sprite: s, ctx: c.getContext('2d'), tex: tex, on: false, age: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0, big: 1 };
  }
  fx.damageNumber = function (x, y, z, n, color) {
    if (!ready || !okXYZ(x, y, z)) return;
    var d = numbers[numNext];
    numNext = (numNext + 1) % NUMS;
    var text = typeof n === 'number' ? String(Math.max(1, Math.round(n)) || 0) : String(n);
    var css = typeof color === 'number' ? '#' + ('000000' + (color >>> 0).toString(16)).slice(-6) : (color || '#ffffff');
    var g = d.ctx;
    if (g) {
      g.clearRect(0, 0, 192, 96);
      g.font = '900 68px "Arial Black", Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = '#15323b';
      g.strokeText(text, 96, 50);
      g.fillStyle = css;
      g.fillText(text, 96, 50);
      d.tex.needsUpdate = true;
    }
    d.on = true; d.age = 0; d.x = x + rr(-0.25, 0.25); d.y = y; d.z = z + rr(-0.25, 0.25);
    d.vx = rr(-0.5, 0.5); d.vz = rr(-0.5, 0.5);
    d.big = 1 + Math.min(0.7, (+n || 0) / 60);
  };
  function updateNumbers(dt) {
    var cam = CC.camera;
    for (var i = 0; i < NUMS; i++) {
      var d = numbers[i];
      if (!d.on) continue;
      d.age += dt;
      if (d.age >= 0.9) { d.on = false; d.sprite.visible = false; continue; }
      var y = d.y + 1.5 * d.age - 0.8 * d.age * d.age;
      var x = d.x + d.vx * d.age, z = d.z + d.vz * d.age;
      var dist = 10;
      if (cam) {
        var dx = x - cam.position.x, dy = y - cam.position.y, dz = z - cam.position.z;
        dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      }
      var s = Math.max(0.05, Math.min(2.6, dist * 0.075)) * d.big;
      var pop = d.age < 0.1 ? 0.6 + d.age * 6 : d.age < 0.2 ? 1.2 - (d.age - 0.1) * 2 : 1;
      d.sprite.position.set(x, y, z);
      d.sprite.scale.set(s * pop, s * pop * 0.5, 1);
      d.sprite.material.opacity = d.age > 0.6 ? Math.max(0, (0.9 - d.age) / 0.3) : 1;
      d.sprite.visible = dist > 0.6;
    }
  }

  // ---------------------------------------------------------------- screen shake
  var trauma = 0;
  fx.shake = function (amount) {
    amount = num(amount, 0);
    if (amount > 0) trauma = Math.min(1, Math.max(trauma, amount)); // never adds up: many small shakes at once stay small
  };
  fx.shakeOffset = function (out) {
    out = out || { x: 0, y: 0, z: 0 };
    var s = CC.settings && CC.settings.shake; if (!(s >= 0)) s = 0.15;
    var k = trauma * trauma * 0.22 * s * (reduced ? 0.15 : 1);
    out.x = k * (Math.sin(time * 53) * 0.6 + Math.sin(time * 31.7 + 1.3) * 0.4);
    out.y = k * (Math.sin(time * 47.3 + 2.1) * 0.6 + Math.sin(time * 27.1 + 4) * 0.4);
    out.z = k * Math.sin(time * 39.9 + 0.7) * 0.5;
    return out;
  };

  // ---------------------------------------------------------------- emitters
  var flameTick = 0, sprayTick = 0;

  fx.flame = function (pos, vel, size) {
    if (!ready || !pos || !okXYZ(pos.x, pos.y, pos.z)) return;
    var s = num(size, 0.5);
    var vx = num(vel && vel.x, 0), vy = num(vel && vel.y, 0), vz = num(vel && vel.z, 0);
    var x = pos.x, y = pos.y, z = pos.z, j = s * 0.18, i, ahead = R() / 60;
    flameTick++;
    // body: orange tongues
    i = glow.add(x + rr(-j, j) + vx * ahead, y + rr(-j, j) + vy * ahead, z + rr(-j, j) + vz * ahead,
      vx * rr(0.85, 1.1) + rr(-0.6, 0.6), vy * rr(0.85, 1.1) + rr(-0.3, 0.8), vz * rr(0.85, 1.1) + rr(-0.6, 0.6),
      rr(0.34, 0.55), s * 0.55, s * rr(1.7, 2.3), RAMP.fire, T_PUFF);
    glow.drag[i] = 2.2; glow.grav[i] = -5; glow.turb[i] = 9; glow.vrot[i] = rr(-5, 5);
    // hot core
    i = glow.add(x, y, z, vx, vy, vz, rr(0.14, 0.24), s * 0.35, s * 0.95, RAMP.fireCore, flameTick & 1 ? T_SOFT : T_PUFF);
    glow.drag[i] = 1.8; glow.grav[i] = -3; glow.turb[i] = 5;
    // smoke that shows up where the flame dies
    if (flameTick % 3 === 0 && quality() === 1) {
      i = solid.add(x, y, z, vx * 0.85 + rr(-0.5, 0.5), vy * 0.85 + rr(0, 0.6), vz * 0.85 + rr(-0.5, 0.5),
        rr(0.9, 1.4), s * 0.5, s * rr(2.4, 3.2), RAMP.fireSmoke, T_PUFF);
      solid.drag[i] = 2.3; solid.grav[i] = -2.6; solid.turb[i] = 3;
    }
    if (R() < 0.07) {
      i = glow.add(x, y, z, vx * 0.7 + rr(-1.5, 1.5), vy * 0.7 + rr(0, 2), vz * 0.7 + rr(-1.5, 1.5),
        rr(0.4, 0.8), 0.07, 0.03, RAMP.ember, T_SOFT);
      glow.drag[i] = 1.5; glow.grav[i] = -1.5; glow.turb[i] = 14;
    }
  };

  fx.spray = function (pos, vel, size) {
    if (!ready || !pos || !okXYZ(pos.x, pos.y, pos.z)) return;
    var s = num(size, 0.25);
    var vx = num(vel && vel.x, 0), vy = num(vel && vel.y, 0), vz = num(vel && vel.z, 0);
    var i, n = quality() === 1 ? 4 : 2;
    var G = CC.G || 14;
    sprayTick++;
    // coherent core: beads spaced along one frame of travel
    for (var k = 0; k < n; k++) {
      var t = (k + R() * 0.6) / n / 60;
      i = solid.add(pos.x + vx * t + rr(-0.02, 0.02), pos.y + vy * t + rr(-0.02, 0.02), pos.z + vz * t + rr(-0.02, 0.02),
        vx + rr(-0.25, 0.25), vy + rr(-0.25, 0.25), vz + rr(-0.25, 0.25),
        rr(0.45, 0.6), s * rr(0.75, 1), s * rr(1.3, 1.8), RAMP.water, T_DROP);
      solid.grav[i] = G; solid.drag[i] = 0.25;
      solid.flags[i] = F_COLLIDE | F_DIE | (k === 0 ? F_POP : 0);
    }
    // white foam streak inside, loose drops and mist around
    i = glow.add(pos.x, pos.y, pos.z, vx, vy, vz, 0.2, s * 0.35, s * 0.7, RAMP.mist, T_SOFT);
    glow.grav[i] = G;
    if (sprayTick % 2 === 0) {
      i = solid.add(pos.x, pos.y, pos.z, vx * 0.9 + rr(-2, 2), vy * 0.9 + rr(-1, 2), vz * 0.9 + rr(-2, 2),
        rr(0.3, 0.7), s * 0.3, s * 0.15, RAMP.foam, T_DROP);
      solid.grav[i] = G; solid.drag[i] = 0.8; solid.flags[i] = F_COLLIDE | F_DIE;
    }
    if (sprayTick % 4 === 0) {
      i = solid.add(pos.x, pos.y, pos.z, vx * 0.75, vy * 0.75, vz * 0.75, rr(0.4, 0.65), s, s * 4, RAMP.mist, T_PUFF);
      solid.drag[i] = 1.4; solid.grav[i] = 5;
    }
  };

  fx.smoke = function (pos, vel, size, dark) {
    if (!ready || !pos || !okXYZ(pos.x, pos.y, pos.z)) return;
    var s = num(size, 0.6);
    var i = solid.add(pos.x, pos.y, pos.z,
      num(vel && vel.x, 0) + rr(-0.3, 0.3), num(vel && vel.y, 0) + rr(0, 0.4), num(vel && vel.z, 0) + rr(-0.3, 0.3),
      rr(1.3, 2.3), s * 0.6, s * rr(2.2, 3), dark ? RAMP.smokeDark : RAMP.smoke, T_PUFF);
    solid.drag[i] = 1.4; solid.grav[i] = -1.8; solid.turb[i] = 1.6;
  };

  fx.steam = function (x, y, z, amount) {
    if (!ready || !okXYZ(x, y, z)) return;
    var a = Math.max(0, num(amount, 1));
    var n = count(Math.min(22, 1 + a * 6)), spread = Math.min(2.2, 0.2 + Math.sqrt(a) * 0.4);
    for (var k = 0; k < n; k++) {
      var i = solid.add(x + rr(-spread, spread), y + rr(0, 0.3), z + rr(-spread, spread),
        rr(-0.6, 0.6), rr(0.8, 2.6), rr(-0.6, 0.6),
        rr(1, 2.2), rr(0.3, 0.6), rr(1.2, 2.4), RAMP.steam, T_PUFF);
      solid.drag[i] = 0.9; solid.grav[i] = -1.5; solid.turb[i] = 2.5;
    }
  };

  function sparkBurst(x, y, z, n, color, speed) {
    parseColor(color, 0xffc34d);
    var r = colR, g = colG, b = colB, k;
    for (k = 0; k < n; k++) {
      var u = R() * TAU, v = rr(-0.3, 1), h = Math.sqrt(Math.max(0, 1 - v * v)), sp = speed * rr(0.35, 1.3);
      var w = R() * 0.5;                  // whiten some towards hot
      streaks.add(x, y, z, Math.cos(u) * h * sp, v * sp + 1, Math.sin(u) * h * sp,
        rr(0.25, 0.75), rr(0.02, 0.038), CC.G || 14, r + (1 - r) * w, g + (1 - g) * w, b + (1 - b) * w);
    }
  }
  fx.sparks = function (x, y, z, n, color) {
    if (!ready || !okXYZ(x, y, z)) return;
    n = Math.max(0, Math.min(80, num(n, 10)));
    sparkBurst(x, y, z, count(n), color, 7);
    parseColor(color, 0xffc34d);
    var i = glow.add(x, y, z, 0, 0, 0, 0.11, 0.25 + n * 0.012, 0.45 + n * 0.02, RAMP.glint, T_SOFT);
    glow.r[i] = colR; glow.g[i] = colG; glow.b[i] = colB; glow.a[i] = 0.85;
  };

  fx.dust = function (x, y, z, n, color) {
    if (!ready || !okXYZ(x, y, z)) return;
    n = Math.max(0, Math.min(80, num(n, 10)));
    parseColor(color, 0xd9b884);
    var r = colR, g = colG, b = colB, k, i;
    var puffs = count(n * 0.6 + 1);
    for (k = 0; k < puffs; k++) {
      var u = R() * TAU, sp = rr(0.4, 2.8);
      i = solid.add(x + Math.cos(u) * 0.2, y + rr(0, 0.25), z + Math.sin(u) * 0.2,
        Math.cos(u) * sp, rr(0.2, 2.2), Math.sin(u) * sp,
        rr(0.6, 1.4), rr(0.2, 0.45), rr(0.8, 1.7), RAMP.tint, T_PUFF);
      solid.drag[i] = 2.4; solid.grav[i] = 1.2;
      solid.r[i] = r; solid.g[i] = g; solid.b[i] = b;
    }
    var bits = count(n * 0.4);
    for (k = 0; k < bits; k++) {
      var sh = rr(0.6, 0.95);
      chunks.add(x, y + 0.1, z, rr(-3.5, 3.5), rr(1.5, 6), rr(-3.5, 3.5),
        rr(0.7, 1.6), rr(0.05, 0.13), CC.G || 14, r * sh, g * sh, b * sh);
    }
  };

  fx.splash = function (x, y, z, size) {
    if (!ready || !okXYZ(x, y, z)) return;
    if (CC.map === 'hell') { fx.sparks(x, y, z, 6 + 5 * num(size, 1), 0xff9a2c); return; } // it is lava
    var s = Math.max(0.15, Math.min(5, num(size, 1)));
    var k, i, u, sp, G = CC.G || 14;
    var rt = Math.sqrt(s);
    var n = count(14 + s * 16);
    for (k = 0; k < n; k++) {
      u = R() * TAU; sp = rr(0.6, 2.6) * rt;
      i = solid.add(x + Math.cos(u) * s * 0.25, y + 0.05, z + Math.sin(u) * s * 0.25,
        Math.cos(u) * sp, rr(2.5, 6.5) * rt, Math.sin(u) * sp,
        rr(0.45, 0.95), rr(0.08, 0.2) * rt, 0.06 * rt, R() < 0.5 ? RAMP.water : RAMP.foam, T_DROP);
      solid.grav[i] = G; solid.drag[i] = 0.3;
    }
    n = count(5 + s * 4);
    for (k = 0; k < n; k++) {
      u = R() * TAU; sp = rr(0.3, 1.8) * rt;
      i = solid.add(x + Math.cos(u) * s * 0.2, y + 0.15, z + Math.sin(u) * s * 0.2,
        Math.cos(u) * sp, rr(0.8, 3.5) * rt, Math.sin(u) * sp,
        rr(0.4, 0.8), s * 0.3, s * rr(0.9, 1.4), RAMP.mist, T_PUFF);
      solid.drag[i] = 2; solid.grav[i] = 4;
    }
    shock(false, x, y + 0.04, z, s * 0.2, s * 1.7, 0.6, 0xe9fff8, 0.9);
    if (s > 0.8) shock(false, x, y + 0.04, z, s * 0.1, s * 1.1, 0.75, 0xe9fff8, 0.6, 0.12);
  };

  fx.bubbles = function (x, y, z, n) {
    if (!ready || !okXYZ(x, y, z)) return;
    n = count(Math.max(0, Math.min(40, num(n, 4))));
    for (var k = 0; k < n; k++) {
      var i = solid.add(x + rr(-0.35, 0.35), y + rr(-0.1, 0.2), z + rr(-0.35, 0.35),
        rr(-0.2, 0.2), rr(0.3, 1.1), rr(-0.2, 0.2),
        rr(0.5, 1.3), rr(0.05, 0.1), rr(0.1, 0.22), RAMP.bubble, T_BUB);
      solid.turb[i] = 2; solid.grav[i] = -0.5; solid.vrot[i] = 0; solid.rot[i] = 0; solid.drag[i] = 0.4;
    }
  };

  // ---------------------------------------------------------------- explosion
  var KINDS = {
    nitro:    { ball: 'nitro',    flash: 'flash',  smoke: 'smokeDark', light: 0xff9a3c, ring: 0xffd9a0, ember: 0xffa126, embers: 1,   smokes: 1 },
    sodium:   { ball: 'sodium',   flash: 'flash',  smoke: 'caustic',   light: 0xffb52e, ring: 0xffe08a, ember: 0xffc21f, embers: 1.8, smokes: 1.15 },
    hydrogen: { ball: 'hydrogen', flash: 'hflash', smoke: 'steam',     light: 0x8ec9ff, ring: 0xbfe4ff, ember: 0x9fd4ff, embers: 0.6, smokes: 0.4 }
  };
  fx.explosion = function (x, y, z, radius, kind) {
    if (!ready || !okXYZ(x, y, z)) return;
    var rad = Math.max(0.5, Math.min(14, num(radius, 4)));
    CC.post.shock(x, y, z, rad);
    var K = KINDS[kind] || KINDS.nitro;
    var k, i, u, v, h, sp;
    var gy = groundAt(x, z);
    var near = gy > -1e8 && y - gy < rad * 0.7;
    var base = near ? Math.max(y, gy + 0.2) : y;

    // flash
    i = glow.add(x, base + rad * 0.15, z, 0, 0, 0, 0.13, rad * 1.5, rad * 2.8, RAMP[K.flash], T_SOFT);
    i = glow.add(x, base + rad * 0.15, z, 0, 0, 0, 0.3, rad * 0.8, rad * 1.7, RAMP[K.flash], T_SOFT);
    glow.a[i] = 0.6;

    // fireball: fast, heavily damped puffs so it blooms then hangs
    var n = count(18 + rad * 5);
    for (k = 0; k < n; k++) {
      u = R() * TAU; v = rr(near ? -0.2 : -1, 1); h = Math.sqrt(1 - v * v); sp = rad * rr(1.2, 4.4);
      i = glow.add(x + rr(-0.2, 0.2), base + rr(0, 0.3), z + rr(-0.2, 0.2),
        Math.cos(u) * h * sp, v * sp + rad * 0.4, Math.sin(u) * h * sp,
        rr(0.35, 0.8), rad * rr(0.18, 0.3), rad * rr(0.55, 0.85), RAMP[K.ball], T_PUFF);
      glow.drag[i] = 5.5; glow.grav[i] = -2.5; glow.turb[i] = 3; glow.vrot[i] = rr(-3, 3);
    }

    // smoke column, fades in as the fire dies
    n = count((9 + rad * 3.2) * K.smokes);
    for (k = 0; k < n; k++) {
      u = R() * TAU; sp = rad * rr(0.1, 0.9);
      i = solid.add(x + Math.cos(u) * rad * 0.15, base + rr(0, rad * 0.4), z + Math.sin(u) * rad * 0.15,
        Math.cos(u) * sp, rr(0.6, 1.9) * rad * 0.9, Math.sin(u) * sp,
        rr(1.4, 3.1), rad * rr(0.25, 0.4), rad * rr(0.75, 1.15), RAMP[K.smoke], T_PUFF);
      solid.drag[i] = 2.1; solid.grav[i] = -1.6; solid.turb[i] = 1.2; solid.vrot[i] = rr(-0.8, 0.8);
      if (kind === 'hydrogen') solid.a[i] = 0.55;
    }

    if (near) {
      // dust skirt racing outward, and thrown debris
      n = count(14 + rad * 4);
      for (k = 0; k < n; k++) {
        u = (k + R()) / n * TAU; sp = rad * rr(3, 4.6);
        var dx = x + Math.cos(u) * 0.4, dz = z + Math.sin(u) * 0.4;
        i = solid.add(dx, Math.max(gy, groundAt(dx, dz)) + 0.25, dz, Math.cos(u) * sp, rr(0.2, 1.6), Math.sin(u) * sp,
          rr(0.6, 1.3), rad * 0.14, rad * rr(0.4, 0.6), RAMP.tint, T_PUFF);
        solid.drag[i] = 3.8; solid.grav[i] = 0.3;
        solid.r[i] = 0.86; solid.g[i] = 0.71; solid.b[i] = 0.5;
      }
      n = count(6 + rad * 2.5);
      for (k = 0; k < n; k++) {
        u = R() * TAU; sp = rr(1, 2.6) * rad;
        var sh = rr(0.3, 0.75);
        chunks.add(x, gy + 0.3, z, Math.cos(u) * sp, rr(3, 10), Math.sin(u) * sp,
          rr(1, 2.2), rr(0.07, 0.2), CC.G || 14, sh, sh * 0.76, sh * 0.55);
      }
      shock(false, x, gy + 0.12, z, rad * 0.25, rad * 2.1, 0.45, K.ring, 0.95);
    } else {
      shock(false, x, y, z, rad * 0.25, rad * 1.7, 0.4, K.ring, 0.7);
    }
    shock(true, x, base, z, rad * 0.3, rad * 1.6, 0.32, K.ring, 0.8);

    // embers
    sparkBurst(x, base + 0.2, z, count((14 + rad * 5) * K.embers), K.ember, 4 + rad * 2.2);
    parseColor(K.ember, 0xffa126);
    var er = colR, eg = colG, eb = colB;
    n = count((10 + rad * 3) * K.embers);
    for (k = 0; k < n; k++) {
      u = R() * TAU; v = rr(0, 1); h = Math.sqrt(1 - v * v); sp = rad * rr(1, 3.2);
      i = glow.add(x, base + 0.2, z, Math.cos(u) * h * sp, v * sp + 1.5, Math.sin(u) * h * sp,
        rr(0.7, 1.8), rr(0.08, 0.16), 0.03, RAMP.glint, T_SOFT);
      glow.drag[i] = 1.8; glow.grav[i] = 3; glow.turb[i] = 8; glow.flags[i] = F_COLLIDE;
      glow.r[i] = er; glow.g[i] = eg; glow.b[i] = eb;
    }

    fx.flashLight(x, base + 1, z, K.light, Math.min(6, 2 + rad * 0.45), 0.45);

    var cam = CC.camera;
    if (cam) {
      var cx = x - cam.position.x, cy = y - cam.position.y, cz = z - cam.position.z;
      var d = Math.sqrt(cx * cx + cy * cy + cz * cz);
      var amt = Math.min(0.9, rad / 6) * Math.max(0, 1 - d / (rad * 6 + 10));
      if (amt > 0) fx.shake(amt);
    }
  };

  fx.catchRing = function (x, y, z, color) {
    if (!ready || !okXYZ(x, y, z)) return;
    parseColor(color, 0xff5a3c);
    var r = colR, g = colG, b = colB, k, i;
    var hex = tmpColor.getHex();
    shock(false, x, y + 0.1, z, 2.2, 0.25, 0.55, hex, 1);
    shock(false, x, y + 0.55, z, 0.2, 1.6, 0.6, hex, 0.9, 0.15);
    shock(false, x, y + 1.0, z, 0.15, 1.1, 0.6, 0xffffff, 0.7, 0.3);
    var n = count(34);
    for (k = 0; k < n; k++) {
      var u = k / n * TAU * 2, rad = rr(0.6, 1.1);
      i = glow.add(x + Math.cos(u) * rad, y + rr(0, 0.5), z + Math.sin(u) * rad,
        -Math.sin(u) * 2.4, rr(0.6, 2.8), Math.cos(u) * 2.4,
        rr(0.5, 1.1), rr(0.12, 0.24), 0.03, RAMP.glint, T_SOFT);
      glow.drag[i] = 1.2;
      var w = k % 4 === 0 ? 0.8 : 0;
      glow.r[i] = r + (1 - r) * w; glow.g[i] = g + (1 - g) * w; glow.b[i] = b + (1 - b) * w;
    }
    fx.flashLight(x, y + 0.8, z, hex, 2, 0.5);
  };

  // ---------------------------------------------------------------- lifecycle
  fx.init = function (sc) {
    if (ready) {
      if (sc && sc !== scene) { sc.add(root); scene = sc; }
      fx.clear();
      return;
    }
    scene = sc;
    tmpColor = new THREE.Color(); tmpV2 = new THREE.Vector2(); tmpV3 = new THREE.Vector3();
    tmpQ = new THREE.Quaternion(); tmpS = new THREE.Vector3(); tmpAxis = new THREE.Vector3(); tmpM = new THREE.Matrix4();
    fogU = {
      uHalfH: { value: 400 },
      uFogColor: { value: new THREE.Color(0xffe2bd) },
      uFog: { value: new THREE.Vector3(1e5, 2e5, 0) }
    };
    var mm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    reduced = !!(mm && mm.matches);
    if (mm && mm.addEventListener) mm.addEventListener('change', function (e) { reduced = e.matches; });

    root = new THREE.Group();
    root.name = 'fx';
    buildRamps();
    var atlas = makeAtlas(), i;
    solid = new Pool(4500, 1.0, atlas, 10);
    glow = new Pool(3500, 0.5, atlas, 12);
    root.add(solid.mesh, glow.mesh);

    var chunkGeo = new THREE.TetrahedronGeometry(1, 0);
    chunks = new Debris(320, false, chunkGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }));
    var streakGeo = new THREE.OctahedronGeometry(1, 0);
    streaks = new Debris(600, true, streakGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    root.add(chunks.mesh, streaks.mesh);

    var verts = MAXSEG * 6;
    rPos = new Float32Array(verts * 3); rCol = new Float32Array(verts * 4); rSide = new Float32Array(verts);
    var rg = new THREE.BufferGeometry();
    rg.setAttribute('position', rAPos = dynAttr(rPos, 3));
    rg.setAttribute('aCol', rACol = dynAttr(rCol, 4));
    rg.setAttribute('aSide', rASide = dynAttr(rSide, 1));
    rg.setDrawRange(0, 0);
    ribbon = new THREE.Mesh(rg, premultiplied({ uniforms: shared({ uOcc: { value: 0.65 } }), vertexShader: L_VERT, fragmentShader: L_FRAG, side: THREE.DoubleSide }));
    ribbon.frustumCulled = false; ribbon.renderOrder = 13; ribbon.visible = false;
    root.add(ribbon);
    bolts.length = 0;
    for (i = 0; i < BOLTS; i++) bolts.push(makeBolt());

    var ringGeo = new THREE.PlaneGeometry(2, 2);
    ringGeo.rotateX(-Math.PI / 2);
    var shellGeo = new THREE.SphereGeometry(1, 20, 14);
    shocks.length = 0;
    for (i = 0; i < SHOCKS; i++) {
      var s = makeShock(i >= 12, i >= 12 ? shellGeo : ringGeo);
      shocks.push(s); root.add(s.mesh);
    }

    lights.length = 0;
    for (i = 0; i < 4; i++) {
      var l = new THREE.PointLight(0xffffff, 0, 10, 1.6);
      lights.push({ light: l, age: 1, life: 0.5, peak: 0 });
      root.add(l);
    }

    numbers.length = 0;
    for (i = 0; i < NUMS; i++) { var d = makeNumber(); numbers.push(d); root.add(d.sprite); }

    scene.add(root);
    ready = true;
  };

  fx.sync = function (dt) {
    if (!ready) return;
    dt = num(dt, 0);
    dt = dt < 0 ? 0 : dt > 0.05 ? 0.05 : dt;
    time += dt;
    trauma = Math.max(0, trauma - dt * 3);

    var cam = CC.camera;
    if (cam) { camX = cam.position.x; camY = cam.position.y; camZ = cam.position.z; }
    var rnd = CC.renderer;
    if (rnd && rnd.getDrawingBufferSize) {
      rnd.getDrawingBufferSize(tmpV2);
      if (tmpV2.y > 0) fogU.uHalfH.value = tmpV2.y * 0.5;
    }
    var f = scene && scene.fog;
    if (f) {
      fogU.uFogColor.value.copy(f.color);
      if (f.isFogExp2) fogU.uFog.value.set(0, 0, f.density);
      else fogU.uFog.value.set(f.near, f.far, 0);
    } else fogU.uFog.value.set(1e5, 2e5, 0);

    solid.update(dt);
    glow.update(dt);
    chunks.update(dt);
    streaks.update(dt);
    updateRibbons(dt);
    updateShocks(dt);
    updateLights(dt);
    updateNumbers(dt);
  };

  fx.clear = function () {
    if (!ready) return;
    var i;
    solid.n = glow.n = chunks.n = streaks.n = 0;
    solid.geo.setDrawRange(0, 0); glow.geo.setDrawRange(0, 0);
    chunks.mesh.count = 0; streaks.mesh.count = 0;
    for (i = 0; i < BOLTS; i++) bolts[i].on = false;
    ribbon.visible = false; ribbon.geometry.setDrawRange(0, 0);
    for (i = 0; i < SHOCKS; i++) { shocks[i].on = false; shocks[i].mesh.visible = false; }
    for (i = 0; i < 4; i++) { lights[i].age = lights[i].life; lights[i].light.intensity = 0; }
    for (i = 0; i < NUMS; i++) { numbers[i].on = false; numbers[i].sprite.visible = false; }
    trauma = 0;
  };

  // counts of live effects, for tests and debugging
  fx.stats = function () {
    return ready ? { solid: solid.n, glow: glow.n, chunks: chunks.n, streaks: streaks.n, ribbonVerts: ribbonDrawn } : null;
  };
})();
