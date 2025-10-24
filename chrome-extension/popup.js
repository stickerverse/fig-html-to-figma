document.addEventListener('DOMContentLoaded', function() {
  console.log('🚀 Web to Figma popup loading...');
  
  const scanButton = document.getElementById('scanButton');
  const status = document.getElementById('status');
  const figmaLink = document.getElementById('figmaLink');
  
  // Connection status elements
  const serverStatus = document.getElementById('server-status');
  const figmaStatus = document.getElementById('figma-status');
  
  console.log('🔍 DOM elements found:', {
    scanButton: !!scanButton,
    status: !!status,
    figmaLink: !!figmaLink,
    serverStatus: !!serverStatus,
    figmaStatus: !!figmaStatus
  });
  
  if (!serverStatus || !figmaStatus) {
    console.error('❌ Critical DOM elements missing!', {
      serverStatus: !!serverStatus,
      figmaStatus: !!figmaStatus
    });
  } else {
    console.log('✅ All critical DOM elements found');
  }
  
  // Options checkboxes
  const includeStyles = document.getElementById('includeStyles');
  const includeImages = document.getElementById('includeImages');
  const preserveLayout = document.getElementById('preserveLayout');
  const includeText = document.getElementById('includeText');
  const captureStates = document.getElementById('captureStates');
  const smartScroll = document.getElementById('smartScroll');
  
  // Load saved options
  chrome.storage.local.get({
    includeStyles: true,
    includeImages: true,
    preserveLayout: true,
    includeText: true,
    captureStates: true,
    smartScroll: false
  }, function(result) {
    includeStyles.checked = result.includeStyles;
    includeImages.checked = result.includeImages;
    preserveLayout.checked = result.preserveLayout;
    includeText.checked = result.includeText;
    captureStates.checked = result.captureStates;
    smartScroll.checked = result.smartScroll;
  });
  
  // Save options when changed
  [includeStyles, includeImages, preserveLayout, includeText, captureStates, smartScroll].forEach(checkbox => {
    checkbox.addEventListener('change', function() {
      const options = {
        includeStyles: includeStyles.checked,
        includeImages: includeImages.checked,
        preserveLayout: preserveLayout.checked,
        includeText: includeText.checked,
        captureStates: captureStates.checked,
        smartScroll: smartScroll.checked
      };
      chrome.storage.local.set(options);
    });
  });
  
  function showStatus(message, type = 'loading') {
    status.textContent = message;
    status.className = `status ${type}`;
    status.style.display = 'block';
  }
  
  function hideStatus() {
    status.style.display = 'none';
  }
  
  scanButton.addEventListener('click', async function() {
    try {
      // Disable button and show loading
      scanButton.disabled = true;
      scanButton.textContent = 'Scanning...';
      showStatus('Analyzing page structure...', 'loading');
      
      // Get current tab
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      
      if (!tab) {
        throw new Error('No active tab found');
      }
      
      // Get scan options
      const options = {
        includeStyles: includeStyles.checked,
        includeImages: includeImages.checked,
        preserveLayout: preserveLayout.checked,
        includeText: includeText.checked,
        captureStates: captureStates.checked,
        smartScroll: smartScroll.checked,
        url: tab.url,
        title: tab.title
      };
      
      showStatus('Extracting DOM structure...', 'loading');
      
      // Send message to content script to scan page
      const response = await chrome.tabs.sendMessage(tab.id, {
        action: 'scanPage',
        options: options
      });
      
      if (!response.success) {
        throw new Error(response.error || 'Failed to extract page data');
      }
      
      const scanData = response.data;
      
      // Try server processing first, fallback to direct Figma communication
      let processingSuccessful = false;
      
      try {
        showStatus('Calculating layout with Yoga...', 'loading');
        
        // Send data to Yoga-enhanced endpoint
        const serverResponse = await fetch('http://localhost:8787/render-yoga', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            elements: scanData.elements,
            pageInfo: {
              url: options.url,
              title: options.title,
              domain: new URL(options.url).hostname,
              viewport: scanData.pageInfo.viewport,
              timestamp: new Date().toISOString()
            },
            viewport: scanData.pageInfo.viewport,
            scanOptions: options
          })
        });
        
        if (serverResponse.ok) {
          const result = await serverResponse.json();
          if (result.ok) {
            processingSuccessful = true;
            showStatus('✅ Successfully sent to Figma!', 'success');
          }
        }
      } catch (serverError) {
        console.log('Server not available, using direct communication:', serverError.message);
      }
      
      // Fallback: Send enhanced data directly to Figma plugin
      if (!processingSuccessful) {
        showStatus('Sending enhanced data to Figma...', 'loading');
        
        // Try to find Figma tab and send data directly
        const figmaTabs = await new Promise(resolve => {
          chrome.tabs.query({ url: '*://www.figma.com/*' }, resolve);
        });
        
        if (figmaTabs.length > 0) {
          // Send the enhanced scan data directly to Figma
          await chrome.tabs.sendMessage(figmaTabs[0].id, {
            type: 'WEB_TO_FIGMA_DATA',
            payload: {
              type: 'IMPORT_FROM_EXTENSION',
              data: scanData
            }
          });
          
          showStatus('✅ Enhanced data sent to Figma!', 'success');
          processingSuccessful = true;
        } else {
          throw new Error('Figma not found. Please open Figma and load the plugin.');
        }
      }
      
      if (processingSuccessful) {
        // Try to focus Figma
        chrome.tabs.query({ url: '*://www.figma.com/*' }, function(figmaTabs) {
          if (figmaTabs.length > 0) {
            chrome.tabs.update(figmaTabs[0].id, { active: true });
          }
        });
        
        // Close popup after success
        setTimeout(() => {
          window.close();
        }, 2000);
      }
      
    } catch (error) {
      console.error('Scan error:', error);
      showStatus(`❌ Error: ${error.message}`, 'error');
    } finally {
      // Re-enable button
      scanButton.disabled = false;
      scanButton.textContent = 'Scan Current Page';
    }
  });
  
  // Handle Figma link click
  figmaLink.addEventListener('click', function(e) {
    e.preventDefault();
    chrome.tabs.query({ url: '*://www.figma.com/*' }, function(tabs) {
      if (tabs.length > 0) {
        chrome.tabs.update(tabs[0].id, { active: true });
      } else {
        chrome.tabs.create({ url: 'https://www.figma.com' });
      }
    });
  });
  
  // Connection health monitoring
  let connectionAttempts = 0;
  let lastConnectionState = { server: false, figma: false };
  
  // Connection status functions
  function updateConnectionStatus(element, status) {
    element.className = 'status-dot ' + status;
    
    // Update tooltips with more detailed information
    if (element === serverStatus) {
      switch(status) {
        case 'connected':
          element.title = 'Development server running (localhost:8787)';
          break;
        case 'disconnected':
          element.title = 'Development server not responding - run npm run dev';
          break;
        case 'checking':
          element.title = 'Testing server connection...';
          break;
      }
    } else if (element === figmaStatus) {
      switch(status) {
        case 'connected':
          element.title = 'Figma plugin loaded and responding';
          break;
        case 'disconnected':
          element.title = 'Figma plugin not detected - open Figma and load plugin';
          break;
        case 'checking':
          element.title = 'Testing Figma plugin communication...';
          break;
      }
    }
  }
  
  async function checkServerConnection() {
    console.log('🔍 Starting server connection check...');
    updateConnectionStatus(serverStatus, 'checking');
    try {
      console.log('📤 Testing server at http://localhost:8787/render-yoga');
      const response = await fetch('http://localhost:8787/render-yoga', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ elements: [], pageInfo: {}, viewport: {} })
      });
      
      console.log('📨 Server response status:', response.status);
      console.log('📊 Server response ok:', response.ok);
      
      if (response.ok) {
        console.log('🟢 Setting server status to CONNECTED');
        updateConnectionStatus(serverStatus, 'connected');
        return true;
      } else {
        console.log('🔴 Setting server status to DISCONNECTED - bad response');
        updateConnectionStatus(serverStatus, 'disconnected');
        return false;
      }
    } catch (error) {
      console.error('🔴 Server connection failed:', error.message);
      console.log('💡 Make sure to run: npm run dev');
      updateConnectionStatus(serverStatus, 'disconnected');
      return false;
    }
  }
  
  async function checkFigmaConnection() {
    console.log('🔍 Starting Figma connection check...');
    updateConnectionStatus(figmaStatus, 'checking');
    try {
      const tabs = await new Promise(resolve => {
        chrome.tabs.query({ url: '*://www.figma.com/*' }, resolve);
      });
      
      console.log('Found Figma tabs:', tabs.length);
      
      if (tabs.length > 0) {
        const tab = tabs[0];
        console.log('📍 Testing communication with Figma tab:', tab.url);
        console.log('📋 Tab details:', { 
          id: tab.id, 
          url: tab.url, 
          status: tab.status,
          active: tab.active,
          windowId: tab.windowId
        });
        
        // Check if content script is injected
        try {
          console.log('🔌 Attempting to inject content script...');
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['content.js']
          });
          console.log('✅ Content script injection completed (or was already present)');
        } catch (injectionError) {
          console.log('⚠️ Content script injection failed (might already be present):', injectionError.message);
        }
        
        // Enhanced ping with multiple checks
        try {
          const response = await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
              console.log('⏰ Connection test timeout after 3 seconds');
              reject(new Error('Connection test timeout'));
            }, 3000);
            
            console.log('📤 Sending PING_PLUGIN message to tab:', tab.id);
            
            try {
              chrome.tabs.sendMessage(tab.id, { 
                type: 'PING_PLUGIN',
                timestamp: Date.now(),
                source: 'popup'
              }, (response) => {
                clearTimeout(timeout);
                
                console.log('📨 Raw response received:', response);
                console.log('🔧 Chrome runtime last error:', chrome.runtime.lastError);
                
                if (chrome.runtime.lastError) {
                  console.error('❌ Chrome runtime error:', chrome.runtime.lastError);
                  console.error('💡 This usually means content script is not injected or tab is not ready');
                  reject(new Error(`Content script error: ${chrome.runtime.lastError.message}`));
                } else if (response) {
                  console.log('✅ Response received successfully');
                  console.log('🔍 Response analysis:', {
                    hasPluginDetected: !!response.pluginDetected,
                    hasCommunicationTest: !!response.communicationTest,
                    url: response.url,
                    details: response.details
                  });
                  
                  if (response.pluginDetected && response.communicationTest) {
                    console.log('🎉 Plugin detected and communication test passed!');
                    resolve({ ...response, success: true });
                  } else {
                    console.warn('⚠️ Plugin response received but communication failed');
                    console.warn('📊 Failure details:', { 
                      pluginDetected: response.pluginDetected, 
                      communicationTest: response.communicationTest,
                      details: response.details 
                    });
                    resolve({ ...response, success: false });
                  }
                } else {
                  console.error('❌ No response received from content script');
                  reject(new Error('No response from content script'));
                }
              });
            } catch (sendError) {
              clearTimeout(timeout);
              console.error('❌ Error sending message to tab:', sendError);
              reject(sendError);
            }
          });
          
          console.log('📊 Final connection test result:', response);
          
          // Update status based on actual response
          if (response && response.success) {
            console.log('🟢 Setting Figma status to CONNECTED');
            updateConnectionStatus(figmaStatus, 'connected');
            return true;
          } else {
            console.log('🔴 Setting Figma status to DISCONNECTED - tests failed');
            updateConnectionStatus(figmaStatus, 'disconnected');
            return false;
          }
          
        } catch (error) {
          console.error('🔴 Figma plugin connection failed:', error.message);
          console.error('📊 Error details:', error);
          updateConnectionStatus(figmaStatus, 'disconnected');
          return false;
        }
      } else {
        console.log('🔴 No Figma tabs found - user needs to open Figma');
        updateConnectionStatus(figmaStatus, 'disconnected');
        return false;
      }
    } catch (error) {
      console.error('💥 Figma connection check error:', error);
      updateConnectionStatus(figmaStatus, 'disconnected');
      return false;
    }
  }
  
  async function checkAllConnections() {
    connectionAttempts++;
    const startTime = Date.now();
    
    console.log(`🔄 Starting connection check #${connectionAttempts}`);
    console.log('📍 Previous state:', lastConnectionState);
    
    const serverConnected = await checkServerConnection();
    const figmaConnected = await checkFigmaConnection();
    
    const checkDuration = Date.now() - startTime;
    const newState = { server: serverConnected, figma: figmaConnected };
    
    console.log('📊 Connection check complete:', {
      server: serverConnected ? '🟢 CONNECTED' : '🔴 DISCONNECTED',
      figma: figmaConnected ? '🟢 CONNECTED' : '🔴 DISCONNECTED',
      duration: checkDuration + 'ms',
      attempt: connectionAttempts
    });
    
    // Log connection state changes
    if (serverConnected !== lastConnectionState.server || 
        figmaConnected !== lastConnectionState.figma) {
      console.log('🔄 Connection state change detected:', {
        server: { was: lastConnectionState.server ? '🟢' : '🔴', now: serverConnected ? '🟢' : '🔴' },
        figma: { was: lastConnectionState.figma ? '🟢' : '🔴', now: figmaConnected ? '🟢' : '🔴' },
        attempt: connectionAttempts,
        duration: checkDuration + 'ms'
      });
      
      lastConnectionState = newState;
    }
    
    // Update scan button state and provide user guidance
    console.log('🎯 Updating UI based on connection status...');
    if (serverConnected && figmaConnected) {
      console.log('✅ Both connections good - enabling scan button');
      scanButton.style.opacity = '1';
      scanButton.disabled = false;
      hideStatus();
    } else if (!serverConnected && !figmaConnected) {
      console.log('❌ Both connections failed - showing error');
      scanButton.style.opacity = '0.5';
      showStatus('⚠️ Server and Figma plugin not connected', 'error');
    } else if (!serverConnected) {
      console.log('⚠️ Server disconnected - showing warning');
      scanButton.style.opacity = '0.7';
      showStatus('⚠️ Development server not running (fallback available)', 'loading');
    } else if (!figmaConnected) {
      console.log('⚠️ Figma disconnected - showing warning');
      scanButton.style.opacity = '0.7';
      showStatus('⚠️ Figma plugin not detected - open Figma and load the plugin', 'loading');
    }
    
    // Store connection health metrics
    console.log('💾 Storing connection metrics to chrome.storage.local');
    chrome.storage.local.set({
      lastConnectionCheck: Date.now(),
      connectionAttempts: connectionAttempts,
      lastConnectionState: lastConnectionState
    });
    
    console.log('🏁 Connection check cycle complete\n');
  }
  
  // Enhanced connection retry mechanism
  async function retryConnection() {
    showStatus('🔄 Retrying connections...', 'loading');
    await checkAllConnections();
  }
  
  // Add connection troubleshooting guidance
  function showConnectionHelp() {
    const helpMessages = [
      '1. Make sure Figma is open in a browser tab',
      '2. Load the Web to Figma plugin in Figma',
      '3. Check that the development server is running (npm run dev)',
      '4. Ensure no browser extensions are blocking communication'
    ];
    
    showStatus(helpMessages.join('\n'), 'loading');
    
    // Clear help message after 8 seconds
    setTimeout(() => {
      checkAllConnections();
    }, 8000);
  }
  
  // Add event handlers for retry and help buttons
  const retryButton = document.getElementById('retryButton');
  const helpButton = document.getElementById('helpButton');
  
  if (retryButton) {
    retryButton.addEventListener('click', retryConnection);
  }
  
  if (helpButton) {
    helpButton.addEventListener('click', showConnectionHelp);
  }
  
  // Check connections on popup load
  checkAllConnections();
  
  // Recheck connections every 5 seconds
  setInterval(checkAllConnections, 5000);
});