# Progress Tracker

Running record of where this project stands, for AI agents and the owner picking up a new session.
Update it after any meaningful change: refresh "Current state", "In progress" and "Next steps",
and add a dated entry at the top of the session log. When old entries stop being useful, collapse
them into the "Earlier history" paragraph instead of deleting them.

## Current state

- Mark watched / save timestamp / clear, from an in-player menu (button in the player's top-right).
- Badges ("✓ Marked Watched", "⏱ Watched Till m:ss") on channel /videos tabs.
- Settings page (toolbar icon): channel groups, Start Videos Paused, saved timestamps, import/export as JSON. The popup is gone.
- `/feed/channels` has group filter chips with new-video counts, a search box and compact rows.
- When a video ends (or is skipped to the end), it is auto-marked watched (overwriting a saved timestamp), the player menu opens automatically and the player button stays visible and correctly placed.
- `/feed/channels` shows "● New video" / "✓ Up to date" per channel, from each channel's latest video (cached 24h).
- The player button turns light green while the current video is marked watched.
- Clicking a timestamped video on a /videos tab resumes at the saved time (links get `&t=Ns`).
- `/feed/history` shows a "Saved timestamps" card grid (thumbnail with time badge, title, resume time, hover remove button) in the main column; YouTube's empty-history message is hidden.
- Repo SEO: keyworded README title/intro, GitHub description and topics, `assets/og-image.png` (1280x640).
- Version 1.3.0.

## In progress

- The owner may ask for more changes to the settings page or channels page.
- Owner to test "Start Videos Paused" (now on the settings page, on by default): opened videos pause once they start, ads still play.
- Owner to upload `assets/og-image.png` as the repo social preview (GitHub Settings > Social preview; no API for it) and to try the resume-on-click in a browser.
- Owner to reload the extension and confirm the green player icon (not yet seen in a browser).

## Next steps

**Decide the name first:** the owner wants to explore "YouTube Shelf" instead of WatchShelf. Settle it before renaming the folder or the GitHub repo, so that happens once. To weigh up: YouTube's branding guidelines (written for apps using its API, which this one doesn't) say not to put "YouTube" in an app name, a "TubeShelf" playlist extension already exists, and "YouTube Shelf" itself hasn't been checked for clashes.

**Before any push:** GitHub has two README commits from 2026-12-12 (`63bcc9f` shared README layout, `be9f4b7` header image and badges) that this copy lacks, and `README.md` conflicts. Merge `origin/main`, keep GitHub's layout, and bring in the WatchShelf name, channel groups and settings page text. Check whether `.github/readme-header.webp` shows the old name. Never force-push over them.

Finish the rename to WatchShelf. The in-app name, README and banner are done; the folder and the GitHub repo still have the old name. Walk the owner through this, in order:

1. **Export first.** Toolbar icon -> Export, then check the file lists the video marks and groups. Chrome gives an unpacked extension its ID from its folder path, so a renamed folder loads as a new extension with empty storage.
2. Close the editor and any Claude session in the folder, then rename the folder. Claude Code keys its sessions and memory to the folder path, so start a new session there; this file carries the context.
3. In `chrome://extensions`, Load unpacked from the renamed folder, open settings and Import the exported file. Compare the counts with the old copy before removing the old entry: removing it deletes its data.
4. Open /feed/channels once so the channel list is saved again, and set "Start Videos Paused" again if it was off (neither is in the export).
5. Rename the GitHub repo (ask first), then update `git remote set-url origin`, the repo description and the social preview image.
6. Optional: add a `key` to the manifest so the extension ID no longer depends on the folder path. It changes the ID once, so do it before step 3 or not at all.

Other:

- Verify an ad ending doesn't auto-mark.

## Session log

- 2026-12-20 (evening): Renamed to WatchShelf (the old name clashed with existing Chrome extensions, and YouTube's branding rules discourage "YouTube" in app names). Saved Timestamps moved to its own button at the top of the settings sidebar. Banner image remade.

- 2026-12-20 (later): Owner confirmed the groups work and approved showing their real channels in `Subscribtion Feed.png` (retaken). Settings page redesigned from a long page into a sidebar plus full-window workspace; checked in Chromium in dark, light and phone width, and with 14 groups.

- 2026-12-20: Channel groups and settings page, replacing the popup (`scripting` permission dropped). Checked by driving the real extension in Playwright's Chromium with a stand-in channels page (import, chips, search, group editing, export, phone width), and by trying the bar and compact-row CSS on the owner's live channels page. Importing a groups-only file left all marks identical.

- 2026-11-20 (later): Owner confirmed both fixes below work. Added the "Start Videos Paused" popup switch (`setting:startPaused`, default on) and `startPaused` in `content.js`; syntax-checked only, owner testing it.

- 2026-11-20: Two fixes in `content.js`. (1) Skipping to the end now auto-marks: YouTube sets `.ended-mode` without the `<video>` firing `ended` (seen live: End key left `video.ended` false at 5.8 s of 19 s), so `autoMark` also watches the player's class. (2) Left-clicking a timestamped card on /videos now resumes: YouTube's in-page navigation drops the `&t=` (seen live), so `resume` seeks the player after it opens. Both checked by running the same logic in a live YouTube tab; owner to reload and confirm with the real extension.

- 2026-11-06 (later): Saved-timestamps panel on /feed/history (`historyPanel` in `content.js`), so the list is reachable with the extension unpinned. Title fetch and list sorting moved to `shared.js` for reuse by the popup. First placed in the right sidebar; the owner wanted it in the empty main column (they keep watch history off), so it is now a card grid there and YouTube's "no videos" message is hidden. Checked in the owner's Chrome with 4 saved videos; remove button not clicked. Added `screenshots/Watch History.png` to the README.

- 2026-11-06: Resume-on-click for timestamped cards on /videos (`badges.resumeLinks`, syntax-checked only). GitHub SEO: README title and intro, repo description and topics, OG image.

- 2026-10-30 (later): Added an MIT `LICENSE` (Abdul Khan, 2026) with a License section in `README.md`; screenshots table is now 2x2 so the images render larger.

- 2026-10-30: Added a Screenshots table to `README.md` (four images from `screenshots/`, including the toolbar popup) and listed the folder in its file structure.

- 2026-10-29 (later): Owner confirmed auto-mark and the channel pills work. Player button now turns light green (`.ytwm-watched`, set by `playerMenu.paintButton`) when the video is watched. Channel pills are purple and absolutely positioned inside `#info-section` (a flex row), because as a flex item they pushed the Subscribed button left.

- 2026-10-29: Added auto-mark on video end and new-video badges on /feed/channels (`channelCheck` in `content.js`, 24h cache under `latest:<@handle>`). Parsing of `ytInitialData` was checked against @mkbhd; syntax-checked only, UI untouched by a browser run.
- 2026-10-22: Fixed the player button vanishing when a video ends. The menu now auto-opens on the `ended` event. The button's overlay container is forced visible under `.ended-mode`, with explicit top-right positioning (forcing `display: block` had moved it to the top-left). Confirmed working by the owner. Added AGENTS.md and this tracker.

## Earlier history

Popup and content scripts were refactored for readability, then gained collapsible saved timestamps with a count badge, button accessibility improvements, and a fix to show the icon on the /videos page.
