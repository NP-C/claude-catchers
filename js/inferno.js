// The look of big fires: towering fire tornadoes, flames standing on every burning patch, and the heat haze over the screen.
window.CC = window.CC || {};
(() => {
  const CC = window.CC, MAXF = 1100, o3 = new THREE.Object3D(), pool = [];
  let carpet = null, haze = null, tick = 0, heat = 0, roar = 0, time = { value: 0 };
  const hash = k => { const v = Math.sin(k * 12.9898) * 43758.5453; return v - Math.floor(v); };
  const NOISE = `
    float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
    vec3 heat(float v){ return mix(mix(vec3(0.55, 0.05, 0.01), vec3(1.0, 0.36, 0.04), smoothstep(0.15, 0.5, v)), vec3(1.0, 0.88, 0.42), smoothstep(0.5, 0.95, v)); }`;
  const HIGH = 13;

  function funnelMat(inner) {
    return new THREE.ShaderMaterial({ uniforms: { uT: time, uK: { value: 0 }, uS: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: inner ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `uniform float uT, uS; varying vec3 vP; varying float vY, vD;
        void main(){ vec3 p = position; vY = p.y / ${HIGH}.0; vP = p;
          p.x += (sin(uT * 2.3 + p.y * 0.55 + uS) + 0.5 * sin(uT * 4.1 + p.y * 1.1)) * 0.1 * p.y; p.z += (cos(uT * 1.9 + p.y * 0.6 + uS) + 0.5 * cos(uT * 3.7 + p.y)) * 0.1 * p.y;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uT, uK, uS; varying vec3 vP; varying float vY, vD; ${NOISE}
        void main(){ float a = atan(vP.z, vP.x) + uT * ${inner ? '9.0' : '6.0'} - vP.y * 0.9;
          vec3 q = vec3(cos(a) * 1.8, vP.y * 0.75 - uT * 3.2, sin(a) * 1.8 + uS);
          float n = n3(q) * 0.62 + n3(q * 2.3) * 0.38, band = 0.5 + 0.5 * sin(a * 2.0 + vP.y * 1.6);
          float v = n * 0.75 + band * 0.32 + (1.0 - vY) * 0.16;
          float al = smoothstep(0.2 + vY * 0.2, 0.46 + vY * 0.2, v) * (1.0 - smoothstep(0.8, 1.0, vY)) * uK * (0.12 + 0.88 * smoothstep(3.0, 9.0, vD)); // thins out right in front of you
          gl_FragColor = vec4(heat(v * 1.1 - vY * 0.22), al * ${inner ? '0.55' : '0.92'}); }` });
  }
  let geoOut, geoIn;
  function funnel() {
    if (!geoOut) { // a trumpet: narrow at the ground, wide at the top
      const make = k => { const pts = []; for (let i = 0; i <= 16; i++) { const y = i / 16; pts.push(new THREE.Vector2((0.8 + 4 * Math.pow(y, 1.35)) * k, y * HIGH)); } return new THREE.LatheGeometry(pts, 28); };
      geoOut = make(1); geoIn = make(0.55);
    }
    const g = new THREE.Group(); g.add(new THREE.Mesh(geoOut, funnelMat(false)), new THREE.Mesh(geoIn, funnelMat(true))); g.children.forEach((c, i) => { c.renderOrder = 5 + i; c.frustumCulled = false; }); g.name = 'fire tornado'; CC.scene.add(g); return g;
  }
  function flames() {
    const g = new THREE.BufferGeometry(), p = [], u = [];
    for (let i = 0; i < 2; i++) { const c = i ? 0 : 0.5, s = i ? 0.5 : 0, q = [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]; for (const [a, b] of q) { p.push(a * c, b, a * s); u.push(a * 0.5 + 0.5, b); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    const m = new THREE.ShaderMaterial({ uniforms: { uT: time }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `uniform float uT; varying vec2 vU; varying float vS, vD; void main(){ vU = uv; vec4 w = instanceMatrix * vec4(position, 1.0); vS = instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 5.7;
        w.x += sin(uT * 5.0 + vS) * 0.16 * uv.y; w.z += cos(uT * 4.3 + vS) * 0.16 * uv.y; vec4 mv = modelViewMatrix * w; vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uT; varying vec2 vU; varying float vS, vD; ${NOISE}
        void main(){ float x = abs(vU.x - 0.5) * 2.0, n = n3(vec3(vU.x * 3.0 + vS, vU.y * 2.6 - uT * 3.4, vS + uT * 0.6)), n2 = n3(vec3(vU.x * 7.0 + vS, vU.y * 5.0 - uT * 5.0, vS));
          float v = (1.0 - vU.y) * 1.05 - x * x * 0.75 + (n * 0.7 + n2 * 0.3 - 0.5) * 0.95; float al = smoothstep(0.12, 0.38, v); if (al < 0.02) discard;
          gl_FragColor = vec4(heat(v * 1.15), al * 0.92 * (0.1 + 0.9 * smoothstep(2.0, 5.5, vD))); }` });
    carpet = new THREE.InstancedMesh(g, m, MAXF); carpet.frustumCulled = false; carpet.renderOrder = 4; carpet.count = 0; carpet.name = 'fire carpet'; CC.scene.add(carpet);
  }

  // list: the eternal twisters
  function sync(dt, list) {
    if (!CC.scene) return; if (!carpet) flames(); time.value += dt;
    list.forEach((w, i) => {
      const g = pool[i] || (pool[i] = funnel()), k = Math.min(1, w.t < 3.6 ? 0.4 + w.t * 0.17 : 1); w.big = Math.min(1, (w.big || 0) + dt * 0.7);
      g.visible = true; g.position.set(w.x, CC.world.surface(w.x, w.z) - 0.15, w.z); const s = (0.45 + 0.55 * w.big) * Math.max(1, (w.R || 4.4) / 4.4); g.scale.set(s, s * (0.95 + Math.sin(time.value * 1.7 + i) * 0.06), s);
      g.children.forEach(c => { c.material.uniforms.uK.value = k; c.material.uniforms.uS.value = (w.k || i) % 50; });
    });
    for (let i = list.length; i < pool.length; i++) pool[i].visible = false;

    const cells = CC.world.fireCells, n = cells.length;
    if ((tick += dt) > 0.08) {
      tick = 0; let c = 0; const keep = n > MAXF * 0.95 ? MAXF * 0.95 / n : 1;
      for (let i = 0; i < n && c < MAXF; i++) {
        const k = cells[i], r = hash(k); if (r > keep) continue; const f = CC.world.cell(k), s = Math.min(1, 0.35 + f.fire * 0.35) * (0.65 + hash(k + 7) * 0.7);
        o3.position.set(f.x + (hash(k + 1) - 0.5) * 0.5, f.y - 0.05, f.z + (hash(k + 2) - 0.5) * 0.5); o3.rotation.y = hash(k + 3) * 3.14; o3.scale.set(s * 1.05, s * 1.35, s * 1.05); o3.updateMatrix(); carpet.setMatrixAt(c++, o3.matrix);
      }
      carpet.count = c; carpet.visible = c > 0; carpet.instanceMatrix.needsUpdate = true;
    }

    // light, shaking, roar and an orange haze that grows with the fire
    const cam = CC.camera && CC.camera.position; let near = null, bd = 1e9; if (cam) for (const w of list) { const l = Math.hypot(w.x - cam.x, w.z - cam.z); if (l < bd) { bd = l; near = w; } }
    if (near && (roar -= dt) <= 0) { roar = 0.16; const y = CC.world.surface(near.x, near.z);
      CC.fx.flashLight(near.x, y + 3, near.z, 0xff6a1f, 5 + Math.random() * 2.5, 0.34); if (bd < 11) CC.fx.shake(0.1 * (1 - bd / 11));
      near.snd = (near.snd || 0) + 1; if (near.snd % 7 === 1) CC.audio.play('wave', { x: near.x, y, z: near.z, vol: 0.9, rate: 0.42 }); }
    const area = 3.14 * CC.ARENA * CC.ARENA / CC.world.cellArea, want = CC.map === 'hell' || CC.state === 'menu' ? 0 : Math.min(1, n / area * 1.1 + list.length * 0.06);
    heat += (want - heat) * Math.min(1, dt * 1.2);
    if (!haze) { haze = document.createElement('div'); haze.id = 'heat'; haze.setAttribute('aria-hidden', 'true'); document.body.insertBefore(haze, document.getElementById('hud')); }
    haze.style.opacity = heat < 0.02 ? 0 : (heat * (0.92 + Math.sin(time.value * 3) * 0.08)).toFixed(3);
  }
  function reset() { heat = 0; for (const g of pool) g.visible = false; if (carpet) carpet.count = 0; }
  CC.inferno = { sync, reset };
})();
