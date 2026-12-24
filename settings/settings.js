// Settings page (opens from the toolbar icon): channel groups, playback, saved timestamps, backup.
// Depends on scripts/shared.js (global YTWM).
;(() => {
  "use strict"

  // ----------------------------- GLOBAL VARIABLES -----------------------------
  const { icon, keyOf, loadAll, groups: groupStore, PREFIX, SETTINGS } = YTWM
  const { GROUPS_KEY, EXCLUDED_KEY, CHANNELS_KEY } = YTWM

  const state = {
    groups: [], // [{ name, handles }] in display order
    excluded: new Set(), // handles kept out of New Videos on the channels page
    channels: [], // [{ handle, name, avatar }] saved by the channels page
    view: { kind: "all", name: null }, // kind: "all" | "group" | "none" (ungrouped) | "excluded" | "saved"
    selected: new Set(), // handles ticked in the current view
    renaming: false,
    undo: null, // groups as they were before the last delete
  }

  const $ = (id) => document.getElementById(id)
  const elements = {
    groupList: $("groupList"),
    newGroup: $("newGroup"),
    newGroupName: $("newGroupName"),
    viewTitle: $("viewTitle"),
    viewHint: $("viewHint"),
    groupTools: $("groupTools"),
    renameGroup: $("renameGroup"),
    renameForm: $("renameForm"),
    renameInput: $("renameInput"),
    renameCancel: $("renameCancel"),
    moveUp: $("moveUp"),
    moveDown: $("moveDown"),
    deleteGroup: $("deleteGroup"),
    channelTools: $("channelTools"),
    channelSearch: $("channelSearch"),
    selectAll: $("selectAll"),
    moveForm: $("moveForm"),
    moveTarget: $("moveTarget"),
    moveButton: $("moveButton"),
    excludeButton: $("excludeButton"),
    channelList: $("channelList"),
    channelEmpty: $("channelEmpty"),
    groupMsg: $("groupMsg"),
    undo: $("undo"),
    channelsView: $("channelsView"),
    savedView: $("savedView"),
    showSaved: $("showSaved"),
    startPaused: $("startPaused"),
    saved: $("saved"),
    savedCount: $("savedCount"),
    exportButton: $("export"),
    importButton: $("import"),
    fileInput: $("file"),
    backupMsg: $("backupMsg"),
  }

  // ----------------------------- UTILITIES -----------------------------
  const utils = {
    create(tag, className, text) {
      const el = document.createElement(tag)
      if (className) el.className = className
      if (text !== undefined) el.textContent = text
      return el
    },

    plural: (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`,
  }

  // ----------------------------- CHANNEL GROUPS -----------------------------
  const groups = {
    current: () => state.groups.find((group) => group.name === state.view.name) || null,

    groupOf: (handle) => state.groups.find((group) => group.handles.includes(handle)) || null,

    // Saved channels, plus grouped ones the channels page hasn't listed yet (e.g. after an import)
    all() {
      const known = new Set(state.channels.map((channel) => channel.handle))
      const listed = [...state.groups.flatMap((group) => group.handles), ...state.excluded]
      const missing = [...new Set(listed)]
        .filter((handle) => !known.has(handle))
        .map((handle) => ({ handle, name: handle, avatar: "" }))
      return [...state.channels, ...missing].sort((a, b) => a.name.localeCompare(b.name))
    },

    inView({ handle }) {
      if (state.view.kind === "all") return true
      if (state.view.kind === "excluded") return state.excluded.has(handle)
      const group = groups.groupOf(handle)
      return state.view.kind === "none" ? !group : group?.name === state.view.name
    },

    visible() {
      const query = elements.channelSearch.value.trim().toLowerCase()
      return groups
        .all()
        .filter(groups.inView)
        .filter(({ name, handle }) => `${name} ${handle}`.toLowerCase().includes(query))
    },

    say(text, undo = null) {
      state.undo = undo
      elements.groupMsg.textContent = text
      elements.undo.hidden = !undo
    },

    async save(list) {
      state.groups = list
      groups.render()
      await groupStore.save(list)
    },

    show(kind, name = null) {
      state.view = { kind, name }
      state.selected.clear()
      state.renaming = false
      groups.render()
    },

    // Returns the cleaned name, or null (with a message) when it can't be used
    checkName(raw, except = null) {
      const name = groupStore.cleanName(raw)
      if (!name) {
        groups.say("Type a name for the group.")
        return null
      }
      const taken = state.groups.some((g) => g !== except && groupStore.sameName(g.name, name))
      if (taken) groups.say(`You already have a group called "${name}".`)
      return taken ? null : name
    },

    add() {
      if (state.view.kind === "saved") groups.show("all") // messages appear in the channels view
      const name = groups.checkName(elements.newGroupName.value)
      if (!name) return
      elements.newGroupName.value = ""
      groups.say(`Added "${name}".`)
      groups.save([...state.groups, { name, handles: [] }])
    },

    startRename() {
      state.renaming = true
      groups.renderHead()
      elements.renameInput.value = state.view.name
      elements.renameInput.select()
    },

    stopRename() {
      state.renaming = false
      groups.renderHead()
      elements.renameGroup.focus()
    },

    async rename() {
      const group = groups.current()
      const name = group && groups.checkName(elements.renameInput.value, group)
      if (!name) return
      state.view.name = name
      state.renaming = false
      groups.say(`Renamed to "${name}".`)
      await groups.save(state.groups.map((g) => (g === group ? { ...g, name } : g)))
      elements.renameGroup.focus()
    },

    shift(step) {
      const from = state.groups.indexOf(groups.current())
      const to = from + step
      if (from < 0 || to < 0 || to >= state.groups.length) return
      const list = [...state.groups]
      ;[list[from], list[to]] = [list[to], list[from]]
      groups.say("")
      groups.save(list)
    },

    remove() {
      const group = groups.current()
      if (!group) return
      const before = state.groups
      const count = group.handles.length
      state.view = { kind: "all", name: null }
      state.selected.clear()
      const moved = count ? ` ${utils.plural(count, "channel")} moved to Ungrouped.` : ""
      groups.say(`Deleted "${group.name}".${moved}`, before)
      groups.save(before.filter((g) => g !== group))
      elements.undo.focus()
    },

    undoRemove() {
      const before = state.undo
      if (!before) return
      groups.say("Group restored.")
      groups.save(before)
    },

    move() {
      const target = elements.moveTarget.selectedOptions[0]
      if (!target || !state.selected.size) return
      const name = target.dataset.name ?? null
      const handles = [...state.selected]
      state.selected.clear()
      groups.say(`Moved ${utils.plural(handles.length, "channel")} to ${name ?? "Ungrouped"}.`)
      groups.save(groupStore.assign(state.groups, handles, name))
    },

    // The button brings channels back only when every selected one is already excluded
    allExcluded: () =>
      state.selected.size > 0 && [...state.selected].every((handle) => state.excluded.has(handle)),

    async toggleExcluded() {
      if (!state.selected.size) return
      const including = groups.allExcluded()
      const count = utils.plural(state.selected.size, "channel")
      for (const handle of state.selected) {
        if (including) state.excluded.delete(handle)
        else state.excluded.add(handle)
      }
      state.selected.clear()
      groups.say(
        including ? `${count} back in New Videos.` : `Excluded ${count} from New Videos.`
      )
      groups.render()
      await groupStore.saveExcluded([...state.excluded])
    },

    // ============= RENDERING =============
    renderList() {
      const channels = groups.all()
      const ungrouped = channels.filter(({ handle }) => !groups.groupOf(handle)).length
      const items = [
        ["all", null, "All", channels.length],
        ...state.groups.map((group) => ["group", group.name, group.name, group.handles.length]),
        ["none", null, "Ungrouped", ungrouped],
        ["excluded", null, "Excluded", state.excluded.size],
      ]
      const focused = [...elements.groupList.children].indexOf(document.activeElement)
      elements.groupList.replaceChildren(
        ...items.map(([kind, name, text, count]) => {
          const button = utils.create("button", "nav-item")
          button.type = "button"
          button.append(utils.create("span", "", text), utils.create("span", "", count))
          const active = state.view.kind === kind && state.view.name === name
          if (active) button.setAttribute("aria-current", "true")
          button.addEventListener("click", () => groups.show(kind, name))
          return button
        })
      )
      elements.groupList.children[focused]?.focus()
    },

    renderHead() {
      const index = state.groups.indexOf(groups.current())
      const titles = { all: "All", none: "Ungrouped", excluded: "Excluded" }
      elements.viewTitle.textContent = titles[state.view.kind] ?? state.view.name
      elements.viewTitle.hidden = state.renaming
      elements.viewHint.hidden = state.view.kind !== "excluded"
      elements.renameForm.hidden = !state.renaming
      elements.groupTools.hidden = index < 0 || state.renaming
      elements.moveUp.disabled = index <= 0
      elements.moveDown.disabled = index === state.groups.length - 1
    },

    channelItem(channel) {
      const row = utils.create("label", "channel")
      const box = document.createElement("input")
      box.type = "checkbox"
      box.checked = state.selected.has(channel.handle)
      box.addEventListener("change", () => {
        if (box.checked) state.selected.add(channel.handle)
        else state.selected.delete(channel.handle)
        groups.renderSelection()
      })
      const initial = channel.name.replace(/^@/, "").charAt(0).toUpperCase()
      const avatar = utils.create("span", "avatar", initial)
      avatar.setAttribute("aria-hidden", "true")
      if (channel.avatar) {
        const image = document.createElement("img")
        image.src = channel.avatar
        image.alt = ""
        image.loading = "lazy"
        avatar.replaceChildren(image)
      }
      const about = utils.create("span", "about")
      about.append(utils.create("span", "name", channel.name))
      row.append(box, avatar, about)
      const notes = []
      if (["all", "excluded"].includes(state.view.kind)) {
        notes.push(groups.groupOf(channel.handle)?.name ?? "Ungrouped")
      }
      if (state.view.kind !== "excluded" && state.excluded.has(channel.handle)) {
        notes.push("Excluded")
      }
      if (notes.length) about.append(utils.create("span", "in", notes.join(" · ")))
      const item = document.createElement("li")
      item.append(row)
      return item
    },

    renderChannels() {
      const list = groups.visible()
      const shown = new Set(list.map((channel) => channel.handle))
      for (const handle of state.selected) if (!shown.has(handle)) state.selected.delete(handle)

      const total = groups.all().length
      const query = elements.channelSearch.value.trim()
      let empty = "This group is empty. Select channels under All or Ungrouped, then move them here."
      if (!total) {
        empty =
          "Your channels aren't listed yet. Open your YouTube channels page once, then come back here."
      } else if (query) {
        empty = `No channels here match "${query}".`
      } else if (state.view.kind === "none") {
        empty = "Every channel is in a group."
      } else if (state.view.kind === "excluded") {
        empty = "No channels are excluded. Select some under All or a group, then press Exclude."
      }
      elements.channelTools.hidden = !total
      elements.channelList.replaceChildren(...list.map(groups.channelItem))
      elements.channelList.hidden = !list.length
      elements.channelEmpty.hidden = !!list.length
      elements.channelEmpty.textContent = empty
      groups.renderSelection()
    },

    renderSelection() {
      const count = state.selected.size
      const boxes = elements.channelList.children.length
      elements.selectAll.checked = count > 0 && count === boxes
      elements.selectAll.indeterminate = count > 0 && count < boxes
      elements.selectAll.disabled = !boxes
      elements.moveTarget.disabled = !count
      elements.moveButton.disabled = !count
      elements.moveButton.textContent = count ? `Move ${count}` : "Move"
      const including = count ? groups.allExcluded() : state.view.kind === "excluded"
      const verb = including ? "Stop Excluding" : "Exclude"
      elements.excludeButton.disabled = !count
      elements.excludeButton.textContent = count ? `${verb} ${count}` : verb
    },

    renderTargets() {
      const chosen = elements.moveTarget.value
      const options = state.groups.map((group) => {
        const option = new Option(`To ${group.name}`, `group:${group.name}`)
        option.dataset.name = group.name
        return option
      })
      elements.moveTarget.replaceChildren(...options, new Option("To Ungrouped", "none"))
      if (options.some((option) => option.value === chosen)) elements.moveTarget.value = chosen
    },

    render() {
      if (state.view.kind === "group" && !groups.current()) {
        state.view = { kind: "all", name: null } // renamed or deleted in another tab
        state.renaming = false
      }
      const onSaved = state.view.kind === "saved"
      elements.channelsView.hidden = onSaved
      elements.savedView.hidden = !onSaved
      if (onSaved) elements.showSaved.setAttribute("aria-current", "true")
      else elements.showSaved.removeAttribute("aria-current")
      groups.renderList()
      groups.renderHead()
      groups.renderTargets()
      groups.renderChannels()
    },

    async load() {
      const [list, excluded, channels] = await Promise.all([
        groupStore.load(),
        groupStore.loadExcluded(),
        groupStore.loadChannels(),
      ])
      state.groups = list
      state.excluded = new Set(excluded)
      state.channels = channels
      groups.render()
    },
  }

  // ----------------------------- SAVED TIMESTAMPS -----------------------------
  const saved = {
    item([id, mark]) {
      const link = document.createElement("a")
      link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}&t=${mark.t}s`
      const title = utils.create("span", "t", "Loading…")
      const thumb = document.createElement("img")
      thumb.src = `https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg`
      thumb.alt = ""
      thumb.loading = "lazy"
      link.append(thumb, title, utils.create("span", "at", `Resume at ${YTWM.fmt(mark.t)}`))
      YTWM.loadTitle(id).then((text) => {
        title.textContent = text || id
      })
      const item = document.createElement("li")
      item.append(link)
      return item
    },

    async render() {
      const items = YTWM.savedTimestamps(await loadAll())
      const none = "No saved timestamps yet. Save one from the check icon in the player."
      elements.savedCount.textContent = items.length
        ? `${utils.plural(items.length, "video")} to resume`
        : "None saved yet"
      elements.saved.replaceChildren(
        ...(items.length ? items.map(saved.item) : [utils.create("li", "none", none)])
      )
    },
  }

  // ----------------------------- PLAYBACK -----------------------------
  // The content script listens for storage changes, so open tabs pick the toggle up right away.
  const playback = {
    async load() {
      elements.startPaused.checked = await YTWM.loadSetting("startPaused")
    },

    save() {
      YTWM.saveSetting("startPaused", elements.startPaused.checked)
    },
  }

  // ----------------------------- EXPORT / IMPORT -----------------------------
  const backup = {
    report(verb, marks, groupCount, excludedCount) {
      const parts = []
      if (marks || !(groupCount || excludedCount)) parts.push(utils.plural(marks, "video"))
      if (groupCount) parts.push(utils.plural(groupCount, "group"))
      if (excludedCount) parts.push(utils.plural(excludedCount, "excluded channel"))
      elements.backupMsg.textContent = `${verb} ${new Intl.ListFormat("en").format(parts)}.`
    },

    async exportAll() {
      const marks = Object.fromEntries(await loadAll())
      const list = await groupStore.load()
      const excluded = await groupStore.loadExcluded()
      const data = { version: 2, marks, groups: list, excluded }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })
      const link = document.createElement("a")
      link.href = URL.createObjectURL(blob)
      link.download = `youtube-marks-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(link.href)
      backup.report("Exported", Object.keys(marks).length, list.length, excluded.length)
    },

    // Only adds or updates what the file lists. Files without groups (version 1) leave groups
    // alone, and the same goes for marks and excluded channels.
    async handleFile() {
      const file = elements.fileInput.files[0]
      if (!file) return
      try {
        const data = JSON.parse(await file.text())
        if (!data?.marks && !data?.groups && !data?.excluded) throw new Error("not a backup")
        const entries = {}
        for (const [id, mark] of Object.entries(data.marks || {})) {
          const isValid = mark && (mark.s === "w" || (mark.s === "t" && Number.isFinite(mark.t)))
          if (isValid) entries[keyOf(id)] = mark
        }
        const marks = Object.keys(entries).length
        const incoming = groupStore.normalize(data.groups)
        if (incoming.length) {
          entries[GROUPS_KEY] = groupStore.merge(await groupStore.load(), incoming)
        }
        const excluded = groupStore.normalizeExcluded(data.excluded)
        if (excluded.length) {
          entries[EXCLUDED_KEY] = groupStore.normalizeExcluded([
            ...(await groupStore.loadExcluded()),
            ...excluded,
          ])
        }
        await chrome.storage.local.set(entries)
        backup.report("Imported", marks, incoming.length, excluded.length)
      } catch {
        elements.backupMsg.textContent =
          "That file isn't a YouTube Shelf backup. Choose a JSON file you exported here."
      }
      elements.fileInput.value = ""
    },
  }

  // ----------------------------- INITIALIZATION -----------------------------
  // Keeps the page current when YouTube tabs (or a second settings tab) change something
  function handleStorageChange(changes, area) {
    if (area !== "local") return
    const { [CHANNELS_KEY]: channels, [GROUPS_KEY]: list, [EXCLUDED_KEY]: excluded } = changes
    if (channels) state.channels = channels.newValue ?? []
    const groupsChanged = list && JSON.stringify(list.newValue) !== JSON.stringify(state.groups)
    if (groupsChanged) state.groups = groupStore.normalize(list.newValue)
    if (excluded) state.excluded = new Set(groupStore.normalizeExcluded(excluded.newValue))
    if (channels || groupsChanged || excluded) groups.render()
    if (changes[SETTINGS.startPaused.key]) playback.load()
    if (Object.keys(changes).some((key) => key.startsWith(PREFIX))) saved.render()
  }

  function initializeEventListeners() {
    // ============= GROUP EVENTS =============
    const onSubmit = (form, action) =>
      form.addEventListener("submit", (e) => {
        e.preventDefault()
        action()
      })
    onSubmit(elements.newGroup, groups.add)
    onSubmit(elements.renameForm, groups.rename)
    onSubmit(elements.moveForm, groups.move)
    elements.excludeButton.addEventListener("click", groups.toggleExcluded)
    elements.renameGroup.addEventListener("click", groups.startRename)
    elements.renameCancel.addEventListener("click", groups.stopRename)
    elements.renameForm.addEventListener("keydown", (e) => {
      if (e.key === "Escape") groups.stopRename()
    })
    elements.moveUp.addEventListener("click", () => groups.shift(-1))
    elements.moveDown.addEventListener("click", () => groups.shift(1))
    elements.deleteGroup.addEventListener("click", groups.remove)
    elements.undo.addEventListener("click", groups.undoRemove)
    elements.showSaved.addEventListener("click", () => groups.show("saved"))
    elements.channelSearch.addEventListener("input", groups.renderChannels)
    elements.selectAll.addEventListener("change", () => {
      const handles = groups.visible().map((channel) => channel.handle)
      state.selected = new Set(elements.selectAll.checked ? handles : [])
      groups.renderChannels()
    })

    // ============= OTHER EVENTS =============
    elements.startPaused.addEventListener("change", playback.save)
    elements.exportButton.addEventListener("click", backup.exportAll)
    elements.importButton.addEventListener("click", () => elements.fileInput.click())
    elements.fileInput.addEventListener("change", backup.handleFile)
    chrome.storage.onChanged.addListener(handleStorageChange)
  }

  function initialize() {
    document.querySelectorAll("[data-icon]").forEach((el) => {
      el.innerHTML = icon(el.dataset.icon)
    })
    initializeEventListeners()
    groups.load()
    playback.load()
    saved.render()
  }

  initialize()
})()
