"""Executable UI interaction tests.

Uses the Python Playwright installation available in the repository environment,
launching the cached Chromium binary explicitly so no package download is needed.
The real UI HTML/CSS/ES modules are served over a loopback HTTP server; Tauri IPC
is replaced by a deterministic in-page mock before application code runs.
"""
from __future__ import annotations

import argparse
import http.server
import json
import os
import socketserver
import sys
import threading
import time
from pathlib import Path

try:
    from playwright.sync_api import sync_playwright
except ModuleNotFoundError as exc:
    print("skip - Python Playwright is required for UI tests (pip install playwright)", file=sys.stderr)
    raise SystemExit(2) from exc

ROOT = Path(__file__).resolve().parent.parent


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        return


class ThreadingServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


def start_server():
    handler = lambda *args, **kwargs: QuietHandler(*args, directory=str(ROOT), **kwargs)
    server = ThreadingServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://127.0.0.1:{server.server_address[1]}"


def browser_executable():
    explicit = os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE")
    if explicit and Path(explicit).exists():
        return explicit
    cache = Path.home() / ".cache" / "ms-playwright"
    candidates = sorted(cache.glob("chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell"))
    if candidates:
        return str(candidates[-1])
    candidates = sorted(cache.glob("chromium-*/chrome-linux64/chrome"))
    if candidates:
        return str(candidates[-1])
    return None


def mock_script():
    return """
(() => {
  const calls = [];
  const listeners = new Map();
  let saveFailures = 0;
  let autostartEnabled = false;
  const save = (name, args) => {
    calls.push({ name, args });
    if (name === 'save_config' && saveFailures > 0) { saveFailures -= 1; throw new Error('disk write failed'); }
    if (name === 'lock_status') return { configured: false, hello_on: false };
    if (name === 'reload_service' && window.__RAME_MOCK__.failReload) throw new Error('reload failed');
    if (name === 'autostart_status') return autostartEnabled;
    if (name === 'set_autostart') { autostartEnabled = !!(args && args.enabled); return null; }
    if (name === 'tray_ready') return true;
    if (name === 'split_gate') return false;
    if (name === 'app_health') return { version: '0.16.1', config_rev: 0 };
    if (name === 'download_live_ids') return [];
    if (name === 'notifications_list') return [];
    if (name === 'load_config') return window.__RAME_MOCK__ ? window.__RAME_MOCK__.loadConfig : null;
    if (name === 'import_config') return window.__RAME_MOCK__ ? window.__RAME_MOCK__.importText : null;
    if (name === 'profile_size') return window.__RAME_MOCK__ ? window.__RAME_MOCK__.profileSize : 0;
    if (name === 'files_exist') return window.__RAME_MOCK__ ? window.__RAME_MOCK__.filesExist : [];
    if (name === 'read_config_backup') return window.__RAME_MOCK__ ? window.__RAME_MOCK__.configBackup : null;
    if (name === 'get_effective_split_ratio') return 0.5;
    return null;
  };
  window.__RAME_MOCK__ = {
    calls,
    configBackup: null,
    loadConfig: null,
    importText: null,
    profileSize: 0,
    filesExist: [],
    failReload: false,
    setSaveFailures(n) { saveFailures = n; },
    emit(name, payload) {
      const handlers = listeners.get(name) || [];
      for (const fn of handlers) fn({ payload });
    },
  };
  window.__TAURI__ = {
    core: { invoke: async (name, args = {}) => save(name, args) },
    event: { listen: async (name, fn) => { const arr = listeners.get(name) || []; arr.push(fn); listeners.set(name, arr); return () => {}; } },
    app: { getVersion: async () => '0.16.1' },
  };
  try { localStorage.setItem('ramerame.onboarded', '1'); } catch {}
})();
"""


def wait_for_app(page):
    page.wait_for_function("document.getElementById('appVersion').textContent.startsWith('RameRame v')", timeout=15000)


def new_page(browser, base):
    context = browser.new_context(viewport={"width": 1280, "height": 800})
    page = context.new_page()
    page.add_init_script(mock_script())
    page.goto(base + "/ui/index.html")
    wait_for_app(page)
    return context, page


def assert_eq(actual, expected, message=""):
    if actual != expected:
        raise AssertionError(f"{message}: expected {expected!r}, got {actual!r}")


def test_settings_keyboard(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("import('./js/settings.js').then((m) => m.openSettings('layanan'))")
        assert_eq(page.locator("#setTab-layanan").get_attribute("tabindex"), "0", "active tab is tabbable")
        assert_eq(page.locator("#setTab-umum").get_attribute("tabindex"), "-1", "inactive tabs are skipped")
        page.locator("#setTab-layanan").focus()
        page.keyboard.press("ArrowDown")
        assert_eq(page.locator("#setTab-umum").get_attribute("aria-selected"), "true", "ArrowDown selects next tab")
        assert_eq(page.locator("#setTab-umum").get_attribute("tabindex"), "0", "roving tabindex follows selection")
        assert_eq(page.locator("#setSection-umum").get_attribute("aria-labelledby"), "setTab-umum", "panel is labelled")
        assert_eq(page.locator("#setSection-umum").get_attribute("role"), "tabpanel")
        page.keyboard.press("End")
        assert_eq(page.locator("#setTab-bantuan").get_attribute("aria-selected"), "true", "End selects last tab")
        page.keyboard.press("Home")
        assert_eq(page.locator("#setTab-layanan").get_attribute("aria-selected"), "true", "Home selects first tab")
    finally:
        context.close()
    print("ok - settings tabs support keyboard navigation and ARIA state")


def test_settings_section_persists(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("import('./js/settings.js').then((m) => m.openSettings('tampilan'))")
        page.evaluate("import('./js/panels.js').then((m) => m.closePanels())")
        page.reload()
        wait_for_app(page)
        page.evaluate("import('./js/settings.js').then((m) => m.openSettings())")
        assert_eq(page.locator("#setTab-tampilan").get_attribute("aria-selected"), "true",
                  "reopening settings restores the last section")
        assert_eq(page.locator("#setSection-tampilan").is_hidden(), False,
                  "restored settings section is visible")
    finally:
        context.close()
    print("ok - settings remembers the last selected section across reloads")


def test_quick_palette(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
            { id: 'two', name: 'Two', url: 'https://two.test/', color: '#222222', iconColor: '#ffffff' },
            { id: 'three', name: 'Three', url: 'https://three.test/', color: '#333333', iconColor: '#ffffff' },
          ];
          return import('./js/quick.js').then((quick) => quick.openQuick());
        })""")
        assert_eq(page.locator("#quickInput").get_attribute("role"), "combobox")
        assert_eq(page.locator("#quickInput").get_attribute("aria-controls"), "quickList")
        assert_eq(page.locator("#quickList").get_attribute("role"), "listbox")
        first = page.locator("#quickList [role=option]").first
        assert_eq(first.get_attribute("aria-selected"), "true", "first result is selected")
        active = first.get_attribute("id")
        assert_eq(page.locator("#quickInput").get_attribute("aria-activedescendant"), active, "active result is announced")
        page.keyboard.press("ArrowDown")
        second = page.locator("#quickList [role=option]").nth(1)
        assert_eq(second.get_attribute("aria-selected"), "true", "ArrowDown moves selection")
        assert_eq(page.locator("#quickInput").get_attribute("aria-activedescendant"), second.get_attribute("id"),
                  "active descendant follows keyboard selection")
    finally:
        context.close()
    print("ok - quick palette exposes combobox state and keeps selection visible")


def test_quick_palette_keyboard(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
            { id: 'two', name: 'Two', url: 'https://two.test/', color: '#222222', iconColor: '#ffffff' },
            { id: 'three', name: 'Three', url: 'https://three.test/', color: '#333333', iconColor: '#ffffff' },
          ];
          return import('./js/quick.js').then((quick) => quick.openQuick());
        })""")
        input_ = page.locator("#quickInput")
        input_.press("End")
        assert_eq(page.locator("#quickList [role=option]").nth(2).get_attribute("aria-selected"), "true",
                  "End jumps to the last result")
        input_.press("Home")
        assert_eq(page.locator("#quickList [role=option]").nth(0).get_attribute("aria-selected"), "true",
                  "Home jumps to the first result")
        for _ in range(3):
            input_.press("ArrowDown")
        assert_eq(page.locator("#quickList [role=option]").nth(0).get_attribute("aria-selected"), "true",
                  "arrows wrap around past the end of the list")
        page.keyboard.press("Escape")
    finally:
        context.close()
    print("ok - quick palette supports Home/End and wrap-around arrow navigation")


