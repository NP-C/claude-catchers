// Online play outside claude.ai: the same small "room" interface net.js expects, over a direct browser-to-browser
// connection (PeerJS). On claude.ai window.claude already exists and this file does nothing.
(() => {
  if (window.claude && window.claude.use) return;
  const LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js', PREFIX = 'claude-catchers-v1-';
  let lib = null;
  const load = () => lib || (lib = new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = LIB; s.crossOrigin = 'anonymous';
    s.onload = () => (window.Peer ? ok() : no(new Error('no Peer'))); s.onerror = () => { lib = null; s.remove(); no(new Error('could not load')); };
    document.head.append(s);
  }));
  const err = code => Object.assign(new Error(code), { code });

  // Whoever takes the room's id first is the hub (always the host, who makes the code). Everyone else connects to them.
  async function join(name) {
    const hub = PREFIX + name;
    try { return await enter(name, hub, true); } catch (e) { if (e.type !== 'unavailable-id') throw err('upstream_error'); }
    try { return await enter(name, hub, false); } catch (e) { throw err('upstream_error'); }
  }
  function enter(name, hub, asHub) {
    return new Promise((ok, no) => {
      const P = asHub ? new window.Peer(hub) : new window.Peer(), links = new Map(), subs = new Set();
      let own = {}, me = '', open = false, gone = false, queued = false;
      const timer = setTimeout(() => { P.destroy(); no(err('upstream_error')); }, 12000);
      const tell = () => { if (queued) return; queued = true; Promise.resolve().then(() => { queued = false; if (!gone) subs.forEach(f => f({ peers: peers() })); }); };
      const peers = () => [{ peer: me, sameTab: true, isMe: true, kind: 'viewer', presence: own }, ...[...links.values()].filter(l => l.state).map(l => ({ peer: l.c.peer, sameTab: false, isMe: false, kind: 'viewer', presence: l.state }))];
      const send = c => { try { if (c.open) c.send(JSON.stringify(own)); } catch (e) { /* closing */ } };
      function link(c) {
        if (links.size >= 8) { c.close(); return; }
        const l = { c, state: null }; links.set(c.peer, l);
        c.on('open', () => send(c));
        c.on('data', d => { // untrusted: net.js checks every field
          if (typeof d !== 'string' || d.length > 8192) return;
          try { const v = JSON.parse(d); if (v && typeof v === 'object' && !Array.isArray(v)) { l.state = v; tell(); } } catch (e) { /* ignore */ }
        });
        const drop = () => { if (links.get(c.peer) === l) { links.delete(c.peer); tell(); } };
        c.on('close', drop); c.on('error', drop);
      }
      const room = {
        name, peers,
        presence: async patch => { if (gone) return; const n = { ...own }; for (const k in patch) if (patch[k] === null) delete n[k]; else n[k] = patch[k]; own = n; links.forEach(l => send(l.c)); tell(); },
        onPeers: f => { subs.add(f); tell(); return () => subs.delete(f); },
        leave: async () => { gone = true; subs.clear(); P.destroy(); },
      };
      P.on('open', id => { if (open) return; open = true; me = id; clearTimeout(timer); if (!asHub) link(P.connect(hub, { serialization: 'raw' })); ok(room); });
      P.on('connection', link);
      P.on('disconnected', () => { if (!gone && !P.destroyed) setTimeout(() => { try { if (!gone && P.disconnected && !P.destroyed) P.reconnect(); } catch (e) { /* play on */ } }, 1000); });
      P.on('error', e => { if (!open) { clearTimeout(timer); P.destroy(); no(e); } });
    });
  }
  window.claude = { use: async n => { if (n !== 'room') return null; try { await load(); return { join }; } catch (e) { return null; } } };
})();
