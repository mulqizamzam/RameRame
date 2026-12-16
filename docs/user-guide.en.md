# RameRame User Guide

This guide explains every user-facing feature. For installation and first run, see [Getting started](getting-started.en.md). For technical detail, see the [Technical reference](reference.en.md).

## 1. Services

### Adding a service

- Click **+** in the sidebar to open the **Add service** panel.
- Search by name and click a tile. The catalog holds **31 services** (WhatsApp, Telegram, Discord, Gmail, YouTube, ChatGPT, Tokopedia, Shopee, and others).
- For a service outside the catalog, fill **Name** and **URL** under *Custom URL* and click **Add**. URL must start with `http://` or `https://`.

### Service list (drawer)

Click **☰** (top button in the sidebar) to open the **Services** drawer on the right: each row shows icon, name, group or host, unread badge, and a pin dot. The **Search services** box filters by name, URL, or group; **↑/↓** move focus between rows. **Manage services** opens Settings → Services, **Add service** opens the catalog.

### Switching services

Click an icon in the sidebar. The chosen service becomes active and its page fills the main area. Other services keep running in the background (see "Hidup bareng" below).

### Right-click menu on a service icon

| Action | Result |
|---|---|
| **Pin / unpin** | Pinned services are never evicted by LRU; they start hidden at app launch |
| **Edit** | Change name, URL, group, color, notification permission, microphone/camera permission |
| **Disable / enable** | Closes the WebView without deleting the profile; a disabled service cannot be selected |
| **Duplicate** | Creates a copy with a new id and name `(2)` |
| **Delete** | Removes the service entry; **the login session stays in its profile** |

Changing the URL in the Edit panel also closes the old WebView so the page reloads from the new address. There is no UI button that permanently deletes a profile.

Under Settings → **Services**, the **↑/↓** buttons reorder services. That order is used by the sidebar, quick palette, and `Ctrl+1`…`Ctrl+9` mapping; service ids and login sessions do not change.

### Groups

Fill the **Group** field in the Edit panel (names are case-insensitive). Under Settings → **General** → *Groups*, type a group name and click **Start group**: all non-disabled members start hidden, then the first member is opened. Groups also appear as commands in the palette (`>Start group Name`).

## 2. "Hidup bareng" (live together) and LRU

The **Hidup bareng** control in the top bar sets how many service WebViews may be alive at once: `1`, `2`, `3`, `5`, or `∞` (unlimited). Default `1` saves memory.

- An inactive WebView is **not closed**; it is parked at coordinate `-32000` (still a window to the OS, not hidden), so the page keeps running and the session stays alive.
- When the count exceeds the limit, an **LRU** (least recently used) victim is chosen.
- **Exempt from LRU:** pinned services, both split panes, and services with an active download.
- Unpinning a service or lowering the limit immediately triggers an eviction pass.

## 3. Zoom and reload

- **−**, the percentage label, and **+** zoom the active service through steps `50%, 67%, 75%, 80%, 90%, 100%, 110%, 125%, 150%, 175%, 200%`.
- Click the percentage label to return to 100%.
- **⟳** reloads the active WebView. Same action in the palette: `>Reload active service`.

## 4. Split view

Split view shows two services side by side.

**Double gate:** window at least **1180 logical px** **and** monitor at least **1280 logical px**. If unmet, the ▥ button says "Split view needs a wider screen" and the command is inactive. Shrinking the window exits split view automatically.

How to use:

1. With an active service, click **▥**.
2. If there is no right pane yet, click **Swap** on the companion bar to pick a service. Pressing `Ctrl` + the number of the companion also swaps the active pane and the companion.
3. Drag the divider with the mouse, or focus it and press `←`/`→` (2% steps).
4. **Swap** changes the companion; **Close** ends split view. The ▥ button also toggles off.

While a drawer (inbox/downloads) is open, the companion pane is parked temporarily so the drawer is not covered.

## 5. Quiet mode

Quiet mode suppresses notifications globally **without erasing** per-service notification permissions.

- Click **☾** for: **30 minutes**, **1 hour**, **2 hours**, **Until tomorrow morning** (07:00), **Off**.
- In Settings → **General** → *Quiet schedule*, enable the schedule, set start/end times, and pick days: **Every day**, **Weekdays**, **Weekend**, or **Choose days** (Mon–Sun checkboxes).
- Number badges on service icons and the inbox are hidden while quiet mode is active.
- Tray → **Quiet mode** does the same as the ☾ button (1 hour on, off when active).

