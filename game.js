const VERSION = '10, Dec 25, 2026';   // set when publishing
// Rules and scoring. This runs on the host's phone, which is the only copy of the game that counts.
const Game = (() => {
const LEAST = 2, MAX_PLAYERS = 10, DEALT = 10;
const DEFAULTS = { which: 'all', any: false };
const PHASES = ['2 sets of 3', '1 set of 3 and 1 run of 4', '1 set of 4 and 1 run of 4', '1 run of 7', '1 run of 8', '1 run of 9', '2 sets of 4', '7 cards of one color', '1 set of 5 and 1 set of 2', '1 set of 5 and 1 set of 3'];
const CARDS = [['1 to 9', 5], ['10 to 12', 10], ['Skips', 15], ['Wilds', 25]];
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';

class GameError extends Error {}
const need = (ok, msg) => { if (!ok) throw new GameError(msg); };
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
const sum = list => list.reduce((a, b) => a + b, 0);

function join(room, rawName, noPhone = false) {
  const name = String(rawName || '').replace(/\s+/g, ' ').trim().slice(0, 16);
  need(name, 'Enter your name first.');
  const same = room.players.find(p => p.name.toLowerCase() === name.toLowerCase());
  // Someone whose phone lost its place, or who was playing without one, can get in by typing the same name.
  if (same && !noPhone && (same.noPhone || !same.online) && same.id !== room.host) { same.noPhone = false; same.token = newId(); return same; }
  need(!same || !noPhone, `${same?.name} is already in the game. They can get back in on their own phone.`);
  need(!same, `${same?.name} is already playing. If that's you, close your other tab and try again. If not, pick another name.`);
  need(room.players.length < MAX_PLAYERS, `This game is full. It takes up to ${MAX_PLAYERS} players.`);
  need(room.phase !== 'over', 'This game is over. Join the next one.');
  // Someone who joins during the game is dealt in on the next hand.
  const player = { id: newId(), token: newId(), name, online: true, noPhone, from: room.phase === 'lobby' ? 0 : room.hands.length + 1, start: room.phase === 'lobby' ? 0 : lateStart(room) };
  keepDealer(room, () => room.players.push(player));
  return player;
}

function create(name) {
  const code = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => LETTERS[n % LETTERS.length]).join('');
  const room = { code, phase: 'lobby', opts: { ...DEFAULTS }, hands: [], pending: {}, first: 0, players: [], host: null, peerToken: newId(), gameId: newId() };
  room.host = join(room, name).id;
  return room;
}

// ---- Seats, the deal and hands ----
// The deal moves one seat down the list each hand, whoever is sitting there.
const wrap = (n, size) => size ? ((n % size) + size) % size : 0;
const dealerSeat = room => wrap(room.first + room.hands.length, room.players.length);
const setDealer = (room, i) => { room.first = wrap(i - room.hands.length, room.players.length); };
// Adding or removing a player shouldn't change who deals this hand.
function keepDealer(room, change) {
  const dealer = room.players[dealerSeat(room)], seat = dealerSeat(room);
  change();
  const i = room.players.indexOf(dealer);
  setDealer(room, i >= 0 ? i : seat);
}
const inHand = room => room.players.filter(p => p.from <= room.hands.length);
const scoreOf = (room, p) => p.start + sum(room.hands.map(h => h.points[p.id] || 0));

const hostOnly = (room, me) => need(room.host === me.id, 'Only the host can do that.');
// Players act for themselves. The host also acts for people without a phone, or whose phone has dropped off.
function actingFor(room, me, id) {
  if (!id || id === me.id) return me;
  hostOnly(room, me);
  const p = room.players.find(x => x.id === id && (x.noPhone || !x.online));
  need(p, 'They can do that on their own phone.');
  return p;
}
function readyToSend(room, p) {
  need(room.phase === 'play', "This hand can't be changed now.");
  need(inHand(room).includes(p), "You're in from the next hand.");
  need(!room.pending[p.id], 'That was already sent. Undo it to change it.');
}
const everyoneSent = room => { const now = inHand(room); return now.length > 0 && now.every(p => room.pending[p.id]); };
const lastHand = room => room.hands.at(-1);
// Your own last entry can be taken back until someone sends one for the next hand.
function canUndo(room, p) {
  if (room.phase === 'play' && room.pending[p.id]) return true;
  return room.phase !== 'lobby' && !Object.keys(room.pending).length && !!lastHand(room)?.entries[p.id] && (room.phase === 'play' || p.id === room.host);
}

const sharedActions = {
  start(room, me) {
    hostOnly(room, me);
    need(room.phase === 'lobby', 'The game has already started.');
    need(room.players.length >= LEAST, LEAST === 2 ? 'You need at least two players.' : 'You need at least three players.');
    room.phase = 'play';
  },
  undo(room, me, body) {
    const p = room.phase === 'play' ? actingFor(room, me, body.id) : (hostOnly(room, me), me);
    need(canUndo(room, p), Object.keys(room.pending).length ? 'Someone has already sent a score for the next hand.' : 'There is nothing to undo.');
    if (!room.pending[p.id]) {
      const hand = room.hands.pop(), here = room.players.map(x => x.id);
      room.pending = Object.fromEntries(Object.entries(hand.entries).filter(([id]) => here.includes(id)));
      room.phase = 'play'; room.winner = null; room.tied = null;
    }
    delete room.pending[p.id];
  },
  dealer(room, me, body) {
    hostOnly(room, me);
    const i = room.players.findIndex(p => p.id === body.id);
    need(i >= 0 && room.phase !== 'over', 'Pick who deals.');
    setDealer(room, i);
  },
  add(room, me, body) { hostOnly(room, me); join(room, body.name, true); },
  move(room, me, body) {
    hostOnly(room, me);
    const from = room.players.findIndex(p => p.id === body.id), to = from + (body.up ? -1 : 1);
    need(from >= 0 && to >= 0 && to < room.players.length, "They can't move any further.");
    [room.players[from], room.players[to]] = [room.players[to], room.players[from]];
  },
  remove(room, me, body) {
    hostOnly(room, me);
    need(body.id !== me.id && room.players.some(p => p.id === body.id), "You can't remove that player.");
    keepDealer(room, () => { room.players = room.players.filter(p => p.id !== body.id); });
    delete room.pending[body.id];
    if (room.phase === 'play' && room.players.length > 1) finishHand(room);
  },
  again(room, me) {
    hostOnly(room, me);
    need(room.phase === 'over', 'The game is still going.');
    for (const p of room.players) Object.assign(p, { from: 0, start: 0 });
    // The deal carries on around the table.
    const seat = dealerSeat(room);
    Object.assign(room, { gameId: newId(), phase: 'lobby', hands: [], pending: {}, winner: null, tied: null });
    setDealer(room, seat);
  },
};

function sharedView(room, me) {
  const dealer = room.players[dealerSeat(room)]?.id, now = inHand(room);
  return {
    gameId: room.gameId, code: room.code, phase: room.phase, opts: room.opts, me: me.id, host: room.host, dealer: room.phase === 'over' ? null : dealer,
    hand: room.hands.length + 1, progress: `hand ${room.hands.length + 1}`, canUndo: canUndo(room, me),
    hands: room.hands.map(h => ({ entries: h.entries, points: h.points })),
    players: room.players.map(p => ({
      id: p.id, name: p.name, online: p.online, noPhone: !!p.noPhone, playing: now.includes(p), entry: room.pending[p.id] || null, canUndo: canUndo(room, p),
      start: p.start, score: scoreOf(room, p), gain: lastHand(room)?.points[p.id] ?? null,
    })),
  };
}

function act(room, me, name, body) {
  const all = { ...sharedActions, ...actions };
  need(Object.hasOwn(all, name), 'Unknown action.');
  all[name](room, me, body || {});
}
const lateStart = () => 0;
const phasesFor = opts => PHASES.map((_, i) => i + 1).filter(n => opts.which === 'all' || (n % 2 === 0) === (opts.which === 'even'));
const madeBy = (room, p) => room.hands.map(h => h.entries[p.id]?.phase).filter(Boolean);
const openFor = (room, p) => { const made = madeBy(room, p); return phasesFor(room.opts).filter(n => !made.includes(n)); };

// Once everyone has sent a score, the hand is done. Finishing every phase ends the game.
function finishHand(room) {
  if (!everyoneSent(room)) return;
  const entries = room.pending;
  room.hands.push({ entries, points: Object.fromEntries(Object.entries(entries).map(([id, e]) => [id, e.points])) });
  room.pending = {};
  const done = room.players.filter(p => p.from < room.hands.length && !openFor(room, p).length);
  if (!done.length) return;
  const best = Math.min(...done.map(p => scoreOf(room, p))), winners = done.filter(p => scoreOf(room, p) === best).map(p => p.id);
  if (winners.length === 1) { room.phase = 'over'; room.winner = winners[0]; } else { room.phase = 'tie'; room.tied = winners; }
}

const actions = {
  setup(room, me, body) {
    hostOnly(room, me);
    need(room.phase === 'lobby', "The rules can't change once the game starts.");
    room.opts = { which: ['even', 'odd'].includes(body.which) ? body.which : 'all', any: body.any === true };
  },
  // `phase` is the phase they made this hand, or null. `left` is how many of each kind of card they still hold.
  score(room, me, body) {
    const p = actingFor(room, me, body.id), { phase, left } = body;
    readyToSend(room, p);
    need(Array.isArray(left) && left.length === CARDS.length && left.every(n => Number.isInteger(n) && n >= 0 && n <= 30), 'Count the cards left.');
    const open = openFor(room, p), out = !sum(left);
    need(phase === null || (room.opts.any ? open.includes(phase) : phase === open[0]), 'Pick a phase you still need.');
    need(phase !== null || !out, 'Count the cards left in hand.');
    const first = out && inHand(room).find(x => room.pending[x.id]?.out);
    need(!first, `${first?.name} already went out this hand.`);
    room.pending[p.id] = { phase, left: [...left], out, points: sum(left.map((n, i) => n * CARDS[i][1])) };
    finishHand(room);
  },
  // If the scores are tied too, the tied players play one more hand and the first to go out wins.
  decide(room, me, body) {
    hostOnly(room, me);
    need(room.phase === 'tie' && room.tied.includes(body.id), 'Pick one of the tied players.');
    room.phase = 'over'; room.winner = body.id; room.tied = null;
  },
};

function view(room, me) {
  const v = sharedView(room, me), last = lastHand(room);
  return {
    ...v, tied: room.phase === 'tie' ? room.tied : null, phases: phasesFor(room.opts), out: Object.entries(last?.entries || {}).find(([, e]) => e.out)?.[0] || null,
    players: v.players.map((p, i) => ({ ...p, open: openFor(room, room.players[i]), made: madeBy(room, room.players[i]), moved: !!last?.entries[p.id]?.phase, won: room.phase === 'over' && room.winner === p.id })),
  };
}

return { create, join, act, view, phasesFor, PHASES, CARDS, DEALT, GameError };
})();