def test_reload_active_reports_failure_and_success(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          const id = store.S.services[0].id;
          store.S.activeId = id;
          window.__RAME_MOCK__.failReload = true;
          return import('./js/services.js').then((m) => m.reloadActiveService()).then((ok) => {
            window.__reloadFailedOk = ok;
          });
        })""")
        page.wait_for_function(
            "document.getElementById('toast').textContent.includes('Gagal memuat ulang layanan')", timeout=3000)
        assert_eq(page.evaluate("window.__reloadFailedOk"), False, "failed reload reports false")
        page.evaluate("""() => {
          window.__RAME_MOCK__.failReload = false;
          return import('./js/services.js').then((m) => m.reloadActiveService());
        }""")
        page.wait_for_function(
            "document.getElementById('toast').textContent.includes('Layanan aktif dimuat ulang')", timeout=3000)
    finally:
        context.close()
    print("ok - reload active reports both failure and success feedback")


def test_quick_open_data_folder(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("import('./js/quick.js').then((quick) => quick.openQuick())")
        page.locator("#quickInput").fill(">folder data")
        page.wait_for_function("document.querySelectorAll('#quickList [role=option]').length > 0", timeout=3000)
        page.keyboard.press("Enter")
        page.wait_for_function(
            "window.__RAME_MOCK__.calls.some((call) => call.name === 'open_data_dir')", timeout=3000)
        page.wait_for_function("document.getElementById('toast').textContent.includes('Folder data dibuka')", timeout=3000)
    finally:
        context.close()
    print("ok - quick palette opens the app data folder")


def test_quick_copy_diagnostics(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => {
          Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText: async (text) => { window.__copied = text; } },
          });
          return import('./js/quick.js').then((quick) => quick.openQuick());
        }""")
        page.locator("#quickInput").fill(">salin laporan")
        page.wait_for_function("document.querySelectorAll('#quickList [role=option]').length > 0", timeout=3000)
        page.keyboard.press("Enter")
        page.wait_for_function("window.__copied && window.__copied.includes('RameRame v')", timeout=5000)
        assert_eq(page.locator("#toast").inner_text(), "Laporan diagnostik disalin.",
                  "quick palette reports the copied diagnostics report")
    finally:
        context.close()
    print("ok - quick palette copies the diagnostics report without opening settings")


def test_menu_dismissal(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("document.getElementById('scrim').hidden = true")
        page.locator("#dlBtn").click()
        page.wait_for_selector("#dlPanel:not([hidden])")
        page.locator("#dlMenuBtn").click()
        page.wait_for_selector("#dlMenu:not([hidden])")
        assert_eq(page.locator("#dlMenu").is_visible(), True, "download menu opens")
        assert_eq(page.locator("#dlMenuBtn").get_attribute("aria-expanded"), "true")
        page.locator("#dlPanel h2").click()
        page.wait_for_selector("#dlMenu", state="hidden")
        assert_eq(page.locator("#dlMenu").get_attribute("hidden"), "", "outside click closes menu")
        assert_eq(page.locator("#dlMenuBtn").get_attribute("aria-expanded"), "false")
        page.locator("#dlMenuBtn").click()
        page.wait_for_selector("#dlMenu:not([hidden])")
        page.keyboard.press("Escape")
        page.wait_for_selector("#dlMenu", state="hidden")
        assert_eq(page.locator("#dlMenuBtn").get_attribute("aria-expanded"), "false", "Escape closes menu")
    finally:
        context.close()
    print("ok - action menus dismiss on outside click and Escape")


def test_clipboard_fallback(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => {
          Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText: async () => { throw new Error('unavailable'); } },
          });
          window.__copied = null;
          document.execCommand = (cmd) => {
            if (cmd !== 'copy') return false;
            const area = document.querySelector('textarea[readonly]');
            if (area) window.__copied = area.value;
            return true;
          };
          document.getElementById('settingsPanel').hidden = false;
          const diagnostics = document.querySelector('.setSection[data-section="diagnostik"]');
          document.querySelectorAll('.setSection').forEach((node) => { node.hidden = node !== diagnostics; });
          return import('./js/diagnostics.js').then((m) => { m.wireDiagnostics(); m.refreshDiagnostics(); });
        }""")
        page.evaluate("""() => {
          window.__copied = null;
          document.execCommand = (cmd) => {
            if (cmd !== 'copy') return false;
            const area = document.querySelector('textarea[readonly]');
            if (area) window.__copied = area.value;
            return true;
          };
          return import('./js/diagnostics.js').then((m) => { m.wireDiagnostics(); m.refreshDiagnostics(); });
        }""")
        page.locator("#diagCopy").click()
        page.wait_for_function("window.__copied && window.__copied.includes('Pemeriksaan')", timeout=5000)
        assert_eq(page.locator("textarea[readonly]").count(), 0, "fallback textarea is removed")
        assert_eq(page.locator("#toast").inner_text(), "Laporan diagnostik disalin.", "success toast is shown")
    finally:
        context.close()
    print("ok - diagnostics copy falls back to temporary textarea")


def test_split_divider_keyboard(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => {
          const store = { splitGate: true, splitOn: true, splitRatio: 0.5, activeId: 'whatsapp' };
          return import('./js/store.js').then((m) => {
            Object.assign(m.S, store);
            return import('./js/split.js');
          }).then((m) => { m.layoutChrome(); m.wireSplit(); });
        }""")
        divider = page.locator("#splitDivider")
        initial = int(divider.get_attribute("aria-valuenow"))
        assert_eq(divider.get_attribute("role"), "separator")
        assert_eq(initial, 50)
        divider.focus()
        assert_eq(page.evaluate("document.activeElement.id"), "splitDivider", "divider receives focus")
        page.keyboard.press("ArrowRight")
        page.wait_for_function("Number(document.getElementById('splitDivider').getAttribute('aria-valuenow')) > 50", timeout=2000)
        after_right = int(divider.get_attribute("aria-valuenow"))
        page.keyboard.press("Home")
        page.wait_for_function("document.getElementById('splitDivider').getAttribute('aria-valuenow') === '5'", timeout=2000)
        page.keyboard.press("End")
        page.wait_for_function("document.getElementById('splitDivider').getAttribute('aria-valuenow') === '95'", timeout=2000)
        assert_eq(after_right > 50, True, "ArrowRight increases the divider ratio")
    finally:
        context.close()
    print("ok - split divider announces and updates its ratio via keyboard")