## 6. Notifications

### From page to inbox

`bridge/bridge.js` is injected into every service page. It wraps `Notification` and `ServiceWorkerRegistration.showNotification` so page notifications are also reported to the app. A report has the form `{v:1,t:"notif",title,body,tag}` and is accepted only when `v` equals `1`.

- Title capped at 300 characters, body 1000, tag 200; messages over 8192 characters are ignored.
- A notification with the **same tag** on the same service replaces the older entry.
- Identical notifications (same title + body) within **5 seconds** are dropped as duplicates.
- History is capped at **200 entries**, persisted to `notifications.json` with a 400 ms debounce, and flushed on exit.
- Before `notifications.json` is replaced, the last valid copy is written to `notifications.bak.json`. If the primary file is corrupt or missing, history is recovered from that backup; **Clear all** also removes the recovery copy.

### Using the inbox

Click **☼** in the sidebar. Entries are grouped by day; click an entry to open its source service. Cards can be focused with `Tab` and opened with `Enter`/`Space`. The **Search notifications** field filters titles, bodies, and service names without changing history. The `⋯` menu has **Mark all read** and **Clear all**.

### Permissions per service

- The **🔔** button in the top bar sets **Allow** / **Default** / **Deny** for the active service.
- The Edit panel or the permission dialog shown on first open also sets **Microphone & camera** with the same choices.
- While quiet mode is active, notification permission is denied at the WebView level temporarily, but the saved per-service setting is preserved.

## 7. Downloads

- Every download from a service page, link popup, or update uses a native **Save As** dialog.
- While running, a pill **"Downloading: name …%"** appears near the bottom.
- Click **⇩** to open the **Downloads** drawer. History is grouped by day; the UI keeps up to 50 entries.
- The **Search downloads** field and status filter (**All**, **Active**, **Completed**, **Problem**) filter the view without removing history. *Active* includes downloading, paused, and interrupted rows.
- Active download actions: **Pause**, **Cancel**. For paused/interrupted items: **Resume** (when possible), **Forget**.
- Completed file actions: **Open file**, **Open folder**, **Remove**.
- Files deleted from disk are marked *"File not found"*. Downloads whose source WebView was closed become failed/interrupted rows instead of hanging processes.
- `⋯` → **Clear history** empties the list, not the files on disk.

## 8. App lock (PIN / Windows Hello)

Under Settings → **Security**:

| Action | Detail |
|---|---|
| **Set PIN** | 4–6 digits. The PIN is not stored as-is; a random 32-byte token is wrapped with DPAPI using the PIN as entropy and stored in `ramerame.lock` |
| **Change PIN** | Requires old PIN + new PIN |
| **Disable lock** | Requires the PIN; removes `ramerame.lock` from config |
| **Enable / Disable Windows Hello** | Wraps the same token with no entropy; unlock requires an OS consent prompt |
| **Auto-lock** | Off / 1 / 5 / 15 / 30 / 60 minutes of idle time |

Lock can be triggered with `Alt+Shift+L`, tray → **Lock RameRame**, or the `>Lock RameRame` palette command. The lock screen hides all service WebViews; unlocking restores them.

**PIN brake:** after 5 failures, attempts are refused for 30 seconds. The brake exists in the UI **and** in Rust, so calling commands directly does not bypass it.

> **Warning:** this is a screen gate, **not data encryption**. Service profiles remain readable by other processes running as the same user. If the PIN is forgotten, the last resort is to remove the `ramerame.lock` key from `config.json` (see [Troubleshooting](troubleshooting.en.md)).

## 9. YouTube adblock

Under Settings → **Adblock**:

- Check **Enabled** to inject a blocker script only into `youtube.com` and its subdomains. The bundled script works offline.
- **Check now** fetches the GitHub manifest once per day. A downloaded script is accepted only if its SHA-256 matches both the pin in the code **and** the manifest; otherwise the update is rejected.
- Importing a config cannot inject an arbitrary script because the same hash rule applies.

## 10. App updater

The **⇧** button in the top bar checks GitHub for the latest release (automatically 5 seconds after start, then every 6 hours). When a newer version exists:

| Button | Function |
|---|---|
| **Download** | Downloads the installer to the downloads folder (Save As dialog) |
| **Install** | Appears after download; runs the `.exe`, then closes the app |
| **Browser** | Opens the release page in the default browser |
| **Copy link** | Copies the URL (e.g. from a link popup) |
| **Later** | Closes the panel |

