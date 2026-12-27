// Just a Phase's own screens. The connections and common screens are in core.js, and the rules are in game.js.
"use strict";
const SETS = { all: 'All 10 phases', even: 'Even phases only', odd: 'Odd phases only' };
const APP = {
  key: 'phase', name: 'Just a Phase', least: 2, ordered: true, low: true,
  note: "An unofficial scorekeeper, not affiliated with Phase 10 or Mattel.",
  dealBy: 'dealer', turn: s => dealing(s),
  invite: 'Keep score with us on Just a Phase!',
  lastStep: 'Play with the real cards. After each hand, tap in how you did.',
  describe: o => `${SETS[o.which]}, ${o.any ? 'in any order' : 'in order'}.`,
};
let helping = null;                       // the player the host is scoring for
const drafts = {};                        // what's been tapped in but not sent, by player
const person = (s, id) => s.players.find(p => p.id === id);
const called = (s, id) => { const p = person(s, id); return p ? nameOf(s, p) : 'Someone'; };
const them = (s, id) => id === s.me ? 'you' : called(s, id);
function button(text, onclick, cls, pressed) {
  const b = el('button', text, cls); b.type = 'button'; b.onclick = onclick;
  if (pressed != null) b.setAttribute('aria-pressed', pressed);
  return b;
}
// A fresh draft for each hand.
function draftFor(s, p) {
  const key = `${s.gameId}/${s.hand}`;
  if (drafts[p.id]?.key !== key) drafts[p.id] = { key, ...blank(s, p) };
  return drafts[p.id];
}
// Redraw a form without losing keyboard focus.
function fill(box, parts) {
  const at = [...box.querySelectorAll('button')].indexOf(document.activeElement);
  box.replaceChildren(...parts.filter(Boolean));
  if (at >= 0) box.querySelectorAll('button')[at]?.focus({ preventScroll: true });
}
const changed = () => { render(); };
const waitingFor = s => s.players.filter(p => p.playing && !p.entry);
function waitingLine(s) {
  const left = waitingFor(s);
  return left.length > 3 ? `Waiting for ${left.length} people.` : `Waiting for ${list(left.map(p => p.name))}.`;
}
function sentCard(s, p, text) {
  const box = el('div', null, 'sent');
  box.append(el('h2', text), el('p', waitingFor(s).length ? waitingLine(s) : 'Everyone is in.'));
  return box;
}

function drawHelper() {
  const s = state, p = person(s, helping);
  $('helperTitle').textContent = p.name;
  drawEntry($('helperForm'), s, p);
  $('helperUndo').hidden = !p.canUndo;
}
$('helperUndo').onclick = () => act('undo', { id: helping });
APP.enterFor = id => { helping = id; drawHelper(); openPanel('helper'); };

function drawPlayers(s) {
  const over = s.phase === 'over', lobby = s.phase === 'lobby', play = s.phase === 'play';
  const shown = over ? [...s.players].sort(byRank) : s.players;
  $('listTitle').textContent = editing ? 'Seating order' : lobby ? `Players (${s.players.length})` : over ? 'Final scores' : 'Scores';
  $('tally').textContent = play && !editing ? `${s.players.filter(p => p.entry).length} of ${s.players.filter(p => p.playing).length} in` : '';
  $('players').className = editing ? 'edit' : shown.length > 8 ? 'many' : '';
  $('players').replaceChildren(...shown.map((p, i) => {
    const li = el('li', null, `p${p.id === s.me ? ' me' : ''}${!editing && (p.won || (play && p.entry)) ? ' done' : ''}`), who = el('div', null, 'who');
    const notes = lobby || editing ? [p.id === s.host && 'Host', p.id === s.dealer && (lobby ? 'Deals first' : 'Deals'), p.noPhone && 'No phone'] : [noteFor(s, p), play && !p.playing && 'Next hand', play && p.id === s.dealer && 'Deals'];
    if (!p.online) notes.push('Offline');
    who.append(el('span', nameOf(s, p), 'n'));
    const note = notes.filter(Boolean).join(', '); if (note) who.append(el('small', note));
    li.append(who); li.dataset.face = p.id;
    if (editing) editButtons(li, s, p, i, shown.length);
    else if (!lobby) {
      li.append(el('b', signedScore(p.score)));
      if (play && p.playing && canActFor(s, p)) { const b = el('button', p.entry ? 'Edit' : 'Score', 'proxy'); b.dataset.enter = p.id; b.setAttribute('aria-label', `Score for ${p.name}`); li.append(b); }
    }
    return li;
  }));
  $('dealerBox').hidden = !editing;
  if (editing) { $('dealer').replaceChildren(...s.players.map(p => { const o = el('option', nameOf(s, p)); o.value = p.id; return o; })); $('dealer').value = s.dealer; }
}
const signedScore = n => n < 0 ? `−${-n}` : `${n}`;
$('dealer').onchange = () => act('dealer', { id: $('dealer').value });
$('undo').onclick = () => act('undo');

