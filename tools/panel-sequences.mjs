// Browser-only fixtures, also usable by downstream kits. Install before page load.
// The fake clock controls the panel's timers, never the browser test runner's waits.
export function installPanelWire() {
  const timers = new Map();
  let now = 0, nextId = 0;
  window.setTimeout = (fn, ms = 0, ...args) => {
    timers.set(++nextId, { time: now + ms, run: () => fn(...args) });
    return nextId;
  };
  window.clearTimeout = id => timers.delete(id);
  const wire = window.panelWire = {
    commands: [], pushes: [],
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...timers].sort((a, b) => a[1].time - b[1].time)[0];
        if (!due || due[1].time > end) break;
        timers.delete(due[0]);
        now = due[1].time;
        due[1].run();
      }
      now = end;
    },
    reply(m, error) {
      wire.socket.receive(error ? { id: m.id, status: 'error', error } :
        { id: m.id, status: 'ok', args: { ...m.args, actionName: m.action.name, queueName: 'Tally' } });
    },
    event(data) { wire.socket.receive({ event: { source: 'General', type: 'Custom' }, data }); },
    update(header, score = 0, leftScore = 0) {
      wire.event({ type: 'scoreboard:update', header, subheader: 'FT2',
        player1: { name: 'Left', score: leftScore, fields: {} }, player2: { name: 'Right', score, fields: {} } });
    },
    ack(m, ok = true, message = '') {
      wire.event({ type: 'scoreboard:ack', rid: m.args.rid, ok, message });
    },
    open() {
      wire.socket.readyState = 1;
      wire.socket.onopen();
      wire.advance(200);
      wire.reply(wire.pushes.at(-1));
      wire.update('Cup');
    },
  };
  window.fetch = async () => new Response('{"players":[]}');
  window.WebSocket = class {
    static OPEN = 1;
    constructor() { wire.socket = this; this.readyState = 0; }
    send(raw) {
      const m = JSON.parse(raw);
      if (m.request === 'Subscribe') return;
      if (m.action?.name === 'Scoreboard Command') wire.commands.push(m);
      else if (m.action?.name === 'Scoreboard Push') wire.pushes.push(m);
      else throw Error('Unexpected request ' + raw);
    }
    receive(m) { this.onmessage({ data: JSON.stringify(m) }); }
    close() { this.readyState = 3; this.onclose(); }
  };
}