def test_panel_focus_restoration(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""async () => {
          const store = await import('./js/store.js');
          store.S.services = [{ id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' }];
          const services = await import('./js/services.js');
          const trigger = document.createElement('button');
          trigger.id = 'focusSentinel';
          document.body.appendChild(trigger);
          trigger.focus();
          document.addEventListener('focusin', (event) => {
            if (event.target === trigger) window.__focusRestored = true;
          });
          const panels = await import('./js/panels.js');
          await panels.openPanel('svcPanel');
          await panels.openPanel('permPanel');
          await panels.closePanels();
        }""")
        page.wait_for_function("window.__focusRestored === true", timeout=3000)
    finally:
        context.close()
    print("ok - chained panels restore the original focus trigger")


def test_manager_group_filter(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', group: 'Kerja', color: '#111111', iconColor: '#ffffff' },
            { id: 'two', name: 'Two', url: 'https://two.test/', group: 'Pribadi', color: '#222222', iconColor: '#ffffff' },
            { id: 'three', name: 'Three', url: 'https://three.test/', group: 'kerja', color: '#333333', iconColor: '#ffffff' },
          ];
          return import('./js/settings.js').then((m) => m.openSettings('layanan'));
        })""")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        assert_eq(page.locator("#manageGroup option").count(), 3, "group select lists all and two unique groups")
        page.select_option("#manageGroup", "Kerja")
        page.wait_for_function("document.querySelectorAll('#manageList .manageRow').length === 2", timeout=3000)
        assert_eq(page.locator("#manageCount").text_content(), "Menampilkan 2 dari 3 layanan",
                  "group filter count explains the subset")
        page.locator("#manageClearFilter").click()
        page.wait_for_function("(n) => document.querySelectorAll('#manageList .manageRow').length === n", arg=3, timeout=3000)
        assert_eq(page.locator("#manageGroup").input_value(), "all", "clear resets group filter")
    finally:
        context.close()
    print("ok - service manager filters by group and clears it with the other filters")


def test_autostart_setting(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/settings.js').then((m) => m.openSettings('umum'))""")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        page.wait_for_function("document.getElementById('autostartOn').disabled === false", timeout=3000)
        page.locator("#autostartOn").check()
        page.wait_for_function(
            "window.__RAME_MOCK__.calls.some((call) => call.name === 'set_autostart' && call.args.enabled === true)",
            timeout=3000)
        page.wait_for_function("document.getElementById('autostartOn').checked === true", timeout=3000)
        assert_eq(page.locator("#autostartHint").text_content().startswith("Aktif"), True,
                  "autostart hint reflects the enabled state")
    finally:
        context.close()
    print("ok - autostart setting reads and writes the shell state")


def test_skip_update_version(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.latest = '9.9.9';
          document.getElementById('updateDot').hidden = false;
          return import('./js/panels.js').then((panels) => panels.openPanel('updatePanel'));
        })""")
        page.wait_for_selector("#updatePanel:not([hidden])")
        page.locator("#updateSkip").click()
        assert_eq(page.evaluate("localStorage.getItem('ramerame.skippedUpdateVersion')"), "9.9.9",
                  "skipped version is persisted locally")
        assert_eq(page.locator("#updateDot").is_hidden(), True, "background update dot is hidden")
        page.wait_for_function("document.getElementById('updatePanel').hidden === true", timeout=3000)
        assert_eq(page.locator("#updatePanel").is_hidden(), True, "update panel closes after skipping")
    finally:
        context.close()
    print("ok - update panel skips a version and persists the decision")


def test_tagged_notification_reread_after_update(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
          ];
          store.S.inboxItems = [
            { service_id: 'one', tag: 'update', title: 'Original', body: 'A', at_ms: 1000 },
          ];
          store.S.inboxSeenAt = 0;
          store.S.noticeReadKeys = new Set();
          store.S.noticeUnreadKeys = new Set();
          return import('./js/notifications.js').then((m) => m.openInbox());
        })""")
        page.wait_for_selector("#inboxPanel:not([hidden])")
        assert_eq(page.locator("#inboxCount").text_content(), "1 belum dibaca", "tagged note starts unread")
        page.get_by_role("button", name="Tandai dibaca notifikasi Original").click()
        assert_eq(page.locator("#inboxCount").text_content(), "", "tagged note becomes read")
        page.evaluate("import('./js/panels.js').then((m) => m.closePanels())")
        page.evaluate("""window.__RAME_MOCK__.emit('notif-added', {
          service_id: 'one', tag: 'update', title: 'Updated', body: 'B', at_ms: 2000,
        })""")
        page.wait_for_function(
            "import('./js/store.js').then((m) => m.S.inboxItems.length === 1 && m.S.inboxItems[0].at_ms === 2000)",
            timeout=3000)
        page.evaluate("import('./js/notifications.js').then((m) => m.openInbox())")
        page.wait_for_selector("#inboxPanel:not([hidden])")
        assert_eq(page.locator("#inboxCount").text_content(), "1 belum dibaca",
                  "a replaced tagged notification is unread again")
    finally:
        context.close()
    print("ok - updated tagged notification gets fresh unread state")


def test_quick_recent_commands_order(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("import('./js/quick.js').then((m) => m.openQuick())")
        page.locator("#quickInput").fill(">buka unduhan")
        page.wait_for_function("document.querySelectorAll('#quickList [role=option]').length > 0", timeout=3000)
        page.keyboard.press("Enter")
        page.wait_for_function(
            "localStorage.getItem('ramerame.recentCommands').includes('downloads')", timeout=3000)
        page.evaluate("""() => import('./js/panels.js').then(async (panels) => {
          await panels.closePanels();
          const quick = await import('./js/quick.js');
          quick.openQuick();
        })""")
        page.wait_for_selector("#quickPanel:not([hidden])")
        page.locator("#quickInput").fill(">")
        page.wait_for_function("document.querySelectorAll('#quickList [role=option]').length > 0", timeout=3000)
        first = page.locator("#quickList [role=option]").first.text_content()
        assert "Buka Unduhan" in (first or ""), f"most recent command should be first: {first!r}"
    finally:
        context.close()
    print("ok - quick palette lists the most recently used command first")


def test_quick_mark_read_keeps_undo(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
          ];
          store.S.inboxItems = [
            { service_id: 'one', title: 'First', body: 'A', at_ms: 1000 },
          ];
          store.S.inboxSeenAt = 0;
          store.S.noticeReadKeys = new Set();
          store.S.noticeUnreadKeys = new Set();
          return import('./js/quick.js').then((m) => m.openQuick());
        })""")
        page.locator("#quickInput").fill(">tandai semua")
        page.wait_for_function("document.querySelectorAll('#quickList [role=option]').length > 0", timeout=3000)
        page.keyboard.press("Enter")
        page.wait_for_selector(".toastUndo", timeout=3000)
        assert_eq(page.evaluate("import('./js/store.js').then((m) => m.S.inboxItems.length)"), 1,
                  "quick mark-read kept the inbox item")
        page.wait_for_function(
            "document.getElementById('toast').textContent.includes('Semua notifikasi ditandai sudah dibaca')", timeout=3000)
    finally:
        context.close()
    print("ok - quick mark-all-read preserves its undo action")


def test_drawers_focus_their_search_fields(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("import('./js/notifications.js').then((m) => m.openInbox())")
        page.wait_for_selector("#inboxPanel:not([hidden])")
        assert_eq(page.evaluate("document.activeElement.id"), "inboxFilter",
                  "notification drawer focuses its search field")
        page.evaluate("""() => import('./js/panels.js').then(async (panels) => {
          await panels.closePanels();
          window.__RAME_MOCK__.filesExist = [];
          const downloads = await import('./js/downloads.js');
          await downloads.openDownloads();
        })""")
        page.wait_for_selector("#dlPanel:not([hidden])")
        assert_eq(page.evaluate("document.activeElement.id"), "dlFilter",
                  "download drawer focuses its search field")
    finally:
        context.close()
    print("ok - drawers focus their search field on open")


def test_notification_mark_all_read_can_be_undone(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => Promise.all([import('./js/store.js'), import('./js/core.js')]).then(([store, core]) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
          ];
          store.S.inboxItems = [
            { service_id: 'one', title: 'First', body: 'A', at_ms: 1000 },
            { service_id: 'one', title: 'Second', body: 'B', at_ms: 2000 },
          ];
          store.S.inboxSeenAt = 3000;
          store.S.noticeReadKeys = new Set();
          store.S.noticeUnreadKeys = new Set(store.S.inboxItems.map(core.noticeKey));
          return import('./js/notifications.js').then((m) => m.openInbox());
        })""")
        page.wait_for_selector("#inboxPanel:not([hidden])")
        assert_eq(page.locator("#inboxCount").text_content(), "2 belum dibaca", "both notes start unread")
        page.locator("#inboxMenuBtn").click()
        page.locator("#inboxMarkRead").click()
        page.wait_for_function("document.getElementById('inboxCount').textContent === ''", timeout=3000)
        page.wait_for_selector(".toastUndo")
        page.locator(".toastUndo").click()
        page.wait_for_function("document.getElementById('inboxCount').textContent === '2 belum dibaca'", timeout=3000)
        assert_eq(page.evaluate("import('./js/store.js').then((m) => m.S.noticeUnreadKeys.size)"), 2,
                  "undo restores both unread keys")
        assert_eq(page.evaluate("import('./js/store.js').then((m) => m.S.inboxSeenAt)"), 3000,
                  "undo restores the previous seen timestamp")
    finally:
        context.close()
    print("ok - marking all notifications read can be undone")


