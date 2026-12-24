// Full-screen effects drawn over the finished picture: glow, sun rays, heat shimmer, shockwaves, miniature blur and colour grading.
window.CC = window.CC || {};
CC.wind = { value: 0 }; // shared clock for swaying leaves and drifting cloud shadows
(() => {
  const CC = window.CC, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let T = null, W = 0, H = 0, quad, qs, qc, M, time = 0, waves = [];
  const v = new THREE.Vector3(), dir = new THREE.Vector3();
  const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const mat = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 vUv;\n' + fs, uniforms: u, depthTest: false, depthWrite: false });
  const four = () => ({ value: [0, 1, 2, 3].map(() => new THREE.Vector4()) });

  function init() {
    qs = new THREE.Scene(); qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; qs.add(quad);
    M = {
      bright: mat(`uniform sampler2D t; uniform vec2 px; uniform float thr;
        vec3 b(vec2 o){ vec3 c = texture2D(t, vUv + o * px).rgb; float m = max(c.r, max(c.g, c.b)), s = m - min(c.r, min(c.g, c.b)); return c * smoothstep(thr, 1.0, m) * (0.22 + s * 1.35); }
        void main(){ gl_FragColor = vec4((b(vec2(-1.0)) + b(vec2(1.0, -1.0)) + b(vec2(-1.0, 1.0)) + b(vec2(1.0))) * 0.25, 1.0); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, thr: { value: 0.8 } }),
      blur: mat(`uniform sampler2D t; uniform vec2 d;
        void main(){ vec3 c = texture2D(t, vUv).rgb * 0.227; c += (texture2D(t, vUv + d * 1.385).rgb + texture2D(t, vUv - d * 1.385).rgb) * 0.3162; c += (texture2D(t, vUv + d * 3.231).rgb + texture2D(t, vUv - d * 3.231).rgb) * 0.0703; gl_FragColor = vec4(c, 1.0); }`, { t: { value: null }, d: { value: new THREE.Vector2() } }),
      rays: mat(`uniform sampler2D t; uniform vec2 sun; uniform float asp;
        void main(){ vec2 d = (sun - vUv) / 26.0, p = vUv + d * fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5); float a = 0.0, k = 1.0;
          for (int i = 0; i < 26; i++) { vec2 q = clamp(p, 0.002, 0.998); vec3 c = texture2D(t, q).rgb; vec2 e = (q - sun) * vec2(asp, 1.0); a += smoothstep(0.62, 0.92, dot(c, vec3(0.3, 0.5, 0.2))) * exp(-dot(e, e) * 5.0) * k; k *= 0.965; p += d; }
          gl_FragColor = vec4(vec3(a / 26.0), 1.0); }`, { t: { value: null }, sun: { value: new THREE.Vector2() }, asp: { value: 1 } }),
      final: mat(`uniform sampler2D t, b1, b2, ray, soft; uniform float asp, time, glow, raysK, heat, tilt, focus, hurt, sat; uniform vec3 rayC; uniform vec4 wave[4], hot[4];
        void main(){ vec2 uv = vUv, off = vec2(0.0); float ca = hurt * 0.004;
          for (int i = 0; i < 4; i++) { vec4 w = wave[i]; if (w.w > 0.0) { vec2 e = (uv - w.xy) * vec2(asp, 1.0); float l = length(e) + 1e-4, k = (l - w.z) / (0.025 + w.z * 0.18), g = exp(-k * k) * w.w; off -= e / l * g / vec2(asp, 1.0); ca += g * 0.16; }
            vec4 h = hot[i]; if (h.w > 0.0) { vec2 e = (uv - h.xy) * vec2(asp, 0.7) / h.z; float g = exp(-dot(e, e)) * h.w; off += vec2(sin(uv.y * 90.0 - time * 9.0) + sin(uv.y * 47.0 - time * 6.0 + uv.x * 30.0), cos(uv.x * 60.0 + time * 7.0)) * g * 0.0021; } }
          off += vec2(sin(uv.y * 70.0 - time * 6.0 + sin(uv.x * 20.0)), 0.0) * heat * 0.0011 * (1.0 - uv.y);
          uv = clamp(uv + off, 0.001, 0.999); vec2 r = (uv - 0.5) * ca * 2.0;
          vec3 c = ca > 0.0004 ? vec3(texture2D(t, uv + r).r, texture2D(t, uv).g, texture2D(t, uv - r).b) : texture2D(t, uv).rgb;
          if (tilt > 0.0) c = mix(c, texture2D(soft, uv).rgb, smoothstep(0.2, 0.56, abs(uv.y - focus)) * tilt);
          vec3 bl = texture2D(b1, uv).rgb * 0.36 + texture2D(b2, uv).rgb * 0.6; c = 1.0 - (1.0 - min(c, 1.0)) * (1.0 - min(bl * glow, 1.0));
          c += rayC * texture2D(ray, uv).r * raysK * (1.0 - c * 0.55);
          float l = dot(c, vec3(0.3, 0.55, 0.15)); c = mix(vec3(l), c, sat); c = mix(c, c * c * (3.0 - 2.0 * c), 0.22); c *= mix(vec3(0.97, 0.985, 1.05), vec3(1.03, 1.0, 0.955), smoothstep(0.15, 0.8, l));
          vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.42; c += (fract(sin(dot(gl_FragCoord.xy + time, vec2(12.99, 78.23))) * 43758.5) - 0.5) / 160.0; gl_FragColor = vec4(c, 1.0); }`,
        { t: { value: null }, b1: { value: null }, b2: { value: null }, ray: { value: null }, soft: { value: null }, asp: { value: 1 }, time: { value: 0 }, glow: { value: 1 }, raysK: { value: 0 }, heat: { value: 0 }, tilt: { value: 0 }, focus: { value: 0.45 }, hurt: { value: 0 }, sat: { value: 1.1 }, rayC: { value: new THREE.Color(1, 0.86, 0.62) }, wave: four(), hot: four() })
    };
  }
  function targets(w, h) {
    if (T) for (const k in T) T[k].dispose(); W = w; H = h; T = {};
    const rt = d => { const r = new THREE.WebGLRenderTarget(Math.max(2, Math.ceil(w / d)), Math.max(2, Math.ceil(h / d)), { depthBuffer: false }); r.texture.generateMipmaps = false; return r; };
    T.full = CC.renderer.capabilities.isWebGL2 ? new THREE.WebGLMultisampleRenderTarget(w, h) : new THREE.WebGLRenderTarget(w, h); T.full.texture.generateMipmaps = false; T.full.texture.minFilter = THREE.LinearFilter; T.full.texture.encoding = THREE.sRGBEncoding;
    T.a = rt(4); T.b = rt(4); T.c = rt(10); T.d = rt(10); T.ray = rt(4); T.s1 = rt(3); T.s2 = rt(3);
  }
  function pass(m, to) { quad.material = m; CC.renderer.setRenderTarget(to); CC.renderer.render(qs, qc); }
  function blur(from, tmp, to, k) { M.blur.uniforms.t.value = from.texture; M.blur.uniforms.d.value.set(k / tmp.width, 0); pass(M.blur, tmp); M.blur.uniforms.t.value = tmp.texture; M.blur.uniforms.d.value.set(0, k / to.height); pass(M.blur, to); }
  // Where a point in the world lands on screen; false when it is behind the camera
  function spot(x, y, z, cam) { v.set(x, y, z).applyMatrix4(cam.matrixWorldInverse); const far = -v.z; if (far < 0.2) return false; v.applyMatrix4(cam.projectionMatrix); v.x = v.x * 0.5 + 0.5; v.y = v.y * 0.5 + 0.5; v.z = far; return true; }

  // o: sun (direction), rays, rayColor, glow, thr, heat, hot (list of {x,y,z}), tilt, focus, hurt, sat
  function render(scene, cam, dt, o) {
    const R = CC.renderer; if (CC.settings.quality === 'low') return R.render(scene, cam);
    if (!M) init(); const s = R.getDrawingBufferSize(new THREE.Vector2()); if (s.x !== W || s.y !== H) targets(s.x, s.y); time = (time + dt) % 1000;
    R.setRenderTarget(T.full); R.render(scene, cam);
    const F = M.final.uniforms, asp = s.x / s.y;
    M.bright.uniforms.t.value = T.full.texture; M.bright.uniforms.px.value.set(1 / s.x, 1 / s.y); M.bright.uniforms.thr.value = o.thr || 0.8; pass(M.bright, T.a); blur(T.a, T.b, T.a, 1); blur(T.a, T.d, T.c, 1);
    let rk = 0;
    if (o.sun && o.rays) {
      cam.getWorldDirection(dir); const face = dir.dot(o.sun);
      if (face > 0.15 && spot(cam.position.x + o.sun.x * 200, cam.position.y + o.sun.y * 200, cam.position.z + o.sun.z * 200, cam)) { const out = Math.max(Math.abs(v.x - 0.5), Math.abs(v.y - 0.5)); rk = o.rays * Math.min(1, (face - 0.15) * 3) * Math.max(0, 1 - Math.max(0, out - 0.5) * 2.2); if (rk > 0.01) { M.rays.uniforms.t.value = T.full.texture; M.rays.uniforms.sun.value.set(v.x, v.y); M.rays.uniforms.asp.value = asp; pass(M.rays, T.ray); } }
    }
    if (o.tilt) { blur(T.full, T.s1, T.s2, 1.1); blur(T.s2, T.s1, T.s2, 1.8); }
    waves = waves.filter(w => (w.t += dt) < w.life);
    for (let i = 0; i < 4; i++) {
      const w = waves[waves.length - 1 - i], a = F.wave.value[i], h = o.hot && o.hot[i], b = F.hot.value[i];
      if (w && spot(w.x, w.y, w.z, cam)) { const k = w.t / w.life, f = 1 / v.z; a.set(v.x, v.y, w.r * Math.pow(k, 0.6) * f * 0.8, Math.min(0.02, w.r * 0.02 * f) * (1 - k) * (1 - k)); } else a.w = 0;
      if (h && !calm && spot(h.x, h.y, h.z, cam)) b.set(v.x, v.y, 3.6 / v.z, Math.min(1.6, 12 / v.z)); else b.w = 0;
    }
    F.t.value = T.full.texture; F.b1.value = T.a.texture; F.b2.value = T.c.texture; F.ray.value = T.ray.texture; F.soft.value = T.s2.texture; F.asp.value = asp; F.time.value = time;
    F.glow.value = o.glow == null ? 1 : o.glow; F.raysK.value = rk; if (o.rayColor) F.rayC.value.setHex(o.rayColor); F.heat.value = calm ? 0 : o.heat || 0; F.tilt.value = o.tilt || 0; F.focus.value = o.focus == null ? 0.45 : o.focus; F.hurt.value = calm ? 0 : o.hurt || 0; F.sat.value = o.sat || 1.1;
    pass(M.final, null);
  }
  CC.post = { render, shock(x, y, z, r) { if (calm || CC.settings.shake === 0 || waves.length && waves[waves.length - 1].t < 0.3) return; waves.push({ x, y, z, r: Math.min(9, r * 1.7), t: 0, life: 0.55 }); if (waves.length > 4) waves.shift(); } };

  // Leaves lean in the wind; light catches the edge of shapes
  CC.sway = (m, amp) => { m.onBeforeCompile = s => { s.uniforms.uWind = CC.wind; s.uniforms.uAmp = { value: amp };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind, uAmp;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 rootP = instanceMatrix[3].xyz;
      #else
        vec3 rootP = modelMatrix[3].xyz;
      #endif
      { float ph = rootP.x * 0.35 + rootP.z * 0.27, gust = 0.55 + 0.45 * sin(uWind * 0.45 + rootP.x * 0.08); transformed.x += (sin(uWind * 1.5 + ph) + 0.35 * sin(uWind * 4.3 + transformed.y * 2.0 + transformed.z * 1.7)) * uAmp * gust; transformed.z += (cos(uWind * 1.2 + ph) + 0.35 * sin(uWind * 3.7 + transformed.x * 1.9)) * uAmp * 0.7 * gust; transformed.y += sin(uWind * 5.1 + transformed.x * 2.3 + transformed.z * 2.9) * uAmp * 0.25; }`); }; return m; };
  CC.rim = (m, k) => { m.onBeforeCompile = s => { s.uniforms.uRim = { value: k }; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRim;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float f = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0); totalEmissiveRadiance += (diffuseColor.rgb * 0.75 + vec3(0.06, 0.05, 0.04)) * pow(f, 2.2) * uRim; }'); }; return m; };
})();
