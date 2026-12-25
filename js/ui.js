window.CC = window.CC || {};
(function () {
  'use strict';
  var ui = CC.ui = CC.ui || {};
  var KEY = 'claude-catchers.settings';
  var els = {}, last = {};
  var current = 'title', ready = false;
  var pickMode = 'bot', picked = [], crabs2 = [];
  var helpFrom = 'title';
  var rivalName = '', netBusy = 0;
  var baseSens = 1, sensMul = 1;
  var spread = 0, lastCount = 0, goT = 0, hitT = 0;
  var scoresSeen = [0, 0], roundWinner = -1;
  var icons = {};
  var arcs = [], markers = [];
  var coarse = false;
  var touch = CC.touch = CC.touch || { mx: 0, mz: 0, dx: 0, dy: 0, fire: false, alt: false, jump: false, net: false, swap: -1 };

  function $(id) { return document.getElementById(id); }
  function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }
  // DOM writes only on change
  function changed(key, v) { if (last[key] === v) return false; last[key] = v; return true; }
  function text(key, el, v) { if (changed(key, v)) el.textContent = v; }
  function show(key, el, on) { if (changed(key, !!on)) el.hidden = !on; }
  function sfx(name) { if (CC.audio && CC.audio.play) CC.audio.play(name); }
  function hex(c, fallback) {
    if (typeof c === 'number') return '#' + ('000000' + c.toString(16)).slice(-6);
    return c || fallback;
  }
  function crabInfo(id) { return (CC.crabById && CC.crabById[id]) || { id: id, name: id, element: '', primary: {}, alt: {} }; }

  function fallbackIcon(id) {
    var c = crabInfo(id), col = hex(c.color, '#d97757');
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><g stroke="#15323b" stroke-width="3" fill="' + col + '">' +
      '<path d="M16 42L5 50M20 46l-8 12M48 42l11 8M44 46l8 12" fill="none" stroke-width="4"/>' +
      '<circle cx="12" cy="22" r="9"/><circle cx="52" cy="22" r="9"/><ellipse cx="32" cy="40" rx="21" ry="15"/>' +
      '<g fill="#f4fff9"><circle cx="25" cy="23" r="5"/><circle cx="39" cy="23" r="5"/></g></g></svg>';
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
  }
  function icon(id) {
    if (icons[id]) return icons[id];
    var url = null;
    try { if (CC.crabs && CC.crabs.icon) url = CC.crabs.icon(id, 128); } catch (e) { url = null; }
    return (icons[id] = url || fallbackIcon(id));
  }
  function img(id) { var i = document.createElement('img'); i.alt = ''; i.src = icon(id); return i; }

  /* ---------- settings ---------- */
  function settings() { return (CC.settings = CC.settings || { sens: 1, volume: 0.7, difficulty: 'normal', quality: 'high' }); }
  function save() {
    var s = settings();
    try { localStorage.setItem(KEY, JSON.stringify({ sens: sensMul, volume: s.volume, shake: s.shake, difficulty: s.difficulty, map: s.map, quality: s.quality })); } catch (e) {}
    if (CC.bus) CC.bus.emit('settings', s);
  }
  function applySettings() {
    var s = settings(), v = {};
    baseSens = s.sens || 1;
    try { v = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { v = {}; }
    if (v.sens >= 0.2 && v.sens <= 3) sensMul = v.sens;
    s.sens = baseSens * sensMul;
    if (v.volume >= 0 && v.volume <= 1) s.volume = v.volume;
    if (typeof s.volume !== 'number') s.volume = 0.7;
    s.shake = v.shake >= 0 && v.shake <= 1 ? v.shake : 0.15;
    if (/^(easy|normal|hard)$/.test(v.difficulty)) s.difficulty = v.difficulty;
    s.map = CC.MAPS.indexOf(v.map) >= 0 ? v.map : 'grove';
    if (/^(high|low)$/.test(v.quality)) s.quality = v.quality;
    s.difficulty = s.difficulty || 'normal';
    s.quality = s.quality || 'high';
    $('s-sens').value = sensMul; $('o-sens').textContent = sensMul.toFixed(1);
    $('s-vol').value = s.volume; $('o-vol').textContent = Math.round(s.volume * 100) + '%';
    $('s-shake').value = s.shake; $('o-shake').textContent = s.shake ? Math.round(s.shake * 100) + '%' : 'Off';
    $('s-quality').value = s.quality;
    markDifficulty();
    if (CC.audio && CC.audio.setVolume) CC.audio.setVolume(s.volume);
    if (CC.bus) CC.bus.emit('settings', s);
  }
  function markDifficulty() {
    each('[data-diff]', function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-diff') === settings().difficulty)); });
    each('[data-map]', function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-map') === settings().map)); });
  }

  /* ---------- screens ---------- */
  var MENU_SCREENS = { title: 1, pick: 1, online: 1, help: 1, matchEnd: 1 };

  ui.screen = function (name) {
    name = name || 'none';
    if (!ready) { current = name; return; }
    var prev = current;
    current = name;
    each('.screen', function (s) { s.hidden = s.id !== 'screen-' + name; });
    if (name === 'help' && prev !== 'help') helpFrom = prev === 'pause' ? 'pause' : 'title';
    // settings panel follows the player into the pause menu
    var set = $('settings');
    if (name === 'pause') $('pause-settings').appendChild(set);
    else if (name === 'title') $('screen-title').querySelector('.title-col').insertBefore(set, $('loading'));
    if (name === 'pick') buildCards();
    if (name === 'pause') $('pause-note').hidden = CC.mode !== 'online';
    if (name === 'roundEnd') fillRound();
    if (name === 'matchEnd') fillMatch();
    if (name !== 'none' && name !== 'pause') resetTouch();
    if (name === 'none') resetTouch();
    last.hud = last.touchOn = undefined;
    updateVisibility();
    var a = document.activeElement;
    if (name === 'none' || name === 'roundEnd') { if (a && a.blur && a !== document.body) a.blur(); }
    else {
      var f = document.querySelector('#screen-' + name + ' .btn.primary:not(:disabled), #screen-' + name + ' .card, #screen-' + name + ' .btn:not(:disabled)');
      if (f) f.focus({ preventScroll: true });
      $('screen-' + name).scrollTop = 0;
    }
  };

  function updateVisibility() {
    var inGame = !MENU_SCREENS[current] && CC.state !== 'menu' && !!CC.me;
    if (current === 'help' && helpFrom === 'pause') inGame = false;
    show('hud', els.hud, inGame);
    show('touchOn', els.touch, coarse && inGame && current === 'none');
  }

  /* ---------- crab picking ---------- */
  function buildCards() {
    var box = $('cards');
    if (!box.children.length) {
      (CC.CRABS || []).forEach(function (c) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'card'; b.setAttribute('data-id', c.id);
        b.style.setProperty('--c', hex(c.color, '#6a9bcc'));
        function span(cls, t) { var s = document.createElement('span'); s.className = cls; if (t) s.textContent = t; return s; }
        var head = span('head'), names = span('');
        names.appendChild(span('cname', c.name));
        names.appendChild(span('elem', c.element));
        head.appendChild(img(c.id)); head.appendChild(names);
        b.appendChild(head);
        [c.primary, c.alt].forEach(function (a) {
          if (!a) return;
          var line = span('atk'), n = document.createElement('b');
          n.textContent = a.name + '. ';
          line.appendChild(n); line.appendChild(document.createTextNode(a.text || ''));
          b.appendChild(line);
        });
        var beats = CC.beats(c.id).map(function (d) { return crabInfo(d).element.toLowerCase(); });
        var st = span('atk strong'), sb = document.createElement('b'); sb.textContent = 'Strong against ';
        st.appendChild(sb); if (!beats.length) sb.textContent = 'No strengths or weaknesses.'; else st.appendChild(document.createTextNode(beats.slice(0, -1).join(', ') + ' and ' + beats[beats.length - 1] + '.')); b.appendChild(st);
        b.addEventListener('click', function () {
          var i = picked.indexOf(c.id);
          if (i >= 0) picked.splice(i, 1);
          else { if (picked.length === CC.TEAM) picked.shift(); picked.push(c.id); }
          markCards();
        });
        box.appendChild(b);
      });
    }
    $('pick-go').textContent = pickMode === 'online' ? 'Find your friend' : pickMode === 'practice' ? 'Start practice' : 'Start the fight';
    markCards();
  }
  function markCards() {
    each('#cards .card', function (b) {
      var i = picked.indexOf(b.getAttribute('data-id'));
      b.setAttribute('aria-pressed', String(i >= 0));
      var badge = b.querySelector('.badge');
      if (i >= 0) {
        if (!badge) { badge = document.createElement('span'); badge.className = 'badge'; b.appendChild(badge); }
        badge.textContent = i + 1;
      } else if (badge) b.removeChild(badge);
    });
    $('pick-count').textContent = picked.length + ' of ' + CC.TEAM + ' picked';
    $('pick-go').disabled = picked.length !== CC.TEAM;
  }

  /* ---------- online ---------- */
  function hostOff(v) { document.querySelectorAll('.hostbtn').forEach(function (b) { b.disabled = v; }); }
  function status(t) { $('online-status').textContent = t; }
  function openOnline() {
    var forms = $('online-forms'), token = ++netBusy;
    forms.hidden = true; $('code-box').hidden = true; hostOff(false);
    ui.screen('online');
    status('Checking the connection…');
    var p;
    try { p = Promise.resolve(CC.net && CC.net.available ? CC.net.available() : false); }
    catch (e) { p = Promise.resolve(false); }
    p.then(null, function () { return false; }).then(function (ok) {
      if (token !== netBusy) return;
      if (ok) { forms.hidden = false; status('Host a duel or a boss fight, or join with a code.'); $('host-btn').focus({ preventScroll: true }); }
      else status('Could not connect to online play here. Check your internet and try again. On claude.ai, the host has to invite you by email.');
    });
  }
  function netCall(fn, onOk) {
    var token = netBusy, p;
    try { p = Promise.resolve(fn()); } catch (e) { p = Promise.reject(e); }
    p.then(function (r) { if (token === netBusy && onOk) onOk(r); }, function (e) {
      if (token !== netBusy) return;
      hostOff(false);
      status((e && e.message) || 'Could not connect. Try again.');
    });
  }
  function leaveNet() {
    netBusy++;
    try { if (CC.net && CC.net.leave) CC.net.leave(); } catch (e) {}
  }
  function onNet(e) {
    if (!e) return;
    if (e.name) rivalName = String(e.name).slice(0, 24);
    if (e.type === 'waiting') {
      if (current === 'online') status(e.text || 'Waiting for your friend…');
    } else if (e.type === 'start') {
      if (current === 'online') startGame({ mode: 'online', crabs: crabs2.slice(), seed: e.seed, id: e.id, map: CC.MAPS[e.seed % 8] || 'grove', boss: e.boss || null, diff: e.diff });
    } else if (e.type === 'left') {
      if (current === 'online') { hostOff(false); $('code-box').hidden = true; status(e.text || 'Your friend left.'); }
      else ui.toast(e.text || 'Your rival left the match');
    } else if (e.type === 'error') {
      if (current === 'online') { hostOff(false); status(e.text || 'Connection problem. Try again.'); }
      else ui.toast(e.text || 'Connection problem');
    }
  }

  /* ---------- game flow ---------- */
  function startGame(opts) {
    scoresSeen = [0, 0]; roundWinner = -1; lastCount = 0; goT = 0;
    if (opts.mode !== 'online') rivalName = '';
    last = {};
    clearFx();
    ui.screen('none');
    if (CC.game && CC.game.start) CC.game.start(opts);
    else { ui.screen('title'); ui.toast('The game has not finished loading'); }
  }
  function quit() {
    leaveNet();
    if (CC.game && CC.game.quit) CC.game.quit();
    clearFx();
    ui.screen('title');
  }
  function clearFx() {
    if (!els.feed) return;
    els.feed.textContent = ''; els.toast.textContent = ''; els.countdown.textContent = '';
    els.vignette.style.opacity = 0;
    arcs.forEach(function (a) { a.t = 0; a.el.style.opacity = 0; });
    delete last.vig; delete last.count;
  }
  function meAndFoe() {
    var ps = CC.players || [], me = CC.me || ps[0];
    var foe = me && CC.players.length > 1 ? CC.foeOf(me) : ps[1];
    return [me, foe];
  }
  function foeName(foe) {
    if (CC.mode === 'online' && rivalName) return rivalName;
    return (foe && foe.name) ? String(foe.name) : (CC.mode === 'bot' ? 'Computer' : 'Rival');
  }
  function fillRound() {
    var p = meAndFoe(), me = p[0], foe = p[1], title = 'Round over';
    if (me && foe) {
      var ms = me.score || 0, fs = foe.score || 0;
      if (me.alive === false && foe.alive !== false) title = 'Round lost';
      else if (foe.alive === false && me.alive !== false) title = 'Round won';
      else if (ms > scoresSeen[0]) title = 'Round won';
      else if (fs > scoresSeen[1]) title = 'Round lost';
      scoresSeen = [ms, fs];
      last.round = ms + ' to ' + fs;
      $('round-score').textContent = last.round;
    }
    $('h-round').textContent = title;
  }
  function fillMatch() {
    var p = meAndFoe(), me = p[0], foe = p[1];
    var ms = me ? me.score || 0 : 0, fs = foe ? foe.score || 0 : 0;
    $('h-match').textContent = ms > fs ? 'You win' : fs > ms ? 'You lose' : 'Draw';
    if (foe && foe.boss) { $('h-match').textContent = ms > fs ? (CC.coop ? 'You two beat ' : 'You beat ') + foe.name : foe.name + ' wins'; if (CC.coop && ms > fs && !me.alive) { $('match-score').textContent = 'Your friend finished it off'; return; } $('match-score').textContent = ms > fs ? 'Your trainer had ' + Math.ceil(me.human.hp) + ' health left' : foe.name + ' had ' + Math.ceil(100 * foe.hp / foe.maxHp) + '% health left'; return; }
    $('match-score').textContent = 'Your trainer ' + Math.ceil(me && me.human ? me.human.hp : 0) + ', rival trainer ' + Math.ceil(foe && foe.human ? foe.human.hp : 0);
  }

  /* ---------- transient HUD ---------- */
  ui.toast = function (msg, color) {
    if (!els.toast) return;
    // The same message again (only a number changed) updates the line that is already there
    var key = String(msg).replace(/[\d.]+/g, '#'), d = null, i;
    for (i = 0; i < els.toast.children.length; i++) if (els.toast.children[i].toastKey === key) d = els.toast.children[i];
    if (d) { clearTimeout(d.toastEnd); if (d.style.animation !== 'none') d.style.animation = 'none'; }
    else { d = document.createElement('div'); d.toastKey = key; els.toast.appendChild(d); }
    if (d.textContent !== String(msg)) d.textContent = msg;
    if (color != null) d.style.borderBottomColor = hex(color, '#d97757');
    while (els.toast.children.length > 3) els.toast.removeChild(els.toast.firstChild);
    d.toastEnd = setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 2400);
  };
  ui.kill = function (msg) {
    if (!els.feed) return;
    var d = document.createElement('div');
    d.textContent = msg;
    els.feed.appendChild(d);
    while (els.feed.children.length > 4) els.feed.removeChild(els.feed.firstChild);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 5000);
  };
  ui.hitmarker = function (kind) {
    var h = els.hit;
    if (!h) return;
    var now = performance.now();
    if (now - hitT < 90) return; // continuous weapons hit every step
    hitT = now;
    h.classList.remove('show');
    h.classList.toggle('big', kind === 'kill' || kind === 'crit' || kind === 'big');
    void h.offsetWidth;
    h.classList.add('show');
  };
  // angle: radians relative to where you look, 0 ahead, positive to the right
  ui.hurt = function (amount, angle) {
    if (!els.arcs) return;
    last.flash = Math.min(0.55, (last.flash || 0) + (amount || 0) / 28);
    if (typeof angle !== 'number' || !isFinite(angle)) return;
    var best = arcs[0], i;
    for (i = 0; i < arcs.length; i++) {
      var a = arcs[i];
      if (a.t > 0 && Math.abs(Math.atan2(Math.sin(a.a - angle), Math.cos(a.a - angle))) < 0.4) { best = a; break; }
      if (a.t < best.t) best = a;
    }
    best.a = angle; best.t = 1.1;
    best.el.style.transform = 'rotate(' + angle + 'rad)';
  };

  /* ---------- crosshair ---------- */
  var CROSS = {
    ember: { n: [0, 120, 240], ring: true, gap: 11, grow: 8 },
    tide: { n: [0, 90, 180, 270], gap: 8, grow: 8 },
    fault: { n: [0, 180], dot: true, gap: 13, grow: 9 },
    volt: { n: [45, 135, 225, 315], gap: 12, grow: 9 },
    alka: { n: [90, 180, 270], ring: false, dot: true, gap: 10, grow: 10 },
    magna: { n: [90, 270], ring: true, dot: true, gap: 13, grow: 6 },
    rime: { n: [0, 60, 120, 180, 240, 300], gap: 11, grow: 7 },
    gale: { n: [45, 165, 285], ring: true, gap: 13, grow: 12 },
    orbit: { n: [0, 180], ring: true, dot: true, gap: 14, grow: 6 },
    tempo: { n: [0, 60], ring: true, dot: true, gap: 10, grow: 5 },
    haiku: { n: [60, 180, 300], dot: true, gap: 11, grow: 9 },
    sonnet: { n: [90, 270], ring: true, gap: 15, grow: 12 },
    bloom: { n: [0, 72, 144, 216, 288], dot: true, gap: 11, grow: 7 },
    lumen: { n: [0, 45, 90, 135, 180, 225, 270, 315], dot: true, gap: 10, grow: 5 },
    slick: { n: [180], ring: true, dot: true, gap: 12, grow: 8 },
    jelly: { n: [0, 120, 240], ring: true, dot: true, gap: 12, grow: 10 },
    shade: { n: [45, 225], dot: true, gap: 11, grow: 6 },
    jinx: { n: [45, 135, 225, 315], dot: true, gap: 13, grow: 13 },
    boom: { n: [0, 180], ring: true, dot: true, gap: 13, grow: 11 },
    titan: { n: [90, 270], dot: true, gap: 16, grow: 10 },
    echo: { n: [90, 270], ring: true, dot: true, gap: 12, grow: 9 },
    comet: { n: [0, 72, 144, 216, 288], gap: 9, grow: 6 },
    none: { n: [0, 90, 180, 270], dot: true, gap: 8, grow: 8 }
  };
  function buildCross(id) {
    var d = CROSS[id] || CROSS.none, x = els.cross;
    x.textContent = '';
    x.setAttribute('data-crab', id);
    function add(cls, a) {
      var i = document.createElement('i');
      if (cls) i.className = cls;
      if (a != null) i.style.setProperty('--a', a + 'deg');
      x.appendChild(i);
    }
    d.n.forEach(function (a) { add('', a); });
    if (d.ring) add('ring');
    if (d.dot) add('dot');
    last.gap = null;
  }

  /* ---------- per-frame ---------- */
  function hpAt(p, i) { return i === p.cur ? p.hp : (p.hpOf && p.hpOf[i]) || 0; }
  function slots(me, foe) {
    var hand = CC.hand(me), vs = foe && foe.crabs ? CC.crabOf(foe) : '', key = hand.map(function (i) { return i + me.crabs[i] + Math.ceil(hpAt(me, i) / 4); }).join(',') + '|' + me.cur + vs + (me.swapCd > 0 ? 'w' : '');
    if (!changed('slots', key)) return;
    var box = els.slots, k;
    while (box.children.length < CC.HAND) {
      var s = document.createElement('div'), n = document.createElement('span'), im = document.createElement('img');
      s.className = 'slot'; n.textContent = box.children.length + 1; im.alt = '';
      var life = document.createElement('b'); s.appendChild(im); s.appendChild(n); s.appendChild(life); box.appendChild(s);
      s.addEventListener('pointerdown', slotTap(box.children.length - 1));
    }
    box.classList.toggle('many', hand.length > 6);
    for (k = 0; k < box.children.length; k++) {
      var el = box.children[k], i = hand[k], pic = el.firstChild; el.hidden = i == null; if (i == null) continue;
      var id = me.crabs[i];
      el.className = 'slot' + (i === me.cur ? ' on' : me.swapCd > 0 ? ' wait' : '') + (hpAt(me, i) <= 0 ? ' out' : '') + (vs && CC.effect(id, vs) > 1 ? ' strong' : '');
      el.lastChild.style.transform = 'scaleX(' + Math.max(0, hpAt(me, i) / (me.maxHp || 100)) + ')';
      if (pic.getAttribute('data-id') !== id) { pic.src = icon(id); pic.setAttribute('data-id', id); }
      pic.alt = crabInfo(id).name;
    }
  }
  function slotTap(k) {
    return function (e) { e.preventDefault(); var i = CC.me && CC.me.crabs ? CC.hand(CC.me)[k] : null; if (i != null) touch.swap = i; };
  }
  function attack(which, me, def) {
    var el = els[which], cd = 0;
    if (me.cool && me.cool[which] > 0) cd = Math.min(1, me.cool[which]);
    var q = Math.round(cd * 50) / 50;
    if (changed(which + 'cd', q)) {
      el.firstElementChild.style.setProperty('--cd', q);
      el.classList.toggle('cooling', q > 0);
    }
    var poor = !(me.boost > 0) && !!(def && def.cost && me.energy < def.cost);
    if (changed(which + 'poor', poor)) el.classList.toggle('poor', poor);
    text(which + 'name', el.lastElementChild, def === CC.crabById.alka.primary && CC.me ? CC.chem.name(CC.me) : (def && def.name) || '');
  }
  function pips(key, el, n) {
    if (!changed(key, n)) return;
    if (n > 6) { el.textContent = n + ' crabs'; return; }
    el.textContent = ''; for (var i = 0; i < n; i++) el.appendChild(document.createElement('i')).className = 'on';
  }
  function bar(key, el, frac) {
    var q = Math.round(Math.max(0, Math.min(1, frac)) * 200) / 200;
    if (changed(key, q)) el.style.transform = 'scaleX(' + q + ')';
  }
  function wildMarkers(me) {
    var wild = CC.wild || [], used = 0, w = window.innerWidth, h = window.innerHeight;
    var sy = Math.sin(me.yaw || 0), cy = Math.cos(me.yaw || 0);
    for (var i = 0; i < wild.length && used < markers.length; i++) {
      var c = wild[i];
      if (!c || !c.alive || !me.pos) continue;
      var dx = c.x - me.pos.x, dz = c.z - me.pos.z;
      var b = Math.atan2(dx * cy - dz * sy, -dx * sy - dz * cy);
      if (Math.abs(b) < 0.75) continue;
      var m = markers[used++];
      var kind = c.key && CC.crabById && CC.crabById[c.key] ? c.key : c.id;
      if (m.kind !== kind) { m.kind = kind; m.img.src = icon(kind); }
      var x = Math.round(w / 2 + Math.sin(b) * (w / 2 - 28));
      var y = Math.round(h / 2 - Math.cos(b) * (h / 2 - 150));
      if (x !== m.x || y !== m.y) { m.x = x; m.y = y; m.el.style.transform = 'translate(' + x + 'px,' + y + 'px)'; }
      if (m.off) { m.off = false; m.el.hidden = false; }
    }
    for (; used < markers.length; used++) if (!markers[used].off) { markers[used].off = true; markers[used].el.hidden = true; }
  }

  ui.sync = function (dt) {
    if (!ready) return;
    dt = dt || 0.016;
    if (CC.state !== last.state) {
      if (CC.state === 'countdown') { scoresSeen = meAndFoe().map(function (p) { return (p && p.score) || 0; }); }
      last.state = CC.state;
    }
    updateVisibility();
    if (els.hud.hidden) return;
    var pair = meAndFoe(), me = pair[0], foe = pair[1];
    if (!me) return;

    var max = me.maxHp || 100, hp = Math.max(0, me.hp || 0);
    var hu = me.human; if (hu) { text('trn', els.trNum, Math.ceil(hu.hp)); bar('trb', els.trBar, hu.hp / hu.maxHp); text('aid', els.aid, 'Swap ' + (me.out ? 'gone' : me.swapCd > 0 ? 'in ' + Math.ceil(me.swapCd) : 'ready')); }
    text('hpl', els.hpLabel, crabInfo(CC.crabOf(me)).name); text('hp', els.hpNum, Math.ceil(hp)); bar('hpb', els.hpBar, hp / max);
    text('en', els.enNum, me.boost > 0 ? 'Unlimited ' + Math.ceil(me.boost) + 's' + (CC.haste(me) > 4 ? ', ' + CC.speedText(me) : '') : Math.floor(me.energy || 0) + (CC.haste(me) > 1 ? ', ' + CC.speedText(me) + ' speed' : '')); bar('enb', els.enBar, (me.energy || 0) / 100);
    show('burn', els.burn, me.burn > 0);
    show('wet', els.wet, me.wet > 0.35);
    show('shock', els.shock, me.shock > 0);
    text('nets', els.nets, CC.standing(me));

    slots(me, foe);
    var id = (me.crabs && me.crabs[me.cur]) || 'none', def = crabInfo(id);
    attack('primary', me, def.primary);
    attack('alt', me, def.alt);
    var mob = CC.pals.army(me), big = CC.pals.giant(me); show('army', els.army, mob > 0 || !!big); if (mob || big) text('armyn', els.army, [mob && 'Tiny Clawds: ' + mob, big && 'Giant Clawd: ' + big.n].filter(Boolean).join(', '));

    if (changed('cross', id)) buildCross(id);
    var inp = me.input || {}, firing = (inp.fire || inp.alt) && me.alive !== false;
    spread += ((firing ? 1 : 0) - spread) * Math.min(1, dt * (firing ? 18 : 7));
    var cr = CROSS[id] || CROSS.none;
    var gap = Math.round(cr.gap + cr.grow * spread);
    if (changed('gap', gap)) els.cross.style.setProperty('--gap', gap + 'px');

    var rivalOn = !!foe && CC.mode !== 'practice';
    show('rival', els.rival, rivalOn);
    show('pipsMe', els.pipsMe, CC.mode !== 'practice');
    show('pipsFoe', els.pipsFoe, CC.mode !== 'practice' && !CC.bossFight());
    pips('p0', els.pipsMe, CC.standing(me));
    var boss = foe && foe.boss; if (changed('bossOn', !!boss)) els.hud.classList.toggle('boss', !!boss);
    if (boss) {
      var st = CC.boss.state; text('rwho', els.rivalWho, CC.BOSS[boss].name); bar('rth', els.rivalTrainer, foe.hp / foe.maxHp);
      var pal = CC.coop && CC.players[1 - me.id]; text('rname', els.rivalName, st && st.move === 'stun' ? 'Stunned! It takes extra damage' : pal ? (pal.alive ? "Your friend's trainer: " + Math.ceil(pal.human.hp) + ' health' : 'Your friend is down') : CC.BOSS[boss].tip); bar('rhp', els.rivalHp, st && st.move === 'stun' ? 1 : (foe.poise || 0) / foe.stunMax);
    } else if (rivalOn) {
      text('rwho', els.rivalWho, foe.out ? 'No crabs left! Finish it' : foe.open > 0 ? 'Double damage! ' + Math.ceil(foe.open) : 'Rival trainer'); var rh = foe.human; bar('rth', els.rivalTrainer, rh ? rh.hp / rh.maxHp : 0);
      var fc = crabInfo(CC.crabOf(foe)), weak = CC.CRABS.filter(function (c) { return CC.effect(c.id, fc.id) > 1; }).map(function (c) { return c.element.toLowerCase(); });
      text('rname', els.rivalName, foeName(foe) + "'s " + fc.name + (weak.length ? ', weak to ' + (weak.length > 1 ? weak.slice(0, -1).join(', ') + ' and ' : '') + weak[weak.length - 1] : ', no weaknesses'));
      bar('rhp', els.rivalHp, (foe.hp || 0) / (foe.maxHp || 100));
      pips('p1', els.pipsFoe, CC.standing(foe));
    }
    var t = CC.game && CC.game.timeLeft;
    if (typeof t === 'number' && isFinite(t)) {
      var s = Math.max(0, Math.ceil(t));
      text('timer', els.timer, Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60));
    } else text('timer', els.timer, '');

    var prompt = (CC.game && CC.game.catchPrompt) || '';
    show('promptOn', els.prompt, prompt && current === 'none');
    text('prompt', els.prompt, prompt);

    var count = CC.state === 'countdown' && CC.game && CC.game.countdown > 0 ? Math.ceil(CC.game.countdown) : 0;
    var label = '';
    if (count) label = String(count);
    else {
      if (lastCount && CC.state === 'play') goT = 0.8;
      if (goT > 0) { goT -= dt; label = 'Fight!'; }
    }
    lastCount = count;
    if (changed('count', label)) {
      els.countdown.textContent = label;
      els.countdown.classList.remove('pop');
      if (label) { void els.countdown.offsetWidth; els.countdown.classList.add('pop'); }
    }

    var low = me.alive !== false && hp > 0 && hp / max < 0.35;
    if (changed('low', low)) els.vignette.classList.toggle('low', low);
    last.flash = Math.max(0, (last.flash || 0) - dt * 1.6);
    var vig = Math.round(Math.min(1, (low ? 0.45 + (0.35 - hp / max) : 0) + last.flash) * 25) / 25;
    if (changed('vig', vig)) els.vignette.style.opacity = vig;

    for (var i = 0; i < arcs.length; i++) {
      var a = arcs[i];
      if (a.t <= 0) continue;
      a.t -= dt;
      var o = a.t <= 0 ? 0 : Math.round(Math.min(1, a.t * 1.4) * 20) / 20;
      if (o !== a.o) { a.o = o; a.el.style.opacity = o; }
    }
    wildMarkers(me);
  };

  /* ---------- touch ---------- */
  var stickId = null, lookIds = {}, stickX = 0, stickY = 0;
  function resetTouch() {
    touch.mx = touch.mz = touch.dx = touch.dy = 0;
    touch.fire = touch.alt = touch.jump = touch.net = touch.grab = false;
    touch.swap = -1;
    stickId = null; lookIds = {};
    var k = document.querySelector('#stick i');
    if (k) k.style.transform = '';
    each('.tbtn.down', function (b) { b.classList.remove('down'); });
  }
  function capture(el, e) { try { el.setPointerCapture(e.pointerId); } catch (x) {} }
  function lookable(el) {
    el.addEventListener('pointerdown', function (e) { e.preventDefault(); capture(el, e); lookIds[e.pointerId] = { x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointermove', function (e) {
      var p = lookIds[e.pointerId];
      if (!p) return;
      touch.dx += e.clientX - p.x; touch.dy += e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
    });
    function end(e) { delete lookIds[e.pointerId]; }
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }
  function hold(id, key) {
    var el = $(id);
    function up() { touch[key] = false; el.classList.remove('down'); }
    el.addEventListener('pointerdown', function (e) { e.preventDefault(); capture(el, e); touch[key] = true; el.classList.add('down'); });
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  }
  function initTouch() {
    var zone = $('stick-zone'), knob = document.querySelector('#stick i'), R = 46;
    function move(e) {
      if (e.pointerId !== stickId) return;
      var x = e.clientX - stickX, y = e.clientY - stickY, d = Math.sqrt(x * x + y * y);
      if (d > R) { x *= R / d; y *= R / d; }
      knob.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      touch.mx = x / R; touch.mz = -y / R;
    }
    zone.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (stickId !== null) return;
      var r = $('stick').getBoundingClientRect();
      stickId = e.pointerId; stickX = r.left + r.width / 2; stickY = r.top + r.height / 2;
      capture(zone, e); move(e);
    });
    zone.addEventListener('pointermove', move);
    function end(e) { if (e.pointerId === stickId) { stickId = null; touch.mx = touch.mz = 0; knob.style.transform = ''; } }
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    lookable($('look')); lookable($('t-fire')); lookable($('t-alt'));
    hold('t-fire', 'fire'); hold('t-alt', 'alt'); hold('t-jump', 'jump'); hold('t-net', 'net');
    $('t-swap').addEventListener('pointerdown', function (e) {
      e.preventDefault();
      var me = CC.me;
      if (me && me.crabs) for (var k = 1; k < me.crabs.length; k++) { var j = (me.cur + k) % me.crabs.length; if (me.hpOf[j] > 0) { touch.swap = j; break; } }
    });
    ['grab'].forEach(function (k) { $('t-' + k).addEventListener('pointerdown', function (e) { e.preventDefault(); touch[k] = true; }); });
    $('t-pause').addEventListener('click', function () {
      if (CC.game && CC.game.pause) CC.game.pause(); else ui.screen('pause');
    });
    els.touch.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  /* ---------- init ---------- */
  ui.init = function () {
    if (ready) return;
    els = {
      hud: $('hud'), touch: $('touch'), toast: $('toast'), feed: $('feed'), vignette: $('vignette'), arcs: $('arcs'),
      cross: $('crosshair'), hit: $('hitmarker'), trNum: $('tr-num'), trBar: $('tr-bar'), aid: $('aid'), rivalWho: $('rival-who'), rivalTrainer: $('rival-trainer'), hpLabel: $('hp-label'), hpNum: $('hp-num'), hpBar: $('hp-bar'), enNum: $('en-num'), enBar: $('en-bar'),
      burn: $('chip-burn'), wet: $('chip-wet'), shock: $('chip-shock'), slots: $('slots'), nets: $('net-num'),
      primary: $('atk-primary'), alt: $('atk-alt'), army: $('army'), rival: $('rival'), rivalName: $('rival-name'), rivalHp: $('rival-hp'),
      pipsMe: $('pips-me'), pipsFoe: $('pips-foe'), timer: $('timer'), prompt: $('prompt'), countdown: $('countdown')
    };
    var i, el, im;
    for (i = 0; i < 4; i++) {
      el = document.createElement('div'); el.className = 'arc'; els.arcs.appendChild(el);
      arcs.push({ el: el, a: 0, t: 0, o: 0 });
    }
    for (i = 0; i < 6; i++) {
      el = document.createElement('div'); el.className = 'marker'; el.hidden = true;
      im = document.createElement('img'); im.alt = ''; el.appendChild(im); $('markers').appendChild(el);
      markers.push({ el: el, img: im, off: true });
    }
    coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); if (coarse) CC.HAND = 4; // a phone only has room for four
    ready = true;
    applySettings();
    initTouch();
    $('loading').hidden = true;

    // audio must start from a user gesture
    var audioOn = false;
    document.addEventListener('click', function (e) {
      if (!audioOn && CC.audio && CC.audio.init) {
        audioOn = true;
        CC.audio.init();
        if (CC.audio.setVolume) CC.audio.setVolume(settings().volume);
      }
      if (e.target.closest && e.target.closest('.screen button, .screen summary')) sfx('click');
    }, true);

    each('[data-go]', function (b) {
      b.addEventListener('click', function () {
        var go = b.getAttribute('data-go');
        if (document.body.classList.contains('broken')) return;
        if (go === 'help') { ui.screen('help'); return; }
        pickMode = go; ui.screen('pick');
      });
    });
    each('[data-diff]', function (b) {
      b.addEventListener('click', function () { settings().difficulty = b.getAttribute('data-diff'); markDifficulty(); save(); });
    });
    each('[data-map]', function (b) {
      b.addEventListener('click', function () { if (settings().map === b.getAttribute('data-map')) return; settings().map = b.getAttribute('data-map'); markDifficulty(); save(); CC.game.refresh(); });
    });
    function back() {
      if (current === 'help') ui.screen(helpFrom);
      else if (current === 'online') { leaveNet(); ui.screen('pick'); }
      else if (current === 'pick') ui.screen('title');
    }
    each('[data-back]', function (b) { b.addEventListener('click', back); });
    each('[data-quit]', function (b) { b.addEventListener('click', quit); });
    document.addEventListener('keydown', function (e) {
      if (e.code === 'Escape' && (current === 'pick' || current === 'online' || (current === 'help' && helpFrom === 'title'))) back();
    });
    $('pick-go').addEventListener('click', function () {
      if (picked.length !== CC.TEAM) return;
      crabs2 = picked.slice();
      if (pickMode === 'online') openOnline();
      else startGame({ mode: CC.BOSS[pickMode] ? 'boss' : pickMode, boss: CC.BOSS[pickMode] ? pickMode : null, crabs: crabs2.slice() });
    });
    function host(boss) {
      hostOff(true);
      status('Setting up your match…');
      netCall(function () { return CC.net.host(undefined, boss ? { boss: boss, diff: CC.settings.difficulty } : null); }, function (r) {
        if (!r || !r.code) { hostOff(false); status('Could not host. Try again.'); return; }
        $('code').textContent = r.code;
        $('code-box').hidden = false;
        status(boss ? 'Waiting for your friend. You will fight ' + CC.BOSS[boss].name + ' together…' : 'Waiting for your friend to join…');
      });
    }
    $('host-btn').addEventListener('click', function () { host(null); });
    CC.CRABS.forEach(function (c) { var li = document.createElement('li'), b = document.createElement('b'), L = CC.beats(c.id).map(function (d) { return crabInfo(d).element.toLowerCase(); }); if (!L.length) return; b.textContent = c.element; li.appendChild(b); li.appendChild(document.createTextNode(' beats ' + (L.length > 1 ? L.slice(0, -1).join(', ') + ' and ' : '') + L[L.length - 1] + '.')); $('types').appendChild(li); });
    document.querySelectorAll('[data-coop]').forEach(function (b) { b.addEventListener('click', function () { host(b.dataset.coop); }); });
    $('join-code').addEventListener('input', function () {
      this.value = this.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    });
    $('join-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var code = $('join-code').value;
      if (code.length !== 4) { status('Enter all 4 characters of the code.'); return; }
      status('Joining ' + code + '…');
      netCall(function () { return CC.net.join(code); });
    });
    $('resume-btn').addEventListener('click', function () {
      ui.screen('none');
      if (CC.game && CC.game.resume) CC.game.resume();
    });
    $('rematch-btn').addEventListener('click', function () {
      scoresSeen = [0, 0]; clearFx();
      if (CC.game && CC.game.rematch) CC.game.rematch();
    });
    $('s-sens').addEventListener('input', function () {
      sensMul = +this.value; settings().sens = baseSens * sensMul;
      $('o-sens').textContent = sensMul.toFixed(1); save();
    });
    $('s-vol').addEventListener('input', function () {
      var v = +this.value; settings().volume = v;
      if (CC.audio && CC.audio.setVolume) CC.audio.setVolume(v);
      $('o-vol').textContent = Math.round(v * 100) + '%'; save();
    });
    $('s-shake').addEventListener('input', function () {
      var v = +this.value; settings().shake = v; $('o-shake').textContent = v ? Math.round(v * 100) + '%' : 'Off'; save();
    });
    $('s-quality').addEventListener('change', function () { settings().quality = this.value; save(); });
    if (CC.bus) CC.bus.on('net', onNet);

    ui.screen(current);
  };
})();
