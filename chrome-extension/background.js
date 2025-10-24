// Background service worker for the Chrome extension

console.log('Web to Figma scanner background script loaded');

// Handle extension installation
chrome.runtime.onInstalled.addListener((details) => {
  console.log('Extension installed:', details.reason);
  
  if (details.reason === 'install') {
    // Open welcome page or setup instructions
    chrome.tabs.create({
      url: 'https://www.figma.com/developers/docs'
    });
  }
});

// Handle messages from content scripts and popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('Background received message:', request);
  
  if (request.action === 'scanComplete') {
    // Handle scan completion
    handleScanComplete(request.data, sender.tab);
    sendResponse({ success: true });
  }
  
  if (request.action === 'sendToFigma') {
    // Send data to Figma plugin
    sendToFigmaPlugin(request.data)
      .then(result => sendResponse({ success: true, result }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true; // Keep message channel open
  }
  
  return true;
});

// Handle scan completion and data processing
async function handleScanComplete(scanData, tab) {
  try {
    console.log('Processing scan data from tab:', tab.title);
    
    // Store scan data temporarily
    await chrome.storage.local.set({
      [`scan_${Date.now()}`]: {
        data: scanData,
        tab: {
          id: tab.id,
          url: tab.url,
          title: tab.title
        },
        timestamp: new Date().toISOString()
      }
    });
    
    // Notify user of successful scan
    chrome.action.setBadgeText({
      text: '✓',
      tabId: tab.id
    });
    
    chrome.action.setBadgeBackgroundColor({
      color: '#10b981',
      tabId: tab.id
    });
    
    // Clear badge after 3 seconds
    setTimeout(() => {
      chrome.action.setBadgeText({
        text: '',
        tabId: tab.id
      });
    }, 3000);
    
  } catch (error) {
    console.error('Error handling scan completion:', error);
  }
}

// Send data to Figma plugin via local server
async function sendToFigmaPlugin(scanData) {
  try {
    console.log('Sending data to Figma plugin via server...');
    
    const response = await fetch('http://localhost:8787/render', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        html: scanData.html,
        url: scanData.pageInfo?.url,
        elements: scanData.elements,
        metadata: {
          title: scanData.pageInfo?.title,
          timestamp: scanData.pageInfo?.timestamp,
          scanOptions: scanData.scanOptions,
          source: 'chrome-extension'
        }
      })
    });
    
    if (!response.ok) {
      throw new Error(`Server responded with status: ${response.status}`);
    }
    
    const result = await response.json();
    console.log('Successfully sent to Figma plugin:', result);
    
    return result;
    
  } catch (error) {
    console.error('Error sending to Figma plugin:', error);
    
    // If server is not available, try alternative methods
    if (error.message.includes('Failed to fetch')) {
      throw new Error('Cannot connect to Figma plugin server. Make sure the plugin is running.');
    }
    
    throw error;
  }
}

// Alternative communication method: Direct to Figma tab
async function sendToFigmaTab(scanData) {
  try {
    // Find Figma tabs
    const figmaTabs = await chrome.tabs.query({
      url: '*://www.figma.com/*'
    });
    
    if (figmaTabs.length === 0) {
      throw new Error('No Figma tabs found. Please open Figma first.');
    }
    
    // Send to the first Figma tab
    const figmaTab = figmaTabs[0];
    
    await chrome.tabs.sendMessage(figmaTab.id, {
      type: 'WEB_TO_FIGMA_DATA',
      payload: scanData
    });
    
    // Focus the Figma tab
    await chrome.tabs.update(figmaTab.id, { active: true });
    
    return { success: true, method: 'direct-tab' };
    
  } catch (error) {
    console.error('Error sending to Figma tab:', error);
    throw error;
  }
}

// Handle context menu (optional feature)
chrome.contextMenus.create({
  id: 'scanElement',
  title: 'Scan this element to Figma',
  contexts: ['all']
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'scanElement') {
    try {
      // Inject script to scan the clicked element
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        function: scanClickedElement,
        args: [info]
      });
    } catch (error) {
      console.error('Error scanning clicked element:', error);
    }
  }
});

// Function injected to scan a specific clicked element
function scanClickedElement(clickInfo) {
  // This would be enhanced to scan the specific element that was right-clicked
  console.log('Scanning clicked element at:', clickInfo);
  
  // For now, trigger a full page scan
  chrome.runtime.sendMessage({
    action: 'triggerScan',
    options: { focusElement: true }
  });
}

// Clean up old scan data periodically
chrome.alarms.create('cleanupScans', { periodInMinutes: 60 });

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'cleanupScans') {
    try {
      const items = await chrome.storage.local.get();
      const oneHourAgo = Date.now() - (60 * 60 * 1000);
      
      const keysToRemove = Object.keys(items)
        .filter(key => key.startsWith('scan_'))
        .filter(key => {
          const timestamp = parseInt(key.split('_')[1]);
          return timestamp < oneHourAgo;
        });
      
      if (keysToRemove.length > 0) {
        await chrome.storage.local.remove(keysToRemove);
        console.log(`Cleaned up ${keysToRemove.length} old scans`);
      }
    } catch (error) {
      console.error('Error cleaning up scans:', error);
    }
  }
});

// Handle tab updates to reset badge
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete') {
    chrome.action.setBadgeText({
      text: '',
      tabId: tabId
    });
  }
});