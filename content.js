// content.js - Automatically enter and send prompts
let currentStatus = 'Waiting';
let isProcessing = false;
let debugMode = true; // Enable to see logs
let autoSubmitTimer = null; // Timer for auto-submission
let lastProcessingState = false; // Track previous processing state

function log(message) {
  if (debugMode) {
    console.log(`[Gemini Prompt Helper Pro] ${message}`);
  }
}

// Listen for messages from popup
chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
  if (request.action === 'submitPrompt') {
    log('Received request to send prompt: ' + request.prompt);
    const success = submitPrompt(request.prompt);
    sendResponse({ success: success });
    return true;
  } else if (request.action === 'enableAutoSubmit') {
    // Start timer for auto-submission
    log('Auto-submit timer enabled');
    startAutoSubmitTimer();
    // Cập nhật: Xử lý ngay prompt tiếp theo khi enable auto-submit
    submitNextPrompt();
    sendResponse({ success: true });
    return true;
  } else if (request.action === 'disableAutoSubmit') {
    // Stop timer for auto-submission
    log('Auto-submit timer disabled');
    stopAutoSubmitTimer();
    sendResponse({ success: true });
    return true;
  }
});

// Initialize connection to page
function initializeConnection() {
  log('Initializing connection to Gemini page');
  
  // Check if we're on the Gemini page
  if (window.location.href.includes('gemini.google.com')) {
    log('On Gemini page, setting up observers');
    
    // Set up mutation observer to detect changes on the page
    const observer = new MutationObserver(function(mutations) {
      checkStatus();
    });
    
    // Start observing changes on the page
    observer.observe(document.body, { 
      childList: true, 
      subtree: true 
    });
    
    // Initial status check
    checkStatus();
    
    // Send connected status to background
    chrome.runtime.sendMessage({
      action: 'updateStatus',
      status: 'Connected to Gemini page',
      isProcessing: false
    });
    
    // Check if auto-submit should be enabled
    chrome.storage.local.get(['settings', 'promptQueue'], function(data) {
      const settings = data.settings || { autoSubmit: true };
      const promptQueue = data.promptQueue || [];
      
      if (settings.autoSubmit && promptQueue.length > 0) {
        log('Auto-submit enabled from settings and prompts exist in queue');
        startAutoSubmitTimer();
      }
    });
    
    return true;
  } else {
    log('Not on Gemini page');
    chrome.runtime.sendMessage({
      action: 'updateStatus',
      status: 'Not on Gemini page',
      isProcessing: false
    });
    return false;
  }
}

// Function to send prompt to Gemini - UPDATED VERSION
function submitPrompt(promptText) {
  try {
    log('Bắt đầu xử lý prompt: ' + promptText);
    
    // Find input field (textarea or contenteditable)
    const promptInput = findInputField();
    
    if (!promptInput) {
      log('Không tìm thấy input field');
      return false;
    }
    
    log('Đã tìm thấy input field: ' + promptInput.tagName);
    
    // Enter text into element
    if (promptInput.tagName === 'INPUT' || promptInput.tagName === 'TEXTAREA') {
      log('Điền text vào input (textarea/input)');
      
      // Sử dụng cách tiếp cận property descriptor (vay mượn từ ví dụ Sora)
      const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
        promptInput.constructor.prototype, 'value'
      ).set;
      
      nativeInputValueSetter.call(promptInput, promptText);
      
      // Kích hoạt sự kiện input
      promptInput.dispatchEvent(new Event('input', { bubbles: true }));
      // Kích hoạt sự kiện change
      promptInput.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      log('Điền text vào input (div/contenteditable)');
      promptInput.textContent = promptText;
      promptInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    
    log('Đã điền text vào input');
    
    // Focus on input element
    promptInput.focus();
    
    // IMPORTANT: Wait 2 seconds before clicking submit
    log('Chờ 2 giây trước khi tìm và nhấn nút submit...');
    
    setTimeout(() => {
      // Find submit button
      const submitButton = findSubmitButton(promptInput);
      
      if (submitButton) {
        log('Đã tìm thấy nút submit: ' + submitButton.outerHTML.substring(0, 100));
        
        // Try clicking with a small delay
        setTimeout(() => {
          try {
            log('Đang click nút submit...');
            submitButton.click();
            
            // Backup click using event
            submitButton.dispatchEvent(new MouseEvent('click', {
              bubbles: true,
              cancelable: true,
              view: window
            }));
            
            log('Đã click nút submit');
            
            // Update status
            currentStatus = 'Prompt submitted';
            isProcessing = true;
            
            chrome.runtime.sendMessage({
              action: 'updateStatus',
              status: currentStatus,
              isProcessing: isProcessing
            });
          } catch (error) {
            log('Lỗi khi click nút submit: ' + error.message);
            useEnterKeyFallback(promptInput);
          }
        }, 300);
      } else {
        log('Không tìm thấy nút submit, thử dùng phím Enter');
        useEnterKeyFallback(promptInput);
      }
    }, 2000); // 2-second delay as requested
    
    return true;
  } catch (error) {
    log('Lỗi gửi prompt: ' + error.message);
    console.error('Error sending prompt:', error);
    return false;
  }
}

