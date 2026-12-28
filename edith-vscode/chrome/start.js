// Pressing the Edith button is what lets her see a tab. Chrome gives that right for this one tab only, and takes it back when the tab leaves the site.
chrome.action.onClicked.addListener(tab => {
  chrome.sidePanel.open({ windowId: tab.windowId });
  chrome.storage.session.set({ shared: { id: tab.id, windowId: tab.windowId, at: Date.now() } });
});
