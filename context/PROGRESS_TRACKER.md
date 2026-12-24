# Progress Tracker

Running record of where this project stands, for AI agents and the owner picking up a new session.
Update it after any meaningful change: refresh "Current state", "In progress" and "Next steps",
and add a dated entry at the top of the session log. When old entries stop being useful, collapse
them into the "Earlier history" paragraph instead of deleting them.

## Current state

- Mark watched / save timestamp / clear, from an in-player menu (button in the player's top-right).
- Badges ("✓ Marked Watched", "⏱ Watched Till m:ss") on channel /videos tabs.
- Settings page (toolbar icon): channel groups, Start Videos Paused, saved timestamps, import/export as JSON. The popup is gone.
- `/feed/channels` has status chips (All, New Videos with a count, Watched), a styled group dropdown, a search box and compact rows.
- Excluded channels (settings page) never show or count under New Videos, but keep their normal group.
- When a video ends (or is skipped to the end), it is auto-marked watched (overwriting a saved timestamp), the player menu opens automatically and the player button stays visible and correctly placed.
- `/feed/channels` shows "● New video" / "✓ Up to date" per channel, from each channel's latest video, rechecked once the last check is over an hour old.
- The player button turns light green while the current video is marked watched.
- Clicking a timestamped video on a /videos tab resumes at the saved time (links get `&t=Ns`).
- `/feed/history` shows a "Saved timestamps" card grid (thumbnail with time badge, title, resume time, hover remove button) in the main column; YouTube's empty-history message is hidden.
- Repo SEO: keyworded README title/intro, GitHub description and topics, `assets/og-image.png` (1280x640).
- Version 1.4.0.

## In progress

- Owner to reload the extension and pick the channels to exclude (added 2026-12-24, not yet released).
- Owner reloaded the extension; the new channels page filters run on their live page (checked 2026-12-20, and `screenshots/Subscribtion Feed.png` retaken from it).
- The owner may ask for more changes to the settings page or channels page.
- Owner to test "Start Videos Paused" (now on the settings page, on by default): opened videos pause once they start, ads still play.
- Owner to upload `assets/og-image.png` as the repo social preview (GitHub Settings > Social preview; no API for it) and to try the resume-on-click in a browser.
- Owner to reload the extension and confirm the green player icon (not yet seen in a browser).

## Next steps

Finish the rename to YouTube Shelf. The app, docs, banner, local folder and GitHub repo (`AbdulDevHub/YouTube-Shelf`) are done. Left:

1. Confirm the extension is loaded from the renamed folder with all marks and groups. Chrome gives an unpacked extension its ID from its folder path, so a new folder loads with empty storage: export from the old entry, import into the new one, compare counts, and only then remove the old entry (removing it deletes its data). "Start Videos Paused" isn't in the export.
2. Upload `assets/og-image.png` as the repo social preview (GitHub Settings > Social preview). Release v1.4.0 (`youtube-shelf-extension.zip`, made with `git archive` of the extension files) is the latest.
3. Known and accepted: YouTube's branding guidelines say not to put "YouTube" in an app name, which could matter for a Chrome Web Store listing.

Other:

- Verify an ad ending doesn't auto-mark.

## Session log

- 2026-12-24 (later): `/feed/channels` shows all of last visit's results at once, then refreshes the outdated ones in the background (before, each saved result waited in the fetch queue). Tested in Chromium on a stand-in page with slow fetches.

- 2026-12-24: Added excluded channels (`excluded` storage key, Exclude button and Excluded view on the settings page, Excluded in the channels page dropdown, included in export/import). Tested with the real extension in Chromium on a stand-in channels page: live updates, counts, group plus status, search, export/import, phone width.

- 2026-12-20 (late): Merged GitHub's README layout (header image, badges) with this copy's text, remade `.github/readme-header.webp` with the new name, pushed to `AbdulDevHub/YouTube-Shelf`, and published release v1.4.0.

- 2026-12-20 (night): Owner chose the name YouTube Shelf; replaced WatchShelf in the app, README, banner and settings screenshot. Group chips on /feed/channels became a dropdown, next to new status chips based on each channel's newest video. A Watching chip and pill were tried and dropped the same day (the history page covers it). The page opens on New Videos, and picking a group shows the whole group. The new-video check now reuses answers for 1 hour instead of 24 (a settings option for it was tried and dropped: too much space). Tested with the real extension in Chromium on a stand-in page (statuses, status plus group, live updates, deleted group, keyboard, phone width); on the owner's live page only the bar's look was previewed.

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
