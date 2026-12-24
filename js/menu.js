// The title screen: a small floating voxel world where the Clawds scuffle around Opus. It changes with the chosen map.
(function () {
  'use strict';
  const CC = window.CC, calm = matchMedia('(prefers-reduced-motion: reduce)').matches, U = 0.5, R = 15; // tile size, island radius in tiles
  const LOOK = {
    grove: { top: ['#93b36c', '#a3c178', '#b5cd8a'], dirt: ['#8a6a50', '#6f5442', '#5c4638'], sky: [0x6fa9cf, 0xfbe3c4], sun: 0xffdfae, hemi: [0xe6f0ff, 0x9aa876, 0.62], drift: ['#f3bdb8', '#fbd9ce'], fall: -0.5, glow: 1, rays: 1.1, water: 0x7fc4c0 },
    island: { top: ['#e3c795', '#ecd6a8', '#f0dfb8'], dirt: ['#c79a6a', '#a87c55', '#8a6248'], sky: [0x5aa9d6, 0xffe0c0], sun: 0xffe6b8, hemi: [0xe2f2ff, 0xd9b98a, 0.62], drift: ['#ffffff', '#ffe9c0'], fall: 0.15, glow: 0.9, rays: 1, water: 0x5fc6c4 },
    snow: { top: ['#dfe8ec', '#eef3f5', '#fbfdfd'], dirt: ['#8b8078', '#6d645f', '#5a5350'], sky: [0x7d9fbe, 0xf6e6da], sun: 0xffe8cc, hemi: [0xdce9f6, 0xaab8c4, 0.62], drift: ['#ffffff', '#f3f8fa'], fall: -1.3, glow: 0.7, rays: 0.7, water: 0x9fd2e2 },
    canyon: { top: ['#c9744a', '#d98a5a', '#e6a06a'], dirt: ['#a84e32', '#d08a58', '#8c3d2a'], sky: [0x4d94c6, 0xffc48a], sun: 0xffd29a, hemi: [0xffe9d0, 0xb8643c, 0.6], drift: ['#f2c08a', '#e8b080'], fall: 0.1, glow: 1, rays: 1.2, water: 0x6fc0a8 },
    reef: { top: ['#a9b4cc', '#bcc6da', '#d0d8e8'], dirt: ['#5a6a90', '#44527a', '#384468'], sky: [0x080f26, 0x3a5f8c], sun: 0xb8ceff, hemi: [0x8fb4ea, 0x3f5280, 0.6], drift: ['#9ffcff', '#d9ffff'], fall: 0.2, glow: 1.6, rays: 0.5, water: 0x2f8fb8, night: 1 },
    hell: { top: ['#4a3438', '#5a3f40', '#3d2a2e'], dirt: ['#3a2529', '#2a1a1e', '#5a2a20'], sky: [0x14060a, 0xa8330f], sun: 0xff9a66, hemi: [0xff9a6a, 0xc23a12, 0.55], drift: ['#ff9a3c', '#ffd06a'], fall: 1.1, glow: 1.15, rays: 0.35, water: 0xff7a1e, night: 1, heat: 1 }
  };
  let S, cam, sky, hemi, sun, fill, land = {}, cur = '', peek = '', pop = 1, crabs = [], stars = {}, men = [], drift, bits = [], cubes, t = 0, mx = 0, my = 0, sx = 0, sy = 0, duel = 1.2, page, shots = [], vw = 0, vh = 0;
  const v = new THREE.Vector3(), o = new THREE.Object3D(), col = new THREE.Color(), sunDir = new THREE.Vector3(0.5, 0.36, -0.79).normalize();
  const lin = c => new THREE.Color(c).convertSRGBToLinear(), rnd = (a, b) => a + Math.random() * (b - a);
  const H = (x, z) => { const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return n - Math.floor(n); };
  const rise = (x, z) => z < -5 && Math.hypot(x, z) > 9.5 - H(x, z) ? (z < -8 && H(x >> 1, z >> 1) > 0.35 ? 2 : 1) : 0; // a low ridge at the back
  const pond = (x, z) => Math.hypot((x - 7) * 0.8, z - 4) < 3.4 + H(z, x) * 0.6;

  function build(name) {
    const L = LOOK[name], g = new THREE.Group(), V = new CC.vox.Vox(), paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    for (let x = -R; x < R; x++) for (let z = -R; z < R; z++) {
      const d = Math.hypot(x + 0.5, z + 0.5) + H(x, z) * 1.1; if (d > R) continue;
      const up = rise(x, z), wet = pond(x, z), deep = Math.round((1 - Math.pow(d / R, 2)) * 11 + H(z, x) * 2.4) + 1;
      for (let y = -deep; y < up - (wet ? 1 : 0); y++) V.set(x, y, z, y >= -1 ? L.top[Math.floor(H(x * 3, z + y) * 3)] : L.dirt[Math.abs(y + (H(x, z) > 0.6 ? 1 : 0)) % 3]);
    }
    const ground = new THREE.Mesh(V.geo(U), paint); ground.receiveShadow = ground.castShadow = true; g.add(ground);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 4.8), name === 'hell' ? new THREE.MeshBasicMaterial({ color: lin(L.water) }) : new THREE.MeshStandardMaterial({ color: lin(L.water), roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.86 })); water.rotation.x = -Math.PI / 2; water.position.set(3.7, -0.16, 2.2); water.receiveShadow = true; g.add(water); g.water = water;
    const put = (m, x, z, s, ry) => { const i = Math.floor(x / U), k = Math.floor(z / U); m.position.set(x, rise(i, k) * U, z); m.scale.setScalar(s); m.rotation.y = ry || 0; m.traverse(q => { if (q.isMesh) q.castShadow = q.receiveShadow = true; }); g.add(m); };
    const spots = [[-5.2, -2.6, 1], [-3.6, -5.3, 1.15], [4.6, -4, 1.05], [6.1, -0.9, 0.85], [-6.3, 0.7, 0.8], [1.4, -6, 0.95]];
    if (name === 'grove' || name === 'snow') {
      const tone = name === 'snow' ? [['#6f9488', '#c9d8da', '#eef4f3', '#ffffff']] : [['#5e8a56', '#74a15f', '#8cb56a', '#a9c97c'], ['#d98a94', '#e8a3a6', '#f3bdb8', '#fbd9ce'], ['#c9764c', '#dc8f5a', '#eaac6e', '#f3c98c']];
      spots.forEach((p, i) => { const q = new THREE.Group(), tr = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.2, 0.36), new THREE.MeshStandardMaterial({ color: lin(0x7d5f4a), roughness: 1 })); tr.position.y = 1.1; q.add(tr, new THREE.Mesh(CC.vox.crown([[0, 2.6, 0, 1.1], [0.75, 2.2, 0.25, 0.75], [-0.65, 2.2, 0.4, 0.8], [0.1, 3.4, 0, 0.7]], 0.2, tone[i % tone.length], i), CC.sway(paint.clone(), 0.05))); put(q, p[0], p[1], p[2], i); });
    } else if (name === 'island' || name === 'reef') spots.forEach((p, i) => { const q = CC.env.palmMesh(H(i, 3)); put(q, p[0], p[1], p[2] * 0.62, i); });
    if (name === 'canyon' || name === 'hell' || name === 'reef') spots.forEach((p, i) => {
      if (name === 'reef' && i % 2) return; const s = 2 + H(i, 5) * 2.4, m = new THREE.Mesh(CC.vox.tower(6, name === 'canyon' ? ['#a84e32', '#d08a58', '#b9603c'] : name === 'reef' ? ['#7df4ff', '#4cc8e8'] : ['#2b1e22', '#3a262a'], i + 1), name === 'reef' ? new THREE.MeshBasicMaterial({ vertexColors: true }) : paint), q = new THREE.Group();
      m.scale.set(name === 'reef' ? 0.3 : 0.9, s, name === 'reef' ? 0.3 : 0.9); m.position.y = s / 2 - 0.1; q.add(m); if (name === 'hell') { const e = new THREE.Mesh(CC.vox.tower(5, ['#ff6a1f', '#ffb03c'], i + 4), new THREE.MeshBasicMaterial({ vertexColors: true })); e.scale.set(0.3, s * 0.6, 0.3); e.position.set(0.7, s * 0.3 - 0.1, 0.4); q.add(e); } put(q, p[0] + (name === 'reef' ? 1.1 : 0), p[1] + (name === 'reef' ? 0.6 : 0), 1, i);
    });
    const rock = CC.vox.boulder(name === 'hell' ? ['#2b1e22', '#3a262a', '#4a3438'] : name === 'canyon' ? ['#a65a3c', '#bf7450', '#d08a58'] : ['#8f8a80', '#a8a296', '#bdb7aa'], 3); [[5.9, 4.9, 0.5], [-4.9, 4.4, 0.42], [-1.9, 6.1, 0.3], [6.6, 2.6, 0.35]].forEach(p => put(new THREE.Mesh(rock, paint), p[0], p[1], p[2], p[0]));
    const F = new CC.vox.Vox(), tint = { grove: ['#faf9f5', '#f2c66b', '#e58a72', '#a99bd6'], snow: ['#ffffff'], island: ['#f3bdb8', '#ffffff'], canyon: ['#8fa05e'], reef: ['#7df4ff'], hell: ['#ff7a2a'] }[name];
    for (let i = 0; i < 70; i++) { const a = H(i, 1) * 6.28, r = 3 + H(i, 2) * 26, x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r); if (Math.hypot(x, z) < 27 && !pond(x >> 1, z >> 1) && !rise(x >> 1, z >> 1)) F.set(x * 2, 0, z * 2, tint[i % tint.length]); }
    g.add(new THREE.Mesh(F.geo(0.125, { ao: 0, jit: 0.02 }), name === 'reef' || name === 'hell' ? new THREE.MeshBasicMaterial({ vertexColors: true }) : paint));
    g.visible = false; S.add(g); return g;
  }

  function stage() {
    S = new THREE.Scene(); cam = new THREE.PerspectiveCamera(34, 1, 0.5, 300);
    sky = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 16), new THREE.ShaderMaterial({ uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, s: { value: sunDir }, sc: { value: new THREE.Color() }, night: { value: 0 }, t: { value: 0 } }, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 d; uniform vec3 a, b, s, sc; uniform float night, t; float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        void main(){ vec3 n = normalize(d); float y = floor((n.y * 0.5 + 0.5) * 90.0 + h(floor(n * 60.0)) * 1.6) / 90.0; vec3 c = mix(b, a, smoothstep(0.34, 0.6, y)); float k = max(dot(n, s), 0.0); c += sc * (pow(k, 9.0) * 0.16 + pow(k, 70.0) * 0.45) * (1.0 - night * 0.5);
          vec3 q = floor(n * 110.0); c += night * step(0.9965, h(q)) * (0.5 + 0.5 * sin(t * 2.0 + h(q + 3.0) * 40.0)) * smoothstep(0.45, 0.6, y); gl_FragColor = vec4(c, 1.0); }` })); S.add(sky);
    hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 0.6); sun = new THREE.DirectionalLight(0xffffff, 1); fill = new THREE.DirectionalLight(0xfff0e0, 0.42); sun.position.copy(sunDir).multiplyScalar(30); fill.position.set(-8, 9, 14); S.add(hemi, sun, fill);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 5, far: 60 }); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03;
    const puffs = CC.vox.cloud(), pm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }); S.puffs = []; for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(puffs, pm), a = i * 2.4; m.position.set(Math.cos(a) * rnd(10, 20), rnd(-7, -3.5) + (i % 3 === 0 ? 11 : 0), -Math.abs(Math.sin(a)) * 16 - 2); m.scale.set(rnd(2.4, 4), rnd(0.9, 1.3), rnd(1.6, 2.4)); S.add(m); S.puffs.push(m); }
    for (const id in CC.BOSS) { stars[id] = star(id, 2.7); if (id !== 'opus') stars[id].k = 0; }
    CC.crabs.ids.forEach((id, i) => { const m = CC.crabs.make(id, 0.84), a = i / CC.crabs.ids.length * Math.PI * 1.5 - 0.35, r = i % 2 ? 5.4 : 3.2; const c = { id, m, x: Math.cos(a) * r, z: Math.sin(a) * r * 0.75 + 1.7, yaw: Math.PI, to: Math.PI, hop: 0, fire: 0, hurt: 0, walk: 0, wait: rnd(0, 3), tx: 0, tz: 0, color: CC.crabById[id].color, color2: CC.crabById[id].color2 }; c.tx = c.x; c.tz = c.z; if (pondAt(c.x, c.z)) { c.x = c.tx = -c.x; } S.add(m); crabs.push(c); });
    [['#6a9bcc', -4.4, 0.2, 2.6], ['#d97757', 4.3, -1, 3.5]].forEach(p => { const m = CC.crabs.trainer(p[0]); m.scale.setScalar(1.05); m.position.set(p[1], 0, p[2]); m.rotation.y = p[3]; m.traverse(q => { if (q.isMesh) q.castShadow = true; }); S.add(m); men.push(m); });
    drift = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), new THREE.MeshBasicMaterial(), 150); cubes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 220);
    for (const q of [drift, cubes]) { q.frustumCulled = false; q.setColorAt(0, col); S.add(q); } drift.at = Array.from({ length: 150 }, () => ({ x: rnd(-10, 10), y: rnd(-2, 9), z: rnd(-8, 8), p: rnd(0, 6), s: rnd(0.6, 1.5) }));
  }
  function star(id, s) { const m = CC.crabs.make(id, s); m.rotation.y = Math.PI; m.position.set(0.2, 0, -1.9); m.visible = false; S.add(m); return { m, s, k: 1, hop: 0, fire: 0 }; }
  const pondAt = (x, z) => pond(Math.floor(x / U), Math.floor(z / U)) || pond(Math.floor((x + 0.5) / U), Math.floor(z / U)) || pond(Math.floor((x - 0.5) / U), Math.floor(z / U));

  function theme(name) {
    if (cur === name) return; if (cur) land[cur].visible = false; if (!land[name]) land[name] = build(name); cur = name; land[name].visible = true; pop = calm ? 1 : 0;
    const L = LOOK[name], u = sky.material.uniforms; u.a.value.setHex(L.sky[0]); u.b.value.setHex(L.sky[1]); u.sc.value.setHex(L.sun); u.night.value = L.night || 0; hemi.color.setHex(L.hemi[0]); hemi.groundColor.setHex(L.hemi[1]); hemi.intensity = L.hemi[2]; sun.color.setHex(L.sun); sun.intensity = L.night ? 0.75 : 1.05; fill.intensity = L.night ? 0.28 : 0.42;
    for (let i = 0; i < 150; i++) drift.setColorAt(i, lin(L.drift[i % L.drift.length])); drift.instanceColor.needsUpdate = true; S.puffs.forEach(m => { m.visible = name !== 'hell'; });
  }
  function burst(x, y, z, c1, c2, n, power) { for (let i = 0; i < n && bits.length < 220; i++) bits.push({ x, y, z, vx: rnd(-1, 1) * power, vy: rnd(0.4, 1.6) * power, vz: rnd(-1, 1) * power, s: rnd(0.07, 0.17), l: rnd(0.5, 1.1), t: 0, c: lin(Math.random() < 0.5 ? c1 : c2) }); }

  function move(dt) {
    if ((duel -= dt) < 0 && !calm) { // two crabs have a go at each other
      duel = rnd(0.7, 1.7); const a = crabs[Math.floor(Math.random() * crabs.length)], b = crabs[Math.floor(Math.random() * crabs.length)]; if (a !== b && !a.fire && !a.hurt) { a.to = Math.atan2(-(b.x - a.x), -(b.z - a.z)); a.walk = 0; a.tx = a.x; a.tz = a.z; a.wait = 1.6; a.fire = 1; a.shot = b; a.aim = 0.45; }
    }
    for (const c of crabs) {
      c.wait -= dt; c.hop = Math.max(0, c.hop - dt * 2); c.hurt = Math.max(0, c.hurt - dt); c.fire = Math.max(0, c.fire - dt * 1.1);
      if (c.shot && (c.aim -= dt) < 0) { shots.push({ x: c.x - Math.sin(c.yaw) * 0.7, y: 0.6, z: c.z - Math.cos(c.yaw) * 0.7, b: c.shot, t: 0, c }); c.shot = null; }
      if (c.wait < 0) { c.wait = rnd(1.5, 4); if (Math.random() < 0.6) { const x = rnd(-6, 6), z = rnd(0.5, 5.8); if (Math.hypot(x, z) < 6 && !pondAt(x, z)) { c.tx = x; c.tz = z; } } else c.to = Math.PI + rnd(-0.6, 0.6); }
      const dx = c.tx - c.x, dz = c.tz - c.z, l = Math.hypot(dx, dz); c.walk = l > 0.08 && !c.fire ? 1 : 0;
      if (c.walk) { const s = Math.min(l, 1.5 * dt), nx = c.x + dx / l * s, nz = c.z + dz / l * s; if (pondAt(nx, nz)) { c.tx = c.x; c.tz = c.z; } else { c.x = nx; c.z = nz; } c.to = Math.atan2(-dx, -dz); }
      for (const d of crabs) if (d !== c) { const ex = c.x - d.x, ez = c.z - d.z, e = Math.hypot(ex, ez) || 1; if (e < 1.6) { c.x += ex / e * (1.6 - e) * dt * 5; c.z += ez / e * (1.6 - e) * dt * 5; } }
      if (c.z < 0.4 && Math.abs(c.x) < 2.6) c.z = 0.4; const e = Math.hypot(c.x, c.z); if (e > 6.5) { c.x *= 6.5 / e; c.z *= 6.5 / e; }
      let dy = c.to - c.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); c.yaw += dy * Math.min(1, dt * 8);
      c.m.position.set(c.x, Math.sin(c.hop * Math.PI) * 0.9, c.z); c.m.rotation.set(0, c.yaw + (c.hop > 0 && c.spin ? c.hop * 6.28 : 0), 0);
      c.m.userData.anim(t, { walk: c.walk * 0.6, fire: c.fire > 0.05 ? Math.min(1, c.fire * 2.5) : 0, hurt: c.hurt > 0 });
    }
    shots = shots.filter(s => {
      s.t += dt * 2.1; const b = s.b, k = Math.min(1, s.t), x = s.x + (b.x - s.x) * k, y = 0.6 + Math.sin(k * Math.PI) * 1.3, z = s.z + (b.z - s.z) * k;
      if (Math.random() < 0.8) bits.length < 200 && bits.push({ x, y, z, vx: 0, vy: 0.5, vz: 0, s: 0.14, l: 0.3, t: 0, c: lin(s.c.color2) }); s.px = x; s.py = y; s.pz = z;
      if (k < 1) return true; b.hop = 1; b.spin = false; b.hurt = 0.9; burst(x, 0.6, z, s.c.color, s.c.color2, 22, 2.6); if (pose) CC.post.shock(x, 0.6, z, 1.6); return false;
    });
    const top = shown();
    for (const id in stars) { const q = stars[id], on = q === top; q.k += ((on ? 1 : 0) - q.k) * Math.min(1, dt * 9); q.hop = Math.max(0, q.hop - dt * 1.6); q.m.visible = q.k > 0.02; q.m.scale.setScalar(Math.max(0.01, q.s * q.k)); q.m.position.y = Math.sin(q.hop * Math.PI) * 1.4; q.m.rotation.y = Math.PI - sx * 0.35; q.fire = Math.max(0, q.fire - dt * 0.8); q.m.userData.anim(t * 0.8, { walk: 0, fire: q.fire > 0.05 ? Math.min(1, q.fire * 2) : 0 }); if (q.was && !q.hop) { crabs.forEach(c => { c.hop = 0.8; c.spin = false; }); burst(0.2, 0.2, -1, '#ffffff', LOOK[cur].top[1], 26, 3); } q.was = q.hop > 0; }
    if (peek && !top.fire) top.fire = 1;
    men.forEach((m, i) => m.userData.anim(t + i, { speed: 0, fire: Math.max(0, Math.sin(t * 0.9 + i * 2)) * 0.6 }));
  }
  let pose = false; // true while the scene is really on screen

  // Tiny Clawds potter about at everyone's feet, and three of them sit on the boss
  const PLACE = { opus: 'snow', fable: 'hell', sonata: 'reef', legion: 'grove' }, shown = () => stars[peek] || stars.opus;
  let tots, tot = [];
  function totsStep(dt) {
    if (!tots) { tots = new THREE.InstancedMesh(CC.pals.tiny(), CC.pals.tinyMat(), 34); tots.castShadow = tots.receiveShadow = true; tots.frustumCulled = false; S.add(tots);
      for (let i = 0; i < 34; i++) { const a = rnd(0, 6.28), r = rnd(2.5, 6.9); tot.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: 0, vy: 0, yaw: rnd(0, 6.28), tx: 0, tz: 0, w: rnd(0, 3), s: rnd(0.8, 1.15), top: i < 3 ? i - 1 : null, p: rnd(0, 6) }); tot[i].tx = tot[i].x; tot[i].tz = tot[i].z; tots.setColorAt(i, lin(CC.pals.TINTS[i % CC.pals.TINTS.length])); } }
    const q = shown();
    tot.forEach((c, i) => {
      let walk = 0; c.w -= dt; if (c.y > 0 || c.vy > 0) { c.vy -= 12 * dt; c.y = Math.max(0, c.y + c.vy * dt); if (!c.y) c.vy = 0; }
      if (c.top !== null) { if (c.w < 0) { c.w = rnd(0.8, 3); c.vy = rnd(2, 3.4); } o.position.set(0.2 + c.top * 0.85, q.m.position.y + q.s * q.k * 0.84 + 0.02 + c.y, -1.9 + (c.top ? 0.1 : 0.45)); c.yaw = Math.PI + Math.sin(t * 0.8 + c.p) * 0.5; }
      else {
        if (c.w < 0) { c.w = rnd(1, 4); if (Math.random() < 0.3) c.vy = 3; else { const a = rnd(0, 6.28), r = rnd(1.5, 6.9), x = Math.cos(a) * r, z = Math.sin(a) * r; if (!pondAt(x, z) && (z > 0.3 || Math.abs(x) > 2.6) && z > -2.2) { c.tx = x; c.tz = z; } } }
        for (const k of crabs) { const x = c.x - k.x, z = c.z - k.z, l = Math.hypot(x, z) || 1; if (l < 0.95) { c.x += x / l * (0.95 - l); c.z += z / l * (0.95 - l); } if (k.hurt > 0.8 && l < 2.4 && !c.y) c.vy = rnd(3, 5); }
        const dx = c.tx - c.x, dz = c.tz - c.z, l = Math.hypot(dx, dz); if (l > 0.08 && !calm) { const s = Math.min(l, 1.9 * dt), nx = c.x + dx / l * s, nz = c.z + dz / l * s; if (pondAt(nx, nz)) { c.tx = c.x; c.tz = c.z; } else { c.x = nx; c.z = nz; walk = 1; } const e = Math.atan2(-dx, -dz) - c.yaw; c.yaw += Math.atan2(Math.sin(e), Math.cos(e)) * Math.min(1, dt * 9); }
        const e = Math.hypot(c.x, c.z); if (e > 7) { c.x *= 7 / e; c.z *= 7 / e; } o.position.set(c.x, rise(Math.floor(c.x / U), Math.floor(c.z / U)) * U + c.y + Math.abs(Math.sin(t * 20 + c.p)) * 0.05 * walk, c.z);
      }
      o.rotation.set(0, c.yaw, Math.sin(t * 20 + c.p) * 0.12 * walk); o.scale.setScalar(c.s * 0.95); o.updateMatrix(); tots.setMatrixAt(i, o.matrix);
    }); tots.instanceMatrix.needsUpdate = true;
  }

  function draw(dt) {
    if (!S) stage(); dt = Math.min(dt, 0.05); t += dt; CC.wind.value = t;
    theme(PLACE[peek] ? PLACE[peek] : LOOK[CC.settings.map] ? CC.settings.map : 'grove');
    const w = innerWidth, h = innerHeight, tall = w < h * 1.05 || w < 760, L = LOOK[cur];
    pop = Math.min(1, pop + dt * 1.8); const e = pop >= 1 ? 1 : 1 - Math.pow(2, -9 * pop) * Math.cos(pop * 9); land[cur].scale.set(1, 0.5 + 0.5 * e, 1); land[cur].position.y = (e - 1) * 0.6;
    pose = true; move(dt); totsStep(dt); sx += (mx - sx) * Math.min(1, dt * 3); sy += (my - sy) * Math.min(1, dt * 3);
    const a = sx * 0.16 + (calm ? 0 : Math.sin(t * 0.17) * 0.14), far = tall ? 27 : 21; cam.position.set(Math.sin(a) * far, 6.6 - sy * 1.2 + (calm ? 0 : Math.sin(t * 0.23) * 0.4), Math.cos(a) * far); cam.lookAt(0, tall ? 0 : 0.6, 0);
    if (vw !== w || vh !== h) { vw = w; vh = h; cam.aspect = w / h; cam.fov = tall ? Math.min(62, 34 / Math.min(1, cam.aspect * 1.05)) : CC.clamp(34 * 1.62 / cam.aspect, 30, 46); if (tall) cam.setViewOffset(w, h, 0, h * 0.27, w, h); else cam.setViewOffset(w, h, -Math.min(w * 0.215, 360), 0, w, h); }
    cam.updateMatrixWorld(); sky.position.copy(cam.position); sky.material.uniforms.t.value = t;
    land[cur].water.position.y = -0.17 + Math.sin(t * 1.3) * 0.03; S.puffs.forEach((m, i) => { m.position.x += dt * (0.12 + i * 0.02); if (m.position.x > 24) m.position.x = -24; });
    drift.at.forEach((p, i) => { if (!calm) { p.y += L.fall * p.s * dt; p.x += Math.sin(t * 0.7 + p.p) * 0.35 * dt; } if (p.y < -2) p.y = 9; if (p.y > 9) p.y = -2; o.position.set(p.x, p.y, p.z); o.rotation.set(t * p.s + p.p, t * 0.7 + p.p, 0); o.scale.setScalar(p.s); o.updateMatrix(); drift.setMatrixAt(i, o.matrix); }); drift.instanceMatrix.needsUpdate = true;
    let n = 0; bits = bits.filter(b => (b.t += dt) < b.l); const box = (x, y, z, s, c, r) => { if (n >= 220) return; o.position.set(x, y, z); o.rotation.set(r, r * 1.3, 0); o.scale.setScalar(s); o.updateMatrix(); cubes.setMatrixAt(n, o.matrix); cubes.setColorAt(n++, c); };
    for (const s of shots) box(s.px, s.py, s.pz, 0.3, lin(s.c.color2), t * 9);
    for (const b of bits) { b.vy -= 6 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.y < 0.05 && b.vy < 0) { b.y = 0.05; b.vy *= -0.4; } box(b.x, b.y, b.z, b.s * (1 - b.t / b.l * 0.8), b.c, b.t * 7); }
    cubes.count = n; cubes.instanceMatrix.needsUpdate = true; cubes.instanceColor.needsUpdate = true;
    const list = L.heat ? [{ x: 3.7, y: 0.4, z: 2.2 }] : null; CC.post.render(S, cam, dt, { sun: sunDir, rays: L.rays, rayColor: L.sun, glow: L.glow, thr: L.night ? 0.62 : 0.8, heat: L.heat ? 0.6 : 0, hot: list, tilt: 1, focus: tall ? 0.72 : 0.46, sat: 1.12 });
    pose = false;
  }

  function init() {
    page = document.getElementById('screen-title'); if (!page) return;
    document.querySelectorAll('[data-boss]').forEach(i => { i.src = CC.crabs.icon(i.dataset.boss, 160); });
    addEventListener('pointermove', e => { mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; });
    document.querySelectorAll('.bossbtn').forEach(b => { const id = b.dataset.go, on = () => { peek = id; }, off = () => { if (peek === id) peek = ''; }; b.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') on(); }); b.addEventListener('pointerleave', off); b.addEventListener('focus', () => { if (b.matches(':focus-visible')) on(); }); b.addEventListener('blur', off); b.addEventListener('click', off); });
    page.addEventListener('pointerdown', e => { // poke a crab and it jumps
      if (!S || e.target.closest('button,details,input,select,.composer')) return; const ray = new THREE.Raycaster(); ray.setFromCamera({ x: e.clientX / innerWidth * 2 - 1, y: 1 - e.clientY / innerHeight * 2 }, cam);
      let best = null, bd = 0.75; for (const c of crabs) { const d = ray.ray.distanceToPoint(v.set(c.x, 0.5, c.z)); if (d < bd) { bd = d; best = c; } } if (best) { best.hop = 1; best.spin = true; burst(best.x, 0.7, best.z, best.color, best.color2, 14, 2); return; }
      const q = shown(); if (ray.ray.distanceToPoint(v.set(0.2, 1.4, -1.9)) < 1.9 && !q.hop) q.hop = 1;
    });
  }
  addEventListener('DOMContentLoaded', init);
  CC.menu = { draw };
})();
