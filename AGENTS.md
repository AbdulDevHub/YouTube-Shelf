# AGENTS.md

Context file for AI coding agents working on this repo. Read it before making changes.
After any meaningful change to this project, update this file, `context/PROGRESS_TRACKER.md`,
and the "Project Overview" section of `README.md` to reflect the current state — do this
proactively, without being asked.

Verify: node --check scripts/shared.js && node --check scripts/content.js && node --check popup/popup.js

(Syntax only. `node --check` takes one file, and the hook runs through cmd, which does not expand `popup/*.js`, so each script is named. UI checks need a manual extension reload and tab refresh.)

## Overview

Manifest V3 Chrome extension. Marks YouTube videos as watched or saves a timestamp, stored locally.
Shows badges on channel `/videos` tabs and an in-player menu on watch pages. Videos that end are
auto-marked watched; `/feed/channels` shows a "New video" badge per channel; `/feed/history` shows
the saved timestamps as a card grid in its main column.

## Tech stack

Vanilla JavaScript, HTML, CSS. No build step, no dependencies, no package.json.
Permissions: `storage`, `scripting`; host `https://www.youtube.com/*`.

## Setup & run

- Load: `chrome://extensions` -> Developer mode -> Load unpacked -> repo root.
- After edits: click reload on the extension card, then refresh the YouTube tab.
- No tests, linter or build.
- Test UI changes live on the real YouTube page with Claude in Chrome (inject CSS or JS, screenshot) before asking the owner to reload. Close the tabs you opened.

## Architecture

- `scripts/shared.js`: global `YTWM` (storage, labels, icons, `applyAction`). Loaded by the content script, and by the popup via script tag.
- `scripts/content.js`: badges on /videos cards, the player button and menu on /watch, auto-mark on `ended`, `channelCheck` (new-video badges on /feed/channels) and `historyPanel` (saved timestamps as a card grid prepended to `ytd-browse[page-subtype="history"] #primary`, re-rendered only when the list's signature changes; CSS hides YouTube's "This list has no videos." `ytd-message-renderer` while it's shown, since the owner keeps watch history off).
- `YTWM.savedTimestamps` and `YTWM.loadTitle` (oEmbed, cached as `title:<id>`) are shared by the popup list and the history panel.
- `popup/`: toolbar popup (mark, saved list, import/export).
- Marks live in `chrome.storage.local` as `v:<videoId>` -> `{ s: "w", at }` or `{ s: "t", t, at }`.
- `channelCheck` fetches `/@handle/videos`, reads the first grid item's `contentId` from `ytInitialData`, and caches it as `latest:<@handle>` -> `{ id, at }` for 24h. Badges are computed from `state.marks` at render time. The channel ID isn't readable from the DOM and the RSS feed 404s, so handles are the key. Export/import only touch `v:` keys.
- `badges.resumeLinks` rewrites a timestamped card's watch links to `&t=<s>s` (restored when the mark is cleared). That only helps new tabs: YouTube's in-page navigation ignores the href, so `resume` remembers a plain left-click on such a link and seeks the watch page's `<video>` once `ytd-watch-flexy[video-id]` shows that video and no ad is playing (2 min window, max 3 seeks).
- Settings live in `chrome.storage.local` as `setting:<name>` -> boolean (`YTWM.SETTINGS`, `loadSetting`/`saveSetting`; not exported). `startPaused` (default on, popup switch): `startPaused.arm` on `yt-navigate-finish` and page load holds the opened video's id, and the first non-ad media event on the main player pauses it. Any `pointerdown`/`keydown` cancels the hold so a manual play is never undone.
- `autoMark.onEnd` runs on the `<video>` `ended` event and when `#movie_player` gains `.ended-mode` (class observer in `autoMark.watchPlayer`): seeking to the end (End key, scrubbing) shows YouTube's end screen without `ended` ever firing. It skips when `.ad-showing` is set (ads fire `ended` too) or when `ytd-watch-flexy[video-id]` doesn't match the URL yet (mid-navigation).

## Conventions & constraints

- Style: no semicolons, double quotes, 2-space indent, ~100 columns, uppercase section banners, feature-namespaced object literals.
- Action logic lives only in `YTWM.applyAction`; the popup and the player menu both call it.
- `readPlayerTime` must stay a self-contained plain function (the popup serialises it via `chrome.scripting.executeScript`).
- YouTube rebuilds its DOM on navigation, so `content.js` looks elements up on demand and re-scans via `MutationObserver`.
- Player-end behavior relies on YouTube's `#movie_player.ended-mode` class; the button sits in `.ytp-overlay-top-right`, which YouTube hides on end, so CSS in `content.js` forces it visible. YouTube class names change, so re-check them if this breaks.
- Commits use gitmoji + conventional style, e.g. `🐛 fix: ...`.
- Confirmed UI (owner's choices, keep them): the watched icon is light green; new-video pills on `/feed/channels` are purple and absolutely positioned so the Subscribed button does not shift. Auto-mark on `ended` overwrites timestamp marks; the end menu stays open; the latest-video cache lasts 24 h.

## Boundaries

- `youtube-marks-*.json` is an exported personal data backup. Don't edit or commit new ones.

## More

- `README.md`: plain-language project overview and usage.
- `context/PROGRESS_TRACKER.md`: current state, next steps, session log.