$('openSheet').onclick = () => { openPanel('sheet'); drawSheet(); };   // open first, so names can be measured
$('openRules').onclick = () => { drawRules(); openPanel('rules'); };

function render() {
  const s = state;
  if (!s) return;
  if (s.host !== s.me || s.phase === 'over') editing = false;
  drawPlayers(s);
  if ($('rules').open) drawRules();
  if ($('sheet').open) drawSheet();
  if ($('helper').open) { const p = person(s, helping); if (s.phase === 'play' && p?.playing && canActFor(s, p)) drawHelper(); else $('helper').close(); }
  if (!drawShell(s, { title: s.phase === 'over' ? 'Final scores' : s.phase === 'tie' ? 'Tied!' : `Hand ${s.hand}`, undo: s.canUndo, sheet: s.hands.length > 0 })) return;
  drawGame(s, person(s, s.me));
}
// Who's on which phase first, then the points from each hand.
function drawSheet() {
  const s = state, ps = [...s.players].sort(byRank);
  sheetCards(ps.map((p, i) => {
    const li = el('li', null, `${i === 0 && s.hands.length ? 'lead ' : ''}${p.id === s.me ? 'me' : ''}`), top = el('div', null, 'top'), steps = el('div', null, 'steps');
    top.append(el('b', nameOf(s, p)), el('span', !p.open.length ? 'All done' : s.opts.any ? `${p.made.length} done` : `On phase ${p.open[0]}`, 'sub'), el('span', `${p.score} pts`, 'pts'));
    for (const n of s.phases) steps.append(el('i', n, p.made.includes(n) ? 'done' : !s.opts.any && n === p.open[0] ? 'now' : ''));
    li.append(top, steps);
    return li;
  }), 'Points each hand');
  sheetGrid('', s.players.map(p => ({ name: nameOf(s, p), me: p.id === s.me, total: p.score })), s.hands.map((h, i) => ({
    label: i + 1, cells: s.players.map(p => { const e = h.entries[p.id]; return !e ? { text: '–', mark: 'dim' } : { text: h.points[p.id], sub: e.phase ? `Phase ${e.phase}` : 'Missed', short: e.phase ? `✓ ${e.phase}` : '✕', mark: e.phase ? 'good' : 'bad' }; }),
  })));
}
const blank = () => ({ made: null, phase: null, left: [0, 0, 0, 0], sure: false });
const byRank = (a, b) => b.won - a.won || a.open.length - b.open.length || a.score - b.score;
function noteFor(s, p) {
  return s.opts.any ? `${p.made.length} of ${s.phases.length} done` : p.open.length ? `Phase ${p.open[0]}` : 'All done';
}

// One player's score for this hand.
function drawEntry(box, s, p) {
  if (p.entry) return fill(box, [sentCard(s, p, p.entry.out ? 'Went out!' : `${p.entry.phase ? 'Phase made' : 'No phase'}, ${plural(p.entry.points, 'point')}`)]);
  const d = draftFor(s, p), mine = p.id === s.me, parts = [], total = d.left.reduce((n, x, i) => n + x * Game.CARDS[i][1], 0), count = d.left.reduce((a, b) => a + b, 0);
  const pick = (made, phase) => { d.made = made; d.phase = phase; d.sure = false; changed(); };
  if (s.opts.any && d.made !== null) {
    // Fold the list away once they've picked, so the cards fit on the same screen.
    const card = el('div', null, 'goal');
    card.append(el('span', d.made ? `Phase ${d.phase}` : `${mine ? 'You' : 'They'} made`), el('b', d.made ? Game.PHASES[d.phase - 1] : 'No phase'), button('Change', () => pick(null, null), 'link'));
    parts.push(card);
  } else if (s.opts.any) {
    parts.push(el('p', `Which phase did ${mine ? 'you' : 'they'} make?`, 'ask'));
    const grid = el('div', null, 'pick');
    for (const n of p.open) { const b = button(null, () => pick(true, n), ''); b.append(el('b', n), el('span', Game.PHASES[n - 1])); grid.append(b); }
    grid.append(button('None this time', () => pick(false, null), 'none'));
    parts.push(grid);
  } else {
    const card = el('div', null, 'goal'), row = el('div', null, 'row');
    card.append(el('span', `${mine ? 'Your' : 'Their'} phase: ${p.open[0]}`), el('b', Game.PHASES[p.open[0] - 1]));
    row.append(button('Made it', () => pick(true, p.open[0]), '', d.made === true), button('Not yet', () => pick(false, null), '', d.made === false));
    parts.push(card, row);
  }
  if (d.made !== null) {
    parts.push(el('p', `Cards left in ${mine ? 'your' : 'their'} hand`, 'ask'));
    const grid = el('div', null, 'left');
    Game.CARDS.forEach(([name, worth], i) => {
      const cell = el('div'), set = by => { d.left[i] = Math.max(0, Math.min(30, d.left[i] + by)); d.sure = false; changed(); };
      const less = button('−', () => set(-1)), more = button('+', () => set(1));
      less.setAttribute('aria-label', `One fewer, ${name}`); more.setAttribute('aria-label', `One more, ${name}`); less.disabled = !d.left[i];
      const top = el('span', name); top.append(el('small', `${worth} each`));
      const line = el('div'); line.append(less, el('b', d.left[i]), more);
      cell.append(top, line); grid.append(cell);
    });
    parts.push(grid);
    const go = button(count ? `Send ${total} points` : d.made ? `${mine ? 'I' : 'They'} went out` : 'Count the cards first', () => {
      // Without a phase down, everyone still holds the ten cards they were dealt.
      if (!d.made && count !== Game.DEALT && !d.sure) { d.sure = true; return showError(`That's ${plural(count, 'card')}. Without a phase, there are usually ${Game.DEALT} left. Tap again to send it anyway.`); }
      act('score', { id: p.id, phase: d.phase, left: d.left });
    }, 'gold go');
    go.disabled = !count && !d.made;
    parts.push(go);
  }
  fill(box, parts);
}

