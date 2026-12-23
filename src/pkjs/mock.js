// Demo data used ONLY when "Demo mode" is enabled in settings.
// Shapes mimic what lansweeper.js normalizes to; nothing here touches the network.
var HOUR = 3600 * 1000;

function ago(ms) { return new Date(Date.now() - ms).toISOString(); }

var tickets = [
  { id: '1042', subject: 'Printer on 2nd floor jams every print', state: 'Open', priority: 'High',
    date: ago(3 * HOUR), requester: 'Dana Smith', agent: 'Kyle', unassigned: false,
    description: 'The HP in the copy room jams on every job since this morning. Already tried reloading paper.',
    notes: [
      { author: 'Kyle', date: ago(2 * HOUR), text: 'Ordered a new pickup roller.' },
      { author: 'Dana Smith', date: ago(3 * HOUR), text: 'Still jamming after reboot.' }
    ] },
  { id: '1039', subject: 'VPN drops every 10 minutes', state: 'Open', priority: 'Medium',
    date: ago(26 * HOUR), requester: 'Lee Park', agent: 'Kyle', unassigned: false,
    description: 'Remote VPN disconnects roughly every 10 minutes while working from home.',
    notes: [] },
  { id: '1045', subject: 'New hire laptop setup', state: 'Open', priority: 'Low',
    date: ago(0.5 * HOUR), requester: 'HR', agent: '', unassigned: true,
    description: 'Please image a laptop for a new hire starting Monday.',
    notes: [] }
];

module.exports = {
  list: function () { return tickets; },
  get: function (id) {
    for (var i = 0; i < tickets.length; i++) { if (tickets[i].id === id) { return tickets[i]; } }
    return null;
  }
};
