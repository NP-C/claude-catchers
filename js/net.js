window.CC = window.CC || {};
(function () {
  'use strict';
  // Online 1v1 over the claude.ai `room` capability (declare {room:{}}).
  // Everything travels in PRESENCE (absolute state, latest wins): no event topics, so every
  // participant the room admits can play, whatever their edit rights.
  // Lost messages are harmless: unacknowledged actions ride along in every send until acked.

  var PROTO = 'cc39';
  var SEND_MS = 70;          // ~14 state sends a second
  var URGENT_MS = 50;        // a pending action may go out this soon after the last send
  var HANDSHAKE_MS = 200;
  var IDLE_MS = 500;         // heartbeat when sync() is not being called (hidden tab, menus)
  var DELAY_MS = 120;        // remote player is shown this far behind
  var EXTRAP_MS = 150;
  var SILENCE_MS = 5000;
  var NO_HOST_MS = 45000;
  var AVAIL_MS = 15000;
  var MAX_PRESENCE = 3600;   // bytes; the platform limit is 4096
  var MAX_ACTION = 1200;     // bytes per action
  var ACTION_TTL = 8000;
  var ACT_RATE = 400, ACT_BURST = 600;   // incoming actions per second
  var LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  var TEAM_MAX = 250;        // one character per crab and one for its health
  var CRAB_IDS = ['ember', 'tide', 'fault', 'volt', 'alka', 'magna', 'rime', 'gale', 'orbit', 'tempo', 'haiku', 'sonnet', 'bloom', 'lumen', 'slick', 'jelly', 'shade', 'comet', 'jinx', 'boom', 'titan', 'echo'];

  var roomApi = null, usePromise = null;
  var S = null;              // current session, null when not connected

  function now() {
    return (window.performance && window.performance.now) ? window.performance.now() : Date.now();
  }
  function emit(type, extra) {
    if (!CC.bus) return;
    var d = { type: type };
    for (var k in extra) d[k] = extra[k];
    CC.bus.emit('net', d);
  }
  function localRound() {
    var r = CC.round;
    if (typeof r !== 'number') r = CC.game && CC.game.round;
    return typeof r === 'number' && isFinite(r) ? r | 0 : 0;
  }

  // ---------- validation ----------
  function num(v, lo, hi, def) {
    if (typeof v !== 'number' || !isFinite(v)) return def;
    return v < lo ? lo : v > hi ? hi : v;
  }
  function int(v, lo, hi, def) { return Math.floor(num(v, lo, hi, def)); }
  function str(v, max, def) {
    if (typeof v !== 'string') return def;
    var s = v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069<>]/g, '').slice(0, max);
    return s || def;
  }
  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function clean(v, depth) {
    if (v === null || typeof v === 'boolean') return v;
    if (typeof v === 'number') return num(v, -2147483648, 2147483647, 0); // wide enough for a 31-bit seed: both screens must roll the same dice
    if (typeof v === 'string') return v.slice(0, 128);
    if (typeof v !== 'object' || depth > 4) return null;
    if (Array.isArray(v)) {
      var a = [];
      for (var i = 0; i < v.length && i < 32; i++) a.push(clean(v[i], depth + 1));
      return a;
    }
    var o = {}, keys = Object.keys(v);
    for (var j = 0; j < keys.length && j < 24; j++) {
      var k = keys[j];
      if (k === '__proto__' || k === 'constructor' || k === 'prototype' || k.length > 32) continue;
      o[k] = clean(v[k], depth + 1);
    }
    return o;
  }
  function bytes(s) {
    var n = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 128) n += 1;
      else if (c < 2048) n += 2;
      else if (c >= 0xd800 && c < 0xdc00) { n += 4; i++; }
      else n += 3;
    }
    return n;
  }

  // ---------- availability ----------
  function available() {
    if (roomApi) return Promise.resolve(true);
    if (!window.claude || typeof window.claude.use !== 'function') return Promise.resolve(false);
    if (!usePromise) {
      try {
        usePromise = Promise.resolve(window.claude.use('room')).then(function (r) {
          if (r && typeof r.join === 'function') roomApi = r;
          return !!roomApi;
        }, function () { usePromise = null; return false; });
      } catch (e) { return Promise.resolve(false); }
    }
    return new Promise(function (resolve) {
      var t = setTimeout(function () { resolve(false); }, AVAIL_MS);
      usePromise.then(function (ok) { clearTimeout(t); resolve(ok); });
    });
  }

  // ---------- session ----------
  function newSession(role, code, name) {
    return {
      role: role, code: code, room: null, me: null,
      name: str(name || (CC.settings && CC.settings.name), 16, role === 'h' ? 'Host' : 'Guest'),
      t0: now(), lastSend: -1e9, tick: 0, timer: null, off: [],
      match: null,           // {g: guest peer, seed, b: boss, d: difficulty} chosen by the host
      coop: null,            // {boss, diff} when it is the two of you against a boss
      opp: null,             // opponent peer label
      oppName: 'Rival', seed: 0, started: false, lastHeard: 0,
      lastPresence: null, lastTick: -1,
      // actions
      seq: 0, queue: [], recv: 0, tokens: ACT_BURST, tokenAt: now(), dirty: false,
      // interpolation
      snaps: [], offset: null, latest: null, lastScore: null
    };
  }

  function fail(s, text) {
    if (S !== s) return;
    close();
    net.status = 'error';
    emit('error', { text: text });
  }

  function close() {
    var s = S;
    if (!s) return;
    S = null;
    if (s.timer) clearInterval(s.timer);
    for (var i = 0; i < s.off.length; i++) { try { s.off[i](); } catch (e) {} }
    if (s.room) {
      var room = s.room;
      var done = function () { try { room.leave().catch(function () {}); } catch (e) {} };
      try {
        room.presence({ bye: 1 }).catch(function () {});
        setTimeout(done, 120);   // give the goodbye a chance to go out
      } catch (e) { done(); }
    }
    net.status = 'idle';
    net.id = null;
    net.remote = null;
  }

  function open(s) {
    S = s;
    net.status = 'connecting';
    available().then(function (ok) {
      if (S !== s) return;
      if (!ok) return fail(s, 'online play is not available here');
      (roomApi.p2p ? roomApi.join('cc-' + s.code.toLowerCase(), s.role === 'h') : roomApi.join('cc-' + s.code.toLowerCase())).then(function (room) {
        if (S !== s) { if (!S || S.code !== s.code) room.leave().catch(function () {}); return; }
        s.room = room;
        s.t0 = now();
        net.status = 'waiting';
        // `bye` is cleared in case this page rejoins a room it just left
        room.presence({ bye: null, m: null, ok: null, a: null }).catch(function () {});
        var onErr = function () { fail(s, 'connection lost'); };
        s.off.push(room.onPeers(function () { if (S === s) scan(s); }, onErr));
        s.timer = setInterval(function () { if (S === s) pulse(s); }, 100);
        emit('waiting', { text: s.role === 'h' ? 'waiting for your friend: code ' + s.code : 'looking for match ' + s.code });
        pulse(s);
      }, function (e) {
        fail(s, e && e.code === 'limit_reached' ? 'too many rooms, try again' : e && e.code === 'code_taken' ? 'code already in use, host again' : 'could not reach the match server. Check your internet and try again');
      });
    });
  }

  function makeCode() {
    var c = '';
    for (var i = 0; i < 4; i++) c += LETTERS[Math.floor(Math.random() * LETTERS.length)];
    return c;
  }

  // ---------- handshake + receive ----------
  function scan(s) {
    if (!s.room) return;
    var peers = s.room.peers(), t = now(), i, p, d;
    var opp = null, host = null, guest = null;
    for (i = 0; i < peers.length; i++) {
      p = peers[i];
      if (p.sameTab) { s.me = p.peer; continue; }
      if (p.kind === 'agent') continue;
      d = p.presence;
      if (!d || d.p !== PROTO || d.bye) {
        if (d && d.bye && p.peer === s.opp) return opponentGone(s);
        if (d && !d.bye && !s.started && typeof d.p === 'string' && /^cc\d+$/.test(d.p) && d.p !== PROTO && d.r !== s.role) { // two versions of the game cannot play together
          var older = +d.p.slice(2) < +PROTO.slice(2);
          if (s.role === 'g') return fail(s, older ? 'your friend has an old version. Ask them to reload the page and host again' : 'you have an old version. Reload the page and join again');
          if (!s.warned) { s.warned = true; emit('waiting', { text: older ? 'Your friend has an old version. Ask them to reload the page and join again.' : 'You have an old version. Reload the page and host again.' }); }
        }
        continue;
      }
      if (p.peer === s.opp) opp = p;
      if (d.r === 'h' && (!host || (isObj(d.m) && !isObj(host.presence.m)))) host = p;
      if (d.r === 'g' && (!guest || p.peer < guest.peer)) guest = p;
    }
    if (!s.me) return;

    if (!s.started) {
      if (s.role === 'h') {
        if (host && !s.match && (isObj(host.presence.m) || host.peer < s.me)) return fail(s, 'code already in use, host again');
        if (s.match && !opp) { s.match = null; s.opp = null; }      // chosen guest vanished before readying
        if (!s.match && guest) {
          s.opp = guest.peer;
          s.match = { g: guest.peer, seed: 8 + 8 * Math.floor(Math.random() * 268000000) + Math.max(0, (CC.MAPS || []).indexOf(CC.settings && CC.settings.map)), b: s.coop ? s.coop.boss : null, d: s.coop ? s.coop.diff : null }; // the last three bits say which map
          s.dirty = true;
          opp = guest;
        }
        if (s.match && opp && opp.presence.ok === s.match.seed) {
          s.seed = s.match.seed;
          return start(s, opp);
        }
      } else if (host && isObj(host.presence.m)) {
        var m = host.presence.m;
        if (m.g !== s.me) return fail(s, 'match is full');
        var seed = int(m.seed, 1, 2147483646, 0);
        if (seed) { s.seed = seed; s.opp = host.peer; s.coop = pact(m.b, m.d); return start(s, host); }
      }
      return;
    }
    if (opp && opp.presence !== s.lastPresence) receive(s, opp.presence, t);
  }

  function pact(boss, diff) { // only bosses and levels that exist
    return typeof boss === 'string' && CC.BOSS && Object.prototype.hasOwnProperty.call(CC.BOSS, boss) ? { boss: boss, diff: diff === 'easy' || diff === 'hard' ? diff : 'normal' } : null;
  }
  function start(s, p) {
    s.started = true;
    s.oppName = str(p.presence.n, 16, 'Rival');
    s.lastHeard = now();
    s.dirty = true;
    net.status = 'playing';
    net.id = s.role === 'h' ? 0 : 1;
    send(s);
    emit('start', { seed: s.seed, id: net.id, name: s.oppName, boss: s.coop && s.coop.boss, diff: s.coop && s.coop.diff });
    if (S === s) receive(s, p.presence, now());
  }

  function opponentGone(s) {
    if (!s.started) {                       // left during the handshake: keep waiting
      s.match = null; s.opp = null; s.dirty = true;
      return;
    }
    var name = s.oppName;
    close();
    emit('left', { name: name, text: name + ' left the match' });
  }

  function receive(s, d, t) {
    s.lastPresence = d;
    var tick = int(d.c, 0, 1e9, -1);
    if (tick <= s.lastTick) return;         // duplicate or stale
    s.lastTick = tick;
    s.lastHeard = t;

    // our actions they have received
    var ack = int(d.k, 0, 1e9, 0);
    while (s.queue.length && s.queue[0].s <= ack) s.queue.shift();

    if (isObj(d.s)) snapshot(s, d.s, int(d.t, 0, 1e12, 0), t);

    // their actions for us: in order, exactly once
    if (Array.isArray(d.a)) {
      var base = int(d.b, 0, 1e9, 0);
      if (base > s.recv + 1) s.recv = base - 1;     // they gave up on older ones
      for (var i = 0; i < d.a.length && i < 64; i++) {
        var e = d.a[i];
        if (!Array.isArray(e) || e[0] !== s.recv + 1) continue;
        s.recv++;
        s.dirty = true;                             // ack soon
        s.tokens = Math.min(ACT_BURST, s.tokens + (t - s.tokenAt) * ACT_RATE / 1000);
        s.tokenAt = t;
        var type = typeof e[1] === 'string' ? e[1].slice(0, 32) : '';
        if (!type || s.tokens < 1) continue;
        s.tokens--;
        if (CC.bus) {
          try { CC.bus.emit('net:action', { type: type, data: clean(e[2], 0) }); }
          catch (err) { console.warn('net:action handler failed', err); }
        }
        if (S !== s) return;
      }
    }
  }

  function snapshot(s, v, st, t) {
    var p = Array.isArray(v.p) ? v.p : [], u = Array.isArray(v.v) ? v.v : [];
    var crabs = [];
    if (typeof v.cr === 'string') for (var i = 0; i < v.cr.length && i < TEAM_MAX; i++) { var ci = CRAB_IDS[parseInt(v.cr[i], 36)]; if (ci) crabs.push(ci); } // one base-36 digit each
    var snap = {
      st: st,
      x: num(p[0], -40, 40, 0), y: num(p[1], -60, 400, 0), z: num(p[2], -40, 40, 0),
      vx: num(u[0], -60, 60, 0), vy: num(u[1], -60, 60, 0), vz: num(u[2], -60, 60, 0),
      yaw: num(v.yw, -1e4, 1e4, 0), pitch: num(v.pt, -1.6, 1.6, 0),
      hp: num(v.hp, 0, 100, 100), alive: v.al === 1, onGround: v.og === 1,
      team: (typeof v.tm === 'string' ? v.tm.slice(0, TEAM_MAX).split('') : []).map(function (c) { return num(c.charCodeAt(0) - 35, 0, 55, 0); }),
      human: Array.isArray(v.hu) ? { x: num(v.hu[0], -40, 40, 0), y: num(v.hu[1], -60, 400, 0), z: num(v.hu[2], -40, 40, 0), yaw: num(v.hu[3], -1e4, 1e4, 0),
        hp: num(v.hu[4], 0, 700, 700), vx: num(v.hu[5], -60, 60, 0), vz: num(v.hu[6], -60, 60, 0), burn: num(v.hu[7], 0, 30, 0), wet: num(v.hu[8], 0, 1, 0) } : null,
      crabs: crabs, cur: int(v.cu, 0, Math.max(0, crabs.length - 1), 0),
      energy: num(v.en, 0, 100, 0), burn: num(v.bu, 0, 30, 0), shock: num(v.sh, 0, 30, 0),
      wet: num(v.we, 0, 1, 0), fire: v.f === 1, alt: v.g === 1,
      wild: Array.isArray(v.wd) ? v.wd.slice(0, 8).filter(Array.isArray).map(function (w) { return { key: int(w[0], 0, 1e6, 0), x: num(w[1], -40, 40, 0), z: num(w[2], -40, 40, 0) }; }) : [],
      boss: Array.isArray(v.bo) ? { x: num(v.bo[0], -40, 40, 0), y: num(v.bo[1], -60, 400, 0), z: num(v.bo[2], -40, 40, 0), vx: num(v.bo[3], -60, 60, 0), vy: num(v.bo[4], -60, 60, 0), vz: num(v.bo[5], -60, 60, 0),
        yaw: num(v.bo[6], -1e4, 1e4, 0), hp: num(v.bo[7], 0, 5000, 0), poise: num(v.bo[8], 0, 1000, 0), onGround: v.bo[9] === 1 } : null,
      giant: Array.isArray(v.gi) ? [num(v.gi[0], -40, 40, 0), num(v.gi[1], -40, 40, 0)] : null,
      army: int(v.ar, 0, 4000, 0), score: int(v.sc, 0, 99, 0), round: int(v.ro, 0, 999, 0)
    };
    // clock offset = smallest observed delay, drifting up slowly so it can recover
    var off = t - st;
    if (s.offset === null || off < s.offset) s.offset = off;
    else s.offset += Math.min(off - s.offset, 1);
    s.snaps.push(snap);
    if (s.snaps.length > 30) s.snaps.shift();
    s.latest = snap;
    net.remote = snap;
  }

  // ---------- send ----------
  function r2(v) { return typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : 0; }

  function bossState(b) { return [r2(b.pos.x), r2(b.pos.y), r2(b.pos.z), r2(b.vel.x), r2(b.vel.y), r2(b.vel.z), r2(b.yaw), b.alive ? Math.max(0.01, r2(b.hp)) : 0, r2(b.poise), b.onGround ? 1 : 0]; }
  function localState() {
    var p = CC.me || (CC.players && CC.players.find(function (q) { return q && q.isLocal; }));
    if (!p || !p.pos) return null;
    var v = p.vel || { x: 0, y: 0, z: 0 }, i = p.input || {}, busy = p.swapWait > 0 || p.stag > 0 || !!p.hold;
    return {
      p: [r2(p.pos.x), r2(p.pos.y), r2(p.pos.z)], v: [r2(v.x), r2(v.y), r2(v.z)],
      yw: r2(p.yaw), pt: r2(p.pitch), hp: r2(p.hp), hu: p.human ? [r2(p.human.pos.x), r2(p.human.pos.y), r2(p.human.pos.z), r2(p.human.yaw), r2(p.human.hp), r2(p.human.vel.x), r2(p.human.vel.z), r2(p.human.burn), r2(p.human.wet)] : null, tm: (p.hpOf || []).slice(0, TEAM_MAX).map(function (h) { return String.fromCharCode(35 + Math.ceil(Math.max(0, Math.min(55, h)))); }).join(''), al: p.alive ? 1 : 0, og: p.onGround ? 1 : 0,
      cr: (p.crabs || []).slice(0, TEAM_MAX).map(function (id) { return CRAB_IDS.indexOf(id); }).filter(function (k) { return k >= 0; }).map(function (k) { return k.toString(36); }).join(''), cu: p.cur | 0, en: r2(p.energy), bu: r2(p.burn),
      sh: r2(p.shock), we: r2(p.wet), f: i.fire && !busy ? 1 : 0, g: i.alt && !busy ? 1 : 0,
      sc: p.score | 0, ro: localRound(), bo: net.id === 0 && CC.coop ? bossState(CC.players[2]) : null, // the host runs the boss
      gi: (function () { var g = CC.pals && CC.pals.giant(CC.players[1 - net.id]); return g ? [r2(g.x), r2(g.z)] : null; })(), // and where their giant Clawd is
      ar: CC.pals ? CC.pals.army(CC.players[1 - net.id] || {}) : 0, // your rival's tiny Clawds left on this screen: the one they bite keeps count
      wd: net.id === 0 && CC.wild ? CC.wild.filter(function (w) { return w.alive; }).slice(0, 8).map(function (w) { return [w.key, r2(w.x), r2(w.z)]; }) : null // where the host sees the wild crabs
    };
  }

  function send(s) {
    if (!s.room) return;
    var t = now();
    s.lastSend = t;
    s.dirty = false;
    while (s.queue.length && t - s.queue[0].at > ACTION_TTL) s.queue.shift();
    var patch = {
      p: PROTO, r: s.role, n: s.name, c: ++s.tick, t: Math.round(t),
      m: s.match, ok: s.role === 'g' && s.seed ? s.seed : null,
      s: s.started ? localState() : null,
      k: s.recv, b: s.queue.length ? s.queue[0].s : s.seq + 1, a: null
    };
    var room = MAX_PRESENCE - bytes(JSON.stringify(patch)), list = [];
    for (var i = 0; i < s.queue.length; i++) {
      room -= s.queue[i].size + 1;
      if (room < 0) break;
      list.push(s.queue[i].e);
    }
    if (list.length) patch.a = list;
    try {
      s.room.presence(patch).catch(function (e) {
        if (e && (e.code === 'not_granted' || e.code === 'revoked' || e.code === 'capability_disabled' || e.code === 'capability_removed')) {
          fail(s, 'you cannot connect to online play from this view');
        }
      });
    } catch (e) {}
  }

  function pulse(s) {
    var t = now();
    scan(s);
    if (S !== s) return;
    if (s.started && t - s.lastHeard > SILENCE_MS) return opponentGone(s);
    if (!s.started && s.role === 'g' && t - s.t0 > NO_HOST_MS) return fail(s, s.room.trouble === 'blocked' ? 'found your friend, but your two networks will not connect. Both join the same Wi-Fi or hotspot and try again' : 'nobody is hosting ' + s.code + '. The host has to keep the game open, and you both need the same link');
    var every = s.started ? IDLE_MS : HANDSHAKE_MS;
    if (s.dirty || t - s.lastSend >= every) send(s);
  }

  // ---------- apply remote ----------
  function setv(p, key, x, y, z) {
    var v = p[key] || (p[key] = { x: 0, y: 0, z: 0 });
    v.x = x; v.y = y; v.z = z;
  }

  function apply(s, t) {
    var L = s.latest;
    if (!L || !CC.players) return;
    var p = null;
    for (var i = 0; i < CC.players.length; i++) if (CC.players[i] && CC.players[i].isRemote) { p = CC.players[i]; break; }
    if (!p) return;

    var rt = t - s.offset - DELAY_MS, q = s.snaps, a = q[0], b = null;
    for (var j = q.length - 1; j >= 0; j--) {
      if (q[j].st <= rt) { a = q[j]; b = q[j + 1] || null; break; }
    }
    if (b) {
      var span = b.st - a.st, f = span > 0 ? (rt - a.st) / span : 1;
      var dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      if (dx * dx + dy * dy + dz * dz > 36 + (a.vx * a.vx + a.vz * a.vz) * 0.04) f = 1;      // respawn/teleport: don't glide
      setv(p, 'pos', a.x + dx * f, a.y + dy * f, a.z + dz * f);
      setv(p, 'vel', a.vx + (b.vx - a.vx) * f, a.vy + (b.vy - a.vy) * f, a.vz + (b.vz - a.vz) * f);
      var dyaw = b.yaw - a.yaw;
      dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
      p.yaw = a.yaw + dyaw * f;
      p.pitch = a.pitch + (b.pitch - a.pitch) * f;
    } else {
      var e = Math.max(0, Math.min(EXTRAP_MS, rt - a.st)) / 1000;
      setv(p, 'pos', a.x + a.vx * e, a.y + (a.onGround ? 0 : a.vy * e), a.z + a.vz * e);
      setv(p, 'vel', a.vx, a.vy, a.vz);
      p.yaw = a.yaw; p.pitch = a.pitch;
    }

    var B = net.id === 1 && CC.coop && CC.players[2];
    if (B && a.boss && L.boss && L.round === localRound()) { // the same smoothing for the boss
      var g = b && b.boss, m = a.boss, w = g ? Math.max(0, Math.min(1, (rt - a.st) / Math.max(1, b.st - a.st))) : 0, ex = g ? 0 : Math.max(0, Math.min(EXTRAP_MS, rt - a.st)) / 1000; g = g || m;
      setv(B, 'pos', m.x + (g.x - m.x) * w + m.vx * ex, m.y + (g.y - m.y) * w, m.z + (g.z - m.z) * w + m.vz * ex); setv(B, 'vel', m.vx, m.vy, m.vz);
      B.yaw = m.yaw + Math.atan2(Math.sin(g.yaw - m.yaw), Math.cos(g.yaw - m.yaw)) * w;
      if (L.boss.hp < B.hp - 3) B.hurtGlow = 1;
      B.hp = L.boss.hp; B.poise = L.boss.poise; B.onGround = m.onGround; B.alive = B.hp > 0;
    }
    p.name = s.oppName;
    p.onGround = L.onGround;
    if (L.crabs.length) {
      var mine = p.crabs || (p.crabs = []);
      mine.length = L.crabs.length;
      for (var c = 0; c < L.crabs.length; c++) mine[c] = L.crabs[c];
      p.cur = L.cur;
    }
    p.energy = L.energy; p.wet = L.wet;
    var inp = p.input || (p.input = { mx: 0, mz: 0, jump: false, sprint: false, fire: false, alt: false, net: false, swap: -1 });
    inp.fire = L.fire; inp.alt = L.alt;
    // health and score only from a state belonging to the round we are in
    if (L.round === localRound()) {
      if (CC.pals && CC.me && !CC.coop) { CC.pals.match(CC.me, L.army); CC.pals.ease(CC.me, L.giant); }
      if (net.id === 1 && CC.wild) L.wild.forEach(function (n) { var w = CC.wild.find(function (k) { return k.key === n.key; }); if (w) { w.nx = n.x; w.nz = n.z; } });
      p.hp = L.hp; if (L.team.length === L.crabs.length) p.hpOf = L.team; p.alive = L.alive; p.burn = L.burn; p.shock = L.shock;
      var h = p.human, H = L.human;
      if (h && H) { // ease the trainer towards their latest spot
        var k = Math.abs(H.x - h.pos.x) + Math.abs(H.z - h.pos.z) > 6 ? 1 : 0.18, dy2 = H.yaw - h.yaw;
        setv(h, 'pos', h.pos.x + (H.x - h.pos.x) * k, h.pos.y + (H.y - h.pos.y) * k, h.pos.z + (H.z - h.pos.z) * k);
        setv(h, 'vel', H.vx, 0, H.vz); h.yaw += Math.atan2(Math.sin(dy2), Math.cos(dy2)) * k;
        if (H.hp < h.hp - 0.5) h.hurtGlow = 1;
        h.hp = H.hp; h.burn = H.burn; h.wet = H.wet; h.alive = L.alive;
      }
    }
    // edge-triggered, so a stale value never undoes a score main.js just counted
    if (L.score !== s.lastScore) { p.score = L.score; s.lastScore = L.score; }
  }

  // ---------- public ----------
  var net = CC.net = {
    status: 'idle',          // idle | connecting | waiting | playing | error
    id: null,                // 0 host, 1 guest, once started
    remote: null,            // last validated remote snapshot (hp, alive, score, round, ...)
    available: available,
    host: function (name, coop) { // coop: {boss, diff} to fight a boss together
      close();
      var code = makeCode(), s = newSession('h', code, name);
      s.coop = coop ? pact(coop.boss, coop.diff) : null;
      open(s);
      return { code: code };
    },
    join: function (code, name) {
      close();
      var c = String(code || '').toUpperCase().replace(/[^A-Z]/g, '');
      if (c.length !== 4) {
        net.status = 'error';
        emit('error', { text: 'codes are 4 letters' });
        return;
      }
      open(newSession('g', c, name));
    },
    leave: close,
    sendAction: function (type, data) {
      var s = S;
      if (!s || !s.started) return;
      var json, size;
      try { json = JSON.stringify([s.seq + 1, String(type).slice(0, 32), data === undefined ? null : data]); }
      catch (e) { return console.warn('net: action is not JSON', type); }
      size = bytes(json);
      if (size > MAX_ACTION) return console.warn('net: action too big, dropped', type, size);
      s.queue.push({ s: ++s.seq, e: JSON.parse(json), size: size, at: now() });
      if (s.queue.length > 600) s.queue.shift();
      s.dirty = true;
    },
    sync: function () {
      var s = S;
      if (!s || !s.started) return;
      scan(s);
      if (S !== s) return;
      var t = now();
      if (t - s.lastHeard > SILENCE_MS) return opponentGone(s);
      apply(s, t);
      var since = t - s.lastSend;
      if (since >= SEND_MS || (s.dirty && since >= URGENT_MS)) send(s);
    }
  };
})();