function newsLine(s) {
  if (!s.hands.length) return `${called(s, s.dealer)} deal${s.dealer === s.me ? '' : 's'}. 10 cards each.`;
  const up = s.players.filter(p => p.moved);
  return `${s.out && person(s, s.out) ? `${called(s, s.out)} went out. ` : ''}${up.length === s.players.length ? 'Everyone' : up.length > 3 ? `${up.length} people` : up.length ? list([...up].sort((a, b) => (b.id === s.me) - (a.id === s.me)).map(p => nameOf(s, p))) : 'Nobody'} made a phase.`;
}
function drawGame(s, me) {
  const play = s.phase === 'play', winner = s.players.find(p => p.won);
  $('news').textContent = play ? newsLine(s) : '';
  $('news').hidden = !play || !!me.entry;
  $('entry').hidden = !play || !me.playing; if (play && me.playing) drawEntry($('entry'), s, me);
  $('sitOut').hidden = !play || me.playing;
  $('winner').hidden = !winner; if (winner) { $('winnerName').textContent = winner.id === s.me ? 'You win!' : `${winner.name} wins!`; $('winnerText').textContent = `Every phase done, with ${winner.score} points.`; }
  $('tie').hidden = s.phase !== 'tie';
  if (s.phase === 'tie') {
    $('tieText').textContent = `${list(s.tied.map(id => called(s, id)))} finished with the same score. Play one more hand for the last phase. The first of them to go out wins.`;
    $('tiePick').replaceChildren(...(s.host === s.me ? s.tied.map(id => button(`${called(s, id)} won`, () => act('decide', { id }), 'gold')) : [el('p', 'The host will pick who won.')]));
  }
}

function drawRules() {
  const s = state, r = ruleWriter();
  r.title(s.opts.any ? 'Phases, in any order' : 'Phases, in order');
  Game.phasesFor(s.opts).forEach(n => r.worth(`Phase ${n}`, Game.PHASES[n - 1]));
  r.title('Each hand');
  r.points([
    ['Deal', '10 cards each.'], ['Your turn', 'draw one card, then discard one.'],
    ['Lay down', 'your whole phase at once, only one phase per hand.'],
    ['Hit', 'once your phase is down, add cards to any phase on the table.'],
    ['Go out', 'the hand ends when someone has no cards left.'],
    ['Next hand', 'move on if you made your phase. If not, try it again.'],
  ]);
  r.title('What the words mean');
  r.points([['Set', 'cards with the same number.'], ['Run', 'numbers in a row, any colors.'], ['Wild', 'stands in for any number or color.'], ['Skip', 'someone loses a turn. It can\'t be part of a phase.']]);
  r.title('Cards left in your hand');
  Game.CARDS.forEach(([name, worth]) => r.worth(name, `${worth} each`));
  r.title('Winning');
  r.para('The first to finish every phase wins. If several finish in the same hand, the lowest score wins.');
  $('rulesBody').replaceChildren(...r.out);
}
$('openSetup').onclick = () => { $('which').value = state.opts.which; $('any').checked = state.opts.any; openPanel('setup'); };
$('setupForm').onsubmit = e => { e.preventDefault(); if (act('setup', { which: $('which').value, any: $('any').checked })) $('setup').close(); };

boot();
