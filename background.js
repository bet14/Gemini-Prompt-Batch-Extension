// background.js - Manages status and timer
let currentStatus = 'Not connected';
let isProcessing = false;
let debugMode = true; // Enable debug to see logs

function log(message) {
  if (debugMode) {
    console.log(`[Gemini Prompt Helper Pro BG] ${message}`);
  }
}

// Store status when received from content script
chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
  if (request.action === 'updateStatus') {
    log(`Status update: ${request.status}`);
    currentStatus = request.status;
    isProcessing = request.isProcessing;
  } else if (request.action === 'getStatus') {
    log(`Status requested, sending: ${currentStatus}`);
    sendResponse({
      status: currentStatus,
      isProcessing: isProcessing
    });
    return true;
  }
});

// When extension is installed or updated
chrome.runtime.onInstalled.addListener(function() {
  log('Extension installed or updated');
  
  // Initialize default settings
  chrome.storage.local.get('settings', function(data) {
    if (!data.settings) {
      log('Initializing default settings');
      chrome.storage.local.set({
        settings: {
          checkInterval: 10,
          autoSubmit: true,
          autoSubmitDelay: 65  // Changed from 30 to 65 seconds (like in Sora)
        }
      });
    } else if (!data.settings.autoSubmitDelay) {
      // Add autoSubmitDelay if it doesn't exist
      const updatedSettings = {
        ...data.settings,
        autoSubmitDelay: 65  // Changed from 30 to 65 seconds (like in Sora)
      };
      chrome.storage.local.set({ settings: updatedSettings });
    }
  });
  
  // Initialize prompt queue if it doesn't exist
  chrome.storage.local.get('promptQueue', function(data) {
    if (!data.promptQueue) {
      log('Initializing empty prompt queue');
      chrome.storage.local.set({ promptQueue: [] });
    }
  });
});

// Listen for tab updates to detect when user navigates to Gemini
chrome.tabs.onUpdated.addListener(function(tabId, changeInfo, tab) {
  if (changeInfo.status === 'complete' && tab.url && tab.url.includes('gemini.google.com')) {
    log(`Detected navigation to Gemini page: ${tab.url}`);
    
    // Reset status
    currentStatus = 'Connecting to Gemini page...';
    isProcessing = false;
  }
});