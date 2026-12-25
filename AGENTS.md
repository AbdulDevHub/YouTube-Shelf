# AGENTS.md

Context file for AI coding agents working on this repo. Read it before making changes.
After any meaningful change to this project, update this file, `context/PROGRESS_TRACKER.md`,
and the "Project Overview" section of `README.md` to reflect the current state — do this
proactively, without being asked.

Verify: node --check scripts/shared.js && node --check scripts/content.js && node --check scripts/background.js && node --check settings/settings.js

(Syntax only. `node --check` takes one file, and the hook runs through cmd, which does not expand `*.js`, so each script is named. UI checks need a manual extension reload and tab refresh.)

## Overview

YouTube Shelf, called YouTube Watch Marker until 2026-12-20 (and WatchShelf for part of that day; the owner chose the final name). Code prefixes (`YTWM`, `ytwm-`), storage keys and the
`youtube-marks-*.json` backup name keep the old initials on purpose, so existing data still loads.

Manifest V3 Chrome extension. Marks YouTube videos as watched or saves a timestamp, stored locally.
Shows badges on channel `/videos` tabs and an in-player menu on watch pages. Videos that end are
auto-marked watched; `/feed/channels` shows a "New video" badge per channel, with status chips
(All, New Videos, Watched), a group dropdown and search; `/feed/history` shows the saved timestamps as a card grid in its main column. The toolbar
icon opens a settings page (there is no popup).

## Tech stack

Vanilla JavaScript, HTML, CSS. No build step, no dependencies, no package.json.
Permissions: `storage`; host `https://www.youtube.com/*`.

## Setup & run

- Load: `chrome://extensions` -> Developer mode -> Load unpacked -> repo root.
- After edits: click reload on the extension card, then refresh the YouTube tab.
- No tests, linter or build in the repo. The real extension can be driven with Playwright's Chromium (`--load-extension`, new headless) and `youtube.com` routed to a stand-in page.
- Test UI changes live on the real YouTube page with Claude in Chrome (inject CSS or JS, screenshot) before asking the owner to reload. Close the tabs you opened.
- Release: bump the version, attach `youtube-shelf-extension.zip` (extension files only, like the last release), unzip it and load it in a test browser, then publish as Latest so the README Download badge picks it up.

## Architecture