There is no binary auto-updater; the user downloads and installs explicitly.

## 11. Import / export configuration

Under Settings → **Data**:

- **Export configuration** saves `ramerame-config.json` containing `{ rev, data }` with only the 23 managed keys. The `ramerame.lock` key and the import backup are not included.
- **Import configuration** reads a file up to **16 MB**, validates its shape, then shows a change summary (services added/removed/edited and how many other settings change) before replacing all local settings. Before import, a `ramerame.preImportBackup` copy is kept in localStorage (not exported).
- **Restore the pre-import backup** recovers the settings from that saved copy. The button only appears when a valid backup exists, and restoration uses the same reconciliation path as import.
- Import validation rejects: more than **200 services**, names/groups over **80 characters**, URLs over **2048 characters**, service ids not matching `[a-z0-9-]{1,64}`, or non-http/https URLs. Invalid colors are replaced with `#262a33`.
- Per-service login profiles are **not** deleted by import.

## 12. Quick palette

Press `Alt+Space` to open the palette.

- Type a service name to filter, then press **Enter**.
- Results are ranked by relevance: exact or word-prefix name matches come first, then matches inside the name, URL, and partial matches. Pinned services win ties.
- Start with `>` for command mode. Available commands: Settings, Lock RameRame (when a PIN is set), Quiet on/off, Open Notifications, Open Downloads, Check update, Reload active service, Add service, Export/import configuration, Start group, Enter/exit split view, Hide to tray.
- `↑`/`↓` select, `Enter` runs, `Esc` closes.

## 13. Keyboard shortcuts

Shortcuts are registered **only while the RameRame window is focused**, so service pages receive their own keystrokes.

| Shortcut | Action |
|---|---|
| `Ctrl+1` … `Ctrl+9` | Open service 1 … 9 (index in the list) |
| `Alt+Space` | Open quick palette |
| `Ctrl+,` | Open Settings |
| `Alt+Shift+L` | Lock the app |
| `Esc` | Close the open panel or drawer |
| `↑` / `↓` | Move between service icons or list rows |

The same list is available in the app: **Settings → Bantuan**, together with the installed version.

## 14. Tray and window behavior

- Left-click the tray icon or **Open RameRame** → shows the window.
- **Quiet mode** → toggles 1 hour on/off.
- **Lock RameRame** → lock screen (item enabled only when a PIN is configured).
- **Quit** → graceful exit: pending notification writes are flushed synchronously, WebViews close, the process exits after 1.2 seconds.
- Closing the window with **X** hides it to the tray while the tray is ready.

## 15. Settings at a glance

| Section | Contents |
|---|---|
| **Services** | Search/filter services (All, Active, Disabled, Pinned), then Edit, Pin, Disable, Delete, or reorder with ↑/↓ |
| **General** | Show names, Quiet schedule, Groups |
| **Security** | PIN, Windows Hello, auto-lock |
| **Appearance** | Icon size: 40 / 48 / 56 px. Theme mode: **System**, **Dark**, or **Light** (the choice is stored locally on the device and is not exported). |
| **Adblock** | On/off, version info, Check now |
| **Data** | Export / import configuration plus revision/save status |
| **Diagnostics** | WebView and local-storage health summary, recent errors, update-check status; Refresh and Copy report buttons; refreshes automatically |

Note: *"Start automatically when the computer turns on"* is displayed but **not available**.

Under Settings → **Diagnostics**, RameRame compares local service state with the shell's WebView snapshot. Checks cover disabled services that are still live, WebViews without a service entry, an active service that is not running, the **Hidup bareng** limit, tray availability, configuration load/save or localStorage write failures, UI/disk revision drift, failed update checks, and action errors in the last 15 minutes. The report contains only service ids/names and file sizes, never service URLs or page content; **Copy report** copies plain text to the clipboard for a bug report.

## 16. Beginner tips

1. Start with one service (`Hidup bareng = 1`) to keep memory use low.
2. Pin services you always use so LRU will not evict them.
3. If a URL is rejected, make sure it starts with `http://` or `https://`, not `file://` or `javascript:`.
4. Right-click a service icon to delete it — the login session stays intact.
5. Do not write your PIN in notes; if forgotten, remove `ramerame.lock` from `config.json`.

Versi bahasa Indonesia: [Panduan pengguna](user-guide.id.md).
