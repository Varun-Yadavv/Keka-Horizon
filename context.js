// Listens directly to messages requesting instant scraping actions
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "PING") {
    sendResponse({ status: "alive" });
  }
  return true;
});