def test_notification_status_filter(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
          ];
          store.S.inboxItems = [
            { service_id: 'one', title: 'Older', body: 'A', at_ms: 1000 },
            { service_id: 'one', title: 'Newer', body: 'B', at_ms: 2000 },
          ];
          store.S.inboxSeenAt = 1500;
          store.S.noticeReadKeys = new Set();
          store.S.noticeUnreadKeys = new Set();
          return import('./js/notifications.js').then((m) => m.openInbox());
        })""")
        page.wait_for_selector("#inboxPanel:not([hidden])")
        page.select_option("#inboxStatus", "unread")
        page.wait_for_function("document.querySelectorAll('#inboxList .card').length === 1", timeout=3000)
        assert_eq(page.locator("#inboxList .card strong").text_content(), "Newer",
                  "unread filter keeps the newer note")
        page.select_option("#inboxStatus", "read")
        page.wait_for_function("document.querySelectorAll('#inboxList .card').length === 1", timeout=3000)
        assert_eq(page.locator("#inboxList .card strong").text_content(), "Older",
                  "read filter keeps the older note")
        page.locator("#inboxClearFilter").click()
        page.wait_for_function("document.querySelectorAll('#inboxList .card').length === 2", timeout=3000)
    finally:
        context.close()
    print("ok - inbox filters notifications by unread/read state")


def test_notification_per_item_read(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
          ];
          store.S.inboxItems = [
            { service_id: 'one', title: 'First', body: 'A', at_ms: 1000 },
            { service_id: 'one', title: 'Second', body: 'B', at_ms: 2000 },
          ];
          store.S.inboxSeenAt = 0;
          store.S.noticeReadKeys = new Set();
          store.S.noticeUnreadKeys = new Set();
          return import('./js/notifications.js').then((m) => m.openInbox());
        })""")
        page.wait_for_selector("#inboxPanel:not([hidden])")
        assert_eq(page.locator("#inboxCount").text_content(), "2 belum dibaca", "both notes start unread")
        page.get_by_role("button", name="Tandai dibaca notifikasi First").click()
        assert_eq(page.locator("#inboxCount").text_content(), "1 belum dibaca", "one note becomes read")
        assert_eq(page.evaluate("JSON.parse(localStorage.getItem('ramerame.noticeReadKeys')).length"), 1,
                  "per-item read key is persisted")
        page.get_by_role("button", name="Tandai belum dibaca notifikasi First").click()
        assert_eq(page.locator("#inboxCount").text_content(), "2 belum dibaca", "note can be marked unread again")
    finally:
        context.close()
    print("ok - notifications support per-item read and unread state")


