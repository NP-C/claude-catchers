// Boot, input, rounds and the frame loop.
window.CC = window.CC || {};
(() => {
  const CC = window.CC, STEP = 1 / 60, WIN = 1, ROUND = 480;
  const cam = { yaw: 0, pitch: 0 }, keys = {}, shake = { x: 0, y: 0, z: 0 }, v = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
  let fp = false, acc = 0, last = 0, round = 0, seed0 = 1, phaseT = 0, paused = false, opts = null, mouse = { l: false, r: false }, over = null, wheel = 0, deadT = 0, lockFail = false, padSwap = false;
  const canvas = document.getElementById('game');

  function boot() {
    const R = CC.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    R.outputEncoding = THREE.sRGBEncoding;
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    CC.scene = new THREE.Scene();
    CC.camera = new THREE.PerspectiveCamera(75, 1, 0.05, 600);
    CC.camera.rotation.order = 'YXZ';
    CC.scene.add(CC.camera);
    CC.fx.init(CC.scene); CC.world.init(CC.scene); CC.bodies.init(CC.scene); CC.env.init(CC.scene);
    CC.ui.init();
    addEventListener('resize', size); size();
    attract();
    CC.ui.screen('title');
    last = performance.now(); requestAnimationFrame(frame);
  }
  function size() {
    const w = innerWidth, h = innerHeight, q = CC.settings.quality;
    CC.renderer.setPixelRatio(q === 'low' ? Math.min(1, devicePixelRatio) * 0.8 : Math.min(devicePixelRatio, 1.5));
    CC.renderer.setSize(w, h, false);
    CC.camera.aspect = w / h; CC.camera.fov = w < h ? 88 : 75; CC.camera.updateProjectionMatrix();
  }

  function clearPlayers() { for (const p of CC.players) { if (p.rig) CC.scene.remove(p.rig); if (p.human) CC.human.remove(p.human); } CC.players = []; }
  // The crab you control, a team ring under it, and the trainer watching from the sideline
  function rig(p, color) {
    p.rig = new THREE.Group(); p.models = {}; CC.scene.add(p.rig);
    const ring = p.ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 0.95, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).convertSRGBToLinear(), transparent: true, opacity: 0.8, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; p.rig.add(ring);
    if (p.boss) ring.scale.setScalar(CC.BOSS[p.boss].scale); else CC.human.make(p, color);
  }
  function model(p, id) {
    if (!p.models[id]) {
      const g = p.models[id] = new THREE.Group(), c = CC.crabs.make(p.boss || id, SIZE * (p.boss ? CC.BOSS[p.boss].scale : 1));
       g.add(c); g.crab = c; p.rig.add(g);
    }
    return p.models[id];
  }
  const SIZE = 1.15;
  const pick3 = () => { const a = CC.CRABS.map(c => c.id).sort(() => Math.random() - 0.5); return a.slice(0, CC.TEAM); };

  // Two bots fight behind the menu
  function attract() {
    clearPlayers(); CC.coop = null; CC.mode = 'bot'; CC.state = 'menu'; CC.me = null; CC.setMap(CC.settings.map);
    CC.players = [0, 1].map(i => CC.makePlayer(i, { crabs: CC.CRABS.map(c => c.id).sort(() => Math.random() - 0.5).slice(0, CC.TEAM), isBot: true }));
    rig(CC.players[0], '#d97757'); rig(CC.players[1], '#6a9bcc');
    build((Math.random() * 1e6) | 0);
  }
  function build(seed) {
    CC.seed(seed); CC.fx.clear(); CC.world.reset(seed); CC.bodies.reset(seed); CC.weapons.reset(seed); CC.foam.reset(); CC.combos.reset(); CC.inferno.reset(); CC.pals.reset(); CC.sound.reset(); CC.isles.reset(); CC.volcano.reset(); CC.storm.reset(); CC.towers.reset(); CC.chem.reset(); CC.tricks.reset(); CC.tonic.reset(); CC.chaos.reset(); CC.mayhem.reset();
    for (const p of CC.players) { p.fell = false; CC.spawnPlayer(p); if (p.isBot) CC.bot.reset(p); }
    if (CC.boss) CC.boss.reset();
    deadT = 0; over = null;
  }

  CC.game = {
    timeLeft: ROUND, countdown: 0, catchPrompt: '', round: 0,
    start(o) {
      opts = o; CC.audio.init(); CC.audio.setVolume(CC.settings.volume);
      clearPlayers(); CC.mode = o.mode; CC.coop = o.mode === 'online' && CC.BOSS[o.boss] ? { boss: o.boss, diff: o.diff } : null; { const B = o.boss && CC.BOSS[o.boss]; if (B) CC.setMap(B.map, B.winter); else CC.setMap(o.map || CC.settings.map); }
      const id = o.mode === 'online' ? o.id : 0, foe = 1 - id;
      const me = CC.makePlayer(id, { name: 'You', crabs: o.crabs, isLocal: true });
      const them = CC.makePlayer(foe, { name: o.name || (o.mode === 'practice' ? 'Practice dummy' : 'Rival'), crabs: pick3(), isBot: o.mode === 'bot', isRemote: o.mode === 'online' });
      let boss = null; if (CC.coop) { boss = CC.makePlayer(2, { name: CC.BOSS[o.boss].name, crabs: pick3(), isRemote: id === 1 }); CC.boss.setup(boss, o.boss); }
      else if (o.boss) { them.name = CC.BOSS[o.boss].name; CC.boss.setup(them, o.boss); }
      CC.players = id === 0 ? [me, them] : [them, me]; if (boss) CC.players.push(boss);
      CC.me = me; rig(me, '#6a9bcc'); rig(them, boss ? '#8fb87a' : '#d97757'); if (boss) rig(boss, '#d97757');
      round = 0; seed0 = o.seed != null ? o.seed : (Math.random() * 1e6) | 0;
      size(); nextRound(); this.resume();
    },
    refresh() { if (CC.state === 'menu') attract(); },
    resume() { paused = false; CC.ui.screen('none'); lock(); },
    quit() {
      if (CC.mode === 'online') CC.net.leave();
      if (document.pointerLockElement) document.exitPointerLock();
      paused = false; stopLoops(); attract(); CC.ui.screen('title');
    },
    rematch() {
      if (CC.mode === 'online') { CC.net.sendAction('rematch', {}); wantRematch = true; if (foeRematch) go(); else CC.ui.toast('Waiting for your friend'); }
      else this.start(opts);
    },
    dealt(p, amount, src, eff) {
      if (CC.state !== 'play') return;
      acc2 += amount; hitKind = src.kind;
      if (p.isHuman) { CC.me.human.cheer = 0.6; if (amount > 4) CC.human.say(CC.me.human, 'hit'); }
      if (src.kind === 'blast' || src.kind === 'impact' || src.kind === 'earth' || acc2 > 2.5) {
        CC.ui.hitmarker(src.kind); CC.audio.play('hit', { vol: 0.6 });
        CC.fx.damageNumber(p.pos.x, p.pos.y + (p.isHuman ? p.height * 0.6 : p.height + 0.4), p.pos.z, Math.round(acc2), src.kind === 'fire' ? '#ffb03c' : src.kind === 'electric' ? '#cfd6ff' : '#ffffff');
        acc2 = 0;
        const key = CC.crabOf(CC.me) + CC.crabOf(p) + eff;
        if (eff !== 1 && (key !== effKey || CC.time > effAt + 8)) { effKey = key; effAt = CC.time; CC.ui.toast(eff > 1 ? "It's super effective!" : "It's not very effective", eff > 1 ? '#d97757' : '#6a9bcc'); }
      }
    },
  };
  let effKey = '', effAt = -99, acc2 = 0, hitKind = '', wantRematch = false, foeRematch = false;
  function go() { wantRematch = foeRematch = false; round = 0; seed0 += 101; CC.players.forEach(p => { p.score = 0; }); CC.me.crabs = opts.crabs.slice(); CC.me.hpOf = opts.crabs.map(() => CC.MAXHP); CC.me.cur = 0; CC.game.resume(); nextRound(); }
  CC.bus.on('net:action', e => { if (e.type === 'rematch') { foeRematch = true; if (wantRematch) go(); else CC.ui.toast('Your friend wants a rematch'); } });
  CC.bus.on('net', e => {
    if (e.type === 'left' && CC.mode === 'online' && CC.state !== 'menu') {
      CC.game.quit(); CC.ui.toast('Your friend left the match');
    }
  });

  function nextRound() {
    round++; CC.game.round = round; build(seed0 + round * 17);
    CC.state = 'countdown'; camR = 4.3; eyeY = null; phaseT = 3.2; CC.game.timeLeft = CC.coop ? 600 : CC.mode === 'boss' ? 480 : ROUND; CC.game.countdown = 3;
    cam.yaw = CC.me.yaw; cam.pitch = 0; CC.audio.play('countdown', {});
  }
  CC.bus.on('faint', e => {
    const name = CC.crabById[e.id].name, p = e.p;
    CC.fx.dust(p.pos.x, p.pos.y + 0.3, p.pos.z, 12, 0xf2d3a0); CC.audio.play('thud', { x: p.pos.x, y: p.pos.y, z: p.pos.z });
    if (CC.state === 'play') CC.ui.kill((p === CC.me ? 'Your ' : (CC.coop ? 'Your friend' : p.name) + "'s ") + name + ' is out');
    if (CC.state === 'play') CC.ui.toast(p === CC.me ? (CC.standing(p) ? 'Your trainer is open!' : 'Your last crab is out!') : CC.coop ? 'Your friend lost a crab' : 'Knockout! Get the trainer', p === CC.me ? '#d97757' : '#ffd45e');
  });
  function endRound(w) {
    CC.state = 'roundEnd'; phaseT = 3.4; over = w;
    if (w) { w.score++; if (w.human) { w.human.cheer = 9; CC.human.say(w.human, 'win', true); } }
    CC.game.roundWinner = w; CC.game.roundText = !w ? 'Draw' : w === CC.me ? 'You win the round' : w.name + ' wins the round';
    stopLoops(); CC.audio.play(w === CC.me ? 'win' : 'lose', { vol: 0.7 });
    if (!w || w.score >= WIN) {
      CC.state = 'matchEnd'; CC.game.winner = w; phaseT = 1.6;
    } else CC.ui.screen('roundEnd');
  }

  // ---- input
  function lock() {
    if (matchMedia('(pointer:coarse)').matches) return;
    try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { lockFail = true; }); } catch (e) { lockFail = true; }
  }
  const playing = () => CC.me && !paused && (CC.state === 'play' || CC.state === 'countdown' || CC.state === 'roundEnd');
  function pause() { if (!playing()) return; if (CC.mode !== 'online') paused = true; else { keysOff(); } menuOpen = true; CC.ui.screen('pause'); if (document.pointerLockElement) document.exitPointerLock(); }
  let menuOpen = false;
  const res = CC.game.resume; CC.game.resume = function () { menuOpen = false; res.call(CC.game); };
  function keysOff() { for (const k in keys) keys[k] = false; mouse.l = mouse.r = false; }
  document.addEventListener('pointerlockerror', () => { lockFail = true; });
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) lockFail = false; else { keysOff(); if (playing() && !lockFail && !menuOpen) pause(); } });
  addEventListener('blur', keysOff);
  addEventListener('keydown', e => {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === 'Escape' || e.code === 'KeyP') { if (menuOpen) { if (e.code === 'KeyP') CC.game.resume(); } else pause(); return; }
    if (!playing() || menuOpen) return;
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (!e.repeat) {
      if (e.code === 'KeyE') CC.me.input.net = true;
      const n = /^Digit([1-9])$/.exec(e.code), s = n && CC.hand(CC.me)[n[1] - 1]; if (s >= 0 && n) CC.me.input.swap = s;
      if (e.code === 'KeyQ') CC.me.input.grab = true;
      if (e.code === 'KeyV') fp = !fp;
    }
    keys[e.code] = true;
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  canvas.addEventListener('mousedown', e => {
    if (!playing() || menuOpen) return;
    if (!document.pointerLockElement && !lockFail) { lock(); return; }
    if (e.button === 0) mouse.l = true; if (e.button === 2) mouse.r = true;
  });
  addEventListener('mouseup', e => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; });
  addEventListener('contextmenu', e => { if (CC.state !== 'menu') e.preventDefault(); });
  addEventListener('mousemove', e => {
    if (!playing() || menuOpen || !(document.pointerLockElement || lockFail)) return;
    look(e.movementX, e.movementY, 0.0022);
  });
  addEventListener('wheel', e => { if (playing()) wheel = e.deltaY > 0 ? 1 : -1; }, { passive: true });
  function look(dx, dy, k) {
    dx = CC.clamp(dx, -300, 300); dy = CC.clamp(dy, -300, 300); if (CC.me && CC.me.nova > 0) return; // a Supernova locks your aim
    cam.yaw -= dx * k * CC.settings.sens; cam.pitch = CC.clamp(cam.pitch - dy * k * CC.settings.sens, -1.5, 1.5);
  }
  const K = (...a) => a.some(k => keys[k]) ? 1 : 0;
  function readInput(dt) {
    const p = CC.me, I = p.input, T = CC.touch;
    I.mx = K('KeyD', 'ArrowRight') - K('KeyA', 'ArrowLeft'); I.mz = K('KeyW', 'ArrowUp') - K('KeyS', 'ArrowDown');
    I.jump = !!keys.Space; I.sprint = !!(keys.ShiftLeft || keys.ShiftRight); I.fire = mouse.l; I.alt = mouse.r || !!keys.KeyC;
    if (T) {
      if (T.mx || T.mz) { I.mx = T.mx; I.mz = T.mz; I.sprint = T.mz > 0.9; }
      look(T.dx || 0, T.dy || 0, 0.005); T.dx = T.dy = 0;
      I.fire = I.fire || T.fire; I.alt = I.alt || T.alt; I.jump = I.jump || T.jump;
     
      if (T.net) { I.net = true; T.net = false; } if (T.grab) { I.grab = true; T.grab = false; } if (T.swap >= 0) { I.swap = T.swap; T.swap = -1; }
    }
    const g = navigator.getGamepads && [...navigator.getGamepads()].find(Boolean);
    if (g) {
      const dz = n => Math.abs(n) > 0.15 ? n : 0, x = g.axes, B = i => g.buttons[i] && g.buttons[i].value > 0.3;
      if (dz(x[0]) || dz(x[1])) { I.mx = dz(x[0]); I.mz = -dz(x[1]); }
      look(dz(x[2]) * 1000 * dt, dz(x[3]) * 700 * dt, 0.0026);
      I.fire = I.fire || B(7); I.alt = I.alt || B(6); I.jump = I.jump || B(0); I.sprint = I.sprint || B(10);
      const s = B(5) || B(4); if (s && !padSwap) wheel = B(5) ? 1 : -1; padSwap = s;
      if (B(3)) { if (!g_grab) I.grab = true; g_grab = true; } else g_grab = false;
      if (B(2)) { if (!g_net) I.net = true; g_net = true; } else g_net = false;
    }
    if (wheel) { // next crab that can still fight
      const n = p.crabs.length; let i = p.cur;
      for (let k = 0; k < n; k++) { i = (i + wheel + n) % n; if (i === p.cur || p.hpOf[i] > 0) break; }
      if (i !== p.cur) I.swap = i; wheel = 0;
    }
    p.yaw = cam.yaw; p.pitch = cam.pitch;
    if (!fp && p.alive && !p.out) { // the crosshair belongs to the camera, so turn the crab to hit what it covers
      CC.aim(p, v2); CC.eye(p, v); pivot(p, v3);
      const h = CC.weapons.trace(v3, v2, 60, p, 0.25, true), t = Math.max(h.t, 4);
      v3.addScaledVector(v2, t).sub(v); const l = v3.length() || 1;
      p.pitch = CC.clamp(Math.asin(v3.y / l), -1.5, 1.5); p.yaw = Math.atan2(-v3.x, -v3.z);
    }
  }
  let g_net = false, g_grab = false, swell = 0;
  // The camera orbits a point just above the shell
  function hunt(p) { let d = 1e9, b = null; for (const w of CC.wild) if (w.alive) { const k = Math.hypot(w.x - p.human.pos.x, w.z - p.human.pos.z); if (k < d) { d = k; b = w; } } return 'No crabs left! ' + (!b ? 'Wait for a wild one to turn up.' : b.boxed && d < 6 ? 'It is cornered. Grab it!' : b.tired && d < 14 ? 'It is getting tired. Keep chasing!' : 'Chase a wild crab into a corner. Nearest: ' + Math.round(d) + ' m'); }
  function pivot(p, out) { if (p.out) { const h = p.human.pos; return out.set(h.x, h.y + 3.4, h.z); } return out.set(p.pos.x, p.pos.y + 1.75 * (p.big > 1 ? p.big : 1), p.pos.z); }

  // ---- simulation
  function step(dt) {
    CC.time += dt;
    const live = CC.state === 'play' || CC.state === 'menu';
    if (CC.me && CC.state === 'countdown') {
      phaseT -= dt; const n = Math.ceil(phaseT - 0.2);
      if (n !== CC.game.countdown) { CC.game.countdown = n; CC.audio.play(n > 0 ? 'countdown' : 'go', {}); }
      if (phaseT <= 0.2) { CC.state = 'play'; CC.game.countdown = 0; if (CC.bossFight()) CC.ui.toast(CC.BOSS[opts.boss].hint); CC.ui.toast('Go, ' + CC.crabById[CC.crabOf(CC.me)].name + '!'); }
    }
    for (const p of CC.players) {
      if (p.isBot && live && p.alive) CC.bot.think(p, CC.env.trick(p, CC.pickTarget(p, dt), dt), dt);
      if (!live) { p.input.mx = p.input.mz = 0; p.input.fire = p.input.alt = p.input.jump = p.input.net = p.input.grab = false; p.input.swap = -1; }
      if (p.boss) { if (live && p.alive) CC.boss.think(p, dt); CC.stepPlayer(p, dt); CC.boss.after(p); continue; }
      CC.stepPlayer(p, dt);
      if (live) CC.weapons.step(p, dt);
      CC.human.step(p.human, dt, live);
    }
    if (CC.state !== 'countdown') { CC.weapons.stepAll(dt); CC.foam.step(dt); CC.combos.step(dt); }
    CC.world.step(dt); CC.bodies.step(dt); CC.env.step(dt);

    const [a, b] = CC.players;
    if (CC.state === 'menu') { if (!a.alive || !b.alive) { deadT += dt; if (deadT > 3) attract(); } }
    else if (CC.state === 'play' && CC.coop) { // lost only when both trainers are down
      CC.game.timeLeft = Math.max(0, CC.game.timeLeft - dt); const c = CC.players[2];
      for (const q of [a, b]) if (!q.alive && !q.fell) { q.fell = true; if (c.alive && (a.alive || b.alive)) CC.ui.toast(q === CC.me ? 'Your trainer is down! Your friend fights on' : 'Your friend is down! It is up to you', '#d97757'); }
      if (!c.alive || !a.alive && !b.alive) { deadT += dt; if (deadT > 1.6) endRound(c.alive ? c : CC.me); } else if (CC.game.timeLeft <= 0) endRound(c);
    } else if (CC.state === 'play') {
      if (CC.mode !== 'practice') CC.game.timeLeft = Math.max(0, CC.game.timeLeft - dt);
      if (!a.alive || !b.alive) {
        deadT += dt;
        if (deadT > 1.6) {
          if (CC.mode === 'practice') { const d = a.alive ? b : a; d.alive = true; CC.spawnPlayer(d); deadT = 0; }
          else endRound(a.alive ? a : b.alive ? b : null);
        }
      } else if (CC.game.timeLeft <= 0) { /* time up */ if (CC.mode === 'boss') return endRound(b); const d = a.human.hp - b.human.hp; endRound(Math.abs(d) < 0.5 ? null : d > 0 ? a : b); }
    } else if (CC.state === 'roundEnd' && (phaseT -= dt) <= 0) { CC.ui.screen(menuOpen ? 'pause' : 'none'); nextRound(); }
    else if (CC.state === 'matchEnd' && phaseT > 0 && (phaseT -= dt) <= 0) { if (document.pointerLockElement) document.exitPointerLock(); CC.ui.screen('matchEnd'); }
  }

  const LO = [['flame', 'flaming'], ['water', 'jetting'], ['magnet', 'magnet'], ['wind', 'gusting']];
  function stopLoops() { for (const l of LO) CC.audio.loop(l[0], false, {}); }
  function sounds() {
    for (const [n, f] of LO) { const p = CC.players.find(q => q[f] && q.alive); CC.audio.loop(n, !!p, p ? { x: p.pos.x, y: p.pos.y + 1, z: p.pos.z } : {}); }
    CC.audio.loop('ambience', true, {});
  }

  function draw(dt) {
    const C = CC.camera;
    CC.world.sync(dt); CC.bodies.sync(dt); CC.env.sync(dt); CC.weapons.sync(dt); CC.foam.sync(); CC.combos.sync(); CC.pals.sync(); CC.sound.sync(); CC.volcano.sync(); CC.tricks.sync(); CC.tonic.sync(); CC.chaos.sync(); CC.mayhem.sync(); CC.storm.sync(dt); CC.towers.sync(); CC.chem.sync(); CC.inferno.sync(dt, CC.weapons.tornadoes());
    for (const p of CC.players) if (p.rig) {
      const id = CC.crabOf(p), out = p.hp <= 0 || !p.alive, sp = Math.hypot(p.vel.x, p.vel.z);
      if (id !== p.shown) { // sent out
        if (p.isRemote) p.pop = 0;
        for (const k in p.models) p.models[k].visible = false;
        p.shown = id; p.flop = 0; model(p, id).visible = true;
        CC.fx.catchRing(p.pos.x, p.pos.y + 0.4, p.pos.z, new THREE.Color(CC.crabById[id].color).getHex());
      }
      const g = model(p, id), c = g.crab;
      p.flop = out ? Math.min(1, (p.flop || 0) + dt * 2.5) : 0;
      p.rig.position.copy(p.pos); g.rotation.y = p.yaw;
      g.visible = !(p === CC.me && fp) && !(p.safe > 0 && p.pop >= 1 && Math.floor(CC.time * 12) % 3 === 0);
      p.ring.visible = !out && g.visible;
      const pop = p.pop < 1 ? p.pop * (1 + Math.sin(p.pop * Math.PI) * 0.35) : 1; g.scale.setScalar(Math.max(0.02, pop) * (p.big > 1 && !p.boss ? p.big : 1)); p.ring.scale.setScalar(p.boss ? CC.BOSS[p.boss].scale : p.big > 1 ? p.big : 1);
      c.rotation.set(out ? 0 : CC.clamp(p.pitch, -0.5, 0.6) * 0.45, 0, p.flop * Math.PI + (p.stag > 0 ? Math.sin(CC.time * 45) * 0.22 : 0)); c.position.y = p.flop * 0.75 * (p.boss ? CC.BOSS[p.boss].scale : 1); // belly up when it faints
      c.userData.anim(CC.time + p.id * 7, { walk: out ? 0 : p.onGround ? Math.min(1, sp / 5) : 0.4, fire: Math.max(p.fireGlow, p.altGlow), hurt: out || p.stag > 0 || p.hurtGlow > 0.4 });
      g.updateMatrixWorld(true); if (c.userData.muzzle) c.userData.muzzle.getWorldPosition(p.muzzle);
      if (p.hold !== p.holdShown) {
        p.holdShown = p.hold; if (p.holdMesh) { p.rig.remove(p.holdMesh); p.holdMesh = null; }
        if (p.hold) {
          const h = p.hold, m = p.holdMesh = h.tag === 'fuel' ? CC.env.tankMesh() : new THREE.Mesh(new THREE.BoxGeometry(...h.size), new THREE.MeshStandardMaterial({ color: new THREE.Color({ wood: 0xb98048, steel: 0x97a6ae, stone: 0xb0a48c, ice: 0xc4ecfa }[h.mat]).convertSRGBToLinear(), roughness: 0.8 }));
          m.castShadow = true; m.holdY = 1.3 + (h.tag === 'fuel' ? 0 : h.size[1] / 2); p.rig.add(m);
        }
      }
      if (p.holdMesh) { p.holdMesh.position.set(0, p.holdMesh.holdY + Math.sin(CC.time * 6) * 0.04, 0); p.holdMesh.rotation.y = p.yaw; p.holdMesh.visible = !(p === CC.me && fp); }
      if (p.human) CC.human.sync(p.human);
    }
    if (CC.me) {
      const watch = CC.coop && !CC.me.alive && CC.players[1 - CC.me.id].alive, p = watch ? CC.players[1 - CC.me.id] : CC.me; // out of the fight: follow your friend
      CC.fx.shakeOffset(shake); v2.set(0, 0, 0);
      const cp = Math.cos(cam.pitch); v2.set(-Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), -Math.cos(cam.yaw) * cp);
      if (fp && !p.out) CC.eye(p, C.position);
      else { // pull back until something is in the way
        pivot(p, C.position); v4.copy(v2).negate(); let r = p.out ? 6.5 : p.nova > 0 ? 8.5 : 4.3 * Math.pow(p.big > 1 ? p.big : 1, 0.9);
        const h = CC.bodies.raycast(C.position, v4, r + 0.3), g = CC.world.raycast(C.position, v4, r + 0.3);
        if (h && !(h.body && h.body.r < 0.5)) r = Math.min(r, h.t - 0.3); if (g) r = Math.min(r, g.t - 0.3);
        r = Math.max(0.3, r); camR = r < camR ? r : CC.lerp(camR, r, 1 - Math.exp(-6 * dt)); C.position.addScaledVector(v4, camR); 
      }
      const at = p.out ? p.human.pos : p.pos; if (p.moved && p.moved.distanceTo(at) > 5) eyeY = null; (p.moved = p.moved || new THREE.Vector3()).copy(at);
      eyeY = eyeY == null || Math.abs(C.position.y - eyeY) > 1.5 ? C.position.y : CC.lerp(eyeY, C.position.y, 1 - Math.exp(-22 * dt)); C.position.y = eyeY;
      if (!fp && CC.world.rained() > 0) { // keep the view above the flood, and above the waves between here and the crab
        let top = -99; const W = CC.world, dx = at.x - C.position.x, dz = at.z - C.position.z;
        for (let i = 0; i < 6; i++) { const x = C.position.x + (i === 4 ? 1.1 : i === 5 ? -1.1 : dx * i * 0.25), z = C.position.z + (i > 3 ? 0 : dz * i * 0.25); if (W.waterDepth(x, z) > 0.8) top = Math.max(top, W.surface(x, z)); }
        const need = Math.max(0, top + 0.9 - C.position.y); swell = need > swell ? need : CC.lerp(swell, need, 1 - Math.exp(-3 * dt)); C.position.y += swell; // eyeY stays as it was, or the lift would add up
      } else swell = 0;
      C.rotation.set(cam.pitch + (shake.y || 0) * 0.3, cam.yaw + (shake.x || 0) * 0.3, (shake.z || 0) * 0.2);
      C.position.x += (shake.x || 0) * 0.3; C.position.y += (shake.y || 0) * 0.3;
      const w = CC.state === 'play' && p.nets > 0 && p.hp > 0 && CC.weapons.aimed(p, 8.5);
      let near = ''; if (CC.state === 'play' && !w && !p.hold && p.hp > 0) { const g = CC.weapons.reachable(p); if (g) near = g.kind === 'fuel' ? 'the fuel tank' : g.tag === 'barrel' ? 'the barrel' : g.tag === 'crate' || g.tag === 'block' && g.mat === 'wood' ? 'the crate' : g.mat === 'wood' ? 'the plank' : g.mat === 'ice' ? 'the ice' : 'the rubble'; }
      CC.game.catchPrompt = CC.state !== 'play' ? '' : watch ? 'Watching your friend' : p.out ? hunt(p) : p.swapWait > 0 ? 'Swapping to ' + CC.crabById[p.crabs[p.swapTo]].name + '. Avoid hits!'
        : p.down > 0 ? 'Pick your next crab' : w ? 'Catch ' + CC.crabById[w.id].name + ' (E)' : p.hold ? 'Fire to throw' : near ? 'Grab ' + near + ' (Q)' : '';
    } else {
      const t = CC.time * 0.07; const g = CC.map === 'grove', R = g ? 14.5 : 23; C.position.set(Math.sin(t) * R, (g ? 6.8 : 8.5) + Math.sin(t * 1.3) * 1.5, Math.cos(t) * R);
      v.set(0, 1.5, 0); C.lookAt(v);
      eyeY = null;
    }
    CC.fx.sync(dt); if (CC.me) CC.ui.sync(dt);
    const o = CC.world.mood(), doom = CC.doom(dt); if (doom > 0.01) { o.heat = Math.max(o.heat, doom); o.rays *= 1 - doom; o.glow += doom * 0.5 + CC.glare() * 1.6; o.thr = Math.max(0.5, (o.thr || 0.8) - CC.glare() * 0.25); } o.hot = CC.weapons.tornadoes().map(w => ({ x: w.x, y: CC.world.surface(w.x, w.z) + 3, z: w.z })); o.hurt = CC.me ? Math.max(0, Math.min(1, CC.me.hurtGlow || 0)) : 0;
    { const k = CC.storm.dark(); if (k > 0.01) { o.rays *= 1 - k; o.sat = (o.sat || 1) * (1 - k * 0.35); } }
    CC.post.render(CC.scene, C, dt, o);
  }
  let camR = 4.3, eyeY = null, lastQ = 'high';

  let warm = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (CC.state !== 'menu') { warm = Math.min(warm, 60); return tick(dt); }
    // the title has its own little world; the arena behind it rests once it has warmed up
    if (CC.mode === 'online' || ++warm <= 90) tick(dt); else if (warm === 91) stopLoops();
    if (CC.settings.quality !== lastQ) { lastQ = CC.settings.quality; size(); }
    CC.menu.draw(dt);
  }
  function tick(dt) {
    if (CC.settings.quality !== lastQ) { lastQ = CC.settings.quality; size(); }
    if (!paused) {
      if (playing() && !menuOpen) readInput(dt);
      acc = Math.min(acc + dt, STEP * 4);
      while (acc >= STEP) { step(STEP); acc -= STEP; }
      if (CC.mode === 'online') CC.net.sync(dt);
      sounds();
    } else stopLoops();
    draw(paused ? 0 : dt);
  }
  CC.debug = { tick, cam, step, draw };
  boot();
})();
