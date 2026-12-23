<p align="center"><img src="assets/icon.png" alt="Lansweeper Tickets logo" width="160"></p>

# Lansweeper Tickets (Pebble Time 2)

<a href="https://www.buymeacoffee.com/goofoo" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="41" width="174"></a>

A Pebble Time 2 watchapp for **Lansweeper help desk tickets**. It shows your open tickets
(and optionally unassigned ones) on your wrist, with full ticket detail and recent notes.
v1 is **read-only**: it never changes anything on the server.

Target platform: Pebble Time 2 (`emery`). Works with the Lansweeper Classic help desk API.

- `src/c/main.c`: watch UI (ticket list, ticket detail, refresh, empty and error states)
- `src/pkjs/index.js`: phone side. Reads settings, sends data to the watch over AppMessage.
- `src/pkjs/lansweeper.js`: read-only API client (`SearchTickets`, `GetTicket`, `GetNotes`)
- `src/pkjs/config.js`: Clay settings page
- `src/pkjs/mock.js`: fake tickets, used only when **Demo mode** is on in settings

No server URL or API key is stored in this repo or in the `.pbw`. Both are entered on the
phone in the app's settings page and kept in the Pebble app's localStorage on the phone.
They are never sent to the watch.

## Build

```sh
pebble build            # -> build/pebble-lansweeper.pbw
```

## Install

1. Build the `.pbw` (see above) or download it from a release. Copy `pebble-lansweeper.pbw` to the phone (AirDrop, email, cloud drive, etc.).
2. Open it with the Pebble app. Android: "Open with -> Pebble". iOS: share sheet -> Pebble.
   Alternatively, with the phone's developer connection on: `pebble install --phone <phone-ip>`.
3. When asked, allow the app's **Internet** permission. The first request to your server may
   also prompt you to allow that domain in the Pebble app.
4. In the Pebble app, open **Lansweeper Tickets -> Settings** and enter:
   - **API URL**: e.g. `https://your-lansweeper-server/api.aspx` (add the port if your
     console uses one, e.g. `https://your-lansweeper-server:82/api.aspx`). The web console address or the
     `.../configuration/Api/HelpdeskApi.aspx` page also work; they are converted to `/api.aspx`.
   - **API key**: from Configuration -> Ticket API in the web console
   - **Your agent ID** (optional): shows tickets assigned to you. If blank, all open tickets are listed.
   - **Also show unassigned open tickets** (default on), **Open state name** (default `Open`)
   - **Demo mode**: shows built-in sample tickets without contacting any server. Useful for
     trying the app before you have an API key, or off the work network.
5. Save. The watch refreshes.

## Use

- List: row 1 is **Refresh** and shows status / last update. Each ticket shows subject, then
  `#ID priority age`, plus `unasg` if it is unassigned. Long-press Select anywhere to refresh.
- Select a ticket: subject, ID/state/priority, requester, agent, age, description (HTML stripped)
  and the 3 most recent notes. Scroll with Up/Down.

## Requirements and caveats

- The **phone** makes the HTTPS calls, so it must reach the Lansweeper server: be on the work
  network or VPN.
- An HTTPS server with a self-signed or internal-CA certificate fails unless the phone trusts that CA.
- The response field names of the Classic API aren't publicly documented. The client accepts
  several likely names. If something shows up blank, compare against the API documentation in
  the web console (Configuration -> Ticket API) and adjust `normTicket` / `normNote` in
  `src/pkjs/lansweeper.js`.

## v1 scope

Read-only: no editing, notes, state changes or ticket creation.