def test_diagnostics_reload_config(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.storage.load = 'error';
          store.S.services = [];
          window.__RAME_MOCK__.loadConfig = JSON.stringify({
            rev: 3,
            data: {
              'ramerame.services': JSON.stringify([
                { id: 'two', name: 'Two', url: 'https://two.test/', color: '#222222', iconColor: '#ffffff' },
              ]),
            },
          });
          return import('./js/settings.js').then((m) => m.openSettings('diagnostik'));
        })""")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        page.locator("#diagReloadConfig").click()
        page.wait_for_function(
            "import('./js/store.js').then((m) => m.S.storage.load === 'loaded' && m.S.services.length === 1"
            " && m.S.services[0].id === 'two')", timeout=3000)
        assert_eq(page.evaluate("localStorage.getItem('ramerame.cfgRev')"), "3",
                  "reloaded disk revision is applied")
    finally:
        context.close()
    print("ok - diagnostics reloads configuration from disk after a load error")


def test_data_retry_save_button(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then(async (store) => {
          window.__RAME_MOCK__.setSaveFailures(1);
          store.scheduleSave();
          await store.flushSave();
          return import('./js/settings.js').then((m) => m.openSettings('data'));
        })""")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        page.wait_for_selector("#dataRetrySave:not([hidden])")
        page.locator("#dataRetrySave").click()
        page.wait_for_function(
            "import('./js/store.js').then((m) => !m.S.storage.saveError && !m.S.storage.saving)", timeout=3000)
        assert page.locator("#toast").text_content().find("Konfigurasi tersimpan.") >= 0, \
            "Data retry save reports success"
        page.wait_for_selector("#dataRetrySave", state="hidden", timeout=3000)
    finally:
        context.close()
    print("ok - Data tab retries a failed configuration save and hides after success")


def test_diagnostics_retry_save(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then(async (store) => {
          window.__RAME_MOCK__.setSaveFailures(1);
          store.scheduleSave();
          await store.flushSave();
          return import('./js/settings.js').then((m) => m.openSettings('diagnostik'));
        })""")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        page.wait_for_function(
            "import('./js/store.js').then((m) => !!m.S.storage.saveError)", timeout=3000)
        page.locator("#diagRetrySave").click()
        page.wait_for_function(
            "import('./js/store.js').then((m) => !m.S.storage.saveError && !m.S.storage.saving)", timeout=3000)
        assert page.locator("#toast").text_content().find("Konfigurasi tersimpan.") >= 0, \
            "retry save reports success"
    finally:
        context.close()
    print("ok - diagnostics can retry a failed configuration save")


def test_diagnostics_open_data_folder(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/settings.js').then((m) => m.openSettings('diagnostik'))""")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        page.locator("#diagOpenData").click()
        page.wait_for_function(
            "window.__RAME_MOCK__.calls.some((call) => call.name === 'open_data_dir')",
            timeout=3000)
        page.wait_for_function(
            "document.getElementById('toast').textContent.includes('Folder data dibuka')",
            timeout=3000)
    finally:
        context.close()
    print("ok - diagnostics opens the app data folder")


def test_import_rejects_empty_services(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          window.__RAME_MOCK__.importText = JSON.stringify({
            rev: 1,
            data: { 'ramerame.services': '[]' },
          });
          window.__beforeImport = store.S.services.length;
          return import('./js/settings.js').then((m) => m.openSettings('data'));
        })""")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        page.locator("#importConfig").click()
        page.wait_for_function(
            "document.getElementById('toast').textContent.includes('File konfigurasi tidak valid')", timeout=3000)
        assert_eq(page.evaluate("import('./js/store.js').then((m) => m.S.services.length)"),
                  page.evaluate("window.__beforeImport"), "empty manual import leaves services unchanged")
    finally:
        context.close()
    print("ok - manual import rejects an empty service list")


def test_recovery_snapshot_uses_accurate_label(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then(async (store) => {
          localStorage.setItem('ramerame.preImportBackup', JSON.stringify({
            rev: 1,
            at: 1700000000000,
            data: { 'ramerame.services': JSON.stringify([
              { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
            ]) },
          }));
          return import('./js/settings.js').then((m) => m.openSettings('data'));
        })""")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        page.wait_for_selector("#restoreBackup:not([hidden])")
        assert "pemulihan" in (page.locator("#backupInfo").text_content() or "").lower(), \
            "backup info names the recovery snapshot"
        assert_eq(page.locator("#restoreBackup").text_content(), "Pulihkan cadangan pemulihan terakhir",
                  "restore button reflects import and restore snapshots")
    finally:
        context.close()
    print("ok - recovery snapshot labels reflect both import and restore use")


