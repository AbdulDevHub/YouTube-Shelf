// Code shared by the settings page and the content script. Exposes one global: YTWM.
// Marks live in chrome.storage.local under "v:<videoId>" as
//   { s: "w", at }          watched
//   { s: "t", t, at }       saved timestamp (whole seconds)
// Channel groups and the subscriptions they are picked from live under
//   "groups"                [{ name, handles: ["@handle"] }] in display order
//   "excluded"              ["@handle"] kept out of New Videos, whatever group they are in
//   "channels"              [{ handle, name, avatar }] saved by visits to /feed/channels
;(() => {
  "use strict"

  // ----------------------------- GLOBAL VARIABLES -----------------------------
  const PREFIX = "v:"
  const GROUPS_KEY = "groups"
  const EXCLUDED_KEY = "excluded"
  const CHANNELS_KEY = "channels"
  const GROUP_NAME_MAX = 40

  // Toggles on the settings page, stored as "setting:<name>" -> boolean (not part of export/import)
  const SETTINGS = {
    startPaused: { key: "setting:startPaused", fallback: true }, // opened videos don't autoplay
  }

  // Rendered by the player menu
  const ACTIONS = [
    { id: "w", label: "Mark As Watched", icon: "check" },
    { id: "t", label: "Save Timestamp", icon: "clock" },
    { id: "clear", label: "Clear Video History", icon: "trash", danger: true },
  ]

  const ICONS = {
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    trash:
      '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/>',
    export: '<path d="M12 15V4m0 0L8 8m4-4l4 4"/><path d="M5 20h14"/>',
    import: '<path d="M12 4v11m0 0l-4-4m4 4l4-4"/><path d="M5 20h14"/>',
    up: '<path d="M6 15l6-6 6 6"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13 7l4 4"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
    settings:
      '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  }

  // ----------------------------- UTILITIES -----------------------------
  const utils = {
    keyOf: (id) => PREFIX + id,

    formatTime(total) {
      const s = Math.max(0, Math.floor(total))
      const h = Math.floor(s / 3600)
      const m = Math.floor((s % 3600) / 60)
      const sec = String(s % 60).padStart(2, "0")
      return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`
    },

    icon(name) {
      return (
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
        `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`
      )
    },
  }

  // ----------------------------- LABELS -----------------------------
  const labels = {
    // `withIcon` adds the leading ✓ / ⏱ (used by the player menu)
    label(mark, withIcon = false) {
      const text = mark.s === "w" ? "Marked Watched" : `Watched Till ${utils.formatTime(mark.t)}`
      const symbol = mark.s === "w" ? "✓" : "⏱"
      return withIcon ? `${symbol} ${text}` : text
    },

    describe(mark, withIcon = false) {
      if (mark) return labels.label(mark, withIcon)
      return withIcon ? "✗ Not Marked" : "Not Marked"
    },
  }

  // ----------------------------- STORAGE -----------------------------
  const storage = {
    async loadAll() {
      const all = await chrome.storage.local.get(null)
      const marks = new Map()
      for (const [key, value] of Object.entries(all)) {
        if (key.startsWith(PREFIX)) marks.set(key.slice(PREFIX.length), value)
      }
      return marks
    },

    saveMark(id, mark) {
      return chrome.storage.local.set({ [utils.keyOf(id)]: mark })
    },

    removeMark(id) {
      return chrome.storage.local.remove(utils.keyOf(id))
    },

    async loadSetting(name) {
      const { key, fallback } = SETTINGS[name]
      const value = (await chrome.storage.local.get(key))[key]
      return typeof value === "boolean" ? value : fallback
    },

    saveSetting(name, value) {
      return chrome.storage.local.set({ [SETTINGS[name].key]: Boolean(value) })
    },

    // Saved timestamps as [id, mark] pairs, newest first
    savedTimestamps(marks) {
      return [...marks]
        .filter(([, mark]) => mark && mark.s === "t")
        .sort((a, b) => (b[1].at || 0) - (a[1].at || 0))
    },

    // Video title via oEmbed, cached in storage as "title:<id>"
    async loadTitle(id) {
      const key = "title:" + id
      const cached = (await chrome.storage.local.get(key))[key]
      if (cached) return cached
      try {
        const url = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`
        const res = await fetch(
          `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`
        )
        if (!res.ok) return null
        const title = (await res.json()).title
        if (title) await chrome.storage.local.set({ [key]: title })
        return title || null
      } catch {
        return null
      }
    },
  }

  // ----------------------------- CHANNEL GROUPS -----------------------------
  const groups = {
    cleanName: (name) => String(name ?? "").replace(/\s+/g, " ").trim().slice(0, GROUP_NAME_MAX),

    sameName: (a, b) => a.toLowerCase() === b.toLowerCase(),

    isHandle: (handle) => typeof handle === "string" && /^@[^/?#\s]+$/.test(handle),

    // Valid groups only: named, names unique, and each channel in one group (the first one wins)
    normalize(raw) {
      const seen = new Set()
      const result = []
      for (const item of Array.isArray(raw) ? raw : []) {
        const name = groups.cleanName(item?.name)
        if (!name) continue
        let group = result.find((other) => groups.sameName(other.name, name))
        if (!group) result.push((group = { name, handles: [] }))
        for (const handle of Array.isArray(item.handles) ? item.handles : []) {
          if (!groups.isHandle(handle) || seen.has(handle)) continue
          seen.add(handle)
          group.handles.push(handle)
        }
      }
      return result
    },

    // Move channels into the named group, or out of every group when name is null
    assign(list, handles, name) {
      const moving = new Set(handles)
      return list.map((group) => {
        const kept = group.handles.filter((handle) => !moving.has(handle))
        return { name: group.name, handles: group.name === name ? [...kept, ...moving] : kept }
      })
    },

    // Add imported groups to the current ones: same-named groups are combined, and a channel that
    // is in both moves to its imported group. Nothing else is removed.
    merge(current, incoming) {
      let merged = groups.normalize(current)
      for (const { name, handles } of groups.normalize(incoming)) {
        let target = merged.find((group) => groups.sameName(group.name, name))
        if (!target) merged.push((target = { name, handles: [] }))
        merged = groups.assign(merged, handles, target.name)
      }
      return merged
    },

    async load() {
      return groups.normalize((await chrome.storage.local.get(GROUPS_KEY))[GROUPS_KEY])
    },

    save(list) {
      return chrome.storage.local.set({ [GROUPS_KEY]: groups.normalize(list) })
    },

    // Excluded channels are a separate list, so they also keep their place in a normal group
    normalizeExcluded: (raw) => [
      ...new Set((Array.isArray(raw) ? raw : []).filter(groups.isHandle)),
    ],

    async loadExcluded() {
      const stored = await chrome.storage.local.get(EXCLUDED_KEY)
      return groups.normalizeExcluded(stored[EXCLUDED_KEY])
    },

    saveExcluded(handles) {
      return chrome.storage.local.set({ [EXCLUDED_KEY]: groups.normalizeExcluded(handles) })
    },

    async loadChannels() {
      const list = (await chrome.storage.local.get(CHANNELS_KEY))[CHANNELS_KEY]
      return Array.isArray(list) ? list : []
    },

    saveChannels(list) {
      return chrome.storage.local.set({ [CHANNELS_KEY]: list })
    },
  }

  // ----------------------------- PLAYER -----------------------------
  function readPlayerTime() {
    const player = document.querySelector(".html5-video-player")
    if (player && player.classList.contains("ad-showing")) return { ad: true }
    const v = document.querySelector("video.html5-main-video") || document.querySelector("video")
    return v ? { t: v.currentTime } : {}
  }

  // ----------------------------- ACTIONS -----------------------------
  // The one place that decides what each action does.
  // `readTime` is async and returns { t } | { ad } | {}.
  // Returns { changed, mark?, message? }; `mark` is the new state (null = cleared).
  // `message` is only set for things the new state can't show (clear, errors).
  const actions = {
    async commit(videoId, mark) {
      mark.at = Date.now()
      await storage.saveMark(videoId, mark)
      return { changed: true, mark }
    },

    async applyAction(actionId, videoId, readTime) {
      if (actionId === "clear") {
        await storage.removeMark(videoId)
        return { changed: true, mark: null, message: "🗑︎ Cleared History" }
      }
      if (actionId === "w") return actions.commit(videoId, { s: "w" })

      const { t, ad } = await readTime()
      if (ad) {
        return { changed: false, message: "An ad is playing. Try again when the video resumes." }
      }
      if (!Number.isFinite(t)) return { changed: false, message: "Could not read the video time." }
      return actions.commit(videoId, { s: "t", t: Math.floor(t) })
    },
  }

  // ----------------------------- EXPORTS -----------------------------
  globalThis.YTWM = {
    PREFIX,
    GROUPS_KEY,
    EXCLUDED_KEY,
    CHANNELS_KEY,
    SETTINGS,
    ACTIONS,
    keyOf: utils.keyOf,
    fmt: utils.formatTime,
    icon: utils.icon,
    label: labels.label,
    describe: labels.describe,
    loadAll: storage.loadAll,
    loadSetting: storage.loadSetting,
    saveSetting: storage.saveSetting,
    savedTimestamps: storage.savedTimestamps,
    loadTitle: storage.loadTitle,
    groups,
    readPlayerTime,
    applyAction: actions.applyAction,
  }
})()