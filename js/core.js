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
  CC.settings = { sens: 1, volume: 0.7, shake: 0.15, difficulty: 'normal', quality: 'high' };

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
    { id: 'ember', name: 'Ember', element: 'Fire', color: '#e2683f', color2: '#ffc46b',
      blurb: 'Melts holes in the map and sets everything on fire.',
      primary: { name: 'Flame jet', text: 'Hold to spray fire up close. It melts into the ground.', cost: 15, cooldown: 0, hold: true },
      alt: { name: 'Fireball', text: 'Melts a crater and leaves a long fire. Whatever burns sinks.', cost: 28, cooldown: 1.2 } },
    { id: 'tide', name: 'Tide', element: 'Water', color: '#5b93c9', color2: '#bfe3f5',
      blurb: 'Floods the ground. The recoil can lift you off your feet.',
      primary: { name: 'Pressure jet', text: 'Hold to soak, shove and fill pools.', cost: 13, cooldown: 0, hold: true },
      alt: { name: 'Breaker', text: 'Sends a wave rolling forward.', cost: 34, cooldown: 3 } },
    { id: 'fault', name: 'Fault', element: 'Earth', color: '#a67c58', color2: '#d9b36c',
      blurb: 'Rips the island open and hurls the pieces.',
      primary: { name: 'Boulder', text: 'A heavy rock. It leaves a pile of dirt where it lands, so build hills.', cost: 14, cooldown: 0.7 },
      alt: { name: 'Fissure', text: 'Cracks the earth open in a flash. Hit the same spot again and the ditch gets deeper and wider.', cost: 55, cooldown: 3.5 } },
    { id: 'volt', name: 'Volt', element: 'Electricity', color: '#eab84a', color2: '#5a4fcf',
      blurb: 'Jumps through steel and charges any connected water.',
      primary: { name: 'Chain arc', text: 'Zaps, then runs through every bit of metal nearby.', cost: 10, cooldown: 0.36 },
      alt: { name: 'Sky strike', text: 'Lightning that leaves a permanent tower. Arcs jump from tower to tower and hit rivals near any of them.', cost: 35, cooldown: 3 } },
    { id: 'alka', name: 'Alka', element: 'Chemistry', color: '#7fa65a', color2: '#dcef8a',
      blurb: 'Eight chemicals, each a cheap copy of another crab. Mix any two.',
      primary: { name: 'Vial', text: 'Throws the loaded chemical and leaves a puddle. Hit a puddle with a different one and they react.', cost: 22, cooldown: 0.75 },
      alt: { name: 'Next chemical', text: 'Nitro, sodium, brine, thermite, liquid nitrogen, acid, battery fluid, helium.', cost: 0, cooldown: 0.16 } },
    { id: 'magna', name: 'Magna', element: 'Metal', color: '#8c95a3', color2: '#c8503f',
      blurb: 'Fires steel and throws the scrap back.',
      primary: { name: 'Junk shot', text: 'A steel ball and a handful of scrap. All of it stays all match.', cost: 9, cooldown: 0.42 },
      alt: { name: 'Magnet', text: 'Hold to pull in every bit of loose steel on the map. Let go to fling it all, and it bends towards your target.', cost: 9, cooldown: 0, hold: true } },
    { id: 'rime', name: 'Rime', element: 'Ice', color: '#93cde0', color2: '#f3fbfd',
      blurb: 'Raises mountains, slows rivals and freezes wet ones solid.',
      primary: { name: 'Ice shard', text: 'A fast spike that slows whoever it hits.', cost: 10, cooldown: 0.5 },
      alt: { name: 'Ice mountains', text: 'A frost bomb that throws up two icy ridges with a slide between them. Do it again and they grow. Anyone wet freezes solid.', cost: 32, cooldown: 3 } },
    { id: 'gale', name: 'Gale', element: 'Wind', color: '#ece7da', color2: '#3fa08f',
      blurb: 'Blows crabs, crates and flames around.',
      primary: { name: 'Gust', text: 'Hold to blow things away and fan fires.', cost: 14, cooldown: 0, hold: true },
      alt: { name: 'Twister', text: 'A tornado that lifts everything it meets. Shoot fire, water or air into it and it grows, up to half the map wide. Fire turns it into a fire tornado for good, water into a typhoon for good.', cost: 34, cooldown: 4 } },
    { id: 'orbit', name: 'Orbit', element: 'Gravity', color: '#7d67b8', color2: '#edb3e6',
      blurb: 'Bends gravity and hangs pieces of the map in the air.',
      primary: { name: 'Dark star', text: 'A drifting orb that yanks its target towards you.', cost: 14, cooldown: 0.75 },
      alt: { name: 'Gravity well', text: 'Drags everything in for 3 seconds, then rips chunks out of the whole map. Those stay put for good, and each new well adds another layer 2 metres higher.', cost: 36, cooldown: 4.5 } },
    { id: 'tempo', name: 'Tempo', element: 'Time', color: '#d9809a', color2: '#f6dfa6',
      blurb: 'Brews potions and speeds your whole team up.',
      primary: { name: 'Speed potion', text: 'Land it on the floor. Anyone can drink it: 2x attack speed and half damage for 12 seconds. They stack with no limit, and Overclock multiplies them.', cost: 10, cooldown: 0.5 },
      alt: { name: 'Overclock', text: '4x attack speed, half damage and unlimited energy for 30 seconds. It lasts when you swap crabs.', cost: 40, cooldown: 60 } },
    { id: 'haiku', name: 'Haiku', element: 'Swarm', color: '#f0a98f', color2: '#fff1dc',
      blurb: 'Never fights alone. Tiny Clawds do the work.',
      primary: { name: 'Clawd toss', text: 'Throws three tiny Clawds. They barely hurt, but they get up and nibble your rival until something kills them.', cost: 10, cooldown: 0.5 },
      alt: { name: 'Giant Clawd', text: 'Your tiny Clawds fuse into one giant that never dies. Feed it more and it grows. Enough damage knocks it over for a while.', cost: 38, cooldown: 7 } },
    { id: 'sonnet', name: 'Sonnet', element: 'Sound', color: '#5a6fc0', color2: '#ffd27a',
      blurb: 'Its sound bounces around until it finds you, and its bass flattens the map.',
      primary: { name: 'Power chord', text: 'A wave of sound along the ground. It bounces off the edge of the map until every bit has hit someone, at half strength after the first bounce. Jump over it.', cost: 12, cooldown: 0.6 },
      alt: { name: 'Bass drop', text: 'A ring that levels the whole map and washes loose props away. Its sound keeps bouncing until it hits.', cost: 36, cooldown: 5 } },
    { id: 'bloom', name: 'Bloom', element: 'Nature', color: '#86cf9c', color2: '#f58fb0',
      blurb: 'Fights up close, heals with every hit and plants forests.',
      primary: { name: 'Vine whip', text: 'Lunges and lashes whatever is in front of it. Every hit heals Bloom.', cost: 10, cooldown: 0.45 },
      alt: { name: 'Wild growth', text: 'Thorns that slow and sting, and a tree that stays for good. Hold jump to climb it, or grow one under yourself. Jump off the top to leap away.', cost: 34, cooldown: 5 } },
    { id: 'lumen', name: 'Lumen', element: 'Light', color: '#fbe9a0', color2: '#ffffff',
      blurb: 'Light bounces off steel and ice, straight into your rival.',
      primary: { name: 'Sunbeam', text: 'Hold for a long beam. It bounces off steel and ice and hits harder.', cost: 13, cooldown: 0, hold: true },
      alt: { name: 'Supernova', text: 'Roots you and locks your aim while a small sun grows. Six seconds later a blinding cone wipes out that whole side of the map. Only a knockout stops it.', cost: 85, cooldown: 18 } },
    { id: 'slick', name: 'Slick', element: 'Oil', color: '#5f5470', color2: '#e8b04a',
      blurb: 'Covers the map in oil and surfs it with no top speed.',
      primary: { name: 'Tar glob', text: 'Slows its target and leaves a puddle that floats on water.', cost: 12, cooldown: 0.65 },
      alt: { name: 'Gusher', text: 'Every puddle on the map makes another, so the oil doubles each time. On oil Slick has no friction, no drag and no top speed. Ram people.', cost: 36, cooldown: 5 } },
    { id: 'jelly', name: 'Jelly', element: 'Bounce', color: '#f28bb8', color2: '#ffe0ee',
      blurb: 'Everything bounces, even your rival\'s attacks.',
      primary: { name: 'Bouncer', text: 'Keeps bouncing for the rest of the match. Every fifth hit traps your rival in a jelly ball.', cost: 12, cooldown: 0.7 },
      alt: { name: 'Trampoline', text: 'Each bounce goes higher, and you slam down where you land. Place it on another one to make it bigger. Sends shots back.', cost: 30, cooldown: 3 } },
    { id: 'shade', name: 'Shade', element: 'Shadow', color: '#574b85', color2: '#c3adff',
      blurb: 'Never stops dashing, and leaves an army of shadows behind.',
      primary: { name: 'Dark bolt', text: 'Steals energy. Every shadow twin fires along with you.', cost: 12, cooldown: 0.55 },
      alt: { name: 'Shadow dash', text: 'Goes wherever you look, even straight up. Slashes through rivals and blacks them out. Nothing can hit you mid-dash. Every third dash leaves a shadow twin.', cost: 9, cooldown: 0.5 } },
    { id: 'comet', name: 'Comet', element: 'Space', color: '#46598f', color2: '#ffe9a8',
      blurb: 'Drops the sky on people.',
      primary: { name: 'Stardust', text: 'Marks its target. Every third hit calls down a meteorite.', cost: 12, cooldown: 0.5 },
      alt: { name: 'Meteor', text: 'A mountain of rock, then a storm of smaller ones. Homes in on marked rivals. Drop it on a gravity well for an extinction event.', cost: 60, cooldown: 9 } },
    { id: 'jinx', name: 'Jinx', element: 'Luck', color: '#8a4fb0', color2: '#ffd45e',
      blurb: 'Nobody knows what it will do next, Jinx included.',
      primary: { name: 'Wild card', text: 'Throws a random attack from another crab.', cost: 12, cooldown: 0.6 },
      alt: { name: 'Jackpot', text: 'Spins three random supers and fires them all. Two of a kind sets off all twelve at once.', cost: 55, cooldown: 11 } },
    { id: 'boom', name: 'Boom', element: 'Explosion', color: '#3f3d49', color2: '#ff7a2a',
      blurb: 'Solves every problem with a bomb. Then the bomb has bombs.',
      primary: { name: 'Cluster bomb', text: 'Bursts into three bombs, and each of those bursts into three more.', cost: 18, cooldown: 0.9 },
      alt: { name: 'Chain reaction', text: 'Every loose thing on the map explodes, one after another. The more junk about, the worse it gets. Lights all the oil too.', cost: 40, cooldown: 6 } },
    { id: 'titan', name: 'Titan', element: 'Size', color: '#c98a55', color2: '#f3e3c0',
      blurb: 'Grows for the whole match and walks through walls.',
      primary: { name: 'Smash', text: 'Pounds the ground in front of it. A bigger Titan hits harder and further.', cost: 14, cooldown: 0.7 },
      alt: { name: 'Grow', text: 'Bigger for good, with no limit. Tougher, faster and heavier each time, but easier to hit.', cost: 36, cooldown: 4 } },
    { id: 'echo', name: 'Echo', element: 'Memory', color: '#3f8f8a', color2: '#bdf5ec',
      blurb: 'Remembers everything and throws it back.',
      primary: { name: 'Copycat', text: 'Uses whatever main attack your rival used last.', cost: 12, cooldown: 0.6 },
      alt: { name: 'Replay', text: 'Repeats every attack from the last 10 seconds, yours and theirs, all at your rival.', cost: 45, cooldown: 10 } },
  ];
  CC.BOOST = 30; // seconds of Overclock
  CC.crabById = {};
  CC.CRABS.forEach(c => { CC.crabById[c.id] = c; });

  // Every crab starts from the same damage per second, whatever its rate of fire.
  // Main attack: hit = DPS x cooldown, and it drains DRAIN energy a second.
  // Second attack: damage in proportion to the energy it costs.
  CC.DPS = 16; CC.DRAIN = 20; CC.REGEN = 12; CC.MAXHP = 45; CC.HEAL = { wait: 3.5, rate: 8, bench: 4 }; /* seconds without a hit, then health a second */ CC.TEAM = 3;
  // Thrown attacks can miss where beams rarely do, so they get SKILL more per hit.
  const SKILL = { ember: 0.8, fault: 1.5, alka: 1.6, magna: 1.6, rime: 1.3, orbit: 1.15, tempo: 0.4, haiku: 1.1, sonnet: 1.05, bloom: 1.35, lumen: 0.7, slick: 1.35, jelly: 1.1, shade: 1.2, comet: 1.2, jinx: 1.2, boom: 1.4, titan: 1.3, echo: 1.2 };
  // From tournaments between computer players: evens out both attacks of each crab
  const POWER = { alka: 0.49, ember: 0.7, tide: 0.71, volt: 0.87, gale: 0.69, lumen: 2.8, rime: 1.29, magna: 1.5, orbit: 1.5, fault: 1.43, bloom: 1.64, sonnet: 1.28, haiku: 0.9, slick: 1.4, jelly: 0.9, shade: 1.95, comet: 1, boom: 1.4, echo: 1.3, titan: 1.55 };
  CC.CRABS.forEach(({ id, primary: a, alt: b }) => {
    a.dmg = CC.DPS * (a.cooldown || 1) * (SKILL[id] || 1) * (POWER[id] || 1);
    a.cost = CC.DRAIN * (a.cooldown || 1);
    b.dmg = b.cost * CC.DPS / CC.DRAIN * (POWER[id] || 1);
  });
  CC.crabById.fault.alt.dmg = 24; // Fissure is for reshaping the map, so it hurts less than its price suggests
  CC.crabById.haiku.primary.dmg = 1; // the tiny Clawds do the work
  CC.GIANT = { seed: 6, stomp: 1.25, every: 1.7, pace: 4.3, tough: 30, nap: 5 }; // the giant Clawd
  CC.NIBBLE = { bite: 0.55, every: 7, max: 750, hp: 1.4 }; // one small bite each every 7 seconds, however big the army is

  // The first nine beat three each and lose to three; the four newer ones do the same, and each matchup is balanced on both sides
  const BEATS = {
    volt: ['tide', 'ember', 'gale', 'slick'], tide: ['ember', 'alka', 'orbit', 'haiku', 'boom'], ember: ['alka', 'magna', 'rime', 'bloom', 'jelly', 'echo'],
    alka: ['magna', 'fault', 'orbit', 'haiku', 'jelly', 'titan'], magna: ['fault', 'volt', 'rime', 'lumen', 'comet'], fault: ['volt', 'tide', 'gale', 'sonnet'],
    rime: ['tide', 'fault', 'gale', 'bloom', 'slick'], gale: ['ember', 'alka', 'orbit', 'sonnet', 'slick', 'comet', 'boom'], orbit: ['magna', 'volt', 'rime', 'lumen', 'titan'],
    bloom: ['tide', 'fault', 'lumen', 'jelly'], lumen: ['rime', 'alka', 'sonnet', 'shade', 'echo'], sonnet: ['magna', 'ember', 'haiku', 'jinx'], haiku: ['gale', 'orbit', 'bloom', 'jinx'],
    jinx: ['orbit', 'lumen', 'comet'], boom: ['titan', 'fault', 'bloom'], titan: ['echo', 'haiku', 'volt'], echo: ['boom', 'sonnet', 'shade'],
    slick: ['tide', 'bloom', 'haiku'], jelly: ['fault', 'volt', 'magna'], shade: ['jinx', 'orbit', 'sonnet'], comet: ['rime', 'fault', 'shade'],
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
