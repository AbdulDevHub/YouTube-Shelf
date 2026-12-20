// Opens the settings page from the toolbar icon, or when the channels page asks for it
// (content scripts can't open it themselves).
"use strict"

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage())

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "openSettings") chrome.runtime.openOptionsPage()
})
