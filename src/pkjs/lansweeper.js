// Read-only client for the Lansweeper Classic Helpdesk API (api.aspx).
// Wire format (per the lansweeper-helpdesk SDK and the web console docs):
//   GET <base>/api.aspx?Action=<Action>&Key=<key>&<params>
// Only read actions are used here: SearchTickets, GetTicket, GetNotes.
//
// Response field names aren't publicly documented, so normalization below is
// deliberately tolerant (case-insensitive, several candidate names).

var TIMEOUT_MS = 15000;

function normalizeUrl(url) {
  url = (url || '').trim().replace(/\/+$/, '');
  if (!url) { return ''; }
  if (!/^https?:\/\//i.test(url)) { url = 'https://' + url; }
  var m = url.match(/^(https?:\/\/[^\/?#]+)([^?#]*)/i);
  var path = m[2] || '';
  if (/\/api\.aspx$/i.test(path)) { return m[1] + path; }
  // Pasted the web console or the API config page: drop the page / config path.
  path = path.replace(/\/configuration\/.*$/i, '').replace(/\/[^\/]*\.aspx$/i, '');
  return m[1] + path + '/api.aspx';
}

function request(cfg, action, params, cb) {
  var qs = ['Action=' + encodeURIComponent(action), 'Key=' + encodeURIComponent(cfg.apiKey)];
  Object.keys(params || {}).forEach(function (k) {
    if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
      qs.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k]));
    }
  });
  var xhr = new XMLHttpRequest();
  var done = false;
  function finish(err, data) { if (!done) { done = true; cb(err, data); } }
  xhr.open('GET', cfg.apiUrl + '?' + qs.join('&'), true);
  xhr.timeout = TIMEOUT_MS;
  xhr.ontimeout = function () { finish("Can't reach server\nTimed out - VPN/work Wi-Fi?"); };
  xhr.onerror = function () { finish("Can't reach server\nVPN? Cert? Allowed in Pebble app?"); };
  xhr.onload = function () {
    if (xhr.status === 0) { return finish("Can't reach server\nVPN? Cert? Allowed in Pebble app?"); }
    if (xhr.status === 401 || xhr.status === 403) { return finish('Access denied\nCheck API key'); }
    if (xhr.status === 500 && /key/i.test(xhr.responseText || '')) { return finish('Server rejected key\nCheck API key'); }
    if (xhr.status < 200 || xhr.status >= 300) { return finish('Server error ' + xhr.status + '\n' + action); }
    var data;
    try { data = JSON.parse(xhr.responseText); } catch (e) {
      return finish('Bad response\nIs the URL api.aspx?');
    }
    if (data && (data.Success === false || data.success === false)) {
      return finish('API error\n' + String(data.Message || data.message || action).slice(0, 60));
    }
    finish(null, data);
  };
  xhr.send();
}

// ---- normalization helpers ----

function pick(o, names) {
  if (!o || typeof o !== 'object') { return undefined; }
  var keys = Object.keys(o);
  for (var i = 0; i < names.length; i++) {
    var want = names[i].toLowerCase();
    for (var j = 0; j < keys.length; j++) {
      if (keys[j].toLowerCase() === want && o[keys[j]] !== null && o[keys[j]] !== undefined) {
        return o[keys[j]];
      }
    }
  }
  return undefined;
}

function str(v) {
  if (v === undefined || v === null) { return ''; }
  if (typeof v === 'object') {
    return str(pick(v, ['DisplayName', 'Name', 'FullName', 'UserName', 'Username', 'Email', 'Value', 'Text']));
  }
  return String(v);
}

function listFrom(data, names) {
  if (Array.isArray(data)) { return data; }
  var v = pick(data, names);
  return Array.isArray(v) ? v : [];
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<\s*(br|\/p|\/div|\/li|\/tr|\/h\d)[^>]*>/gi, '\n')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(+n); })
    .replace(/&amp;/gi, '&')
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

var AGENT_KEYS = ['Agent', 'AgentName', 'AssignedTo', 'AssignedAgent', 'Agents', 'AgentId'];

function hasKey(o, names) {
  var keys = Object.keys(o).map(function (k) { return k.toLowerCase(); });
  return names.some(function (n) { return keys.indexOf(n.toLowerCase()) >= 0; });
}

