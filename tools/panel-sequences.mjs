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
export function panelSequence({ name, peer }) {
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
];
