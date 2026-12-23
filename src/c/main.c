// Lansweeper Tickets — read-only help desk ticket viewer for Pebble Time 2 (emery).
// All network access happens in the phone-side JS (src/pkjs); the watch only
// renders lists/details it receives over AppMessage.
#include <pebble.h>

#define MAX_TICKETS 20
#define DETAIL_MAX 2048
#define LOAD_TIMEOUT_MS 30000

enum { CMD_LIST = 1, CMD_DETAIL = 2 };

typedef struct {
  char id[12];
  char title[64];
  char sub[48];
} Ticket;

static Window *s_list_win, *s_detail_win;
static MenuLayer *s_menu;
static ScrollLayer *s_scroll;
static TextLayer *s_text;

static Ticket s_tickets[MAX_TICKETS];
static int s_count;               // rows received so far
static int s_expected = -1;       // COUNT from phone; -1 = nothing yet
static bool s_demo;
static char s_status[40] = "Connecting...";
static char s_info_title[40], s_info_sub[48];   // empty/error row
static bool s_js_ready;
static AppTimer *s_timeout;

static char s_detail_id[12];
static char s_detail[DETAIL_MAX];

// ---------- helpers ----------

static void set_info(const char *msg) {
  // msg is "Title\nSubtitle" or just "Title"
  const char *nl = strchr(msg, '\n');
  size_t tlen = nl ? (size_t)(nl - msg) : strlen(msg);
  if (tlen >= sizeof(s_info_title)) tlen = sizeof(s_info_title) - 1;
  memcpy(s_info_title, msg, tlen);
  s_info_title[tlen] = '\0';
  strncpy(s_info_sub, nl ? nl + 1 : "", sizeof(s_info_sub) - 1);
  s_info_sub[sizeof(s_info_sub) - 1] = '\0';
}

static void reload_menu(void) {
  if (s_menu) menu_layer_reload_data(s_menu);
}

static bool send_cmd(int cmd, const char *ticket_id) {
  DictionaryIterator *it;
  if (app_message_outbox_begin(&it) != APP_MSG_OK) return false;
  dict_write_int32(it, MESSAGE_KEY_CMD, cmd);
  if (ticket_id) dict_write_cstring(it, MESSAGE_KEY_TICKET_ID, ticket_id);
  return app_message_outbox_send() == APP_MSG_OK;
}

static void timeout_cb(void *data) {
  s_timeout = NULL;
  if (s_expected < 0 || s_count < s_expected) {
    strcpy(s_status, "Timed out");
    if (s_count == 0) set_info("No response\nIs the phone app running?");
    reload_menu();
  }
}

static void request_list(void) {
  if (!connection_service_peek_pebble_app_connection()) {
    strcpy(s_status, "Offline");
    set_info("Phone not connected\nCheck Bluetooth");
    reload_menu();
    return;
  }
  if (!s_js_ready) { reload_menu(); return; }  // will request once JS says READY
  strcpy(s_status, "Loading...");
  if (!send_cmd(CMD_LIST, NULL)) strcpy(s_status, "Busy - try again");
  if (s_timeout) app_timer_cancel(s_timeout);
  s_timeout = app_timer_register(LOAD_TIMEOUT_MS, timeout_cb, NULL);
  reload_menu();
}

static void set_detail_text(const char *text) {
  if (!s_text) return;
  strncpy(s_detail, text, sizeof(s_detail) - 1);
  s_detail[sizeof(s_detail) - 1] = '\0';
  text_layer_set_text(s_text, s_detail);
  GRect b = layer_get_bounds(window_get_root_layer(s_detail_win));
  text_layer_set_size(s_text, GSize(b.size.w - 8, 4000));
  GSize sz = text_layer_get_content_size(s_text);
  sz.h += 12;
  text_layer_set_size(s_text, GSize(b.size.w - 8, sz.h));
  scroll_layer_set_content_size(s_scroll, GSize(b.size.w, sz.h));
  scroll_layer_set_content_offset(s_scroll, GPointZero, false);
}

