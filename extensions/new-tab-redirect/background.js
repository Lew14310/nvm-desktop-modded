// Listen for new tab creation
chrome.tabs.onCreated.addListener((tab) => {
  // Check if this is a new tab (chrome://newtab or about:newtab)
  if (tab.url === 'chrome://newtab/' || tab.url === 'about:newtab' || tab.pendingUrl === 'chrome://newtab/') {
    // Get the saved URL from storage
    chrome.storage.sync.get(['redirectUrl'], (result) => {
      if (result.redirectUrl) {
        chrome.tabs.update(tab.id, {
          url: result.redirectUrl
        });
      }
    });
  }
});
