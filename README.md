# Keka Attendance Tracker

A Chrome extension that tracks your Keka attendance in real time — no manual refreshing, no mental math about how long you've been in.

---

## Features

- **Live shift countdown** — remaining time in `HH:MM:SS`, ticking every second
- **Overtime mode** — flips to `+HH:MM:SS` once you hit your shift target
- **Estimated out time** — shows your projected clock-out time based on current logged hours
- **Auto-scraping** — reads punch logs automatically when you open the Keka attendance page
- **Leave deductions** — adjusts shift goal for half-day, full-day leaves, or manual early exit
- **5 built-in themes** — Midnight Slate, Aesthetic Retro, Electric Aurora, Emerald Forest, Silver Nord

---

## Installation

1. Download or clone this repo
2. Go to `chrome://extensions/` in Chrome
3. Enable **Developer mode**
4. Click **Load unpacked** → select the project folder

Open Keka in any tab and it starts syncing automatically.

---

## How it works

A content script (`content.js`) runs on Keka pages, detects the attendance table, clicks today's row to expose punch logs, and stores the timestamps in `chrome.storage.local`.

The popup reads that data and recalculates every second — remaining time, overtime, and estimated out time are all derived from raw punch timestamps with no server calls.

---

## Files

```
manifest.json   → extension config and permissions
content.js      → auto-scrapes punch logs from Keka pages
popup.html      → UI and CSS (theme engine via CSS variables)
popup.js        → calculations, real-time ticking, theme switcher
icon*.png       → extension icons (16, 48, 128px)
```

---

## Limitations

- Works only on `*.keka.com` portals
- Relies on Keka's DOM structure — may need minor updates if they change their layout
- Everything runs locally, no external APIs

---

## License

MIT
