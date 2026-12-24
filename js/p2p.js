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

  // Finds the way between two networks. There is no relay: if neither can reach the other, room.trouble says so
  const CONFIG = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] };
  // The host holds the room's id and everyone else connects to them. A guest never takes the id, or a host whose phone slept could not get it back
  async function join(name, host) {
    try { return await enter(name, PREFIX + name, host); } catch (e) { throw err(e.type === 'unavailable-id' ? 'code_taken' : 'upstream_error'); }
  }
  function enter(name, hub, asHub) {
    return new Promise((ok, no) => {
      const P = asHub ? new window.Peer(hub, { config: CONFIG }) : new window.Peer({ config: CONFIG }), links = new Map(), subs = new Set();
      let own = {}, me = '', open = false, gone = false, queued = false, met = false, tries = 0;
      const timer = setTimeout(() => { P.destroy(); no(err('upstream_error')); }, 12000);
      const tell = () => { if (queued) return; queued = true; Promise.resolve().then(() => { queued = false; if (!gone) subs.forEach(f => f({ peers: peers() })); }); };
      const peers = () => [{ peer: me, sameTab: true, isMe: true, kind: 'viewer', presence: own }, ...[...links.values()].filter(l => l.state).map(l => ({ peer: l.c.peer, sameTab: false, isMe: false, kind: 'viewer', presence: l.state }))];
      const send = c => { try { if (c.open) c.send(JSON.stringify(own)); } catch (e) { /* closing */ } };
      function link(c) {
        if (links.size >= 8) { c.close(); return; }
        const l = { c, state: null }; links.set(c.peer, l);
        c.on('open', () => { met = true; room.trouble = null; send(c); });
        c.on('data', d => { // untrusted: net.js checks every field
          if (typeof d !== 'string' || d.length > 8192) return;
          try { const v = JSON.parse(d); if (v && typeof v === 'object' && !Array.isArray(v)) { l.state = v; tell(); } } catch (e) { /* ignore */ }
        });
        const drop = () => { if (links.get(c.peer) === l) { links.delete(c.peer); tell(); } };
        c.on('close', drop); c.on('error', drop);
      }
      // A guest keeps knocking until the host answers
      function knock() {
        if (gone || met || P.destroyed) return; const n = ++tries;
        if (P.disconnected) { setTimeout(() => { if (n === tries) knock(); }, 1500); return; }
        const c = P.connect(hub, { serialization: 'raw' }); if (c) link(c);
        setTimeout(() => { if (gone || met || n !== tries) return; room.trouble = 'blocked'; if (c) c.close(); links.clear(); knock(); }, 12000); // the host is there, but no way through
      }
      const room = {
        name, peers, trouble: null,
        presence: async patch => { if (gone) return; const n = { ...own }; for (const k in patch) if (patch[k] === null) delete n[k]; else n[k] = patch[k]; own = n; links.forEach(l => send(l.c)); tell(); },
        onPeers: f => { subs.add(f); tell(); return () => subs.delete(f); },
        leave: async () => { gone = true; subs.clear(); P.destroy(); },
      };
      P.on('open', id => { if (open) return; open = true; me = id; clearTimeout(timer); ok(room); if (!asHub) knock(); });
      P.on('connection', link);
      P.on('disconnected', () => { if (!gone && !P.destroyed) setTimeout(() => { try { if (!gone && P.disconnected && !P.destroyed) P.reconnect(); } catch (e) { /* play on */ } }, 1000); });
      P.on('error', e => {
        if (!open) { clearTimeout(timer); P.destroy(); no(e); return; }
        if (e.type === 'peer-unavailable' && !asHub && !met) { const n = ++tries; room.trouble = 'absent'; links.clear(); setTimeout(() => { if (n === tries) knock(); }, 2000); }
      });
      // Phones cut the line when you switch apps to send the code. Take the id back the moment the game is in front again
      const back = () => { if (gone || P.destroyed) { document.removeEventListener('visibilitychange', back); return; } if (!document.hidden && P.disconnected) try { P.reconnect(); } catch (e) { /* the timer tries again */ } };
      document.addEventListener('visibilitychange', back);
    });
  }
  window.claude = { use: async n => { if (n !== 'room') return null; try { await load(); return { join, p2p: true }; } catch (e) { return null; } } };
})();