// Use Enter key fallback when submit button not found
function useEnterKeyFallback(promptInput) {
  try {
    log('Thử mô phỏng phím Enter...');
    promptInput.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter',
      code: 'Enter',
      keyCode: 13,
      which: 13,
      bubbles: true,
      cancelable: true
    }));
    log('Đã gửi sự kiện phím Enter');
    
    // Update status
    currentStatus = 'Prompt submitted (using Enter key)';
    isProcessing = true;
    
    chrome.runtime.sendMessage({
      action: 'updateStatus',
      status: currentStatus,
      isProcessing: isProcessing
    });
    
    return true;
  } catch (enterError) {
    log('Không thể mô phỏng phím Enter: ' + enterError.message);
    return false;
  }
}

// Find input field - UPDATED VERSION
function findInputField() {
  // Priority selectors list
  const inputSelectors = [
    // Specific selectors for Gemini
    'textarea[placeholder="Message Gemini"]',
    'textarea[placeholder="Nhắn tin với Gemini"]',
    'textarea[aria-label*="Message"]',
    'textarea[aria-label*="Nhắn tin"]',
    'div[contenteditable="true"][aria-label*="Message"]',
    'div[contenteditable="true"][aria-label*="Nhắn tin"]',
    
    // Generic selectors
    'textarea:not([disabled])',
    'div[contenteditable="true"]:not([aria-hidden="true"])',
    'div[role="textbox"]:not([aria-hidden="true"])',
    'div[aria-multiline="true"]'
  ];
  
  // Try each selector
  for (const selector of inputSelectors) {
    try {
      const elements = document.querySelectorAll(selector);
      
      // Filter for visible elements
      for (const element of elements) {
        if (isVisible(element)) {
          log('Tìm thấy input với selector: ' + selector);
          return element;
        }
      }
    } catch (e) {
      log('Lỗi khi tìm với selector ' + selector + ': ' + e.message);
    }
  }
  
  // Advanced search method: search by position and size
  const potentialInputs = [
    ...document.querySelectorAll('textarea'),
    ...document.querySelectorAll('div[contenteditable="true"]'),
    ...document.querySelectorAll('[role="textbox"]')
  ];
  
  // Filter elements by size and position
  const visibleInputs = potentialInputs.filter(el => {
    if (!isVisible(el)) return false;
    
    const rect = el.getBoundingClientRect();
    // Must have reasonable size (wide and tall enough)
    return rect.width > 100 && rect.height > 20;
  });
  
  // Sort to prioritize elements at the bottom of the page (usually the input box)
  visibleInputs.sort((a, b) => {
    const rectA = a.getBoundingClientRect();
    const rectB = b.getBoundingClientRect();
    return rectB.bottom - rectA.bottom; // Sort from bottom to top
  });
  
  if (visibleInputs.length > 0) {
    log('Tìm thấy input dựa vào vị trí và kích thước: ' + visibleInputs[0].tagName);
    return visibleInputs[0];
  }
  
  return null;
}

