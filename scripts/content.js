// Adds "✓ Watched" / "⏱ m:ss" badges to the views/date row of video cards on a
// channel's /videos tab, an in-player menu on watch pages for marking videos, and group filters
// on the channels page.
// Depends on scripts/shared.js (global YTWM).
;(() => {
  "use strict"

  // ----------------------------- GLOBAL VARIABLES -----------------------------
  const { PREFIX, label, describe, ACTIONS, icon, fmt, loadAll, readPlayerTime, applyAction } = YTWM
  const { savedTimestamps, loadTitle, SETTINGS, loadSetting } = YTWM
  const { GROUPS_KEY, EXCLUDED_KEY, groups: groupStore } = YTWM

  const preferences = {
    scanDelayMs: 100, // debounce between DOM changes and a re-scan
    flashMs: 1800, // how long a confirmation stays in the menu status line
    channelCacheMs: 60 * 60 * 1000, // how long a channel's latest video id is reused (owner: 1 hour)
    channelSettleMs: 1500, // how long the subscription list must stay unchanged before it's saved
    channelConcurrency: 3, // simultaneous /videos page fetches on the channels feed
    resumeWindowMs: 2 * 60 * 1000, // how long a clicked card's resume waits (covers pre-roll ads)
    resumeMaxSeeks: 3, // seek attempts before giving up, in case YouTube resets the time
  }

  const state = {
    marks: new Map(), // videoId -> mark
    loaded: null, // promise: marks, groups and excluded channels have been read from storage
    scanTimer: null,
    hasBadges: false, // true if badges were injected and need cleanup when leaving their page
    menu: null, // { el, id, status, flash, flashTimer } while the player menu is open
    marking: new Set(), // video ids with an auto-mark save in flight
    titles: new Map(), // videoId -> title, for the history panel
    resume: null, // { id, t, until, seeks } after clicking a timestamped card on /videos
    endWatch: { player: null, observer: null }, // watches #movie_player for .ended-mode
    startPaused: SETTINGS.startPaused.fallback, // settings toggle: opened videos don't autoplay
    holdPause: null, // id of the just-opened video to pause once it starts playing
    channels: {
      latest: new Map(), // "@handle" -> id of the channel's newest video
      requested: new Set(), // handles already queued during this visit to /feed/channels
      queue: [],
      active: 0,
    },
    groups: [], // [{ name, handles }] from the settings page
    excluded: new Set(), // handles kept out of New Videos, also from the settings page
    filter: { status: "new", group: "all" }, // see CHANNEL_FILTERS and channelGroups.groupOptions
    channelSave: { signature: null, timer: null }, // pending save of the list for the settings page
  }

  // No cached `elements`: YouTube rebuilds its DOM on navigation, so lookups stay on demand
  const BUTTON_ID = "ytwm-player-btn"
  const STYLE_ID = "ytwm-style"
  const PANEL_ID = "ytwm-history-panel"
  const BAR_ID = "ytwm-channel-bar"
  const CHANNELS_PAGE = 'ytd-browse[page-subtype="subscriptions-channels"]'
  // Chips on /feed/channels. A channel's status comes from its newest video (channelCheck.statusOf).
  const CHANNEL_FILTERS = [
    { status: "all", label: "All" },
    { status: "new", label: "New Videos" },
    { status: "watched", label: "Watched" },
  ]
  const CHANNEL_PILLS = { new: "● New video", watched: "✓ Up to date" }
  const LATEST_PREFIX = "latest:" // storage key: latest:<@handle> -> { id, at }

  const SELECTORS = {
    card: "yt-lockup-view-model, ytd-grid-video-renderer, ytd-rich-grid-media",
    row: ".ytContentMetadataViewModelMetadataRow, #metadata-line",
    text: ".ytContentMetadataViewModelMetadataText, span.inline-metadata-item",
    delimiter: ".ytContentMetadataViewModelDelimiter",
    badge: "[data-ytwm], [data-ytwm-sep], [data-ytwm-chan]",
    channelRow: `${CHANNELS_PAGE} ytd-channel-renderer`, // not the channels in search results
    channelsMain: `${CHANNELS_PAGE} ytd-section-list-renderer`,
    historyMain: 'ytd-browse[page-subtype="history"] #primary',
  }

  const STYLES = `
    #${BUTTON_ID} {
      width: 36px; height: 36px; padding: 0; margin: 0;
      border: 0; background: transparent; cursor: pointer; vertical-align: middle;
      color: #fff; opacity: 0.75; transition: opacity 0.1s cubic-bezier(0, 0, 0.2, 1);
    }
    #${BUTTON_ID}.ytwm-watched { color: #7ee787; } /* light green: this video is marked watched */
    #${BUTTON_ID}:hover,
    #movie_player:has(.ytwm-menu) #${BUTTON_ID},
    #movie_player.ended-mode #${BUTTON_ID} { opacity: 1; }
    #${BUTTON_ID} svg { display: block; width: 100%; height: 100%; }

    /* Hide with the rest of the player controls, except while the menu is open or the video has ended. */
    .ytp-autohide:not(:has(.ytwm-menu), .ended-mode) #${BUTTON_ID},
    .ytp-user-idle:not(:has(.ytwm-menu), .ended-mode) #${BUTTON_ID} { opacity: 0 !important; pointer-events: none !important; }
    #movie_player:is(.ended-mode, :has(.ytwm-menu)) .ytp-chrome-top {
      display: flex !important; opacity: 1 !important; visibility: visible !important;
    }
    /* The button lives in the overlays container, which YouTube hides once the video ends. */
    #movie_player.ended-mode :is(.ytp-overlays-container, .ytp-overlay-top-right, .ytp-chrome-top-buttons) {
      display: block !important; opacity: 1 !important; visibility: visible !important;
    }
    #movie_player.ended-mode .ytp-overlays-container { z-index: 70 !important; }
    #movie_player.ended-mode .ytp-overlay-top-right {
      position: absolute !important; top: 0 !important; right: 0 !important; left: auto !important;
    }
    #movie_player.ended-mode .ytp-chrome-top-buttons { display: flex !important; justify-content: flex-end; }
    #movie_player.ended-mode #${BUTTON_ID} {
      display: inline-block !important; visibility: visible !important; pointer-events: auto !important;
    }

    .ytwm-menu {
      position: absolute; top: 52px; right: 16px; z-index: 999999999;
      display: flex; flex-direction: column; gap: 8px;
      width: 148px; padding: 10px;
      border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 14px;
      background: rgba(28, 28, 28, 0.92); backdrop-filter: blur(12px);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
      color: #fff; font: 500 12px/1.3 Roboto, Arial, sans-serif;
      cursor: default; user-select: none;
      animation: ytwm-pop 0.12s ease-out;
    }
    @keyframes ytwm-pop { from { opacity: 0; transform: translateY(-4px); } }
    @media (prefers-reduced-motion: reduce) { .ytwm-menu { animation: none; } }

    .ytwm-status { min-height: 1.3em; padding: 0 2px; color: rgba(255, 255, 255, 0.72); }
    .ytwm-actions { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    .ytwm-act {
      display: grid; place-items: center; height: 32px; padding: 0;
      border: 0; border-radius: 10px; cursor: pointer;
      background: rgba(255, 255, 255, 0.1); color: #fff;
      transition: background 0.12s, color 0.12s;
    }
    .ytwm-act svg { width: 20px; height: 20px; }
    .ytwm-act:hover:not(:disabled) { background: rgba(255, 255, 255, 0.2); }
    .ytwm-act.ytwm-on { background: #fff; color: #0f0f0f; }
    .ytwm-act.ytwm-on:hover:not(:disabled) { background: #e8e8e8; }
    .ytwm-act.ytwm-danger { color: #ff7b7b; }
    .ytwm-act.ytwm-danger:hover:not(:disabled) { background: rgba(255, 90, 90, 0.22); }
    .ytwm-act:disabled { opacity: 0.35; cursor: default; }
    .ytwm-act:focus-visible { outline: 2px solid #3ea6ff; outline-offset: 2px; }

    /* Out of the flow, so the pill doesn't take width from the Subscribed button beside it. */
    #info-section:has(> .ytwm-chan) { position: relative; }
    .ytwm-chan {
      position: absolute; top: 6px; right: 0; padding: 2px 8px;
      border-radius: 10px; font: 500 12px/1.5 Roboto, Arial, sans-serif;
    }
    .ytwm-chan-new { background: #8b5cf6; color: #fff; }
    .ytwm-chan-watched { color: var(--yt-spec-text-secondary, #aaa); padding-left: 0; }

    /* /feed/channels: compact rows, with the new-video pill beside the Subscribed button */
    ${CHANNELS_PAGE} ytd-channel-renderer { margin-bottom: 8px !important; }
    ${CHANNELS_PAGE} ytd-channel-renderer[data-ytwm-hidden] { display: none !important; }
    ${CHANNELS_PAGE} ytd-channel-renderer #avatar-section { min-width: 0 !important; }
    ${CHANNELS_PAGE} ytd-channel-renderer :is(#avatar-section, #avatar-section > a, #avatar, yt-img-shadow, #avatar img) {
      width: 48px !important; height: 48px !important;
    }
    ${CHANNELS_PAGE} ytd-channel-renderer #description { display: none; }
    ${CHANNELS_PAGE} ytd-channel-renderer #info { padding: 0 108px 0 0; }
    ${CHANNELS_PAGE} ytd-channel-renderer #channel-title { margin: 0; }
    ${CHANNELS_PAGE} ytd-channel-renderer #metadata { margin: 0; }
    ${CHANNELS_PAGE} ytd-channel-renderer :is(#buttons, #subscribe-button) { padding: 0 !important; }
    ${CHANNELS_PAGE} .ytwm-chan { top: 50%; right: 174px; transform: translateY(-50%); white-space: nowrap; }

    /* /feed/channels: search, status chips and group dropdown above the list */
    #${BAR_ID} {
      --ytwm-fg: #0f0f0f; --ytwm-muted: #606060; --ytwm-bg: #fff; --ytwm-menu: #fff; --ytwm-chip: rgba(0, 0, 0, 0.05);
      --ytwm-chip-hover: rgba(0, 0, 0, 0.1); --ytwm-field: #8a8a8a; --ytwm-focus: #065fd4;
      display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin: 24px 0 0;
      color: var(--ytwm-fg); font: 500 14px/20px Roboto, Arial, sans-serif;
    }
    html[dark] #${BAR_ID} {
      --ytwm-fg: #f1f1f1; --ytwm-muted: #aaa; --ytwm-bg: #0f0f0f; --ytwm-menu: #282828; --ytwm-chip: rgba(255, 255, 255, 0.1);
      --ytwm-chip-hover: rgba(255, 255, 255, 0.2); --ytwm-field: #757575; --ytwm-focus: #3ea6ff;
    }
    #${BAR_ID} [hidden] { display: none !important; }
    #${BAR_ID} .ytwm-search { position: relative; flex: 1 1 200px; }
    #${BAR_ID} .ytwm-search svg {
      position: absolute; top: 10px; left: 12px; width: 20px; height: 20px;
      color: var(--ytwm-muted); pointer-events: none;
    }
    #${BAR_ID} input {
      box-sizing: border-box; width: 100%; height: 40px; margin: 0; padding: 0 12px 0 40px;
      border: 1px solid var(--ytwm-field); border-radius: 20px; background: transparent;
      color: inherit; font: 400 14px/20px Roboto, Arial, sans-serif;
    }
    #${BAR_ID} input::placeholder { color: var(--ytwm-muted); opacity: 1; }
    #${BAR_ID} .ytwm-filters { display: flex; flex-wrap: wrap; gap: 8px; flex: 1 0 100%; }
    #${BAR_ID} .ytwm-chips { display: flex; flex-wrap: wrap; gap: 8px; }
    #${BAR_ID} button {
      display: inline-flex; align-items: center; gap: 8px; min-height: 36px; margin: 0; padding: 0 12px;
      border: 0; border-radius: 8px; background: var(--ytwm-chip); color: inherit; font: inherit; cursor: pointer;
    }
    #${BAR_ID} button:hover { background: var(--ytwm-chip-hover); }
    #${BAR_ID} button[aria-pressed="true"] { background: var(--ytwm-fg); color: var(--ytwm-bg); }
    #${BAR_ID} .ytwm-select { position: relative; max-width: 100%; }
    #${BAR_ID} .ytwm-select svg {
      position: absolute; top: 9px; right: 10px; width: 18px; height: 18px; pointer-events: none;
    }
    #${BAR_ID} select {
      appearance: none; height: 36px; max-width: 100%; margin: 0; padding: 0 36px 0 12px;
      border: 0; border-radius: 8px; background: var(--ytwm-chip); color: inherit; font: inherit;
      text-overflow: ellipsis; cursor: pointer;
    }
    #${BAR_ID} select:hover { background: var(--ytwm-chip-hover); }
    #${BAR_ID} .ytwm-select[data-on] { color: var(--ytwm-bg); }
    #${BAR_ID} .ytwm-select[data-on] select { background: var(--ytwm-fg); }
    #${BAR_ID} option { background: var(--ytwm-menu); color: var(--ytwm-fg); }
    /* Chrome 135+ lets the open list be styled too; older versions keep the system list */
    @supports (appearance: base-select) {
      #${BAR_ID} select, #${BAR_ID} select::picker(select) { appearance: base-select; }
      #${BAR_ID} select { display: inline-flex; align-items: center; }
      #${BAR_ID} select::picker-icon { display: none; }
      #${BAR_ID} select::picker(select) {
        box-sizing: border-box; min-width: max(200px, anchor-size(width)); max-height: 60vh;
        margin: 6px 0; padding: 6px; border: 1px solid var(--ytwm-chip-hover); border-radius: 12px;
        background: var(--ytwm-menu); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
      }
      #${BAR_ID} option {
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        min-height: 36px; padding: 0 12px; border-radius: 8px; outline: none; cursor: pointer;
      }
      #${BAR_ID} option:is(:hover, :focus) { background: var(--ytwm-chip-hover); }
      #${BAR_ID} option:focus-visible { outline: 2px solid var(--ytwm-focus); outline-offset: -2px; }
      #${BAR_ID} option::checkmark { order: 1; }
    }
    #${BAR_ID} :is(button, input, select):focus-visible { outline: 2px solid var(--ytwm-focus); outline-offset: 2px; }
    #${BAR_ID} .ytwm-new {
      min-width: 8px; padding: 0 6px; border-radius: 10px; background: #7c3aed; color: #fff;
      font-size: 12px; text-align: center; font-variant-numeric: tabular-nums;
    }
    #${BAR_ID} .ytwm-edit { min-height: 40px; border-radius: 20px; padding: 0 16px 0 12px; }
    #${BAR_ID} .ytwm-edit svg { width: 20px; height: 20px; }
    #${BAR_ID} .ytwm-empty { flex: 1 0 100%; margin: 12px 0; color: var(--ytwm-muted); font-weight: 400; }

    /* Main column of /feed/history: a grid of cards styled like YouTube's own video grid */
    #${PANEL_ID} {
      margin: 24px 0 32px;
      color: var(--yt-spec-text-primary, #f1f1f1); font: 400 14px/1.4 Roboto, Arial, sans-serif;
    }
    #${PANEL_ID} h2 {
      display: flex; align-items: center; gap: 10px; margin: 0 0 16px;
      font: 700 20px/28px Roboto, Arial, sans-serif;
    }
    #${PANEL_ID} h2 svg { width: 24px; height: 24px; }
    #${PANEL_ID} .ytwm-count {
      padding: 0 8px; border-radius: 10px; background: #8b5cf6; color: #fff;
      font: 500 13px/20px Roboto, Arial, sans-serif;
    }
    #${PANEL_ID} ul {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 24px 16px;
      list-style: none; margin: 0; padding: 0;
    }
    #${PANEL_ID} li { position: relative; min-width: 0; }
    #${PANEL_ID} a { display: flex; flex-direction: column; gap: 10px; color: inherit; text-decoration: none; }
    #${PANEL_ID} .ytwm-thumb {
      position: relative; aspect-ratio: 16 / 9; border-radius: 12px; overflow: hidden; background: #000;
    }
    #${PANEL_ID} img { width: 100%; height: 100%; object-fit: cover; transition: transform 0.2s; }
    #${PANEL_ID} a:hover img { transform: scale(1.03); }
    #${PANEL_ID} .ytwm-time {
      position: absolute; right: 8px; bottom: 8px; padding: 2px 6px; border-radius: 6px;
      background: rgba(0, 0, 0, 0.8); color: #fff; font: 500 12px/18px Roboto, Arial, sans-serif;
    }
    #${PANEL_ID} .ytwm-title {
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
      font: 500 16px/22px Roboto, Arial, sans-serif;
    }
    #${PANEL_ID} .ytwm-at { margin-top: -6px; color: var(--yt-spec-text-secondary, #aaa); }
    #${PANEL_ID} .ytwm-remove {
      position: absolute; top: 8px; right: 8px; display: grid; place-items: center;
      width: 32px; height: 32px; padding: 0; border: 0; border-radius: 50%; cursor: pointer;
      background: rgba(0, 0, 0, 0.75); color: #fff; opacity: 0; transition: opacity 0.12s;
    }
    #${PANEL_ID} li:hover .ytwm-remove, #${PANEL_ID} .ytwm-remove:focus-visible { opacity: 1; }
    #${PANEL_ID} .ytwm-remove:hover { background: #cc2b2b; }
    #${PANEL_ID} .ytwm-remove svg { width: 18px; height: 18px; }
    #${PANEL_ID} .ytwm-none { color: var(--yt-spec-text-secondary, #aaa); }
    /* Hide YouTube's "This list has no videos." (watch history off) below the saved grid */
    #primary:has(> #${PANEL_ID}) ytd-item-section-renderer ytd-message-renderer { display: none; }
  `

  // ----------------------------- UTILITIES -----------------------------
  const utils = {
    isVideosTab: () => /\/videos\/?$/.test(location.pathname),

    isChannelsFeed: () => location.pathname === "/feed/channels",

    isHistoryFeed: () => location.pathname === "/feed/history",

    currentVideoId: () => new URLSearchParams(location.search).get("v"),

    // The watch page's player, never an inline preview
    mainPlayer: () => document.querySelector("ytd-watch-flexy #movie_player"),

    // True once the watch page has switched to this video (the URL changes first)
    pageShows: (id) => document.querySelector("ytd-watch-flexy")?.getAttribute("video-id") === id,

    adShowing: () => !!document.querySelector("#movie_player.ad-showing"),
  }

  // ----------------------------- SAVED MARKS -----------------------------
  const savedMarks = {
    // A falsy mark means the video was cleared
    update(id, mark) {
      if (mark) state.marks.set(id, mark)
      else state.marks.delete(id)
    },
  }

  // ----------------------------- BADGES -----------------------------
  const badges = {
    videoIdOf(card) {
      const link = card.querySelector('a[href*="/watch?v="]')
      if (!link) return null
      try {
        return new URL(link.getAttribute("href"), location.origin).searchParams.get("v")
      } catch {
        return null
      }
    },

    clear(root) {
      root.querySelectorAll(SELECTORS.badge).forEach((node) => node.remove())
    },

    // Point the card's watch links at the saved timestamp (&t=Ns), like the saved lists do, so
    // clicking (or middle-clicking) a card resumes there. Links are restored when the mark goes.
    resumeLinks(card, mark) {
      const seconds = mark?.s === "t" ? Math.floor(mark.t) : null
      card.querySelectorAll('a[href*="/watch?v="]').forEach((link) => {
        try {
          const url = new URL(link.getAttribute("href"), location.origin)
          if (seconds) {
            if (url.searchParams.get("t") === `${seconds}s`) return
            url.searchParams.set("t", `${seconds}s`)
            link.dataset.ytwmResume = "1"
          } else if (link.dataset.ytwmResume) {
            url.searchParams.delete("t")
            delete link.dataset.ytwmResume
          } else {
            return
          }
          link.setAttribute("href", url.pathname + url.search)
        } catch {
          // malformed href: leave it alone
        }
      })
    },

    render(card) {
      const id = badges.videoIdOf(card)
      const mark = id ? state.marks.get(id) : null
      badges.resumeLinks(card, mark)

      const rows = card.querySelectorAll(SELECTORS.row)
      const row = rows[rows.length - 1] // views/date row is the last metadata row
      if (!row) return

      const want = mark ? label(mark, true) : null

      const existing = row.querySelector("[data-ytwm]")
      if (existing && existing.dataset.ytwm === want) return // already correct
      if (!existing && !want) return

      badges.clear(row)
      if (!want) return

      const texts = row.querySelectorAll(SELECTORS.text)
      const last = texts[texts.length - 1]
      const delimiter = row.querySelector(SELECTORS.delimiter)

      // Clone YouTube's own date span so the badge inherits its font, size and color.
      const span = last ? last.cloneNode(false) : document.createElement("span")
      span.removeAttribute("aria-label")
      span.textContent = want
      span.dataset.ytwm = want

      if (delimiter) {
        const separator = delimiter.cloneNode(true)
        separator.dataset.ytwmSep = "1"
        row.append(separator)
      } else {
        span.style.marginInlineStart = "0.5em"
      }
      row.append(span)
      state.hasBadges = true
    },
  }

  // ----------------------------- CHANNEL CHECK -----------------------------
  // On /feed/channels, tags each subscribed channel as "New video" when its newest video has no
  // mark. The newest video comes from the channel's /videos page. Last visit's answers all show at
  // once, and those older than preferences.channelCacheMs are then fetched again.
  const channelCheck = {
    handleOf(row) {
      const href = row.querySelector("a#main-link")?.getAttribute("href") || ""
      return href.match(/^\/(@[^/?#]+)/)?.[1] || null
    },

    // Id of the first video in the /videos grid (newest first), or null if it can't be found
    async fetchLatest(handle) {
      try {
        const res = await fetch(`/${handle}/videos`, { credentials: "include" })
        if (!res.ok) return null
        const json = (await res.text()).match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});<\/script>/)
        if (!json) return null
        const tabs = JSON.parse(json[1]).contents.twoColumnBrowseResultsRenderer.tabs
        const grid = tabs.find((tab) => tab.tabRenderer?.selected).tabRenderer.content.richGridRenderer
        const first = grid.contents.find((item) => item.richItemRenderer)
        const id = first.richItemRenderer.content.lockupViewModel.contentId
        return /^[\w-]{11}$/.test(id) ? id : null
      } catch {
        return null
      }
    },

    // Shows every saved answer in one go, then queues a fetch for the missing and outdated ones
    async request(handles) {
      const channels = state.channels
      const [stored] = await Promise.all([
        chrome.storage.local.get(handles.map((handle) => LATEST_PREFIX + handle)),
        state.loaded, // without marks and exclusions, saved answers would flash as new
      ])
      for (const handle of handles) {
        if (!channels.requested.has(handle)) continue // left the page meanwhile
        const cached = stored[LATEST_PREFIX + handle]
        if (cached?.id) channels.latest.set(handle, cached.id)
        const fresh = cached?.id && Date.now() - cached.at < preferences.channelCacheMs
        if (!fresh && !channels.queue.includes(handle)) channels.queue.push(handle)
      }
      channelCheck.pump()
      scanner.schedule()
    },

    // A failed fetch returns null, which leaves the saved answer in place
    async refresh(handle) {
      const id = await channelCheck.fetchLatest(handle)
      if (!id) return
      state.channels.latest.set(handle, id)
      await chrome.storage.local.set({ [LATEST_PREFIX + handle]: { id, at: Date.now() } })
    },

    pump() {
      const channels = state.channels
      while (channels.active < preferences.channelConcurrency && channels.queue.length) {
        const handle = channels.queue.shift()
        channels.active++
        channelCheck.refresh(handle).finally(() => {
          channels.active--
          scanner.schedule()
          channelCheck.pump()
        })
      }
    },

    reset() {
      const channels = state.channels
      channels.latest.clear()
      channels.requested.clear()
      channels.queue.length = 0
    },

    // "new" | "watched" (marked watched or a saved timestamp), or null while the newest video isn't
    // known
    statusOf(handle) {
      const id = state.channels.latest.get(handle)
      if (!id) return null
      return state.marks.has(id) ? "watched" : "new"
    },

    render(row, handle) {
      const section = row.querySelector("#info-section")
      if (!section) return
      const want = channelCheck.statusOf(handle)
      const existing = section.querySelector("[data-ytwm-chan]")
      if (existing?.dataset.ytwmChan === want) return
      existing?.remove()
      if (!want) return

      const badge = document.createElement("span")
      badge.className = `ytwm-chan ytwm-chan-${want}`
      badge.dataset.ytwmChan = want
      badge.textContent = CHANNEL_PILLS[want]
      section.append(badge)
      state.hasBadges = true
    },

    scan() {
      const added = []
      document.querySelectorAll(SELECTORS.channelRow).forEach((row) => {
        const handle = channelCheck.handleOf(row)
        if (!handle) return
        if (!state.channels.requested.has(handle)) {
          state.channels.requested.add(handle)
          added.push(handle)
        }
        channelCheck.render(row, handle)
      })
      if (added.length) channelCheck.request(added)
    },
  }

  // ----------------------------- CHANNEL GROUPS -----------------------------
  // On /feed/channels, a bar above the list filters it by watch status (chips) and by group (a
  // dropdown of the groups made on the settings page), or by search. Rows are only hidden, never
  // moved, so YouTube's own list stays intact.
  const channelGroups = {
    // Dropdown choices; the "g:" prefix keeps a group named "all" or "none" apart from the fixed ones
    groupOptions: () => [
      { value: "all", label: "All Groups" },
      ...state.groups.map(({ name }) => ({ value: "g:" + name, label: name })),
      { value: "none", label: "Ungrouped" },
      ...(state.excluded.size ? [{ value: "excluded", label: "Excluded" }] : []),
    ],

    inGroup(handle, value) {
      if (value === "all") return true
      if (value === "excluded") return state.excluded.has(handle)
      const group = state.groups.find(({ handles }) => handles.includes(handle))
      return value === "none" ? !group : !!group && value === "g:" + group.name
    },

    // New Videos leaves excluded channels out, unless the Excluded group itself is picked
    hasStatus(handle, { status, group }) {
      if (status === "all") return true
      if (status === "new" && group !== "excluded" && state.excluded.has(handle)) return false
      return channelCheck.statusOf(handle) === status
    },

    // Touch the DOM only on a real change, or the scanner's observer would re-run forever
    setText(el, text) {
      if (el.textContent !== text) el.textContent = text
    },

    remove() {
      document.getElementById(BAR_ID)?.remove()
      state.filter = { status: "new", group: "all" }
      clearTimeout(state.channelSave.timer)
      state.channelSave.signature = null
    },

    createBar() {
      const bar = document.createElement("section")
      bar.id = BAR_ID
      bar.setAttribute("aria-label", "Filter channels")
      bar.innerHTML = `
        <div class="ytwm-search">${icon("search")}
          <input type="search" placeholder="Search your channels" aria-label="Search your channels" autocomplete="off">
        </div>
        <button type="button" class="ytwm-edit">${icon("settings")}<span>Edit Groups</span></button>
        <div class="ytwm-filters">
          <div class="ytwm-chips" role="group" aria-label="Watch status"></div>
          <div class="ytwm-select"><select aria-label="Channel group"></select>${icon("down")}</div>
        </div>
        <p class="ytwm-empty" role="status" hidden></p>`
      const input = bar.querySelector("input")
      input.addEventListener("input", channelGroups.render)
      input.addEventListener("keydown", (e) => e.stopPropagation()) // not a YouTube shortcut
      bar.querySelector(".ytwm-edit").addEventListener("click", () => {
        chrome.runtime.sendMessage({ type: "openSettings" })
      })
      bar.querySelector(".ytwm-chips").append(...CHANNEL_FILTERS.map(channelGroups.createChip))
      const select = bar.querySelector("select")
      // Picking a group shows all of it; a chip clicked afterwards narrows that group
      select.addEventListener("change", () => {
        channelGroups.setFilter({ group: select.value, status: "all" })
      })
      select.addEventListener("keydown", (e) => e.stopPropagation())
      return bar
    },

    createChip({ status, label }) {
      const chip = document.createElement("button")
      chip.type = "button"
      chip.dataset.status = status
      const name = document.createElement("span")
      name.textContent = label
      chip.append(name)
      if (status === "new") {
        const count = document.createElement("span")
        count.className = "ytwm-new"
        chip.append(count)
      }
      chip.addEventListener("click", () => channelGroups.setFilter({ status }))
      return chip
    },

    setFilter(change) {
      Object.assign(state.filter, change)
      document.querySelector(`#${BAR_ID} input`).value = "" // a search covers every channel
      channelGroups.render()
    },

    renderSelect(bar, current) {
      const options = channelGroups.groupOptions()
      const select = bar.querySelector("select")
      const signature = JSON.stringify(options)
      if (select.dataset.sig !== signature) {
        select.dataset.sig = signature
        select.replaceChildren(...options.map(({ label, value }) => new Option(label, value)))
      }
      if (select.value !== current) select.value = current
      select.parentElement.hidden = !state.groups.length && !state.excluded.size
      select.parentElement.toggleAttribute("data-on", current !== "all")
    },

    render() {
      const main = document.querySelector(SELECTORS.channelsMain)
      const rows = [...document.querySelectorAll(SELECTORS.channelRow)]
      if (!main || !rows.length) return
      let bar = document.getElementById(BAR_ID)
      if (bar?.parentElement !== main) {
        bar?.remove()
        bar = channelGroups.createBar()
        main.prepend(bar)
      }

      // The chosen group may have been renamed or deleted on the settings page
      const hasGroups = state.groups.length || state.excluded.size
      const known = hasGroups ? channelGroups.groupOptions().map(({ value }) => value) : []
      if (!known.includes(state.filter.group)) state.filter.group = "all"

      const query = bar.querySelector("input").value.trim().toLowerCase()
      const active = query ? { status: "all", group: "all" } : state.filter
      const channels = rows.map((row) => ({ row, handle: channelCheck.handleOf(row) }))
      const handles = channels.map(({ handle }) => handle)
      channelGroups.renderSelect(bar, active.group)

      const grouped = handles.filter((handle) => channelGroups.inGroup(handle, active.group))
      bar.querySelectorAll(".ytwm-chips button").forEach((chip) => {
        chip.setAttribute("aria-pressed", String(chip.dataset.status === active.status))
      })
      const newInGroup = { status: "new", group: active.group }
      const fresh = grouped.filter((handle) => channelGroups.hasStatus(handle, newInGroup)).length
      const count = bar.querySelector(".ytwm-new")
      channelGroups.setText(count, String(fresh))
      count.hidden = !fresh

      let shown = 0
      for (const { row, handle } of channels) {
        const text = `${channelGroups.nameOf(row)} ${handle ?? ""}`.toLowerCase()
        const visible = query
          ? text.includes(query)
          : channelGroups.inGroup(handle, active.group) &&
            channelGroups.hasStatus(handle, active)
        row.toggleAttribute("data-ytwm-hidden", !visible)
        if (visible) shown++
      }
      const empty = bar.querySelector(".ytwm-empty")
      empty.hidden = shown > 0
      channelGroups.setText(empty, shown ? "" : channelGroups.emptyReason(query, active, grouped))
    },

    emptyReason(query, { status, group }, grouped) {
      if (query) return `No channels match "${query}".`
      if (!grouped.length) {
        if (group === "none") return "Every channel is in a group."
        return "This group has no channels yet. Use Edit Groups to add some."
      }
      if (state.channels.active || state.channels.queue.length) return "Still checking channels…"
      if (status === "new") {
        const held = grouped.some((handle) => channelCheck.statusOf(handle) === "new")
        if (held) return "No new videos here, apart from channels you excluded."
        return "No new videos here. You're all caught up."
      }
      return "No channels here have their newest video marked."
    },

    nameOf: (row) => row.querySelector("ytd-channel-name #text")?.textContent.trim() || "",

    // Save the subscriptions for the settings page, which can't see YouTube. Waits for the list to
    // settle, and only adds channels while YouTube has more to load, so a half-drawn list never
    // drops any.
    queueSave() {
      const found = new Map()
      for (const row of document.querySelectorAll(SELECTORS.channelRow)) {
        const handle = channelCheck.handleOf(row)
        const src = row.querySelector("#avatar img")?.src || ""
        const avatar = src.startsWith("https://") ? src : "" // loaded lazily, so often empty
        if (handle) found.set(handle, { handle, name: channelGroups.nameOf(row) || handle, avatar })
      }
      const partial = !!document.querySelector(`${CHANNELS_PAGE} ytd-continuation-item-renderer`)
      const signature = JSON.stringify([partial, ...found.values()])
      if (!found.size || signature === state.channelSave.signature) return
      clearTimeout(state.channelSave.timer)
      state.channelSave.signature = signature
      state.channelSave.timer = setTimeout(
        () => channelGroups.saveList(found, partial),
        preferences.channelSettleMs
      )
    },

    async saveList(found, partial) {
      const before = await groupStore.loadChannels()
      for (const old of before) {
        const now = found.get(old.handle)
        if (now) now.avatar ||= old.avatar
        else if (partial) found.set(old.handle, old)
      }
      const list = [...found.values()]
      if (JSON.stringify(list) !== JSON.stringify(before)) await groupStore.saveChannels(list)
    },
  }

  // ----------------------------- HISTORY PANEL -----------------------------
  // On /feed/history, shows saved timestamps as a grid atop the main column (same list as the
  // settings page).
  const historyPanel = {
    remove() {
      document.getElementById(PANEL_ID)?.remove()
    },

    item(id, mark) {
      const li = document.createElement("li")
      const link = document.createElement("a")
      link.href = `/watch?v=${encodeURIComponent(id)}&t=${mark.t}s`
      const thumb = document.createElement("img")
      thumb.src = `https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg`
      thumb.alt = ""
      thumb.loading = "lazy"
      const frame = document.createElement("span")
      frame.className = "ytwm-thumb"
      const time = document.createElement("span")
      time.className = "ytwm-time"
      time.textContent = `⏱ ${fmt(mark.t)}`
      frame.append(thumb, time)
      const title = document.createElement("span")
      title.className = "ytwm-title"
      title.textContent = state.titles.get(id) || "Loading…"
      const at = document.createElement("span")
      at.className = "ytwm-at"
      at.textContent = `Resume at ${fmt(mark.t)}`
      link.append(frame, title, at)

      const remove = document.createElement("button")
      remove.type = "button"
      remove.className = "ytwm-remove"
      remove.title = "Remove saved timestamp"
      remove.setAttribute("aria-label", "Remove saved timestamp")
      remove.innerHTML = icon("trash")
      remove.addEventListener("click", async () => {
        const result = await applyAction("clear", id, async () => ({}))
        savedMarks.update(id, result.mark)
        scanner.schedule()
      })
      li.append(link, remove)

      if (!state.titles.has(id)) {
        loadTitle(id).then((text) => {
          if (text) state.titles.set(id, text)
          title.textContent = text || id
        })
      }
      return li
    },

    // Re-renders only when the saved list changes; the scanner calls this on every DOM change
    render() {
      const main = document.querySelector(SELECTORS.historyMain)
      if (!main) return
      const items = savedTimestamps(state.marks)
      const signature = items.map(([id, mark]) => `${id}@${mark.t}`).join(",")

      let panel = document.getElementById(PANEL_ID)
      if (panel?.parentElement === main && panel.dataset.sig === signature) return
      if (!panel || panel.parentElement !== main) {
        panel?.remove()
        panel = document.createElement("section")
        panel.id = PANEL_ID
        main.prepend(panel)
      }
      panel.dataset.sig = signature

      const heading = document.createElement("h2")
      heading.innerHTML = `${icon("clock")}<span>Saved timestamps</span>`
      if (items.length) {
        const count = document.createElement("span")
        count.className = "ytwm-count"
        count.textContent = items.length
        heading.append(count)
      }
      const list = document.createElement("ul")
      if (items.length) {
        items.forEach(([id, mark]) => list.append(historyPanel.item(id, mark)))
      } else {
        const none = document.createElement("li")
        none.className = "ytwm-none"
        none.textContent = "No saved timestamps yet."
        list.append(none)
      }
      panel.replaceChildren(heading, list)
    },
  }

  // ----------------------------- PLAYER MENU -----------------------------
  const playerMenu = {
    injectStyles() {
      if (document.getElementById(STYLE_ID)) return
      const style = document.createElement("style")
      style.id = STYLE_ID
      style.textContent = STYLES
      document.head.appendChild(style)
    },

    close() {
      if (!state.menu) return
      clearTimeout(state.menu.flashTimer)
      state.menu.el.remove()
      state.menu = null
    },

    paint() {
      if (!state.menu) return
      const mark = state.marks.get(state.menu.id) || null
      state.menu.status.textContent = state.menu.flash ?? describe(mark, true)
      state.menu.el.querySelectorAll(".ytwm-act").forEach((button) => {
        button.classList.toggle("ytwm-on", mark?.s === button.dataset.act) // "w" / "t" match mark.s
        if (button.dataset.act === "clear") button.disabled = !mark
      })
    },

    flash(text) {
      clearTimeout(state.menu.flashTimer)
      state.menu.flash = text
      state.menu.flashTimer = setTimeout(() => {
        if (!state.menu) return
        state.menu.flash = null
        playerMenu.paint()
      }, preferences.flashMs)
    },

    async runAction(actionId) {
      const id = state.menu.id
      const result = await applyAction(actionId, id, async () => readPlayerTime())
      if (result.changed) {
        savedMarks.update(id, result.mark)
        scanner.schedule()
      }
      if (state.menu?.id === id) {
        if (result.message) playerMenu.flash(result.message)
        playerMenu.paint()
      }
    },

    create() {
      playerMenu.close()
      const id = utils.currentVideoId()
      if (!id) return

      const el = document.createElement("div")
      el.className = "ytwm-menu"
      el.innerHTML = `
        <div class="ytwm-status" role="status" aria-live="polite"></div>
        <div class="ytwm-actions">
          ${ACTIONS.map(
            (action) => `
            <button type="button" class="ytwm-act${action.danger ? " ytwm-danger" : ""}"
                    data-act="${action.id}" title="${action.label}" aria-label="${action.label}">${icon(action.icon)}</button>`
          ).join("")}
        </div>`

      state.menu = {
        el,
        id,
        status: el.querySelector(".ytwm-status"),
        flash: null,
        flashTimer: null,
      }

      el.querySelector(".ytwm-actions").addEventListener("click", (e) => {
        const button = e.target.closest(".ytwm-act")
        if (button && !button.disabled) playerMenu.runAction(button.dataset.act)
      })

      // Keep clicks inside the menu from reaching the player (pause / fullscreen).
      ;["click", "dblclick", "mousedown"].forEach((type) => {
        el.addEventListener(type, (e) => e.stopPropagation())
      })

      ;(document.querySelector("#movie_player") || document.body).appendChild(el)
      playerMenu.paint()
    },

    toggle() {
      if (state.menu) playerMenu.close()
      else playerMenu.create()
    },

    // Tint the player button green while the current video is marked watched
    paintButton() {
      const watched = state.marks.get(utils.currentVideoId())?.s === "w"
      document.getElementById(BUTTON_ID)?.classList.toggle("ytwm-watched", watched)
    },

    injectButton() {
      if (!location.pathname.startsWith("/watch")) return
      if (document.getElementById(BUTTON_ID)) return

      const bar = document.querySelector(".ytp-chrome-top-buttons")
      if (!bar) return

      const button = document.createElement("button")
      button.id = BUTTON_ID
      button.className = "ytp-button"
      button.title = "YouTube Shelf"
      button.setAttribute("aria-label", "YouTube Shelf")
      // Outlined ring + check, drawn to match YouTube's own "i" button. The check is
      // centred on the ring's centre (18, 18).
      button.innerHTML = `
        <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="18" cy="18" r="9"/>
          <path d="M13.5 17.9l3.2 3.2 5.8-6.2"/>
        </svg>`

      button.addEventListener("click", (e) => {
        e.stopPropagation()
        e.preventDefault()
        playerMenu.toggle()
      })

      bar.insertBefore(button, bar.querySelector(":scope > .ytp-cards-button"))
    },
  }

  // ----------------------------- SCANNER -----------------------------
  const scanner = {
    scan() {
      state.scanTimer = null
      playerMenu.injectStyles()
      playerMenu.injectButton()
      playerMenu.paintButton()
      autoMark.watchPlayer()

      const onChannelsFeed = utils.isChannelsFeed()
      if (onChannelsFeed) {
        channelCheck.scan()
        channelGroups.render()
        channelGroups.queueSave()
      } else if (state.channels.requested.size) {
        channelCheck.reset()
        channelGroups.remove()
      }

      if (utils.isHistoryFeed()) historyPanel.render()
      else historyPanel.remove()

      if (!utils.isVideosTab()) {
        if (state.hasBadges && !onChannelsFeed) {
          badges.clear(document)
          state.hasBadges = false
        }
        return
      }
      document.querySelectorAll(SELECTORS.card).forEach(badges.render)
    },

    schedule() {
      if (state.scanTimer !== null) return
      state.scanTimer = setTimeout(scanner.scan, preferences.scanDelayMs)
    },
  }

  // ----------------------------- RESUME ON CLICK -----------------------------
  // YouTube's in-page navigation reads the card's own data, not the &t= that badges.resumeLinks
  // puts in its href (that only helps new tabs). So a plain left-click is remembered here and the
  // watch page's player is seeked once it shows that video.
  const resume = {
    remember(e) {
      if (e.button !== 0 || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return
      const link = e.target.closest?.("a[data-ytwm-resume]")
      if (!link) return
      try {
        const url = new URL(link.href)
        const id = url.searchParams.get("v")
        const t = parseInt(url.searchParams.get("t"), 10)
        if (!id || !(t > 0)) return
        state.resume = { id, t, until: Date.now() + preferences.resumeWindowMs, seeks: 0 }
      } catch {
        // malformed href: let YouTube handle the click as usual
      }
    },

    // Runs on the player's media events until the video sits at the saved time
    apply(video) {
      const pending = state.resume
      if (!pending) return
      if (Date.now() > pending.until || pending.seeks >= preferences.resumeMaxSeeks) {
        state.resume = null
        return
      }
      if (!location.pathname.startsWith("/watch") || utils.currentVideoId() !== pending.id) return
      if (video !== utils.mainPlayer()?.querySelector("video")) return
      if (!utils.pageShows(pending.id) || utils.adShowing() || video.readyState < 1) return

      if (Math.abs(video.currentTime - pending.t) <= 3) {
        if (pending.seeks) state.resume = null // landed (and YouTube didn't reset it)
        else pending.seeks = 1 // started there already; confirm on the next event
        return
      }
      pending.seeks += 1
      video.currentTime = pending.t
    },
  }

  // ----------------------------- START PAUSED -----------------------------
  // With the settings toggle on, a video that's opened is paused as soon as it starts, so it waits
  // until you're back. Pre-roll ads are left to play. Any click or key press cancels the hold, so
  // pressing play yourself (e.g. when the browser blocked autoplay) is never undone.
  const startPaused = {
    arm() {
      const id = utils.currentVideoId()
      const onWatch = location.pathname.startsWith("/watch")
      state.holdPause = state.startPaused && onWatch && id ? id : null
    },

    cancel() {
      state.holdPause = null
    },

    // Runs on the player's media events while a hold is armed
    apply(video) {
      const id = state.holdPause
      if (!location.pathname.startsWith("/watch") || utils.currentVideoId() !== id) {
        state.holdPause = null
        return
      }
      if (video !== utils.mainPlayer()?.querySelector("video")) return
      if (!utils.pageShows(id) || utils.adShowing() || video.paused) return
      video.pause()
      state.holdPause = null
    },
  }

  // ----------------------------- AUTO-MARK ON END -----------------------------
  // Seeking to the very end makes YouTube show its end screen (.ended-mode) without the <video>
  // ever firing "ended", so the player's class is watched as well as the event.
  const autoMark = {
    watchPlayer() {
      const player = utils.mainPlayer()
      const watch = state.endWatch
      if (player === watch.player) return
      watch.observer?.disconnect()
      watch.player = player
      if (!player) return
      watch.observer = new MutationObserver((records) => {
        const was = records[0].oldValue?.split(" ").includes("ended-mode")
        if (!was && player.classList.contains("ended-mode")) autoMark.onEnd()
      })
      watch.observer.observe(player, {
        attributes: true,
        attributeFilter: ["class"],
        attributeOldValue: true,
      })
    },

    // Mark the video watched and open the menu (YouTube hides the player controls on end), so the
    // mark can still be cleared. Saved timestamps are overwritten.
    async onEnd() {
      if (!location.pathname.startsWith("/watch")) return
      if (utils.adShowing()) return // ads fire "ended" too
      const id = utils.currentVideoId()
      if (!id || !utils.pageShows(id)) return // mid-navigation: the old video is still showing

      let autoMarked = false
      if (state.marks.get(id)?.s !== "w" && !state.marking.has(id)) {
        state.marking.add(id) // a repeated end signal must not re-run while the save is pending
        const result = await applyAction("w", id, async () => ({})).finally(() => {
          state.marking.delete(id)
        })
        savedMarks.update(id, result.mark)
        scanner.schedule()
        autoMarked = true
      }
      if (utils.currentVideoId() !== id) return // navigated away while saving

      playerMenu.injectButton()
      playerMenu.paintButton()
      if (state.menu) playerMenu.paint()
      else playerMenu.create()
      if (autoMarked && state.menu?.id === id) {
        playerMenu.flash("✓ Auto-marked watched")
        playerMenu.paint()
      }
    },
  }

  // ----------------------------- EVENT HANDLERS -----------------------------
  const eventHandlers = {
    handleDocumentClick: (e) => {
      if (!state.menu) return
      if (!state.menu.el.contains(e.target) && !e.target.closest(`#${BUTTON_ID}`)) {
        playerMenu.close()
      }
    },

    handleKeydown: (e) => {
      if (e.key === "Escape") playerMenu.close()
    },

    // Live updates when a mark changes (import, player menu, or another tab)
    handleStorageChange: (changes, area) => {
      if (area !== "local") return
      const toggle = changes[SETTINGS.startPaused.key]
      if (toggle) state.startPaused = toggle.newValue ?? SETTINGS.startPaused.fallback
      if (changes[GROUPS_KEY]) state.groups = groupStore.normalize(changes[GROUPS_KEY].newValue)
      if (changes[EXCLUDED_KEY]) {
        state.excluded = new Set(groupStore.normalizeExcluded(changes[EXCLUDED_KEY].newValue))
      }
      for (const [key, { newValue }] of Object.entries(changes)) {
        if (!key.startsWith(PREFIX)) continue
        savedMarks.update(key.slice(PREFIX.length), newValue)
      }
      playerMenu.paint()
      scanner.schedule()
    },

    handleClickCapture: (e) => resume.remember(e),

    // Media events don't bubble, so these are registered in the capture phase.
    handleVideoEnded: (e) => {
      if (!(e.target instanceof HTMLVideoElement)) return
      if (!e.target.closest("#movie_player")) return // not the main player (e.g. a preview)
      autoMark.onEnd()
    },

    handleVideoProgress: (e) => {
      if (!(e.target instanceof HTMLVideoElement)) return
      if (state.resume) resume.apply(e.target)
      if (state.holdPause) startPaused.apply(e.target)
    },

    handleUserInput: () => {
      if (state.holdPause) startPaused.cancel()
    },

    handleNavigation: () => {
      playerMenu.close()
      startPaused.arm()
      const pending = state.resume
      if (pending && location.pathname.startsWith("/watch")) {
        if (utils.currentVideoId() !== pending.id) state.resume = null // went somewhere else
      }
      scanner.schedule()
    },
  }

  // ----------------------------- INITIALIZATION -----------------------------
  // Initial load of all saved marks
  async function initializeMarks() {
    const saved = await loadAll()
    saved.forEach((mark, id) => state.marks.set(id, mark))
    scanner.schedule()
  }

  async function initializeGroups() {
    const [list, excluded] = await Promise.all([groupStore.load(), groupStore.loadExcluded()])
    state.groups = list
    state.excluded = new Set(excluded)
    scanner.schedule()
  }

  function initializeEventListeners() {
    // ============= DOCUMENT EVENTS =============
    document.addEventListener("click", eventHandlers.handleDocumentClick)
    document.addEventListener("keydown", eventHandlers.handleKeydown)
    document.addEventListener("yt-navigate-finish", eventHandlers.handleNavigation)
    document.addEventListener("click", eventHandlers.handleClickCapture, true)
    document.addEventListener("ended", eventHandlers.handleVideoEnded, true)
    for (const type of ["loadedmetadata", "canplay", "playing", "timeupdate"]) {
      document.addEventListener(type, eventHandlers.handleVideoProgress, true)
    }
    document.addEventListener("pointerdown", eventHandlers.handleUserInput, true)
    document.addEventListener("keydown", eventHandlers.handleUserInput, true)

    // ============= STORAGE EVENTS =============
    chrome.storage.onChanged.addListener(eventHandlers.handleStorageChange)

    // ============= DOM EVENTS =============
    // YouTube is a single-page app: re-scan on DOM changes and navigations.
    const observer = new MutationObserver(scanner.schedule)
    observer.observe(document.documentElement, { childList: true, subtree: true })
  }

  function initialize() {
    state.loaded = Promise.all([initializeMarks(), initializeGroups()])
    initializeEventListeners()
    loadSetting("startPaused").then((on) => {
      state.startPaused = on
      startPaused.arm() // a watch page opened directly (new tab, reload) gets held too
    })
  }

  initialize()
})()