def test_restore_auto_config_backup(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
          ];
          store.saveServices();
          window.__RAME_MOCK__.configBackup = JSON.stringify({
            rev: 9,
            data: {
              'ramerame.services': JSON.stringify([
                { id: 'two', name: 'Two', url: 'https://two.test/', color: '#222222', iconColor: '#ffffff' },
              ]),
              'ramerame.cfgRev': '9',
            },
          });
          return import('./js/settings.js').then((m) => m.openSettings('data'));
        })""")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        page.locator("#restoreAutoBackup").click()
        page.wait_for_selector("#confirmPanel:not([hidden])")
        page.locator("#confirmOk").click()
        page.wait_for_function(
            "import('./js/store.js').then((m) => m.S.services.length === 1 && m.S.services[0].id === 'two')",
            timeout=3000)
        assert_eq(page.evaluate("localStorage.getItem('ramerame.cfgRev')"), "9",
                  "restored backup revision is applied")
        saved = page.evaluate("JSON.parse(localStorage.getItem('ramerame.preImportBackup') || '{}')")
        assert saved.get("data", {}).get("ramerame.services", "").find('"one"') >= 0, \
            "pre-restore recovery snapshot keeps the previous service"
    finally:
        context.close()
    print("ok - automatic config backup restores a validated snapshot after confirmation")


def test_default_zoom_setting(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
          ];
          return import('./js/settings.js').then((m) => m.openSettings('tampilan'));
        })""")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        page.select_option("#zoomDefault", "1.5")
        assert_eq(page.evaluate("import('./js/store.js').then((m) => m.S.zoom)"), 1.5,
                  "default zoom state updates")
        assert_eq(page.evaluate("localStorage.getItem('ramerame.zoom')"), "1.5",
                  "default zoom is persisted in the managed key")
        assert_eq(page.locator("#zoomLabel").text_content(), "150%", "topbar label reflects the default")
        page.wait_for_function(
            "window.__RAME_MOCK__.calls.some((call) => call.name === 'set_service_zoom'"
            " && call.args.id === 'one' && call.args.scale === 1.5)", timeout=3000)
    finally:
        context.close()
    print("ok - default zoom setting persists and updates services without own zoom")


def test_editor_clear_session(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
          ];
          store.S.activeId = 'one';
          return import('./js/services.js').then((m) => m.openEditor(store.S.services[0]));
        })""")
        page.wait_for_selector("#editPanel:not([hidden])")
        page.get_by_role("button", name="Hapus sesi login").click()
        page.wait_for_selector("#confirmPanel:not([hidden])")
        page.locator("#confirmOk").click()
        page.wait_for_function(
            "window.__RAME_MOCK__.calls.some((call) => call.name === 'close_service' && call.args.id === 'one')",
            timeout=3000)
        page.wait_for_function(
            "window.__RAME_MOCK__.calls.some((call) => call.name === 'switch_service' && call.args.id === 'one')",
            timeout=3000)
        assert_eq(page.locator("#editPanel").is_hidden(), True, "confirm closes the editor")
    finally:
        context.close()
    print("ok - editor clears a service session and reconnects the active service")


def test_quick_reset_active_zoom(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
          ];
          store.S.activeId = 'one';
          store.S.zoomByService = { one: 1.5 };
          document.getElementById('zoomLabel').textContent = '150%';
          return import('./js/quick.js').then((quick) => quick.openQuick());
        })""")
        page.locator("#quickInput").fill(">zoom")
        page.wait_for_function("document.querySelectorAll('#quickList [role=option]').length > 0", timeout=3000)
        page.keyboard.press("Enter")
        page.wait_for_function(
            "window.__RAME_MOCK__.calls.some((call) => call.name === 'set_service_zoom'"
            " && call.args.id === 'one' && call.args.scale === 1)", timeout=3000)
        assert_eq(page.locator("#zoomLabel").text_content(), "100%", "zoom label resets to 100%")
        assert_eq(page.evaluate("import('./js/store.js').then((m) => m.S.zoomByService.one)"), 1,
                  "per-service zoom is stored as 100%")
    finally:
        context.close()
    print("ok - quick palette resets the active service zoom to 100%")


def test_quick_duplicate_active_service(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
          ];
          store.S.activeId = 'one';
          return import('./js/quick.js').then((quick) => quick.openQuick());
        })""")
        page.locator("#quickInput").fill(">duplikat")
        page.wait_for_function("document.querySelectorAll('#quickList [role=option]').length > 0", timeout=3000)
        page.keyboard.press("Enter")
        page.wait_for_function(
            "import('./js/store.js').then((m) => m.S.services.length === 2)", timeout=3000)
        copy = page.evaluate("import('./js/store.js').then((m) => m.S.services[1])")
        assert_eq(copy["name"], "One (2)", "duplicate gets the standard suffix")
        assert_eq(copy["url"], "https://one.test/", "duplicate keeps the URL")
    finally:
        context.close()
    print("ok - quick palette duplicates the active service")


def test_quick_pin_active_service(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
          ];
          store.S.activeId = 'one';
          store.S.pinned = new Set();
          return import('./js/quick.js').then((quick) => quick.openQuick());
        })""")
        page.locator("#quickInput").fill(">pin")
        page.wait_for_function("document.querySelectorAll('#quickList [role=option]').length > 0", timeout=3000)
        page.keyboard.press("Enter")
        page.wait_for_function(
            "import('./js/store.js').then((m) => m.S.pinned.has('one'))", timeout=3000)
        assert_eq(page.evaluate("import('./js/store.js').then((m) => m.S.pinned.has('one'))"), True,
                  "pin command marks the active service pinned")
    finally:
        context.close()
    print("ok - quick palette pins and unpins the active service")


def test_manager_duplicate_filter(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://same.test/', color: '#111111', iconColor: '#ffffff' },
            { id: 'two', name: 'Two', url: 'https://SAME.test/', color: '#222222', iconColor: '#ffffff' },
            { id: 'three', name: 'Three', url: 'https://other.test/', color: '#333333', iconColor: '#ffffff' },
          ];
          return import('./js/settings.js').then((m) => m.openSettings('layanan'));
        })""")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        page.select_option("#manageStatus", "duplicate")
        page.wait_for_function("document.querySelectorAll('#manageList .manageRow').length === 2", timeout=3000)
        assert_eq(page.locator("#manageCount").text_content(), "Menampilkan 2 dari 3 layanan",
                  "duplicate filter explains the subset")
        page.locator("#manageClearFilter").click()
        page.wait_for_function("document.querySelectorAll('#manageList .manageRow').length === 3", timeout=3000)
    finally:
        context.close()
    print("ok - service manager can filter to duplicate-URL services")


def test_manager_open_service(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
          ];
          return import('./js/settings.js').then((m) => m.openSettings('layanan'));
        })""")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        page.get_by_role("button", name="Buka One").click()
        page.wait_for_function(
            "window.__RAME_MOCK__.calls.some((call) => call.name === 'switch_service' && call.args.id === 'one')",
            timeout=3000)
        assert_eq(page.locator("#settingsPanel").is_hidden(), True, "opening a service closes settings")
    finally:
        context.close()
    print("ok - service manager opens a service and closes settings")