- `scripts/shared.js`: global `YTWM` (storage, labels, icons, `applyAction`). Loaded by the content script, and by the settings page via script tag.
- `scripts/content.js`: badges on /videos cards, the player button and menu on /watch, auto-mark on `ended`, `channelCheck` (new-video badges on /feed/channels) and `historyPanel` (saved timestamps as a card grid prepended to `ytd-browse[page-subtype="history"] #primary`, re-rendered only when the list's signature changes; CSS hides YouTube's "This list has no videos." `ytd-message-renderer` while it's shown, since the owner keeps watch history off).
- `YTWM.savedTimestamps` and `YTWM.loadTitle` (oEmbed, cached as `title:<id>`) are shared by the settings page and the history panel.
- `settings/`: full-window options page. The sidebar holds the groups, Saved Timestamps, Start Videos Paused and backup (the last two pinned; only the group list scrolls); the main area shows a channel grid or the saved videos (`state.view.kind`). The owner disliked a long page with the smaller settings stacked below the groups. `scripts/background.js` opens it from the toolbar icon, and on the `openSettings` message from the channels page.
- Channel groups: `groups` -> `[{ name, handles }]` in display order, each channel in one group. `YTWM.groups` holds the rules (`normalize`, `assign`, `merge`). `channelGroups` in `content.js` renders the search, status chips (`CHANNEL_FILTERS`) and group `<select>` at the top of `ytd-section-list-renderer` on `ytd-browse[page-subtype="subscriptions-channels"]` and hides rows with `data-ytwm-hidden` (never moves them). It only touches child nodes when something changed, because the scanner observes the whole page. `state.filter` is `{ status, group }`: each visit starts on New Videos, picking a group switches to All so the whole group shows, a chip clicked after that narrows the group, and a search ignores both.
- Excluded channels: `excluded` -> `["@handle"]`, a list separate from `groups` so a channel also keeps its normal group. `channelGroups.hasStatus` leaves them out of New Videos (list and count), in every group; All, Watched, search and picking a group still show them. The dropdown offers Excluded once the list isn't empty, and New Videos works inside it. Managed on the settings page (Exclude / Stop Excluding button, Excluded view).
- Channel status (`channelCheck.statusOf`) looks only at the channel's newest video: no mark = `new`, any mark (watched or timestamp) = `watched`, not fetched yet or failed = null (listed under All only).
- `channels` -> `[{ handle, name, avatar }]` is saved by each visit to /feed/channels (`channelGroups.queueSave`, once the list has been stable for 1.5 s), since the settings page can't see YouTube. Not exported. Avatars load lazily, so some are empty until seen.
- Marks live in `chrome.storage.local` as `v:<videoId>` -> `{ s: "w", at }` or `{ s: "t", t, at }`.
- `channelCheck` fetches `/@handle/videos`, reads the first grid item's `contentId` from `ytInitialData`, and caches it as `latest:<@handle>` -> `{ id, at }` for 1 hour (`preferences.channelCacheMs`). `channelCheck.request` shows all cached ids in one go (after `state.loaded`, so marks and exclusions are known), then only missing or stale ones are refetched, 3 at a time; a cached id stays if its fetch fails. Badges are computed from `state.marks` at render time. The channel ID isn't readable from the DOM and the RSS feed 404s, so handles are the key. Export/import cover `v:` keys, `groups` and `excluded` (file version 2). Import only adds or updates what the file lists: a missing `groups`, `marks` or `excluded` leaves that part alone.
- `badges.resumeLinks` rewrites a timestamped card's watch links to `&t=<s>s` (restored when the mark is cleared). That only helps new tabs: YouTube's in-page navigation ignores the href, so `resume` remembers a plain left-click on such a link and seeks the watch page's `<video>` once `ytd-watch-flexy[video-id]` shows that video and no ad is playing (2 min window, max 3 seeks).
- Settings live in `chrome.storage.local` as `setting:<name>` -> boolean (`YTWM.SETTINGS`, `loadSetting`/`saveSetting`; not exported). `startPaused` (default on, settings page switch): `startPaused.arm` on `yt-navigate-finish` and page load holds the opened video's id, and the first non-ad media event on the main player pauses it. Any `pointerdown`/`keydown` cancels the hold so a manual play is never undone.
- `autoMark.onEnd` runs on the `<video>` `ended` event and when `#movie_player` gains `.ended-mode` (class observer in `autoMark.watchPlayer`): seeking to the end (End key, scrubbing) shows YouTube's end screen without `ended` ever firing. It skips when `.ad-showing` is set (ads fire `ended` too) or when `ytd-watch-flexy[video-id]` doesn't match the URL yet (mid-navigation).

## Conventions & constraints

- Style: no semicolons, double quotes, 2-space indent, ~100 columns, uppercase section banners, feature-namespaced object literals.
- Action logic lives only in `YTWM.applyAction`; the player menu and the history panel call it.
- YouTube rebuilds its DOM on navigation, so `content.js` looks elements up on demand and re-scans via `MutationObserver`.
- Player-end behavior relies on YouTube's `#movie_player.ended-mode` class; the button sits in `.ytp-overlay-top-right`, which YouTube hides on end, so CSS in `content.js` forces it visible. YouTube class names change, so re-check them if this breaks.
- Commits use gitmoji + conventional style, e.g. `🐛 fix: ...`.
- Owner's choices for the channels page: no Watching chip or pill (the history page covers partly watched videos), and only New Videos shows a number. The dropdown's open list is styled with `appearance: base-select` (Chrome 135+), not the system look.
- Owner's choices for groups: a dropdown beside the status chips (2026-12-20; before that a chip per group; never collapsible sections), managed only on the settings page (no per-row button), no toolbar popup (it closed by accident too easily). The owner's own grouping is personal data: it lives in an import file outside the repo, never in code.
- Confirmed UI (owner's choices, keep them): the watched icon is light green; new-video pills on `/feed/channels` are purple and absolutely positioned so the Subscribed button does not shift. Auto-mark on `ended` overwrites timestamp marks; the end menu stays open; the latest-video cache lasts 1 h (owner's choice, 2026-12-20; was 24 h). The owner turned down a settings option for it because it took too much sidebar space.

## Boundaries

- `youtube-marks-*.json` is an exported personal data backup. Don't edit or commit new ones.

## More

- `README.md`: plain-language project overview and usage.
- `context/PROGRESS_TRACKER.md`: current state, next steps, session log.