// ---------- detail window ----------

static void detail_load(Window *w) {
  Layer *root = window_get_root_layer(w);
  GRect b = layer_get_bounds(root);
  s_scroll = scroll_layer_create(b);
  scroll_layer_set_click_config_onto_window(s_scroll, w);
  s_text = text_layer_create(GRect(4, 0, b.size.w - 8, 4000));
  text_layer_set_font(s_text, fonts_get_system_font(FONT_KEY_GOTHIC_18));
  text_layer_set_overflow_mode(s_text, GTextOverflowModeWordWrap);
  scroll_layer_add_child(s_scroll, text_layer_get_layer(s_text));
  layer_add_child(root, scroll_layer_get_layer(s_scroll));

  static char loading[32];
  snprintf(loading, sizeof(loading), "Loading #%s...", s_detail_id);
  set_detail_text(loading);
}

static void detail_unload(Window *w) {
  text_layer_destroy(s_text);
  scroll_layer_destroy(s_scroll);
  s_text = NULL;
  s_scroll = NULL;
  s_detail_id[0] = '\0';  // ignore late replies
}

static void open_detail(int idx) {
  strncpy(s_detail_id, s_tickets[idx].id, sizeof(s_detail_id) - 1);
  s_detail_id[sizeof(s_detail_id) - 1] = '\0';
  window_stack_push(s_detail_win, true);
  if (!send_cmd(CMD_DETAIL, s_detail_id)) set_detail_text("Phone not connected.\n\nPress Back and try again.");
}

// ---------- list (menu) ----------
// Row 0 is always "Refresh" (subtitle = status). Rows 1..n are tickets, or a
// single info row for empty/error states.

static uint16_t menu_rows(MenuLayer *m, uint16_t section, void *ctx) {
  if (s_count > 0) return 1 + s_count;
  return s_info_title[0] ? 2 : 1;
}

static void menu_draw(GContext *g, const Layer *cell, MenuIndex *idx, void *ctx) {
  if (idx->row == 0) {
    menu_cell_basic_draw(g, cell, "Refresh", s_status, NULL);
  } else if (s_count > 0) {
    Ticket *t = &s_tickets[idx->row - 1];
    menu_cell_basic_draw(g, cell, t->title, t->sub, NULL);
  } else {
    menu_cell_basic_draw(g, cell, s_info_title, s_info_sub, NULL);
  }
}

static void menu_select(MenuLayer *m, MenuIndex *idx, void *ctx) {
  if (idx->row == 0) {
    request_list();
  } else if (s_count > 0 && idx->row - 1 < s_count) {
    open_detail(idx->row - 1);
  } else {
    request_list();  // selecting the error/empty row retries
  }
}

static void menu_long_select(MenuLayer *m, MenuIndex *idx, void *ctx) {
  request_list();
}

static void list_load(Window *w) {
  Layer *root = window_get_root_layer(w);
  s_menu = menu_layer_create(layer_get_bounds(root));
  menu_layer_set_callbacks(s_menu, NULL, (MenuLayerCallbacks){
    .get_num_rows = menu_rows,
    .draw_row = menu_draw,
    .select_click = menu_select,
    .select_long_click = menu_long_select,
  });
  menu_layer_set_highlight_colors(s_menu, GColorCobaltBlue, GColorWhite);
  menu_layer_set_click_config_onto_window(s_menu, w);
  layer_add_child(root, menu_layer_get_layer(s_menu));
}

static void list_unload(Window *w) {
  menu_layer_destroy(s_menu);
  s_menu = NULL;
}

// ---------- AppMessage ----------

