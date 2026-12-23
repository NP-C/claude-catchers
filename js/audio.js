window.CC = window.CC || {};
(function () {
  'use strict';
  var CC = window.CC;
  var audio = CC.audio = {};

  var ctx = null, bus = null, master = null;
  var white = null, brown = null, crackle = null;
  var volume = 0.8;
  var MAX_VOICES = 24;
  var voices = [];           // {name, out, pan, srcs, end}
  var last = {};             // name -> ctx time of last start
  var loops = {};            // key -> loop record
  var R = Math.random;

  function fin(v) { return typeof v === 'number' && v - v === 0; }
  function num(v, d) { return fin(v) ? v : d; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ---------------------------------------------------------------- setup
  function makeBuffer(seconds, fill) {
    var n = Math.floor(ctx.sampleRate * seconds);
    var b = ctx.createBuffer(1, n, ctx.sampleRate);
    fill(b.getChannelData(0), n);
    return b;
  }
  function buildBuffers() {
    white = makeBuffer(2, function (d, n) { for (var i = 0; i < n; i++) d[i] = R() * 2 - 1; });
    brown = makeBuffer(3, function (d, n) {
      var v = 0, i;
      for (i = 0; i < n; i++) { v = (v + (R() * 2 - 1) * 0.05) / 1.01; d[i] = v * 4.5; }
      // cross-fade the tail into the head so it loops without a click
      var f = Math.floor(n * 0.05);
      for (i = 0; i < f; i++) { var k = i / f; d[n - f + i] = d[n - f + i] * (1 - k) + d[i] * k; }
    });
    crackle = makeBuffer(2.5, function (d, n) {
      var env = 0, i, step = 1 / (ctx.sampleRate * 0.0025);
      for (i = 0; i < n; i++) {
        if (R() < 28 / ctx.sampleRate) env = 0.3 + R() * 0.7;
        d[i] = (R() * 2 - 1) * env;
        env *= 1 - step;
      }
    });
  }

  audio.init = function () {
    if (ctx) {
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      return;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 6;
      comp.attack.value = 0.004; comp.release.value = 0.22;
      bus = ctx.createGain();
      bus.gain.value = 0.9;
      master = ctx.createGain();
      master.gain.value = volume;
      bus.connect(comp); comp.connect(master); master.connect(ctx.destination);
      buildBuffers();
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
    } catch (e) {
      ctx = null;
    }
  };

  audio.setVolume = function (v) {
    volume = clamp(num(+v, volume), 0, 1);
    if (master) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.02);
  };

  // ---------------------------------------------------------------- spatialisation
  var sGain = 1, sPan = 0, sDist = 0;
  function spatial(o) {
    sGain = 1; sPan = 0; sDist = 0;
    var cam = CC.camera;
    if (!o || !cam || !fin(o.x) || !fin(o.z)) return;
    var rx = 1, ry = 0, rz = 0, cx = 0, cy = 0, cz = 0;
    if (cam.matrixWorld) {
      var e = cam.matrixWorld.elements;
      rx = e[0]; ry = e[1]; rz = e[2]; cx = e[12]; cy = e[13]; cz = e[14];
    } else if (cam.position) { cx = cam.position.x; cy = cam.position.y; cz = cam.position.z; }
    var dx = o.x - cx, dy = num(o.y, cy) - cy, dz = o.z - cz;
    var d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!fin(d)) return;
    sDist = d;
    sGain = 1 / (1 + Math.max(0, d - 2) / 13);
    if (d > 0.01) sPan = clamp((dx * rx + dy * ry + dz * rz) / d, -1, 1) * Math.min(1, d / 3) * 0.85;
  }

  // ---------------------------------------------------------------- voice building blocks
  var V = null, T = 0, RT = 1;          // current voice, start time, rate
  function env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0008, t + Math.max(dur, a + 0.01));
  }
  function track(src, stopAt) {
    V.srcs.push(src);
    src.stop(stopAt);
    if (stopAt > V.end) V.end = stopAt;
  }
  // filtered noise burst. o: at, dur, gain, a, type, f, f1, q, buf, speed
  function noise(o) {
    var t = T + (o.at || 0) / RT, dur = o.dur / RT, a = (o.a || 0.003) / RT;
    var src = ctx.createBufferSource();
    var buf = o.buf || white;
    src.buffer = buf; src.loop = true;
    src.playbackRate.value = (o.speed || 1) * RT;
    var flt = ctx.createBiquadFilter();
    flt.type = o.type || 'lowpass';
    flt.Q.value = o.q === undefined ? 0.8 : o.q;
    flt.frequency.setValueAtTime(clamp(o.f * RT, 20, 18000), t);
    if (o.f1) flt.frequency.exponentialRampToValueAtTime(clamp(o.f1 * RT, 20, 18000), t + dur);
    var g = ctx.createGain();
    env(g, t, a, o.gain, dur);
    src.connect(flt); flt.connect(g); g.connect(V.out);
    src.start(t, R() * (buf.duration || 1) * 0.8);
    track(src, t + dur + 0.02);
  }
  // oscillator with pitch sweep. o: at, dur, gain, a, wave, f, f1, fm (mod freq), depth (Hz), depth1
  function tone(o) {
    var t = T + (o.at || 0) / RT, dur = o.dur / RT, a = (o.a || 0.003) / RT;
    var osc = ctx.createOscillator();
    osc.type = o.wave || 'sine';
    osc.frequency.setValueAtTime(clamp(o.f * RT, 1, 18000), t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(clamp(o.f1 * RT, 1, 18000), t + dur);
    var g = ctx.createGain();
    env(g, t, a, o.gain, dur);
    osc.connect(g); g.connect(V.out);
    if (o.fm) {
      var m = ctx.createOscillator(), mg = ctx.createGain();
      m.frequency.setValueAtTime(clamp(o.fm * RT, 1, 18000), t);
      mg.gain.setValueAtTime(o.depth * RT, t);
      mg.gain.exponentialRampToValueAtTime(Math.max(1, (o.depth1 || o.depth * 0.1) * RT), t + dur);
      m.connect(mg); mg.connect(osc.frequency);
      m.start(t);
      track(m, t + dur + 0.02);
    }
    osc.start(t);
    track(osc, t + dur + 0.02);
  }
  // scattered short filtered grains (crackles, pebbles, droplets)
  function grains(n, from, span, f0, f1, gain, q, type) {
    for (var i = 0; i < n; i++) {
      noise({ at: from + R() * span, dur: 0.018 + R() * 0.05, gain: gain * (0.4 + R() * 0.6), type: type || 'bandpass', f: f0 + R() * (f1 - f0), q: q || 2 });
    }
  }
  function notes(freqs, gap, dur, gain, wave) {
    for (var i = 0; i < freqs.length; i++) {
      tone({ at: i * gap, dur: dur, gain: gain, a: 0.008, wave: wave || 'triangle', f: freqs[i] });
      tone({ at: i * gap, dur: dur * 0.7, gain: gain * 0.3, a: 0.008, f: freqs[i] * 2.003 });
    }
  }

  function boom(big) {
    var k = big ? 1.7 : 1;
    noise({ dur: 0.05, gain: 0.9, type: 'highpass', f: 1400 });                            // crack
    tone({ dur: 0.55 * k, gain: 1.0, f: big ? 95 : 120, f1: big ? 24 : 34, a: 0.006 });     // sub
    tone({ dur: 0.22 * k, gain: 0.55, wave: 'triangle', f: 210, f1: 45 });                  // punch
    noise({ dur: 0.75 * k, gain: 0.95, buf: brown, type: 'lowpass', f: 1800, f1: 90 });     // body
    noise({ dur: 0.35 * k, gain: 0.55, type: 'lowpass', f: 4200, f1: 300 });                // blast
    grains(big ? 9 : 5, 0.08, 0.45 * k, 500, 2600, 0.22, 1.5);                             // debris
    if (big) {
      noise({ at: 0.14, dur: 1.5, gain: 0.55, a: 0.12, buf: brown, f: 320, f1: 60 });
      tone({ at: 0.1, dur: 1.1, gain: 0.4, f: 48, f1: 26, a: 0.05 });
    }
  }

  var ONESHOT = {
    boom: function () { boom(false); },
    bigboom: function () { boom(true); },
    hydrogen: function () {
      noise({ dur: 0.04, gain: 1.0, type: 'highpass', f: 2500 });
      tone({ dur: 0.45, gain: 0.95, f: 160, f1: 32, a: 0.004 });
      noise({ dur: 0.5, gain: 0.75, type: 'bandpass', f: 900, f1: 180, q: 0.6 });
      tone({ dur: 0.35, gain: 0.3, f: 1250, f1: 320, fm: 190, depth: 500 });              // squeaky pop
      noise({ at: 0.03, dur: 0.9, gain: 0.3, type: 'highpass', f: 5200, f1: 1800, a: 0.04 });
    },
    zap: function () {
      tone({ dur: 0.16, gain: 0.3, wave: 'sawtooth', f: 1500, f1: 180, fm: 97, depth: 1100, depth1: 600 });
      tone({ dur: 0.12, gain: 0.2, wave: 'square', f: 120, f1: 60 });
      noise({ dur: 0.14, gain: 0.45, type: 'highpass', f: 3200 });
      grains(4, 0.02, 0.13, 3000, 8000, 0.45, 3);
    },
    thunder: function () {
      noise({ dur: 0.09, gain: 1.0, type: 'highpass', f: 1800 });
      grains(8, 0.01, 0.22, 900, 6000, 0.6, 1.2);
      tone({ dur: 0.7, gain: 0.85, f: 110, f1: 27, a: 0.01 });
      noise({ dur: 2.0, gain: 0.85, a: 0.03, buf: brown, f: 1100, f1: 70 });
      noise({ at: 0.45, dur: 1.4, gain: 0.45, a: 0.15, buf: brown, f: 420, f1: 80 });
    },
    splash: function () {
      noise({ dur: 0.45, gain: 0.7, a: 0.008, type: 'bandpass', f: 2200, f1: 500, q: 0.7 });
      noise({ dur: 0.18, gain: 0.45, f: 700, f1: 150 });
      tone({ dur: 0.12, gain: 0.25, f: 260, f1: 80 });
      for (var i = 0; i < 5; i++) { var f = 380 + R() * 900; tone({ at: 0.08 + R() * 0.3, dur: 0.06, gain: 0.09, f: f, f1: f * 1.9 }); }
    },
    wave: function () {
      noise({ dur: 1.4, gain: 0.7, a: 0.3, buf: brown, f: 250, f1: 1500 });
      noise({ dur: 1.2, gain: 0.45, a: 0.35, type: 'bandpass', f: 500, f1: 2600, q: 0.5 });
      noise({ at: 0.45, dur: 0.9, gain: 0.3, a: 0.1, type: 'highpass', f: 3500, f1: 1200 });
      tone({ dur: 0.8, gain: 0.3, a: 0.2, f: 70, f1: 45 });
    },
    rock: function () {
      noise({ dur: 0.06, gain: 0.8, type: 'bandpass', f: 1500, q: 1 });
      tone({ dur: 0.25, gain: 0.75, f: 130, f1: 45 });
      noise({ dur: 0.35, gain: 0.7, buf: brown, f: 900, f1: 150 });
      grains(7, 0.03, 0.26, 700, 2600, 0.35, 4);
    },
    crack: function () {
      noise({ dur: 0.035, gain: 1.0, type: 'highpass', f: 1100 });
      noise({ at: 0.05, dur: 0.04, gain: 0.8, type: 'highpass', f: 800 });
      tone({ dur: 0.3, gain: 0.6, wave: 'triangle', f: 190, f1: 38 });
      noise({ dur: 0.8, gain: 0.65, buf: brown, f: 600, f1: 90 });
      grains(9, 0.04, 0.5, 400, 3200, 0.4, 5);
    },
    'throw': function () {
      noise({ dur: 0.26, gain: 0.4, a: 0.08, type: 'bandpass', f: 500, f1: 2000, q: 1.6 });
      tone({ dur: 0.12, gain: 0.18, f: 190, f1: 90 });
    },
    glass: function () {
      noise({ dur: 0.09, gain: 0.55, type: 'highpass', f: 4000 });
      for (var i = 0; i < 7; i++) tone({ at: R() * 0.09, dur: 0.1 + R() * 0.3, gain: 0.09, f: 2200 + R() * 4800 });
      grains(6, 0.02, 0.22, 4000, 9000, 0.3, 8);
    },
    clang: function () {
      noise({ dur: 0.03, gain: 0.6, type: 'highpass', f: 2000 });
      tone({ dur: 0.6, gain: 0.28, f: 523, fm: 747, depth: 420, depth1: 20 });
      tone({ dur: 0.45, gain: 0.18, f: 1187, fm: 431, depth: 300 });
      tone({ dur: 0.25, gain: 0.3, f: 170, f1: 120 });
    },
    thud: function () {
      tone({ dur: 0.2, gain: 0.8, f: 130, f1: 42 });
      noise({ dur: 0.14, gain: 0.45, buf: brown, f: 500, f1: 120 });
    },
    steam: function () {
      noise({ dur: 0.9, gain: 0.35, a: 0.05, type: 'highpass', f: 3000, f1: 6500 });
      noise({ dur: 0.6, gain: 0.2, a: 0.03, type: 'bandpass', f: 1800, f1: 900, q: 1.2 });
    },
    hit: function () {
      tone({ dur: 0.08, gain: 0.35, wave: 'square', f: 1100, f1: 700 });
      noise({ dur: 0.05, gain: 0.4, type: 'bandpass', f: 2600, q: 1.5 });
      tone({ dur: 0.09, gain: 0.3, f: 220, f1: 110 });
    },
    hurt: function () {
      tone({ dur: 0.28, gain: 0.4, wave: 'sawtooth', f: 240, f1: 95, fm: 33, depth: 60 });
      tone({ dur: 0.22, gain: 0.7, f: 100, f1: 45 });
      noise({ dur: 0.15, gain: 0.4, f: 1100, f1: 250 });
    },
    'catch': function () {
      noise({ dur: 0.07, gain: 0.35, type: 'bandpass', f: 1800, q: 2 });
      notes([523.25, 659.25, 783.99, 1046.5], 0.085, 0.28, 0.24);
      for (var i = 0; i < 5; i++) tone({ at: 0.32 + i * 0.045, dur: 0.14, gain: 0.07, f: 2100 + R() * 2200 });
    },
    netthrow: function () {
      noise({ dur: 0.36, gain: 0.45, a: 0.12, type: 'bandpass', f: 350, f1: 1500, q: 2 });
      tone({ dur: 0.3, gain: 0.12, wave: 'triangle', f: 320, f1: 620, fm: 24, depth: 80 });
    },
    swap: function () {
      noise({ dur: 0.04, gain: 0.3, type: 'bandpass', f: 2200, q: 3 });
      tone({ dur: 0.08, gain: 0.2, wave: 'triangle', f: 360, f1: 620 });
      tone({ at: 0.07, dur: 0.07, gain: 0.18, wave: 'triangle', f: 700, f1: 880 });
    },
    empty: function () {
      noise({ dur: 0.025, gain: 0.35, type: 'bandpass', f: 3200, q: 4 });
      tone({ dur: 0.09, gain: 0.18, wave: 'square', f: 140, f1: 90 });
    },
    jump: function () {
      tone({ dur: 0.14, gain: 0.2, f: 180, f1: 340 });
      noise({ dur: 0.12, gain: 0.18, a: 0.02, type: 'bandpass', f: 900, q: 1 });
    },
    step: function () {
      noise({ dur: 0.085, gain: 0.22, a: 0.006, type: 'bandpass', f: 600 + R() * 500, q: 0.8 });
      tone({ dur: 0.06, gain: 0.14, f: 95, f1: 55 });
    },
    countdown: function () { notes([660], 0, 0.22, 0.35, 'square'); },
    go: function () {
      notes([1046.5], 0, 0.5, 0.3, 'square');
      notes([784], 0, 0.45, 0.25);
      noise({ dur: 0.35, gain: 0.15, type: 'highpass', f: 5000 });
    },
    win: function () {
      notes([523.25, 659.25, 783.99, 659.25, 1046.5], 0.13, 0.3, 0.28);
      tone({ at: 0.52, dur: 0.8, gain: 0.3, wave: 'triangle', f: 261.6, a: 0.02 });
      tone({ at: 0.52, dur: 0.8, gain: 0.2, wave: 'triangle', f: 392, a: 0.02 });
    },
    lose: function () {
      notes([392, 369.99, 349.23], 0.22, 0.34, 0.25);
      tone({ at: 0.66, dur: 0.85, gain: 0.3, wave: 'triangle', f: 311, f1: 207, fm: 6, depth: 9, depth1: 8, a: 0.03 });
    },
    click: function () {
      tone({ dur: 0.045, gain: 0.25, wave: 'triangle', f: 900, f1: 600 });
      noise({ dur: 0.015, gain: 0.2, type: 'highpass', f: 3000 });
    }
  };

  // minimum seconds between two starts of the same name
  var GAP = { boom: 0.06, bigboom: 0.1, hydrogen: 0.07, zap: 0.07, thunder: 0.15, splash: 0.07, wave: 0.25, rock: 0.07,
    crack: 0.12, glass: 0.07, clang: 0.07, thud: 0.07, steam: 0.18, hit: 0.05, hurt: 0.12, step: 0.14 };

  function release(v, fade) {
    var now = ctx.currentTime;
    if (fade) {
      // stealing: quick fade so it does not click
      v.out.gain.setTargetAtTime(0, now, 0.008);
      for (var i = 0; i < v.srcs.length; i++) { try { v.srcs[i].stop(now + 0.05); } catch (e) { /* already stopped */ } }
      return;
    }
    v.out.disconnect();
    if (v.pan) v.pan.disconnect();
  }
  function purge() {
    var now = ctx.currentTime;
    for (var i = voices.length - 1; i >= 0; i--) {
      if (voices[i].end < now) { release(voices[i], false); voices.splice(i, 1); }
    }
  }
  // out gain -> (panner) -> bus
  function output(gain, pan) {
    var out = ctx.createGain(), p = null;
    out.gain.value = gain;
    if (ctx.createStereoPanner) {
      p = ctx.createStereoPanner();
      p.pan.value = pan;
      out.connect(p); p.connect(bus);
    } else out.connect(bus);
    return { out: out, pan: p };
  }

  audio.play = function (name, o) {
    if (!ctx || !ONESHOT.hasOwnProperty(name)) return;
    var now = ctx.currentTime;
    spatial(o);
    var gain = clamp(num(o && o.vol, 1), 0, 2) * sGain;
    if (gain < 0.015) return;
    var gap = GAP[name] === undefined ? 0.03 : GAP[name];
    if (last[name] !== undefined && now - last[name] < gap) return;
    last[name] = now;
    purge();
    while (voices.length >= MAX_VOICES) release(voices.shift(), true);
    var chain = output(gain, sPan);
    V = { name: name, out: chain.out, pan: chain.pan, srcs: [], end: now };
    var head = V.out, lp = null;
    if (sDist > 14) {
      // air absorbs the highs of far sounds
      lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = clamp(16000 / (1 + (sDist - 14) / 9), 700, 16000);
      lp.connect(head);
      V.out = lp;
    }
    T = now + 0.005;
    RT = clamp(num(o && o.rate, 1), 0.25, 4) * (0.96 + R() * 0.08);
    if (name === 'countdown' || name === 'go' || name === 'win' || name === 'lose' || name === 'catch') RT = clamp(num(o && o.rate, 1), 0.25, 4);
    ONESHOT[name]();
    V.out = head;
    voices.push(V);
    V = null;
  };

  // ---------------------------------------------------------------- loops
  function lsrc(L, buf, speed) {
    var s = ctx.createBufferSource();
    s.buffer = buf; s.loop = true;
    s.playbackRate.value = speed || 1;
    s.start(ctx.currentTime, R() * (buf.duration || 1) * 0.8);
    L.srcs.push(s);
    return s;
  }
  function losc(L, wave, f) {
    var s = ctx.createOscillator();
    s.type = wave;
    s.frequency.value = f;
    s.start(ctx.currentTime);
    L.srcs.push(s);
    return s;
  }
  function filt(type, f, q) {
    var n = ctx.createBiquadFilter();
    n.type = type; n.frequency.value = f; n.Q.value = q === undefined ? 0.8 : q;
    return n;
  }
  function amp(g) { var n = ctx.createGain(); n.gain.value = g; return n; }
  function chain(a, b, c, d) { a.connect(b); b.connect(c); if (d) c.connect(d); }
  function lfo(L, f, depth, param) {
    var o = losc(L, 'sine', f), g = amp(depth);
    o.connect(g); g.connect(param);
  }

  var LOOPS = {
    flame: function (L, out) {
      var g = amp(0.55), f = filt('bandpass', 620, 0.6);
      chain(lsrc(L, white), f, g, out);
      lfo(L, 11, 0.12, g.gain); lfo(L, 6.3, 160, f.frequency);
      chain(lsrc(L, brown), filt('lowpass', 380), amp(0.8), out);
      chain(lsrc(L, crackle), filt('highpass', 1400), amp(0.5), out);
    },
    water: function (L, out) {
      var f = filt('bandpass', 1700, 0.7), g = amp(0.45);
      chain(lsrc(L, white), f, g, out);
      lfo(L, 17, 0.08, g.gain); lfo(L, 7.7, 420, f.frequency);
      chain(lsrc(L, white, 0.8), filt('highpass', 4200), amp(0.14), out);
      var f2 = filt('bandpass', 480, 3);
      chain(lsrc(L, brown), f2, amp(0.8), out);
      lfo(L, 13, 160, f2.frequency);
    },
    wind: function (L, out) {
      var f = filt('bandpass', 760, 1.6), g = amp(0.7);
      chain(lsrc(L, white, 0.7), f, g, out);
      lfo(L, 1.7, 260, f.frequency); lfo(L, 5.3, 0.14, g.gain);
      chain(lsrc(L, brown), filt('lowpass', 300), amp(0.6), out);
    },
    magnet: function (L, out) {
      var g = amp(0.3), lp = filt('lowpass', 900, 4);
      var a = losc(L, 'sawtooth', 82), b = losc(L, 'sawtooth', 84.7);
      a.connect(lp); b.connect(lp); lp.connect(g); g.connect(out);
      lfo(L, 7, 300, lp.frequency); lfo(L, 9, 0.1, g.gain);
      var h = losc(L, 'sine', 330), hg = amp(0.09);
      h.connect(hg); hg.connect(out);
      lfo(L, 41, 60, h.frequency);
    },
    fissure: function (L, out) {
      var g = amp(1.1);
      chain(lsrc(L, brown, 0.7), filt('lowpass', 190, 1.2), g, out);
      lfo(L, 9, 0.35, g.gain);
      chain(lsrc(L, crackle, 0.45), filt('bandpass', 700, 0.8), amp(0.8), out);
      var s = losc(L, 'sine', 37), sg = amp(0.45);
      s.connect(sg); sg.connect(out);
      lfo(L, 3.1, 9, s.frequency);
    },
    ambience: function (L, out) {
      var sea = amp(0.16), sf = filt('lowpass', 520);
      chain(lsrc(L, brown), sf, sea, out);
      lfo(L, 0.13, 0.1, sea.gain); lfo(L, 0.13, 240, sf.frequency);
      var foam = amp(0.02);
      chain(lsrc(L, white), filt('highpass', 2600), foam, out);
      lfo(L, 0.13, 0.014, foam.gain);
      var wind = amp(0.035), wf = filt('bandpass', 480, 1.4);
      chain(lsrc(L, white, 0.6), wf, wind, out);
      lfo(L, 0.071, 0.02, wind.gain); lfo(L, 0.047, 170, wf.frequency);
    }
  };

  audio.loop = function (name, on, o) {
    if (!ctx || !LOOPS.hasOwnProperty(name)) return;
    var key = o && o.id !== undefined ? name + ':' + o.id : name;
    var L = loops[key], now = ctx.currentTime;
    if (!on) {
      if (!L) return;
      delete loops[key];
      L.out.gain.setTargetAtTime(0, now, 0.06);
      for (var i = 0; i < L.srcs.length; i++) L.srcs[i].stop(now + 0.45);
      // disconnect once silent
      L.srcs[0].onended = function () { L.out.disconnect(); if (L.pan) L.pan.disconnect(); };
      return;
    }
    spatial(o);
    var gain = clamp(num(o && o.vol, 1), 0, 2) * sGain;
    if (!L) {
      var c = output(0, sPan);
      L = loops[key] = { out: c.out, pan: c.pan, srcs: [], gain: gain, p: sPan, at: now };
      LOOPS[name](L, L.out);
      L.out.gain.setValueAtTime(0, now);
      L.out.gain.setTargetAtTime(gain, now, 0.07);
      return;
    }
    // callers may call this every frame: only move the params now and then
    if (now - L.at < 0.05) return;
    if (Math.abs(gain - L.gain) > 0.01 || Math.abs(sPan - L.p) > 0.02) {
      L.at = now; L.gain = gain; L.p = sPan;
      L.out.gain.setTargetAtTime(gain, now, 0.06);
      if (L.pan) L.pan.pan.setTargetAtTime(sPan, now, 0.06);
    }
  };

  // counts for tests and debugging
  audio.stats = function () { return { voices: voices.length, loops: Object.keys(loops).length }; };
})();