// Find submit button - UPDATED VERSION
function findSubmitButton(inputElement) {
  // Specific selectors for send button
  const submitSelectors = [
    // Specific selectors for Gemini
    'button[aria-label="Send message"]',
    'button[aria-label="Gửi tin nhắn"]',
    'button.send-button',
    'button[mattooltip="Send message"]',
    'button.primary[aria-label*="send" i]',
    'button.primary[aria-label*="gửi" i]',
    
    // Generic selectors
    'button[aria-label*="send" i]:not([disabled])',
    'button[aria-label*="gửi" i]:not([disabled])',
    'button.send:not([disabled])',
    'button svg[aria-label*="send" i]'
  ];
  
  // Try each selector
  for (const selector of submitSelectors) {
    try {
      const buttons = document.querySelectorAll(selector);
      for (const button of buttons) {
        if (isVisible(button)) {
          log('Tìm thấy nút submit với selector: ' + selector);
          return button;
        }
      }
    } catch (e) {
      log('Lỗi khi tìm với selector ' + selector + ': ' + e.message);
    }
  }
  
  // Find buttons containing SVG icons
  try {
    // Use :has() selector if supported
    const svgButtons = document.querySelectorAll('button:has(svg)');
    for (const button of svgButtons) {
      if (isVisible(button) && button.textContent.trim() === '') {
        // Check if button is near input
        if (inputElement && isNearInput(inputElement, button)) {
          log('Tìm thấy nút submit có chứa SVG gần input');
          return button;
        }
      }
    }
  } catch (e) {
    // Fallback for browsers not supporting :has()
    const allButtons = document.querySelectorAll('button');
    for (const button of allButtons) {
      if (isVisible(button) && button.querySelector('svg') && button.textContent.trim() === '') {
        // Check if button is near input
        if (inputElement && isNearInput(inputElement, button)) {
          log('Tìm thấy nút submit có chứa SVG gần input (fallback)');
          return button;
        }
      }
    }
  }
  
  // Find button by position relative to input
  if (inputElement) {
    const inputRect = inputElement.getBoundingClientRect();
    const buttons = document.querySelectorAll('button:not([disabled])');
    
    // Array of candidate buttons
    const candidateButtons = [];
    
    for (const button of buttons) {
      if (isVisible(button)) {
        const buttonRect = button.getBoundingClientRect();
        
        // Button is to the right or below the input
        const isRightOfInput = buttonRect.left >= inputRect.left && 
                              Math.abs(buttonRect.top - inputRect.top) < 100;
        const isBelowInput = buttonRect.top >= inputRect.top && 
                           Math.abs(buttonRect.left - inputRect.left) < 200;
        
        if (isRightOfInput || isBelowInput) {
          candidateButtons.push({
            element: button,
            distance: Math.hypot(
              inputRect.left + inputRect.width/2 - buttonRect.left - buttonRect.width/2,
              inputRect.top + inputRect.height/2 - buttonRect.top - buttonRect.height/2
            )
          });
        }
      }
    }
    
    // Sort by distance
    candidateButtons.sort((a, b) => a.distance - b.distance);
    
    if (candidateButtons.length > 0) {
      log('Tìm thấy nút submit dựa trên vị trí gần input');
      return candidateButtons[0].element;
    }
  }
  
  return null;
}