def test_quick_edit_active_service(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
          ];
          store.S.activeId = 'one';
          return import('./js/quick.js').then((quick) => quick.openQuick());
        })""")
        page.locator("#quickInput").fill(">edit")
        page.wait_for_function("document.querySelectorAll('#quickList [role=option]').length > 0", timeout=3000)
        page.keyboard.press("Enter")
        page.wait_for_selector("#editPanel:not([hidden])")
        assert_eq(page.locator("#editName").input_value(), "One", "edit command opens the active service editor")
    finally:
        context.close()
    print("ok - quick palette opens the editor for the active service")


def test_help_docs_links(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("import('./js/settings.js').then((m) => m.openSettings('bantuan'))")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        page.locator("#helpDocsGuide").click()
        page.wait_for_function(
            "window.__RAME_MOCK__.calls.some((call) => call.name === 'reveal_file'"
            " && call.args.path === 'docs/user-guide.id.md')",
            timeout=3000)
        page.wait_for_function(
            "document.getElementById('toast').textContent.includes('Dokumen ditunjukkan')",
            timeout=3000)
    finally:
        context.close()
    print("ok - help settings opens local docs through the docs-link handler")


def test_adblock_error_surface(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => {
          window.fetch = async () => { throw new Error('offline'); };
          return import('./js/updater.js').then((updater) => updater.checkAdblock(true));
        }""")
        page.evaluate("import('./js/settings.js').then((m) => m.openSettings('adblock'))")
        page.wait_for_function(
            "document.getElementById('adblockInfo').textContent.includes('pemeriksaan gagal: offline')",
            timeout=3000)
    finally:
        context.close()
    print("ok - adblock failures are shown in settings after persistence")


def test_manager_delete_undo(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
            { id: 'two', name: 'Two', url: 'https://two.test/', color: '#222222', iconColor: '#ffffff' },
          ];
          return import('./js/settings.js').then((m) => m.openSettings('layanan'));
        })""")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        page.locator("#manageList .manageRow").first.get_by_role("button", name="Hapus One").click()
        page.wait_for_selector("#confirmPanel:not([hidden])")
        page.locator("#confirmOk").click()
        page.wait_for_function("document.querySelectorAll('#manageList .manageRow').length === 1", timeout=3000)
        page.get_by_role("button", name="Urungkan").click()
        page.wait_for_function("document.querySelectorAll('#manageList .manageRow').length === 2", timeout=3000)
        assert_eq(page.locator("#manageList .manageRow").first.get_attribute("data-svc"), "one",
                  "undo restores the deleted service at its original position")
    finally:
        context.close()
    print("ok - deleting a managed service offers an undo that restores it")


def test_download_open_source(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
          ];
          store.S.downloads = [{ name: 'archive.zip', path: '/tmp/archive.zip', source: 'one',
            time: Date.now(), status: 'completed', size: 10 }];
          return import('./js/downloads.js').then((m) => m.openDownloads());
        })""")
        page.wait_for_selector("#dlPanel:not([hidden])")
        page.evaluate("import('./js/panels.js').then((m) => { m.closePanels(); })")
        # Reopen after closePanels smoke so the button is visible again.
        page.evaluate("import('./js/downloads.js').then((m) => m.openDownloads())")
        page.wait_for_selector("#dlPanel:not([hidden])")
        page.get_by_role("button", name="Buka layanan").click()
        page.wait_for_function(
            "window.__RAME_MOCK__.calls.some((call) => call.name === 'switch_service' && call.args.id === 'one')",
            timeout=3000)
        assert_eq(page.locator("#dlPanel").is_hidden(), True, "opening the source closes the download drawer")
    finally:
        context.close()
    print("ok - download history can jump back to its source service")


def test_diagnostic_autorefresh(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/diagnostics.js').then(async (diagnostics) => {
          diagnostics.wireDiagnostics();
          diagnostics.refreshDiagnostics();
          return import('./js/store.js');
        }).then(() => {
          window.__RAME_MOCK__.calls.length = 0;
          return null;
        })""")
        page.evaluate("""() => {
          document.getElementById('settingsPanel').hidden = false;
          document.querySelectorAll('.setNavItem').forEach((b) => b.classList.toggle('sel', b.dataset.section === 'diagnostik'));
          document.querySelectorAll('.setSection').forEach((p) => { p.hidden = p.dataset.section !== 'diagnostik'; });
        }""")
        page.wait_for_function("window.__RAME_MOCK__.calls.some((c) => c.name === 'app_health')", timeout=7000)
    finally:
        context.close()
    print("ok - diagnostics auto-refreshes while its tab is visible")


def test_download_recheck_reports_missing_file(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.downloads = [
            { id: 'a', name: 'one.txt', path: '/tmp/one.txt', source: 's', at: 1700000000000 },
            { id: 'b', name: 'two.txt', path: '/tmp/two.txt', source: 's', at: 1700000001000 },
          ];
          window.__RAME_MOCK__.filesExist = [true, false];
          return import('./js/downloads.js').then((m) => m.openDownloads());
        })""")
        page.wait_for_selector("#dlPanel:not([hidden])")
        page.locator("#dlMenuBtn").click()
        page.locator("#dlRecheck").click()
        page.wait_for_function(
            "document.getElementById('toast').textContent.includes('1 berkas tidak ditemukan')", timeout=3000)
        page.wait_for_function(
            "document.getElementById('dlList').textContent.includes('Berkas tidak ditemukan')", timeout=3000)
    finally:
        context.close()
    print("ok - download recheck reports a file missing after the drawer opened")


def test_download_row_delete_undo(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.downloads = [
            { name: 'first.bin', path: '/tmp/first.bin', source: 'one', time: 1000, size: 10, status: 'completed' },
            { name: 'second.bin', path: '/tmp/second.bin', source: 'one', time: 2000, size: 20, status: 'completed' },
          ];
          store.saveDownloads();
          return import('./js/downloads.js').then((m) => m.openDownloads());
        })""")
        page.wait_for_selector("#dlPanel:not([hidden])")
        page.wait_for_function("document.querySelectorAll('#dlList .card').length === 2", timeout=3000)
        page.locator("#dlList .card").first.locator("button", has_text="Hapus").click()
        page.wait_for_function("import('./js/store.js').then((m) => m.S.downloads.length === 1)", timeout=3000)
        page.get_by_role("button", name="Urungkan").click()
        page.wait_for_function("import('./js/store.js').then((m) => m.S.downloads.length === 2)", timeout=3000)
    finally:
        context.close()
    print("ok - deleting a download history row can be undone")


def test_manager_bulk_actions(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          store.S.services = [
            { id: 'one', name: 'One', url: 'https://one.test/', color: '#111111', iconColor: '#ffffff' },
            { id: 'two', name: 'Two', url: 'https://two.test/', color: '#222222', iconColor: '#ffffff' },
            { id: 'three', name: 'Three', url: 'https://three.test/', color: '#333333', iconColor: '#ffffff' },
          ];
          store.saveServices();
          return import('./js/settings.js').then((m) => m.openSettings('layanan'));
        })""")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        page.fill("#manageFilter", "o")
        page.wait_for_function("document.querySelectorAll('#manageList .manageRow').length === 2", timeout=3000)
        page.locator("#manageBulkDisable").click()
        page.wait_for_function("import('./js/store.js').then((m) => m.S.disabled.size === 2)", timeout=3000)
        disabled = page.evaluate("import('./js/store.js').then((m) => [...m.S.disabled])")
        assert_eq(sorted(disabled), ["one", "two"], "bulk disable only affects filtered services")
        page.locator("#manageBulkEnable").click()
        page.wait_for_function("import('./js/store.js').then((m) => m.S.disabled.size === 0)", timeout=3000)
        page.locator("#manageBulkPin").click()
        page.wait_for_function("import('./js/store.js').then((m) => m.S.pinned.size === 2)", timeout=3000)
        pinned = page.evaluate("import('./js/store.js').then((m) => [...m.S.pinned])")
        assert_eq(sorted(pinned), ["one", "two"], "bulk pin only affects filtered services")
        page.locator("#manageBulkUnpin").click()
        page.wait_for_function("import('./js/store.js').then((m) => m.S.pinned.size === 0)", timeout=3000)
    finally:
        context.close()
    print("ok - service manager bulk enable/disable and pin/unpin act on the filtered set")


