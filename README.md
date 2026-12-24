# ✅ YouTube Shelf: Track Watched Videos, Resume Timestamps and Group Channels

<img src=".github/readme-header.webp" alt="YouTube Shelf: mark videos as watched, resume where you left off and group your channels" width="100%">

[<picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/badge/download-extension.svg?variant=secondary&amp;split=true&amp;mode=dark&amp;logo=googlechrome"><img src="https://shieldcn.dev/badge/download-extension.svg?variant=secondary&amp;split=true&amp;mode=light&amp;logo=googlechrome" alt="Download"></picture>](https://github.com/AbdulDevHub/YouTube-Shelf/releases/latest)
[<picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/github/AbdulDevHub/YouTube-Shelf/release.svg?variant=secondary&amp;split=true&amp;mode=dark&amp;logo=ri:LuTag"><img src="https://shieldcn.dev/github/AbdulDevHub/YouTube-Shelf/release.svg?variant=secondary&amp;split=true&amp;mode=light&amp;logo=ri:LuTag" alt="Latest Release"></picture>](https://github.com/AbdulDevHub/YouTube-Shelf/releases/latest)
[<picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/badge/license-MIT.svg?variant=secondary&amp;split=true&amp;mode=dark&amp;logo=ri:LuScale"><img src="https://shieldcn.dev/badge/license-MIT.svg?variant=secondary&amp;split=true&amp;mode=light&amp;logo=ri:LuScale" alt="License: MIT"></picture>](LICENSE)

---

## 🧭 Project Overview

**YouTube Shelf** is a lightweight, privacy-friendly Chrome extension (Manifest V3) that shows which YouTube videos you've already watched. Mark a video as watched or save your timestamp from the player, and see "Watched" / "Watched Till 12:34" badges on every channel's **Videos** tab. Clicking a timestamped video resumes right where you stopped. Sort your subscriptions into groups to find channels faster. Everything stays in your browser.

YouTube doesn't tell you which of a channel's videos you've already seen, especially for long videos you stop halfway. This extension fills that gap. While watching, you click a small check icon in the player to mark the video as watched or remember where you stopped. Back on the channel's Videos tab, each marked video shows a small "Watched" or "Watched Till 12:34" label, and clicking a timestamped one resumes from that time. When a video finishes, it is marked watched automatically and the menu pops up so you can undo that. On your subscriptions list (`/feed/channels`), each channel shows "New video" when its newest video has no mark, so you don't have to open every channel to check. You can sort those channels into your own groups, then filter the page by group, by status (new videos or watched) or search it. Channels that post too often can be excluded, which keeps them out of the new videos list while they stay in their groups. Groups, backups and other options live on a settings page that opens from the toolbar icon. Your saved timestamps also fill the main area of your watch history page (`/feed/history`), so you can pick up where you left off without opening the extension. Everything is stored locally in your browser, with nothing sent anywhere.

Keywords: YouTube watched videos, YouTube watch history tracker, resume YouTube video, save YouTube timestamp, mark as watched, YouTube subscription groups, Chrome extension.

**Contents** | <a href="#-features"><kbd>✨ Features</kbd></a> <a href="#-screenshots"><kbd>📸 Screenshots</kbd></a> <a href="#-installation"><kbd>📦 Install</kbd></a> <a href="#️-how-it-works"><kbd>⚙️ How It Works</kbd></a> <a href="#-development"><kbd>🚀 Development</kbd></a> <a href="#-project-structure"><kbd>📁 Structure</kbd></a>

---

## ✨ Features

- **Mark as Watched:** Flag any YouTube video as watched with a single click.
- **Save Timestamps:** Save your current playback position (e.g., `⏱ 12:34`) to resume or reference later.
- **Resume on Click:** Clicking a timestamped video on a channel's Videos tab opens it at the saved time, the same as the saved list on the settings page.
- **Channel /Videos Integration:** Displays `✓ Watched` or timestamp badges alongside video metadata on channel pages.
- **Channel Groups:** Sort your subscriptions into groups on the settings page. `/feed/channels` then shows a dropdown of your groups, a search box and compact rows.
- **Status Filters:** Filter `/feed/channels` by All, New Videos (with a count) or Watched, based on each channel's newest video. The page opens on New Videos. Picking a group shows all of its channels, and a status clicked after that narrows the group.
- **Excluded Channels:** Keep channels that post a lot out of New Videos. They stay in their own groups, and still show under All, Watched, search and an Excluded option in the group dropdown.
- **Import / Export:** Back up or transfer your saved history, channel groups and excluded channels as a JSON file. Importing only adds or updates what the file lists.
- **In-Player Menu:** A check icon in the player's top-right opens a quick menu; it opens automatically when a video ends.
- **Green Check:** The player's check icon turns light green when the video is marked watched, so you can tell without opening the menu.
- **Start Videos Paused:** A settings switch (on by default) that stops opened videos from playing on their own, so a video waits for you after you open it and step away. Ads still play.
- **Auto-Mark on End:** A video that plays or is skipped to the end is marked watched (replacing a saved timestamp). The menu stays open so you can clear it.
- **New-Video Badges:** On `/feed/channels`, each channel shows a purple `● New video` pill, or a muted `✓ Up to date` once its latest video is marked watched or has a saved timestamp. Results from your last visit show right away, and any older than an hour are rechecked in the background.
- **Saved Timestamps on History:** `/feed/history` shows your saved timestamps as a grid of video cards (thumbnail, title, resume time); click one to resume, or use the trash icon to remove it.

---

## 📸 Screenshots

| Channel Videos tab | Subscriptions feed |
| --- | --- |
| ![Watched and timestamp badges on a channel's Videos tab](screenshots/Channel%20Videos.png) | ![The subscriptions feed filtered to channels with new videos, with the group dropdown](screenshots/Subscribtion%20Feed.png) |
| **In-player menu** | **Settings page** |
| ![The in-player menu open on a video](screenshots/Video%20Menu.png) | ![The settings page with channel groups](screenshots/Settings%20Page.png) |

**Saved timestamps on the watch history page**

![Saved timestamps shown as video cards on the watch history page](screenshots/Watch%20History.png)

---

## 📦 Installation

1. Download `youtube-shelf-extension.zip` from the [latest release](https://github.com/AbdulDevHub/YouTube-Shelf/releases/latest) and unzip it, or clone this repository.
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** using the toggle switch in the top right corner.
4. Click **Load unpacked** and select the unzipped folder.

To set up groups, open your [YouTube channels page](https://www.youtube.com/feed/channels) once so the extension can list your subscriptions, then click the extension's toolbar icon.

---

## ⚙️ How It Works

- **Storage:** Marks are stored locally in Chrome's extension storage (`chrome.storage.local`) keyed by YouTube video IDs (`v:<videoId>`).
- **Content Script:** Detects video metadata rows on YouTube channel `/videos` tabs and injects matching badges using DOM mutations.
- **Settings Page:** Manages channel groups, saved timestamps, playback and backups. It lists the subscriptions the content script saved on your last visit to `/feed/channels`.

---

## 🚀 Development

There is no build step. Clone the repository, load the folder with **Load unpacked** (see [Installation](#-installation)), and reload the extension after changes.

### Tech Stack

JavaScript, HTML and CSS on Chrome Manifest V3. Built with Claude Code.

---

## 📁 Project Structure

```text
YouTube-Shelf/
├── .github/
│   └── readme-header.webp
├── assets/
│   ├── icon16.png
│   ├── icon48.png
│   ├── icon128.png
│   └── og-image.png
├── screenshots/
│   ├── Channel Videos.png
│   ├── Settings Page.png
│   ├── Subscribtion Feed.png
│   ├── Video Menu.png
│   └── Watch History.png
├── scripts/
│   ├── background.js
│   ├── content.js
│   └── shared.js
├── settings/
│   ├── settings.html
│   ├── settings.css
│   └── settings.js
├── .gitignore
├── LICENSE
├── manifest.json
└── README.md
```

---

## 📄 License

Released under the [MIT License](LICENSE).