// Check if button is near input element
function isNearInput(input, button) {
  const inputRect = input.getBoundingClientRect();
  const buttonRect = button.getBoundingClientRect();
  
  // Prioritize buttons that are to the right or below the input, not too far away
  const horizontalDistance = Math.abs(buttonRect.left - inputRect.right);
  const verticalDistance = Math.abs(buttonRect.top - inputRect.bottom);
  
  // Button is closer horizontally (to the right)
  const isCloseHorizontally = horizontalDistance < 100 && 
                             Math.abs(buttonRect.top - inputRect.top) < 50;
  
  // Button is closer vertically (below)
  const isCloseVertically = verticalDistance < 50 && 
                           buttonRect.left >= inputRect.left - 50 &&
                           buttonRect.left <= inputRect.right + 50;
  
  return isCloseHorizontally || isCloseVertically;
}

// Check if element is visible
function isVisible(element) {
  if (!element) return false;
  
  const style = window.getComputedStyle(element);
  
  return element.offsetParent !== null && 
         style.display !== 'none' &&
         style.visibility !== 'hidden' &&
         style.opacity !== '0' &&
         element.getBoundingClientRect().width > 0 &&
         element.getBoundingClientRect().height > 0;
}

// Check status
function checkStatus() {
  log('Checking status');
  
  // Find status indicator elements
  const statusIndicators = [
    ...document.querySelectorAll('[aria-label*="status"]'),
    ...document.querySelectorAll('[data-status]'),
    ...document.querySelectorAll('.status-indicator'),
    ...document.querySelectorAll('.progress-indicator'),
    // Find text elements that may contain status information
    ...Array.from(document.querySelectorAll('div, span, p')).filter(el => 
      el.textContent && (
        el.textContent.includes('Processing') || 
        el.textContent.includes('Generating') ||
        el.textContent.includes('Writing') ||
        el.textContent.includes('Completed') ||
        el.textContent.includes('Ready') ||
        el.textContent.includes('Done')
      )
    )
  ];
  
  // Detect if AI is typing
  const isAITyping = document.querySelector('[role="progressbar"]') !== null;
  
  // Lưu trạng thái xử lý trước đó
  const wasProcessing = isProcessing;
  
  if (isAITyping) {
    currentStatus = 'Gemini is responding';
    isProcessing = true;
  } else if (statusIndicators.length > 0) {
    const statusText = statusIndicators[0].textContent.trim();
    log('Found status: ' + statusText);
    
    if (statusText.includes('Complete') || 
        statusText.includes('Ready') || 
        statusText.includes('Done')) {
      currentStatus = 'Completed';
      isProcessing = false;
    } else if (statusText.includes('Processing') || 
              statusText.includes('Generating')) {
      currentStatus = 'Processing';
      isProcessing = true;
    } else {
      currentStatus = 'Ready for prompt input';
      isProcessing = false;
    }
  } else {
    // Find prompt input element to check if ready
    const promptInput = findInputField();
    if (promptInput) {
      currentStatus = 'Ready for prompt input';
      isProcessing = false;
    } else {
      currentStatus = 'Status unknown';
    }
  }
  
  // Send current status to background script
  chrome.runtime.sendMessage({
    action: 'updateStatus',
    status: currentStatus,
    isProcessing: isProcessing
  });
  
  // Phát hiện chuyển trạng thái: từ đang xử lý sang hoàn thành
  if (wasProcessing && !isProcessing) {
    log('Phát hiện chuyển trạng thái: từ đang xử lý sang hoàn thành');
    
    // Kiểm tra và bắt đầu timer cho prompt tiếp theo
    chrome.storage.local.get(['settings', 'promptQueue'], function(data) {
      const settings = data.settings || { autoSubmit: true };
      const promptQueue = data.promptQueue || [];
      
      if (settings.autoSubmit && promptQueue.length > 0) {
        log('Auto-submit được bật và có ' + promptQueue.length + ' prompt trong hàng đợi');
        startAutoSubmitTimer();
      }
    });
  }
}

// Start auto-submit timer - FIXED BASED ON SORA EXAMPLE
function startAutoSubmitTimer() {
  // Clear current timer if exists
  stopAutoSubmitTimer();
  
  // Get settings to determine delay
  chrome.storage.local.get('settings', function(data) {
    const settings = data.settings || { autoSubmitDelay: 30 }; // Default to 30 seconds
    const delay = (settings.autoSubmitDelay || 30) * 1000;
    
    log('Starting auto-submit timer with ' + delay + 'ms delay');
    
    // Set timer - KEY FIX: Use direct function reference instead of nested function
    autoSubmitTimer = setTimeout(submitNextPrompt, delay);
  });
}

