// Shared state, helpers and the ten crabs.
window.CC = window.CC || {};
(() => {
  const CC = window.CC;
  CC.HALF = 32;
  CC.G = 14;
  CC.time = 0;
  CC.players = [];
  CC.me = null;
  CC.state = 'menu';
  CC.mode = 'bot';
  CC.settings = { sens: 1, volume: 0.7, difficulty: 'normal', quality: 'high' };

  const handlers = {};
  CC.bus = {
    on(name, fn) { (handlers[name] = handlers[name] || []).push(fn); },
    emit(name, data) { const h = handlers[name]; if (h) for (let i = 0; i < h.length; i++) h[i](data); },
  };

  let s = 12345;
  CC.seed = n => { s = (n >>> 0) || 1; };
  CC.rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  CC.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  CC.lerp = (a, b, t) => a + (b - a) * t;

  // cost is energy per use, or per second for the held attacks (hold: true)
  CC.CRABS = [
    { id: 'ember', name: 'Ember', element: 'Fire', color: '#ff5a2c', color2: '#ffc23d',
      blurb: 'Burns wood, boils pools dry and sets off hydrogen.',
      primary: { name: 'Flame jet', text: 'Hold to spray fire up close.', cost: 15, cooldown: 0, hold: true },
      alt: { name: 'Fireball', text: 'Lobs a fireball that leaves the ground burning.', cost: 28, cooldown: 1.2 } },
    { id: 'tide', name: 'Tide', element: 'Water', color: '#1c8fe0', color2: '#a8f0ff',
      blurb: 'Floods the ground. The recoil can lift you off your feet.',
      primary: { name: 'Pressure jet', text: 'Hold to soak, shove and fill pools.', cost: 13, cooldown: 0, hold: true },
      alt: { name: 'Breaker', text: 'Sends a wave rolling forward.', cost: 34, cooldown: 3 } },
    { id: 'fault', name: 'Fault', element: 'Earth', color: '#a4714a', color2: '#e0b04a',
      blurb: 'Rips the island open and hurls the pieces.',
      primary: { name: 'Boulder', text: 'Throws a heavy rock in an arc.', cost: 14, cooldown: 0.7 },
      alt: { name: 'Fissure', text: 'Cracks the earth open along your aim.', cost: 40, cooldown: 5 } },
    { id: 'volt', name: 'Volt', element: 'Electricity', color: '#ffd21f', color2: '#4a3cff',
      blurb: 'Jumps through steel and charges any connected water.',
      primary: { name: 'Chain arc', text: 'Zaps, then runs through every bit of metal nearby.', cost: 10, cooldown: 0.36 },
      alt: { name: 'Sky strike', text: 'Calls lightning. Tall steel nearby attracts it.', cost: 35, cooldown: 3 } },
    { id: 'alka', name: 'Alka', element: 'Chemistry', color: '#39c25a', color2: '#e8ff6a',
      blurb: 'Huge blasts and explosive foam. They hurt Alka too.',
      primary: { name: 'Nitro flask', text: 'Explodes and leaves foam. Fire, lightning or another blast sets the foam off.', cost: 22, cooldown: 0.85 },
      alt: { name: 'Sodium lump', text: 'Harmless on dry sand. Huge blast on water.', cost: 30, cooldown: 2 } },
    { id: 'magna', name: 'Magna', element: 'Metal', color: '#8d9bb0', color2: '#e0314a',
      blurb: 'Fires steel and throws the scrap back.',
      primary: { name: 'Steel slug', text: 'Fast and flat. The balls stay all match.', cost: 9, cooldown: 0.42 },
      alt: { name: 'Magnet', text: 'Hold to pull in steel, release to fling it.', cost: 9, cooldown: 0, hold: true } },
    { id: 'rime', name: 'Rime', element: 'Ice', color: '#7fcdf0', color2: '#f4fdff',
      blurb: 'Slows rivals, freezes wet ones solid and leaves ice on water.',
      primary: { name: 'Ice shard', text: 'A fast spike that slows whoever it hits.', cost: 10, cooldown: 0.5 },
      alt: { name: 'Deep freeze', text: 'A frost bomb. Anyone wet is frozen solid.', cost: 32, cooldown: 3 } },
    { id: 'gale', name: 'Gale', element: 'Wind', color: '#e6edf0', color2: '#1fb39c',
      blurb: 'Blows crabs, crates and flames around.',
      primary: { name: 'Gust', text: 'Hold to blow things away and fan fires.', cost: 14, cooldown: 0, hold: true },
      alt: { name: 'Twister', text: 'A tornado that lifts everything it meets. Fire sets it ablaze.', cost: 34, cooldown: 4 } },
    { id: 'orbit', name: 'Orbit', element: 'Gravity', color: '#6d4cc2', color2: '#f3a6ff',
      blurb: 'Bends the pull of the ground itself.',
      primary: { name: 'Dark star', text: 'A drifting orb that yanks its target towards you.', cost: 14, cooldown: 0.75 },
      alt: { name: 'Gravity well', text: 'Drags everything nearby to one spot, then slams it down.', cost: 36, cooldown: 4.5 } },
    { id: 'tempo', name: 'Tempo', element: 'Time', color: '#ff6fa8', color2: '#ffe9a8',
      blurb: 'Weak on its own. Winds your whole team up.',
      primary: { name: 'Tick', text: 'A tiny pebble that barely hurts.', cost: 10, cooldown: 0.5 },
      alt: { name: 'Overclock', text: 'Unlimited energy and double attack speed for 30 seconds. It lasts when you swap crabs.', cost: 40, cooldown: 60 } },
  ];
  CC.BOOST = 30; // seconds of Overclock
  CC.crabById = {};
  CC.CRABS.forEach(c => { CC.crabById[c.id] = c; });

  // Every crab deals the same damage per second, whatever its rate of fire.
  // Main attack: hit = DPS x cooldown, and it drains DRAIN energy a second.
  // Second attack: damage in proportion to the energy it costs.
  CC.DPS = 16; CC.DRAIN = 20; CC.REGEN = 12; CC.MAXHP = 45; CC.HEAL = { wait: 3.5, rate: 8, bench: 4 }; /* seconds without a hit, then health a second */ CC.TEAM = 3;
  // Thrown attacks can miss where beams rarely do, so they get SKILL more per hit.
  const SKILL = { ember: 0.8, fault: 1.5, alka: 1.6, magna: 1.6, rime: 1.3, orbit: 1.15, tempo: 0.4 };
  CC.CRABS.forEach(({ id, primary: a, alt: b }) => {
    a.dmg = CC.DPS * (a.cooldown || 1) * (SKILL[id] || 1);
    a.cost = CC.DRAIN * (a.cooldown || 1);
    b.dmg = b.cost * CC.DPS / CC.DRAIN;
  });

  // Every type beats three others and loses to three
  const BEATS = {
    volt: ['tide', 'ember', 'gale'], tide: ['ember', 'alka', 'orbit'], ember: ['alka', 'magna', 'rime'],
    alka: ['magna', 'fault', 'orbit'], magna: ['fault', 'volt', 'rime'], fault: ['volt', 'tide', 'gale'],
    rime: ['tide', 'fault', 'gale'], gale: ['ember', 'alka', 'orbit'], orbit: ['magna', 'volt', 'rime'],
  };
  CC.STRONG = 1.5; CC.WEAK = 0.65;
  CC.beats = id => BEATS[id] || [];
  CC.effect = (atk, def) => CC.beats(atk).includes(def) ? CC.STRONG : CC.beats(def).includes(atk) ? CC.WEAK : 1;
  CC.crabOf = p => p.crabs[p.cur] || p.crabs[0];
  // The crabs shown on screen and picked with the number keys: everyone who can still fight, around the current one
  CC.HAND = 9;
  CC.hand = p => {
    const L = []; for (let i = 0; i < p.crabs.length; i++) if (i === p.cur || p.hpOf[i] > 0) L.push(i);
    if (L.length <= CC.HAND) return L;
    const s = CC.clamp(L.indexOf(p.cur) - (CC.HAND >> 1), 0, L.length - CC.HAND); return L.slice(s, s + CC.HAND);
  };
  CC.standing = p => p.crabs.reduce((n, _, i) => n + ((i === p.cur ? p.hp : p.hpOf[i]) > 0 ? 1 : 0), 0);
})();