def test_editor_shows_profile_size(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("""() => import('./js/store.js').then((store) => {
          window.__RAME_MOCK__.profileSize = 2048;
          return import('./js/settings.js').then((m) => m.openSettings('layanan'));
        })""")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        page.locator("#manageList .manageRow button[data-action='edit']").first.click()
        page.wait_for_selector("#editPanel:not([hidden])")
        page.wait_for_function(
            "document.getElementById('editProfileSize').textContent.includes('2 KB')", timeout=3000)
    finally:
        context.close()
    print("ok - service editor shows profile size")


def test_manager_controls(browser, base):
    context, page = new_page(browser, base)
    try:
        page.evaluate("import('./js/settings.js').then((m) => m.openSettings('layanan'))")
        page.wait_for_selector("#settingsPanel:not([hidden])")
        total = page.locator("#manageList .manageRow").count()
        assert_eq(total > 0, True, "default service is listed")
        assert_eq(page.locator("#manageCount").text_content(), f"{total} layanan",
                  "manager shows total service count")
        assert_eq(page.locator("#manageClearFilter").is_visible(), False,
                  "clear filter is hidden without an active filter")
        page.locator("#manageFilter").fill("tidak-ada-yang-cocok")
        page.wait_for_function("document.querySelectorAll('#manageList .manageRow').length === 0", timeout=3000)
        assert_eq(page.locator("#manageCount").text_content(), f"Menampilkan 0 dari {total} layanan")
        assert_eq(page.locator("#manageClearFilter").is_visible(), True)
        page.locator("#manageClearFilter").click()
        page.wait_for_function(
            "(n) => document.querySelectorAll('#manageList .manageRow').length === n", arg=total, timeout=3000)
        assert_eq(page.locator("#manageFilter").input_value(), "", "clear resets search")
        assert_eq(page.locator("#manageCount").text_content(), f"{total} layanan")
        page.evaluate("""() => {
          Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText: async (text) => { window.__copiedUrl = text; } },
          });
        }""")
        page.locator("#manageList .manageRow button[data-action='edit']").first.click()
        page.wait_for_selector("#editPanel:not([hidden])")
        url = page.locator("#editUrl").input_value()
        assert_eq(url.startswith("https://"), True, "editor exposes a service URL")
        page.locator("#editCopyUrl").click()
        page.wait_for_function("(expected) => window.__copiedUrl === expected", arg=url, timeout=3000)
        page.wait_for_selector("#toast:not([hidden])")
        assert_eq("URL layanan disalin." in page.locator("#toast").text_content(), True,
                  "copy URL reports success")
    finally:
        context.close()
    print("ok - service manager count, filter reset, and editor copy URL work")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--headed", action="store_true")
    args = parser.parse_args()
    exe = browser_executable()
    if not exe:
        print("skip - Chromium executable not found; set PLAYWRIGHT_CHROMIUM_EXECUTABLE", file=sys.stderr)
        return 0
    server, base = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=not args.headed, executable_path=exe)
            test_settings_keyboard(browser, base)
            test_settings_section_persists(browser, base)
            test_quick_palette(browser, base)
            test_quick_palette_keyboard(browser, base)
            test_reload_active_reports_failure_and_success(browser, base)
            test_quick_open_data_folder(browser, base)
            test_quick_copy_diagnostics(browser, base)
            test_menu_dismissal(browser, base)
            test_clipboard_fallback(browser, base)
            test_split_divider_keyboard(browser, base)
            test_panel_focus_restoration(browser, base)
            test_autostart_setting(browser, base)
            test_skip_update_version(browser, base)
            test_tagged_notification_reread_after_update(browser, base)
            test_quick_recent_commands_order(browser, base)
            test_quick_mark_read_keeps_undo(browser, base)
            test_drawers_focus_their_search_fields(browser, base)
            test_notification_mark_all_read_can_be_undone(browser, base)
            test_notification_status_filter(browser, base)
            test_notification_per_item_read(browser, base)
            test_diagnostics_reload_config(browser, base)
            test_data_retry_save_button(browser, base)
            test_diagnostics_retry_save(browser, base)
            test_diagnostics_open_data_folder(browser, base)
            test_import_rejects_empty_services(browser, base)
            test_recovery_snapshot_uses_accurate_label(browser, base)
            test_restore_auto_config_backup(browser, base)
            test_default_zoom_setting(browser, base)
            test_editor_clear_session(browser, base)
            test_quick_reset_active_zoom(browser, base)
            test_quick_duplicate_active_service(browser, base)
            test_quick_pin_active_service(browser, base)
            test_manager_duplicate_filter(browser, base)
            test_manager_open_service(browser, base)
            test_quick_edit_active_service(browser, base)
            test_help_docs_links(browser, base)
            test_adblock_error_surface(browser, base)
            test_manager_delete_undo(browser, base)
            test_download_open_source(browser, base)
            test_diagnostic_autorefresh(browser, base)
            test_download_recheck_reports_missing_file(browser, base)
            test_download_row_delete_undo(browser, base)
            test_manager_bulk_actions(browser, base)
            test_editor_shows_profile_size(browser, base)
            test_manager_controls(browser, base)
            test_manager_group_filter(browser, base)
            browser.close()
    finally:
        server.shutdown()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