// Stop auto-submit timer
function stopAutoSubmitTimer() {
  if (autoSubmitTimer) {
    log('Stopping auto-submit timer');
    clearTimeout(autoSubmitTimer);
    autoSubmitTimer = null;
  }
}

// Send next prompt from queue - FIXED BASED ON SORA EXAMPLE
function submitNextPrompt() {
  log('Checking for next prompt to submit');
  
  // Skip if currently processing
  if (isProcessing) {
    log('Still processing previous prompt, will try again later');
    startAutoSubmitTimer(); // Re-start timer to try again later
    return;
  }
  
  chrome.storage.local.get('promptQueue', function(data) {
    const promptQueue = data.promptQueue || [];
    
    if (promptQueue.length > 0) {
      // Get first prompt from queue
      const nextPrompt = promptQueue.shift();
      
      log('Auto-submitting next prompt from queue: ' + nextPrompt.title);
      
      // Update queue first
      chrome.storage.local.set({ promptQueue: promptQueue }, function() {
        // Attempt to send prompt
        const success = submitPrompt(nextPrompt.text);
        
        if (success) {
          log('Successfully sent prompt from queue');
          
          // Mark as sent
          nextPrompt.isSent = true;
          nextPrompt.sentCount = (nextPrompt.sentCount || 0) + 1;
          
          // The timer will be restarted when AI response completes
          // via the checkStatus() function that detects status changes
        } else {
          log('Failed to send prompt, returning to queue');
          
          // Put prompt back at beginning of queue
          chrome.storage.local.get('promptQueue', function(data) {
            const currentQueue = data.promptQueue || [];
            currentQueue.unshift(nextPrompt);
            chrome.storage.local.set({ promptQueue: currentQueue });
            
            // Try again after a delay
            setTimeout(startAutoSubmitTimer, 10000);
          });
        }
      });
    } else {
      log('No prompts in queue');
    }
  });
}

// Debug function to help identify elements on the page
function debugPageElements() {
  log('=== GEMINI PROMPT HELPER DEBUG ===');
  
  // Log all textareas
  console.log('All textareas:');
  document.querySelectorAll('textarea').forEach((el, i) => {
    console.log(`Textarea ${i}:`, {
      placeholder: el.placeholder,
      id: el.id,
      className: el.className,
      ariaLabel: el.getAttribute('aria-label')
    });
  });
  
  // Log all inputs
  console.log('All inputs:');
  document.querySelectorAll('input[type="text"]').forEach((el, i) => {
    console.log(`Input ${i}:`, {
      placeholder: el.placeholder,
      id: el.id,
      className: el.className,
      ariaLabel: el.getAttribute('aria-label')
    });
  });
  
  // Log all buttons
  console.log('All buttons:');
  document.querySelectorAll('button').forEach((el, i) => {
    console.log(`Button ${i}:`, {
      text: el.textContent.trim(),
      id: el.id,
      className: el.className,
      ariaLabel: el.getAttribute('aria-label')
    });
  });
  
  console.log('=== END DEBUG ===');
}

// Set up periodic checking
chrome.storage.local.get('settings', function(data) {
  const settings = data.settings || { checkInterval: 10 };
  log('Setting up status check every ' + settings.checkInterval + ' seconds');
  setInterval(checkStatus, settings.checkInterval * 1000);
});

// Run debug automatically after a delay
setTimeout(debugPageElements, 3000);

// Initialize when page loads
window.addEventListener('load', function() {
  log('Page loaded, initializing connection');
  setTimeout(initializeConnection, 1500); // Wait for page to fully load
});

// Initialize immediately in case page is already loaded
initializeConnection();