// Clay settings page. Values are stored ONLY in the phone's localStorage
// (index.js runs Clay with autoHandleEvents:false and never forwards them to the watch).
module.exports = [
  { type: 'heading', defaultValue: 'Lansweeper Tickets' },
  {
    type: 'section',
    items: [
      { type: 'heading', defaultValue: 'Server' },
      {
        type: 'input',
        messageKey: 'apiUrl',
        label: 'API URL',
        description: 'e.g. https://your-server:82/api.aspx (the web console address also works; /api.aspx is added automatically)',
        attributes: { placeholder: 'https://server:82/api.aspx', type: 'url' }
      },
      {
        type: 'input',
        messageKey: 'apiKey',
        label: 'API key',
        description: 'Configuration > Ticket API in the Lansweeper web console. Stored on this phone only.',
        attributes: { type: 'password', autocomplete: 'off' }
      }
    ]
  },
  {
    type: 'section',
    items: [
      { type: 'heading', defaultValue: 'Tickets' },
      {
        type: 'input',
        messageKey: 'agentId',
        label: 'Your agent ID',
        description: 'Shows tickets assigned to you. Leave blank to list all open tickets.'
      },
      {
        type: 'toggle',
        messageKey: 'showUnassigned',
        label: 'Also show unassigned open tickets',
        defaultValue: true
      },
      {
        type: 'input',
        messageKey: 'openState',
        label: 'Open state name',
        defaultValue: 'Open'
      }
    ]
  },
  {
    type: 'section',
    items: [
      { type: 'heading', defaultValue: 'Demo' },
      {
        type: 'toggle',
        messageKey: 'demoMode',
        label: 'Demo mode (fake tickets, no network)',
        defaultValue: false
      }
    ]
  },
  { type: 'submit', defaultValue: 'Save' }
];
