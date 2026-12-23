var Clay = require('pebble-clay');
var clayConfig = require('./config');
var api = require('./lansweeper');
var mock = require('./mock');

// autoHandleEvents:false so settings (incl. the API key) are stored only in the
// phone's localStorage and are never sent to the watch.
var clay = new Clay(clayConfig, null, { autoHandleEvents: false });

var CMD_LIST = 1, CMD_DETAIL = 2;
var TITLE_MAX = 60, SUB_MAX = 44, DETAIL_MAX = 1900; // bytes; watch buffers are a bit larger
var listGen = 0;

function settings() {
  var s = {};
  try { s = JSON.parse(localStorage.getItem('clay-settings')) || {}; } catch (e) { s = {}; }
  return {
    apiUrl: api.normalizeUrl(s.apiUrl),
    apiKey: (s.apiKey || '').trim(),
    agentId: (s.agentId || '').trim(),
    showUnassigned: s.showUnassigned !== false,
    openState: (s.openState || 'Open').trim(),
    demoMode: !!s.demoMode
  };
}

// ---- AppMessage queue (one in flight at a time) ----
var queue = [], sending = false;
function send(msg) { queue.push(msg); pump(); }
function pump() {
  if (sending || !queue.length) { return; }
  sending = true;
  var msg = queue[0], tries = 0;
  (function attempt() {
    Pebble.sendAppMessage(msg, function () {
      queue.shift(); sending = false; pump();
    }, function () {
      if (++tries < 3) { return setTimeout(attempt, 300); }
      queue.shift(); sending = false; pump();
    });
  })();
}

// ---- formatting ----
function utf8Trunc(s, maxBytes) {
  s = String(s || '');
  var bytes = 0, out = '';
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDFFF) { continue; } // drop emoji/astral chars (no glyphs on watch)
    var n = c < 0x80 ? 1 : c < 0x800 ? 2 : 3;
    if (bytes + n > maxBytes) { return out.replace(/\s+$/, '') + (maxBytes > 3 ? '...' : ''); }
    bytes += n; out += s[i];
  }
  return out;
}

function age(dateStr) {
  var t = api.parseDate(dateStr);
  if (isNaN(t)) { return ''; }
  var m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 60) { return m + 'm'; }
  if (m < 48 * 60) { return Math.round(m / 60) + 'h'; }
  return Math.round(m / 1440) + 'd';
}

function subtitle(t) {
  var parts = ['#' + t.id];
  if (t.priority) { parts.push(t.priority); } else if (t.state) { parts.push(t.state); }
  var a = age(t.date);
  if (a) { parts.push(a); }
  if (t.unassigned) { parts.push('unasg'); }
  return parts.join(' ');
}

function detailText(t) {
  var lines = [t.subject || '(no subject)', ''];
  lines.push('#' + t.id + (t.state ? '  ' + t.state : '') + (t.priority ? '  ' + t.priority : ''));
  if (t.requester) { lines.push('From: ' + t.requester); }
  lines.push('Agent: ' + (t.agent || 'unassigned'));
  var a = age(t.date);
  if (a) { lines.push('Age: ' + a); }
  lines.push('', t.description || '(no description)');
  var notes = (t.notes || []).slice(0, 3);
  if (notes.length) {
    lines.push('', '-- Latest notes --');
    notes.forEach(function (n) {
      var head = [n.author, age(n.date) && age(n.date) + ' ago', n.type].filter(Boolean).join(', ');
      lines.push('', (head ? head + ':\n' : '') + n.text);
    });
  }
  return lines.join('\n');
}

// ---- handlers ----
function sendList(list, demo) {
  send({ COUNT: list.length, DEMO: demo ? 1 : 0 });
  list.forEach(function (t, i) {
    send({
      INDEX: i,
      TICKET_ID: utf8Trunc(t.id, 11),
      TITLE: utf8Trunc(t.subject || '(no subject)', TITLE_MAX),
      SUBTITLE: utf8Trunc(subtitle(t), SUB_MAX)
    });
  });
}

function fetchList() {
  var gen = ++listGen;
  var cfg = settings();
  if (cfg.demoMode) { return sendList(mock.list(), true); }
  if (!cfg.apiUrl || !cfg.apiKey) {
    return send({ ERROR: 'Not set up\nOpen app settings on phone' });
  }
  api.listOpen(cfg, function (err, list) {
    if (gen !== listGen) { return; } // a newer refresh superseded this one
    if (err) { return send({ ERROR: err }); }
    sendList(list, false);
  });
}

function fetchDetail(id) {
  var cfg = settings();
  if (cfg.demoMode) {
    var t = mock.get(id);
    return send(t ? { TICKET_ID: id, DETAIL: utf8Trunc(detailText(t), DETAIL_MAX) }
                  : { TICKET_ID: id, ERROR: 'Ticket not found' });
  }
  if (!cfg.apiUrl || !cfg.apiKey) { return send({ TICKET_ID: id, ERROR: 'Not set up\nOpen app settings on phone' }); }
  api.getTicket(cfg, id, function (err, t) {
    if (err) { return send({ TICKET_ID: id, ERROR: err }); }
    send({ TICKET_ID: id, DETAIL: utf8Trunc(detailText(t), DETAIL_MAX) });
  });
}

Pebble.addEventListener('ready', function () {
  send({ READY: 1 });
});

Pebble.addEventListener('appmessage', function (e) {
  var p = e.payload || {};
  if (p.CMD === CMD_LIST) { fetchList(); }
  else if (p.CMD === CMD_DETAIL && p.TICKET_ID) { fetchDetail(String(p.TICKET_ID)); }
});

Pebble.addEventListener('showConfiguration', function () {
  Pebble.openURL(clay.generateUrl());
});

Pebble.addEventListener('webviewclosed', function (e) {
  if (!e || !e.response) { return; }
  clay.getSettings(e.response, false); // persists to localStorage only
  fetchList(); // refresh the watch with the new settings
});
