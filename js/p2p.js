// Online play outside claude.ai: the same small "room" interface net.js expects. Two ways to reach each other at once:
// a direct browser-to-browser connection (PeerJS), and a relay (public MQTT servers) for networks that block the direct one.
// On claude.ai window.claude already exists and this file does nothing.
(() => {
  if (window.claude && window.claude.use) return;
  const LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js', PREFIX = 'claude-catchers-v1-';
  const CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] };
  const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'], HEAD = 3500; // ms the direct way gets before the relay starts
  let lib = null;
  const load = () => lib || (lib = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = LIB; s.crossOrigin = 'anonymous';
    s.onload = () => (window.Peer ? ok() : no(new Error('no Peer'))); s.onerror = () => { lib = null; s.remove(); no(new Error('could not load')); };
    document.head.append(s);
  }));
  const err = code => Object.assign(new Error(code), { code });
  const rand = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');

  // The few MQTT messages a relay needs: connect, subscribe to one topic, publish, ping
  function wire(url, topic, got, up) {
    const enc = new TextEncoder(), dec = new TextDecoder(); let ws = null, ready = false, dead = false, buf = new Uint8Array(0), ping = 0;
    const text = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
    const pack = (type, a, b) => { let n = a.length + (b ? b.length : 0); const head = [type]; do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; head.push(d); } while (n); const out = new Uint8Array(head.length + a.length + (b ? b.length : 0)); out.set(head); out.set(a, head.length); if (b) out.set(b, head.length + a.length); return out; };
    const put = m => { try { if (ws && ws.readyState === 1) ws.send(m); } catch (e) { /* closing */ } };
    function read() {
      for (;;) {
        let n = 0, m = 1, i = 1; if (buf.length < 2) return;
        for (;;) { if (i >= buf.length) return; const d = buf[i++]; n += (d & 127) * m; m *= 128; if (!(d & 128)) break; if (i > 4) { ws.close(); return; } }
        if (n > 20000) { ws.close(); return; } if (buf.length < i + n) return;
        const type = buf[0] >> 4, body = buf.slice(i, i + n); buf = buf.slice(i + n);
        if (type === 2) { if (body[1]) { ws.close(); return; } put(pack(0x82, [0, 1, ...text(topic), 0])); }
        else if (type === 9) { ready = true; up(); }
        else if (type === 3 && n > 2) { const t = body[0] * 256 + body[1]; got(dec.decode(body.subarray(2 + t))); }
      }
    }
    function go() {
      if (dead) return; ready = false; buf = new Uint8Array(0);
      try { ws = new WebSocket(url, 'mqtt'); } catch (e) { return; } const mine = ws; ws.binaryType = 'arraybuffer';
      ws.onopen = () => put(pack(0x10, [...text('MQTT'), 4, 2, 0, 60, ...text('cc' + rand())]));
      ws.onmessage = e => { if (mine !== ws || !(e.data instanceof ArrayBuffer)) return; const a = new Uint8Array(e.data), b = new Uint8Array(buf.length + a.length); b.set(buf); b.set(a, buf.length); buf = b; read(); };
      ws.onclose = () => { if (mine !== ws) return; ready = false; if (!dead) setTimeout(go, 1500); };
    }
    go(); ping = setInterval(() => { if (ready) put(new Uint8Array([0xc0, 0])); }, 25000);
    return { get ready() { return ready; }, get backlog() { return ws ? ws.bufferedAmount : 0; }, say: (to, s) => put(pack(0x30, text(to), enc.encode(s))), wake: () => { if (!dead && (!ws || ws.readyState > 1)) go(); }, close: () => { dead = true; clearInterval(ping); if (ws) ws.close(); } };
  }

  // The host holds the room's id and everyone else connects to them. A guest never takes the id, or a host whose phone slept could not get it back
  async function join(name, host) {
    let direct = true; try { await load(); } catch (e) { direct = false; }
    try { return await enter(name, PREFIX + name, host, direct); } catch (e) { throw err(e.type === 'unavailable-id' ? 'code_taken' : 'upstream_error'); }
  }
  function enter(name, hub, asHub, direct) {
    return new Promise((ok, no) => {
      const me = asHub ? hub : PREFIX + 'g-' + rand(), P = direct ? new window.Peer(me, { config: CONFIG }) : null, born = Date.now();
      const links = new Map(), far = new Map(), subs = new Set(); // links: direct connections. far: whoever talks through a relay
      let own = {}, gone = false, queued = false, met = false, tries = 0, isOpen = false, way = 0, wayAt = 0;
      const opened = () => { if (isOpen) return; isOpen = true; clearTimeout(timer); ok(room); };
      const quit = e => { if (isOpen || gone) return; gone = true; clearTimeout(timer); if (P) P.destroy(); wires.forEach(w => w.close()); clearInterval(beat); no(e); };
      const timer = setTimeout(() => quit(err('upstream_error')), 15000);
      const tell = () => { if (queued) return; queued = true; Promise.resolve().then(() => { queued = false; if (!gone) subs.forEach(f => f({ peers: peers() })); }); };
      const near = () => [...links.values()].some(l => l.c.open);
      const peers = () => { // the newest word from each player, whichever way it came
        const all = new Map(); for (const [id, l] of [...links, ...far]) if (l.state && (!all.has(id) || all.get(id).at < l.at)) all.set(id, l);
        return [{ peer: me, sameTab: true, isMe: true, kind: 'viewer', presence: own }, ...[...all].map(([id, l]) => ({ peer: id, sameTab: false, isMe: false, kind: 'viewer', presence: l.state }))];
      };
      const parse = d => { if (typeof d !== 'string' || d.length > 9000) return null; try { const v = JSON.parse(d); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch (e) { return null; } }; // untrusted: net.js checks every field
      const send = c => { try { if (c.open) c.send(JSON.stringify(own)); } catch (e) { /* closing */ } };

      // ---- relay
      const wires = RELAYS.map((url, i) => wire(url, hub + (asHub ? '/h' : '/g'), s => {
        const v = parse(s); if (gone || !v || typeof v.i !== 'string' || v.i.length > 80 || !v.i.startsWith(PREFIX) || v.i === me || !v.d || typeof v.d !== 'object' || Array.isArray(v.d)) return;
        if (!asHub && (v.i !== hub || v.to !== me)) return; if (!far.has(v.i) && far.size >= 8) return;
        const f = far.get(v.i) || {}; f.state = v.d; f.at = Date.now(); f.w = i; far.set(v.i, f); if (!asHub) { way = i; wayAt = Date.now(); met = true; room.trouble = null; } tell();
      }, opened));
      const over = (i, to) => { const w = wires[i]; if (w.ready && w.backlog < 30000) w.say(hub + (asHub ? '/g' : '/h'), JSON.stringify({ i: me, to, d: own })); };
      function relay() { // a guest uses it while there is no direct line. The host answers whoever came that way
        if (asHub) { for (const [id, f] of far) if (Date.now() - f.at < 4000) over(f.w, id); return; }
        if (near() || Date.now() - born < HEAD) return;
        if (!wires[way].ready || Date.now() - wayAt > 5000) { const n = (way + 1) % wires.length; if (wires[n].ready) way = n; wayAt = Date.now(); }
        over(way, hub);
      }
      const beat = setInterval(() => { for (const [id, f] of far) if (Date.now() - f.at > 12000) { far.delete(id); tell(); } }, 1000);

      // ---- direct
      function link(c) {
        if (links.size >= 8) { c.close(); return; }
        const l = { c, state: null, at: 0 }; links.set(c.peer, l);
        c.on('open', () => { met = true; room.trouble = null; send(c); });
        c.on('data', d => { const v = parse(d); if (v) { l.state = v; l.at = Date.now(); tell(); } });
        const drop = () => { if (links.get(c.peer) === l) { links.delete(c.peer); tell(); } };
        c.on('close', drop); c.on('error', drop);
      }
      function knock() { // a guest keeps knocking until the host answers
        if (gone || met || P.destroyed) return; const n = ++tries;
        if (P.disconnected) { setTimeout(() => { if (n === tries) knock(); }, 1500); return; }
        const c = P.connect(hub, { serialization: 'raw' }); if (c) link(c);
        setTimeout(() => { if (gone || met || n !== tries) return; room.trouble = 'blocked'; if (c) c.close(); links.clear(); knock(); }, 12000); // the host is there, but no way through
      }
      const room = {
        name, peers, trouble: null, via: () => near() ? 'direct' : far.size ? 'relay' : null,
        presence: async patch => { if (gone) return; const n = { ...own }; for (const k in patch) if (patch[k] === null) delete n[k]; else n[k] = patch[k]; own = n; links.forEach(l => send(l.c)); relay(); tell(); },
        onPeers: f => { subs.add(f); tell(); return () => subs.delete(f); },
        leave: async () => { gone = true; subs.clear(); clearInterval(beat); document.removeEventListener('visibilitychange', back); if (P) P.destroy(); wires.forEach(w => w.close()); },
      };
      // Phones cut the line when you switch apps to send the code. Take it back the moment the game is in front again
      const back = () => { if (gone || document.hidden) return; wires.forEach(w => w.wake()); if (P && P.disconnected && !P.destroyed) try { P.reconnect(); } catch (e) { /* the timer tries again */ } };
      document.addEventListener('visibilitychange', back);
      if (!P) return;
      let knocking = false;
      P.on('open', () => { opened(); if (!asHub && !knocking) { knocking = true; knock(); } });
      P.on('connection', c => { if (asHub) link(c); else c.close(); });
      P.on('disconnected', () => { if (!gone && !P.destroyed) setTimeout(() => { try { if (!gone && P.disconnected && !P.destroyed) P.reconnect(); } catch (e) { /* play on */ } }, 1000); });
      P.on('error', e => {
        if (e.type === 'unavailable-id' && !isOpen) { quit(e); return; }
        if (e.type === 'peer-unavailable' && !asHub && !met) { const n = ++tries; room.trouble = 'absent'; links.clear(); setTimeout(() => { if (n === tries) knock(); }, 2000); }
      });
    });
  }
  window.claude = { use: async n => n === 'room' ? { join, p2p: true } : null };
})();