// Run one sequence per page, using the real panel's DOM events and message handlers.
export async function panelSequence({ name, peer }) {
  const w = window.panelWire;
  const header = document.getElementById('header');
  const edit = value => {
    header.value = value;
    header.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const click = command => document.querySelector('button[data-cmd="' + command + '"]').click();
  const set = () => document.querySelector('button[data-set="header"]').click();
  const dirty = () => header.classList.contains('dirty');
  const notice = () => document.getElementById('notice').textContent;
  const sent = () => w.commands.map(m => m.args.command).join(',');
  const snap = () => ({ sent: sent(), title: header.value, dirty: dirty(), notice: notice() });
  const assert = (ok, why) => { if (!ok) throw Error(why + ' ' + JSON.stringify(snap())); };

  w.open();
  assert(header.value === 'Cup' && !dirty(), 'Initial sync failed');
  const box = id => document.getElementById(id);
  const type = (id, value) => {
    box(id).value = value;
    box(id).dispatchEvent(new Event('input', { bubbles: true }));
  };
  const apply = id => document.querySelector('button[data-set="' + id + '"]').click();
  const board = (left, right, extra = {}) => w.event({ type: 'scoreboard:update', header: 'Cup', subheader: 'FT2',
    player1: { name: left, score: 0, fields: {} }, player2: { name: right, score: 0, fields: {} }, ...extra });

  if (name === 'companion-after-discard' || name === 'batch-after-discard') {
    click('p1+');
    edit('Cancel this');
    type('p1name', 'Iris');
    type('p1flag', 'jp');
    if (name === 'batch-after-discard') type('p2name', 'Robin');
    apply('p1name');
    header.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    w.ack(w.commands[0]);
    const args = w.commands[1].args;
    if (name === 'companion-after-discard') {
      assert(args.command === 'p1name' && args.value === 'Iris' && args.flag === '🇯🇵', 'Lost the companion flag');
    } else {
      assert(args.command === 'setmany' && args.p1name === 'Iris' && args.p1flag === '🇯🇵' &&
        args.p2name === 'Robin', 'Lost a batched edit');
    }
    w.ack(w.commands[1]);
    assert(!('header' in args) && w.commands.length === 2 && !document.querySelector('input.dirty'),
      'Discarded text leaked, or one Set split into multiple actions');
    return;
  }
  if (name === 'swap-between-sets' || name === 'refused-between-sets') {
    type('p1name', 'Iris');
    apply('p1name');
    click('swap');
    edit('Round 2');
    set();
    w.reply(w.commands[0]);
    const success = name === 'swap-between-sets';
    if (success) board('Iris', 'Right');
    w.ack(w.commands[0], success, 'Name rejected');
    w.reply(w.commands[1]);
    board('Right', success ? 'Iris' : 'Left');
    w.ack(w.commands[1]);
    assert(sent() === 'p1name,swap,header' && w.commands[2].args.value === 'Round 2',
      'Title silently replayed the submitted name');
    assert(box('p1name').classList.contains('dirty') === !success, 'Incorrect name edit state');
    return;
  }
  if (name === 'hide-then-set' || name === 'hide-ack-first') {
    board('Left', 'Right', { teams: 3, player3: { name: 'Third', score: 0, fields: {} } });
    type('p3name', 'Hidden edit');
    document.querySelector('[data-teams="2"]').click();
    edit('Round 3');
    set();
    w.reply(w.commands[0]);
    if (name === 'hide-then-set') w.update('Cup');
    w.ack(w.commands[0]);
    assert(sent() === 'teams,header' && w.commands[1].args.value === 'Round 3',
      'Queued title also wrote a hidden slot');
    return;
  }
  if (name === 'discard-queued-field') {
    click('p1+');
    edit('Cancel this');
    set();
    header.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    click('p2+');
    w.ack(w.commands[0]);
    assert(sent() === 'p1+,p2+' && header.value === 'Cup' && !dirty(), 'Esc left a stale Set in the queue');
    return;
  }
  if (name === 'escape-newer-draft') {
    click('p1+');
    edit('Keep this Set');
    set();
    edit('Discard only this typing');
    header.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    w.ack(w.commands[0]);
    assert(sent() === 'p1+,header' && w.commands[1].args.value === 'Keep this Set',
      'Esc on a newer draft canceled an earlier Set');
    return;
  }
  if (name === 'distinct-queued-sets') {
    click('p1+');
    edit('First'); set();
    type('subheader', 'FT5'); apply('subheader');
    edit('Second'); set();
    edit('Not submitted');
    for (let i = 0; i < 4; i++) w.ack(w.commands[i]);
    assert(sent() === 'p1+,header,subheader,header' &&
      w.commands.slice(1).map(m => m.args.value).join(',') === 'First,FT5,Second' &&
      dirty() && header.value === 'Not submitted', 'Lost an explicit revision or submitted newer typing');
    return;
  }
  if (name === 'stored-title' || name === 'stored-title-old' || name === 'stored-new-edit') {
    edit('Quarterfinal');
    type('p1flag', 'jp');
    set();
    const cmd = w.commands[0];
    w.reply(cmd);
    if (name === 'stored-new-edit') edit('New typing');
    w.event({ type: 'scoreboard:ack', rid: cmd.args.rid, ok: false,
      ...(name === 'stored-title-old' ? { message: 'The change is stored but nothing was broadcast.' } : { stored: true }) });
    assert(w.pushes.length === 2 && /stored/i.test(notice()), 'Missing stored-field readback');
    w.reply(w.pushes[1], name === 'stored-title-old' ? 'Missing Push' : null);
    w.update('Quarterfinal');
    w.update('Semifinal');
    if (name === 'stored-new-edit') {
      assert(dirty() && header.value === 'New typing' && !box('p1flag').classList.contains('dirty'),
        'Stored response settled the wrong revision');
      return;
    }
    type('subheader', 'FT3'); apply('subheader');
    assert(!dirty() && header.value === 'Semifinal' && sent() === 'setmany,subheader' &&
      w.commands[1].args.value === 'FT3', 'Saved title or flag was replayed over a peer update');
    return;
  }
  if (name.startsWith('cap-')) {
    const capped = 'A'.repeat(63);
    type('p1name', capped + '🎮XYZ'); // assignment by picker or helper bypasses maxlength
    apply('p1name');
    const cmd = w.commands[0];
    w.reply(cmd);
    if (name === 'cap-ack-first') {
      w.ack(cmd);
      assert(box('p1name').value === capped, 'Acknowledged an unrenderable name before Push');
    }
    board(capped, 'Right');
    if (name === 'cap-peer') board('Pearl', 'Right');
    if (name !== 'cap-ack-first') w.ack(cmd);
    assert(box('p1name').value === (name === 'cap-peer' ? 'Pearl' : capped) &&
      !box('p1name').classList.contains('dirty'), 'A longer local name replaced the authoritative one');
    return;
  }
  if (name.startsWith('roster-') || name.startsWith('opponent-')) {
    // Use promise-only fixtures. Native Response bodies can finish streaming
    // after the next paint. The HTTP integration suite exercises real bodies.
    const flush = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
    const older = { platform: 'startgg', tournament: 'Old Cup', eventId: '80', players: [
      { name: 'Aster', id: '11', flag: '🇯🇵' }, { name: 'Birch', id: '22', flag: '🇨🇦' },
      { name: 'Cedar', id: '33', flag: '🇫🇷' },
    ] };
    const newer = { platform: 'startgg', tournament: 'New Cup', eventId: '90',
      players: [{ name: 'Delta', id: '44', flag: '🇲🇽' }] };
    const calls = [];
    const json = data => ({ status: 200, ok: true, json: async () => data });
    let read = () => json(older);
    window.fetch = async url => {
      if (url.endsWith('roster.json')) return read();
      if (url.endsWith('/health')) return json({ ok: true, api: 2 });
      if (url.endsWith('/import')) return json({ ok: true, roster: newer });
      calls.push(url);
      if (url.endsWith('=11')) return json({ ok: true, status: 'found', opponent: older.players[1] });
      if (name === 'opponent-pending') return new Promise(() => {});
      return json({ ok: true, status: 'unavailable', message: 'No confirmed opponent' });
    };
    box('reloadRoster').click();
    await flush();
    box('autoOpponent').click();
    assert(!box('autoOpponent').disabled && box('autoOpponent').checked, 'Fixture roster not available');

    if (name.startsWith('opponent-')) {
      type('p1name', 'Aster');
      await flush();
      assert(box('p2name').value === 'Birch' && box('p2flag').value === '🇨🇦', 'Opponent was not staged');
      if (name === 'opponent-manual') type('p2flag', 'gb');
      if (name === 'opponent-change-roster') {
        read = () => json(newer);
        box('reloadRoster').click();
      } else type('p1name', 'Cedar');
      await flush();
      apply('p1name');
      const sentArgs = w.commands[0].args;
      assert(box('p2name').value === 'Right' && !('p2name' in sentArgs) &&
        (name === 'opponent-manual' ? sentArgs.p2flag === '🇬🇧' : !('p2flag' in sentArgs)),
        'Set retained an earlier suggestion or lost a manual override');
      return;
    }

    if (name === 'roster-late-read' || name === 'roster-late-failure') {
      let finishRead;
      read = () => new Promise((resolve, reject) => {
        finishRead = () => name === 'roster-late-read' ? resolve(json(older)) : reject(Error('offline'));
      });
      box('reloadRoster').click();
      box('rosterUrl').value = 'https://www.start.gg/tournament/new/event/cup';
      box('importRoster').click();
      await flush();
      assert(!box('importRoster').disabled && box('rosterInfo').textContent.includes('New Cup'),
        'Import did not complete');
      finishRead();
      await flush();
      type('p1name', 'Delta');
      assert(box('rosterInfo').textContent.includes('New Cup') && box('p1flag').value === '🇲🇽' &&
        calls.at(-1)?.endsWith('eventId=90&entrantId=44'), 'Old Reload replaced the new tournament');
      return;
    }
    type('p1name', 'Ast');
    assert(!box('p1suggest').hidden, 'Expected a roster suggestion');
    read = () => {
      if (name === 'roster-offline') throw Error('offline');
      if (name === 'roster-malformed') return { ok: true, json: async () => JSON.parse('{invalid') };
      return { ok: false, status: 404 };
    };
    box('reloadRoster').click();
    await flush();
    assert(box('p1suggest').hidden && box('autoOpponent').disabled, 'Old roster or suggestions still active');
    type('p1name', 'Aster');
    assert(box('p1flag').value === '' && calls.length === 0, 'Failed reload reused the old flag or event');
    read = () => json(newer);
    box('reloadRoster').click();
    await flush();
    type('p1name', 'Delta');
    assert(box('p1flag').value === '🇲🇽' && !box('autoOpponent').disabled, 'Roster did not recover');
    return;
  }
  if (name === 'peer') {
    click('p2+');
    return w.commands[0];
  }
  if (name === 'warm' || name === 'after-timeout') {
    click('p2+');
    const warm = w.commands.shift();
    w.reply(warm);
    w.update('Cup', 1);
    w.ack(warm);
  }
  if (name === 'timeout' || name === 'after-timeout') {
    edit('Waiting');
    set();
    w.reply(w.commands.shift());
    w.advance(1000);
    assert(dirty() && header.value === 'Waiting' && notice(), 'Timeout lost the edit or warning');
    if (name === 'timeout') return;
  }
  if (name === 'stored' || name === 'stored-previous') {
    click('p1+');
    const score = w.commands[0];
    w.reply(score);
    const failure = { type: 'scoreboard:ack', rid: score.args.rid, ok: false };
    if (name === 'stored') Object.assign(failure, { stored: true, message: 'Push failed' });
    else failure.message = 'The change is stored but nothing was broadcast.';
    w.event(failure);
    w.event(failure);
    assert(w.pushes.length === 2 && /stored/i.test(notice()), 'Missing readback or stored-score warning');
    w.reply(w.pushes[1]);
    w.update('Cup', 0, 1);
    w.advance(1200);
    assert(sent() === 'p1+' && document.getElementById('p1score').textContent === '1',
      'Score was replayed or did not resync');
    return;
  }
  let stale, oldSocket;
  if (name === 'disconnect' || name === 'reconnected' || name === 'stale-socket') {
    edit('Unsent');
    set();
    click('p1+');
    stale = w.commands.shift();
    oldSocket = w.socket;
    w.socket.close();
    w.advance(2000);
    w.open();
    if (name === 'disconnect') w.ack(stale);
    assert(!sent() && dirty() && header.value === 'Unsent', 'Reconnect replayed a score or lost the edit');
    if (name === 'disconnect') {
      assert(/disconnect/i.test(notice()), 'Lost the disconnect warning');
      return;
    }
  }

  edit('Edited Title');
  set();
  const request = w.commands[0];
  assert(sent() === 'header' && request.args.value === 'Edited Title' && request.args.rid && dirty(),
    'Expected one title Set with a request ID');
  if (name === 'failed-request') {
    w.reply(request, 'Action unavailable');
    w.update('Cup', 3);
    assert(dirty() && header.value === 'Edited Title' && /unavailable/.test(notice()), 'Failed Set was lost');
    return;
  }
  if (name === 'ack-first' || name === 'update-first') {
    set();
    click('p1+');
    w.reply(request);
    if (name === 'update-first') {
      w.update('Edited Title');
      assert(sent() === 'header' && dirty(), 'Echo replaced the acknowledgement');
    }
    w.ack(request);
    assert(sent() === 'header,p1+' && !dirty() && header.value === 'Edited Title',
      'Success restored the prior title or released the wrong command');
    w.update('Edited Title');
    click('p2+');
    w.ack(request, false, 'Stale refusal');
    w.reply(request, 'Stale error');
    assert(!notice() && sent() === 'header,p1+', 'Late reply settled the next command');
    w.ack(w.commands[1]);
    assert(sent() === 'header,p1+,p2+', 'Next command was sent more or less than once');
    return;
  }
  if (name === 'late-receipt') {
    click('p1+');
    w.ack(request);
    w.reply(request);
    assert(!dirty() && header.value === 'Edited Title' && sent() === 'header,p1+', 'Late receipt broke success');
    return;
  }
  w.reply(request);
  if (name === 'later-broadcast') {
    w.update('Edited Title');
    w.update('Changed from chat');
    w.ack(request);
    assert(!dirty() && header.value === 'Changed from chat', 'Success covered a newer board value');
    return;
  }
  if (name === 'queued-edits') {
    edit('Second');
    set();
    set();
    w.update('Edited Title');
    w.ack(request);
    assert(sent() === 'header,header' && header.value === 'Second' && dirty() &&
      w.commands[1].args.value === 'Second', 'Second Set was dropped or overwritten');
    w.reply(w.commands[1]);
    w.ack(request, false, 'Late');
    w.update('Second');
    w.ack(w.commands[1]);
    assert(sent() === 'header,header' && !notice() && !dirty() && header.value === 'Second', 'Duplicate Set');
    return;
  }
  if (name === 'edited-back') {
    edit('Another Title');
    edit('Edited Title');
    w.update('Edited Title');
    w.ack(request);
    assert(dirty(), 'Success cleared a new edit with the same text');
    return;
  }
  if (name === 'newer-edit') {
    edit('Newer');
    w.update('Edited Title');
    w.ack(request);
    assert(header.value === 'Newer' && dirty(), 'Success cleared a later edit');
    return;
  }
  click('p1+');
  assert(sent() === 'header', 'Queue receipt released the score');
  if (name === 'two-panels') {
    assert(peer.args.rid && peer.args.rid !== request.args.rid, 'Panels share a command ID');
    w.ack(peer);
  }
  if (name === 'stale-socket') {
    w.ack(stale);
    oldSocket.receive({ event: { source: 'General', type: 'Custom' },
      data: { type: 'scoreboard:ack', rid: request.args.rid, ok: true } });
    oldSocket.onclose();
  }
  if (name === 'wrong-id') {
    w.reply({ id: 'another-id' }, 'Someone else');
    w.event({ type: 'scoreboard:ack', rid: request.args.rid, ok: 'false' });
    assert(!notice(), 'Unrelated or malformed reply changed the notice');
  }
  if (name === 'unrelated-error') w.event({ type: 'scoreboard:error', message: 'Separate operation failed' });
  else w.update('Cup', 3);
  const during = snap();
  if (name === 'unrelated-error') assert(/Separate operation/.test(notice()), 'General error went unseen');
  else assert(document.getElementById('p2score').textContent === '3', 'Live score stopped updating');
  w.ack(request, false, 'Title rejected');
  assert(during.sent === 'header' && during.title === 'Edited Title' && during.dirty &&
    sent() === 'header,p1+' && header.value === 'Edited Title' && dirty() && /Title rejected/.test(notice()),
    'Before refusal ' + JSON.stringify(during) + ', after refusal');
  w.reply(w.commands[1]);
  w.update('Cup', 3, 1);
  w.ack(w.commands[1]);
  w.advance(1200);
  assert(sent() === 'header,p1+' && dirty() && /Title rejected/.test(notice()),
    'The queued score ran twice or hid the refusal');
}

export const panelCases = [
  'warm', 'failed-request', 'timeout', 'disconnect', 'two-panels', 'newer-edit',
  'fresh', 'after-timeout', 'reconnected', 'unrelated-error',
  'stale-socket', 'wrong-id', 'ack-first', 'update-first', 'late-receipt', 'edited-back',
  'stored', 'stored-previous', 'later-broadcast', 'queued-edits',
  'swap-between-sets', 'refused-between-sets', 'hide-then-set', 'hide-ack-first',
  'companion-after-discard', 'batch-after-discard',
  'discard-queued-field', 'escape-newer-draft', 'distinct-queued-sets',
  'stored-title', 'stored-title-old', 'stored-new-edit',
  'cap-ack-first', 'cap-update-first', 'cap-peer',
  'opponent-pending', 'opponent-unavailable', 'opponent-manual', 'opponent-change-roster',
  'roster-late-read', 'roster-late-failure', 'roster-offline', 'roster-malformed', 'roster-missing',
];
