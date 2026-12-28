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
    update(header, score = 0) {
      wire.event({ type: 'scoreboard:update', header, subheader: 'FT2',
        player1: { name: 'Left', score: 0, fields: {} }, player2: { name: 'Right', score, fields: {} } });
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
  if (name === 'disconnect' || name === 'reconnected') {
    edit('Unsent');
    set();
    click('p1+');
    const lost = w.commands.shift();
    w.socket.close();
    w.advance(2000);
    w.open();
    if (name === 'disconnect') w.ack(lost);
    assert(!sent() && dirty() && header.value === 'Unsent', 'Reconnect replayed a score or lost the edit');
    if (name === 'disconnect') return;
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
  w.reply(request);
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
  w.update('Cup', 3);
  const during = snap();
  w.ack(request, false, 'Title rejected');
  assert(during.sent === 'header' && during.title === 'Edited Title' && during.dirty &&
    sent() === 'header,p1+' && header.value === 'Edited Title' && dirty() && /Title rejected/.test(notice()),
    'Before refusal ' + JSON.stringify(during) + ', after refusal');
}

export const panelCases = [
  'warm', 'failed-request', 'timeout', 'disconnect', 'two-panels', 'newer-edit',
];