function normTicket(t) {
  var agent = pick(t, AGENT_KEYS);
  var agentStr = Array.isArray(agent) ? agent.map(str).join(', ') : str(agent);
  var hasAgentField = hasKey(t, AGENT_KEYS);
  return {
    id: str(pick(t, ['TicketID', 'TicketId', 'Id', 'ID', 'Ticket'])),
    subject: stripHtml(str(pick(t, ['Subject', 'Title']))),
    state: str(pick(t, ['State', 'Status', 'TicketState', 'StateName'])),
    priority: str(pick(t, ['Priority', 'PriorityName', 'TicketPriority'])),
    date: str(pick(t, ['Date', 'CreationDate', 'Created', 'DateCreated', 'CreatedDate', 'OpenDate'])),
    requester: str(pick(t, ['User', 'FromUser', 'UserName', 'Username', 'Requester', 'DisplayName', 'Email', 'From'])),
    agent: agentStr,
    unassigned: hasAgentField ? !agentStr || agentStr === '0' : undefined,
    description: stripHtml(str(pick(t, ['Description', 'Content', 'Body', 'Text']))),
    rawNotes: pick(t, ['Notes'])
  };
}

function normNote(n) {
  return {
    author: str(pick(n, ['Author', 'User', 'UserName', 'Username', 'Agent', 'From', 'DisplayName', 'Email'])),
    date: str(pick(n, ['Date', 'Created', 'CreationDate', 'DateCreated'])),
    type: str(pick(n, ['Type', 'NoteType'])),
    text: stripHtml(str(pick(n, ['Text', 'Note', 'Description', 'Content', 'Body'])))
  };
}

function parseDate(s) {
  if (!s) { return NaN; }
  var m = String(s).match(/\/Date\((-?\d+)/); // .NET "/Date(1700000000000)/"
  if (m) { return +m[1]; }
  return Date.parse(s);
}

// ---- public API ----

// Fetch open tickets: assigned to agentId (if set) + unassigned (if enabled).
function listOpen(cfg, cb) {
  var state = cfg.openState || 'Open';
  var max = 20;
  var jobs = [];
  if (cfg.agentId) {
    jobs.push({ params: { State: state, AgentId: cfg.agentId, MaxResults: max }, mine: true });
    if (cfg.showUnassigned) { jobs.push({ params: { State: state, MaxResults: 50 }, unassignedOnly: true }); }
  } else {
    jobs.push({ params: { State: state, MaxResults: max } });
  }

  var out = [], seen = {};
  (function next(i) {
    if (i >= jobs.length) { return fillMissing(cfg, out.slice(0, max), cb); }
    var job = jobs[i];
    request(cfg, 'SearchTickets', job.params, function (err, data) {
      if (err) { return cb(err); }
      listFrom(data, ['Tickets', 'Data', 'Results', 'Items']).forEach(function (raw) {
        var t = typeof raw === 'object' ? normTicket(raw) : { id: String(raw) };
        if (!t.id || seen[t.id]) { return; }
        if (job.unassignedOnly && t.unassigned !== true) { return; }
        if (job.unassignedOnly) { t.unassigned = true; }
        if (job.mine) { t.unassigned = false; }
        seen[t.id] = true;
        out.push(t);
      });
      next(i + 1);
    });
  })(0);
}

// SearchTickets may return only IDs; fill subject/etc. via GetTicket when needed.
function fillMissing(cfg, list, cb) {
  (function next(i) {
    if (i >= list.length) { return cb(null, list); }
    if (list[i].subject) { return next(i + 1); }
    request(cfg, 'GetTicket', { TicketID: list[i].id }, function (err, data) {
      if (!err && data) {
        var full = normTicket(pick(data, ['Ticket']) || data);
        Object.keys(full).forEach(function (k) {
          if (full[k] !== '' && full[k] !== undefined) { list[i][k] = full[k]; }
        });
      }
      next(i + 1);
    });
  })(0);
}

// Ticket detail with the most recent notes (newest first).
function getTicket(cfg, id, cb) {
  request(cfg, 'GetTicket', { TicketID: id }, function (err, data) {
    if (err) { return cb(err); }
    var t = normTicket(pick(data, ['Ticket']) || data);
    if (!t.id) { t.id = id; }
    function withNotes(raw) {
      t.notes = (Array.isArray(raw) ? raw : []).map(normNote).filter(function (n) { return n.text; });
      t.notes.sort(function (a, b) { return (parseDate(b.date) || 0) - (parseDate(a.date) || 0); });
      cb(null, t);
    }
    if (Array.isArray(t.rawNotes) && t.rawNotes.length) { return withNotes(t.rawNotes); }
    request(cfg, 'GetNotes', { TicketID: id }, function (nerr, ndata) {
      withNotes(nerr ? [] : listFrom(ndata, ['Notes', 'Data', 'Items']));
    });
  });
}

module.exports = {
  normalizeUrl: normalizeUrl,
  listOpen: listOpen,
  getTicket: getTicket,
  parseDate: parseDate
};