static void inbox(DictionaryIterator *it, void *ctx) {
  Tuple *t_id = dict_find(it, MESSAGE_KEY_TICKET_ID);
  Tuple *t;

  if (dict_find(it, MESSAGE_KEY_READY)) {
    s_js_ready = true;
    request_list();
    return;
  }

  if ((t = dict_find(it, MESSAGE_KEY_ERROR))) {
    if (t_id) {  // detail request failed
      if (s_detail_id[0] && strcmp(t_id->value->cstring, s_detail_id) == 0) {
        static char buf[96];
        snprintf(buf, sizeof(buf), "%s\n\nPress Back, then try again.", t->value->cstring);
        set_detail_text(buf);
      }
      return;
    }
    if (s_timeout) { app_timer_cancel(s_timeout); s_timeout = NULL; }
    strcpy(s_status, "Error - select to retry");
    set_info(t->value->cstring);
    s_count = 0;
    s_expected = -1;
    reload_menu();
    return;
  }

  if ((t = dict_find(it, MESSAGE_KEY_DETAIL))) {
    if (t_id && s_detail_id[0] && strcmp(t_id->value->cstring, s_detail_id) == 0) {
      set_detail_text(t->value->cstring);
    }
    return;
  }

  if ((t = dict_find(it, MESSAGE_KEY_COUNT))) {
    Tuple *d = dict_find(it, MESSAGE_KEY_DEMO);
    s_demo = d && d->value->int32;
    s_expected = t->value->int32 > MAX_TICKETS ? MAX_TICKETS : t->value->int32;
    s_count = 0;
    s_info_title[0] = '\0';
    if (s_expected == 0) {
      set_info(s_demo ? "No tickets (demo)" : "No open tickets\nNothing assigned or waiting");
    }
  }

  if ((t = dict_find(it, MESSAGE_KEY_INDEX)) && t_id) {
    int i = t->value->int32;
    Tuple *title = dict_find(it, MESSAGE_KEY_TITLE);
    Tuple *sub = dict_find(it, MESSAGE_KEY_SUBTITLE);
    if (i >= 0 && i < MAX_TICKETS && i < s_expected) {
      Ticket *tk = &s_tickets[i];
      strncpy(tk->id, t_id->value->cstring, sizeof(tk->id) - 1);
      tk->id[sizeof(tk->id) - 1] = '\0';
      strncpy(tk->title, title ? title->value->cstring : "", sizeof(tk->title) - 1);
      tk->title[sizeof(tk->title) - 1] = '\0';
      strncpy(tk->sub, sub ? sub->value->cstring : "", sizeof(tk->sub) - 1);
      tk->sub[sizeof(tk->sub) - 1] = '\0';
      if (i + 1 > s_count) s_count = i + 1;
    }
  }

  if (s_expected >= 0) {
    if (s_count >= s_expected) {
      if (s_timeout) { app_timer_cancel(s_timeout); s_timeout = NULL; }
      char hm[8];
      clock_copy_time_string(hm, sizeof(hm));
      snprintf(s_status, sizeof(s_status), "%s%d open, %s", s_demo ? "DEMO " : "", s_expected, hm);
    } else {
      snprintf(s_status, sizeof(s_status), "Loading %d/%d...", s_count, s_expected);
    }
    reload_menu();
  }
}

static void inbox_dropped(AppMessageResult reason, void *ctx) {
  APP_LOG(APP_LOG_LEVEL_WARNING, "inbox dropped: %d", (int)reason);
}

// ---------- app ----------

static void init(void) {
  s_list_win = window_create();
  window_set_window_handlers(s_list_win, (WindowHandlers){ .load = list_load, .unload = list_unload });
  s_detail_win = window_create();
  window_set_window_handlers(s_detail_win, (WindowHandlers){ .load = detail_load, .unload = detail_unload });

  app_message_register_inbox_received(inbox);
  app_message_register_inbox_dropped(inbox_dropped);
  app_message_open(DETAIL_MAX + 128, 128);

  window_stack_push(s_list_win, true);
  if (!connection_service_peek_pebble_app_connection()) request_list();  // shows "Phone not connected"
}

static void deinit(void) {
  window_destroy(s_detail_win);
  window_destroy(s_list_win);
}

int main(void) {
  init();
  app_event_loop();
  deinit();
}
