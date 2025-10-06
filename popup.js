// popup.js - Handles the extension popup UI
document.addEventListener('DOMContentLoaded', function() {
  let statusCheckTimer = null;
  let autoSubmitTimer = null;
  let statusCheckCountdown = 10;
  let autoSubmitCountdown = 65; // Changed from 30 to 65 seconds (like in Sora)
  
  // Get DOM elements
  const tabs = document.querySelectorAll('.tab');
  const tabContents = document.querySelectorAll('.tab-content');
  const promptInput = document.getElementById('prompt-input');
  const addPromptButton = document.getElementById('add-prompt');
  const sendPromptButton = document.getElementById('send-prompt');
  const statusDisplay = document.getElementById('status-display');
  const promptQueueElement = document.getElementById('prompt-queue');
  const clearQueueButtons = document.querySelectorAll('#clear-queue, #clear-queue-top');
  const checkIntervalInput = document.getElementById('check-interval');
  const autoSubmitDelayInput = document.getElementById('auto-submit-delay');
  const autoSubmitCheckbox = document.getElementById('auto-submit');
  const saveSettingsButton = document.getElementById('save-settings');
  const imageCheckbox = document.getElementById('create-image-mode');
  
  // Initialize countdown displays
  const countdownElements = {
    main: document.getElementById('status-interval-countdown'),
    autoSubmit: document.getElementById('auto-submit-countdown'),
    queue: document.getElementById('status-interval-countdown-queue'),
    autoSubmitQueue: document.getElementById('auto-submit-countdown-queue'),
    settings: document.getElementById('status-interval-countdown-settings'),
    autoSubmitSettings: document.getElementById('auto-submit-countdown-settings')
  };
  
  // Tab switching functionality
  tabs.forEach(tab => {
    tab.addEventListener('click', function() {
      // Remove active class from all tabs
      tabs.forEach(t => t.classList.remove('active'));
      
      // Add active class to clicked tab
      this.classList.add('active');
      
      // Hide all tab contents
      tabContents.forEach(content => content.classList.remove('active'));
      
      // Show selected tab content
      const tabId = this.getAttribute('data-tab');
      document.getElementById(tabId + '-tab').classList.add('active');
      
      // Refresh prompt queue when switching to queue tab
      if (tabId === 'queue') {
        loadPromptQueue();
      }
    });
  });
  
  // Initialize settings from storage
  function loadSettings() {
    chrome.storage.local.get('settings', function(data) {
      const settings = data.settings || {
        checkInterval: 10,
        autoSubmit: true,
        autoSubmitDelay: 65 // Changed from 30 to 65 seconds (like in Sora)
      };
      
      checkIntervalInput.value = settings.checkInterval;
      autoSubmitDelayInput.value = settings.autoSubmitDelay;
      autoSubmitCheckbox.checked = settings.autoSubmit;
      
      statusCheckCountdown = settings.checkInterval;
      autoSubmitCountdown = settings.autoSubmitDelay;
      
      updateCountdowns();
    });
  }
  
  // Save settings to storage
  saveSettingsButton.addEventListener('click', function() {
    const settings = {
      checkInterval: parseInt(checkIntervalInput.value, 10),
      autoSubmit: autoSubmitCheckbox.checked,
      autoSubmitDelay: parseInt(autoSubmitDelayInput.value, 10)
    };
    
    chrome.storage.local.set({ settings: settings }, function() {
      statusCheckCountdown = settings.checkInterval;
      autoSubmitCountdown = settings.autoSubmitDelay;
      
      updateCountdowns();
      
      // Notify content script of settings change
      chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
        if (tabs[0] && tabs[0].url.includes('gemini.google.com')) {
          chrome.tabs.sendMessage(tabs[0].id, {
            action: settings.autoSubmit ? 'enableAutoSubmit' : 'disableAutoSubmit'
          });
        }
      });
      
      // Show saved notification
      const saveButton = document.getElementById('save-settings');
      const originalText = saveButton.textContent;
      saveButton.textContent = 'Saved!';
      setTimeout(() => {
        saveButton.textContent = originalText;
      }, 1500);
    });
  });
  
  // Update status display
  function updateStatus() {
    chrome.runtime.sendMessage({ action: 'getStatus' }, function(response) {
      if (response) {
        statusDisplay.textContent = 'Status: ' + response.status;
        
        // Change status color based on state
        if (response.isProcessing) {
          statusDisplay.style.backgroundColor = '#d1ecf1';
          statusDisplay.style.color = '#0c5460';
        } else if (response.status.includes('Ready')) {
          statusDisplay.style.backgroundColor = '#d4edda';
          statusDisplay.style.color = '#155724';
        } else if (response.status.includes('Not')) {
          statusDisplay.style.backgroundColor = '#f8d7da';
          statusDisplay.style.color = '#721c24';
        } else {
          statusDisplay.style.backgroundColor = '#f0f0f0';
          statusDisplay.style.color = '#333';
        }
        
        // Update counters
        updateCountdowns();
      }
    });
  }
  
  // Update countdown displays
  function updateCountdowns() {
    // Update all countdown displays
    Object.values(countdownElements).forEach(el => {
      if (el) {
        if (el.id.includes('status-interval')) {
          el.textContent = statusCheckCountdown;
        } else if (el.id.includes('auto-submit')) {
          el.textContent = autoSubmitCountdown;
          
          // Add visual warning when close to trigger
          if (autoSubmitCountdown < 10) {
            el.classList.add('danger');
            el.classList.remove('warning');
          } else if (autoSubmitCountdown < 30) {
            el.classList.add('warning');
            el.classList.remove('danger');
          } else {
            el.classList.remove('warning');
            el.classList.remove('danger');
          }
        }
      }
    });
  }
  
  // Function to parse multiple prompts from input text with improved formatting
  function parseMultiplePrompts(inputText) {
    const promptsArray = [];
    
    // Chuẩn hóa text đầu vào, thay thế xuống dòng
    const normalizedText = inputText.replace(/\r\n/g, '\n');
    
    // Pattern để tìm cấu trúc dạng số + dấu chấm + tiêu đề + nội dung
    const promptPattern = /(\d+\s*\.\s*[^\n]+)[\s\n]+([\s\S]+?)(?=\n\s*\d+\s*\.\s*|\s*$)/g;
    
    let match;
    let foundMatch = false;
    
    while ((match = promptPattern.exec(normalizedText)) !== null) {
      foundMatch = true;
      
      // Tiêu đề: xóa định dạng như **, *, " và dọn dẹp khoảng trắng
      let title = match[1];
      title = title.replace(/[\*"]/g, '').trim();
      
      // Nội dung: xóa định dạng như **, *, " và dọn dẹp khoảng trắng
      let promptText = match[2];
      promptText = promptText.replace(/^[\s\*"]+|[\s\*"]+$/gm, '').trim();
      
      promptsArray.push({
        title: title,
        text: promptText
      });
    }
    
    // Nếu không tìm thấy cấu trúc chính, hãy thử một mẫu khác
    if (!foundMatch) {
      // Pattern đơn giản hơn, tìm các dòng bắt đầu bằng số + dấu chấm
      const simplePattern = /(\d+\s*\.\s*[^\n]+)\n([\s\S]+?)(?=\n\s*\d+\s*\.|\s*$)/g;
      
      while ((match = simplePattern.exec(normalizedText)) !== null) {
        foundMatch = true;
        
        // Xử lý tương tự như trên
        let title = match[1].replace(/[\*"]/g, '').trim();
        let promptText = match[2].replace(/^[\s\*"]+|[\s\*"]+$/gm, '').trim();
        
        promptsArray.push({
          title: title,
          text: promptText
        });
      }
    }
    
    // Nếu vẫn không tìm thấy mẫu batch, xử lý toàn bộ như một prompt
    if (promptsArray.length === 0) {
      promptsArray.push({
        title: 'Prompt',
        text: inputText.trim()
      });
    }
    
    return promptsArray;
  }
  
  // Add image creation text if needed
  function processImagePrompt(promptText) {
    if (imageCheckbox && imageCheckbox.checked) {
      // Check if prompt already contains image creation instruction
      if (!promptText.toLowerCase().includes('create image') && 
          !promptText.toLowerCase().includes('tạo hình ảnh')) {
        return 'Create image: ' + promptText;
      }
    }
    return promptText;
  }
  
  // Add prompt to queue
  addPromptButton.addEventListener('click', function() {
    const inputText = promptInput.value.trim();
    
    if (!inputText) return;
    
    // Parse multiple prompts
    const prompts = parseMultiplePrompts(inputText);
    
    // Add to queue
    chrome.storage.local.get('promptQueue', function(data) {
      const promptQueue = data.promptQueue || [];
      
      // Process each prompt
      prompts.forEach(prompt => {
        // Add image creation text if needed
        prompt.text = processImagePrompt(prompt.text);
        
        promptQueue.push({
          title: prompt.title,
          text: prompt.text,
          createdAt: new Date().toISOString(),
          isSent: false
        });
      });
      
      // Save updated queue
      chrome.storage.local.set({ promptQueue: promptQueue }, function() {
        // Show feedback
        promptInput.value = '';
        loadPromptQueue();
        
        // Show notification
        statusDisplay.textContent = 'Status: ' + prompts.length + ' prompt(s) added to queue';
        statusDisplay.style.backgroundColor = '#d4edda';
        statusDisplay.style.color = '#155724';
      });
    });
  });
  
  // Send prompt immediately
  sendPromptButton.addEventListener('click', function() {
    const inputText = promptInput.value.trim();
    
    if (!inputText) return;
    
    // Check if on Gemini page
    chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
      if (tabs[0] && tabs[0].url.includes('gemini.google.com')) {
        // Process image prompt if needed
        const processedText = processImagePrompt(inputText);
        
        // Send to content script
        chrome.tabs.sendMessage(tabs[0].id, {
          action: 'submitPrompt',
          prompt: processedText
        }, function(response) {
          if (response && response.success) {
            // Show success
            statusDisplay.textContent = 'Status: Prompt sent to Gemini';
            statusDisplay.style.backgroundColor = '#d4edda';
            statusDisplay.style.color = '#155724';
            
            // Clear input
            promptInput.value = '';
          } else {
            // Show error
            statusDisplay.textContent = 'Status: Failed to send prompt';
            statusDisplay.style.backgroundColor = '#f8d7da';
            statusDisplay.style.color = '#721c24';
          }
        });
      } else {
        // Not on Gemini page
        statusDisplay.textContent = 'Status: Please open Gemini page first';
        statusDisplay.style.backgroundColor = '#f8d7da';
        statusDisplay.style.color = '#721c24';
      }
    });
  });
  
  // Load prompt queue from storage
  function loadPromptQueue() {
    chrome.storage.local.get('promptQueue', function(data) {
      const promptQueue = data.promptQueue || [];
      
      // Clear queue element
      promptQueueElement.innerHTML = '';
      
      if (promptQueue.length === 0) {
        // Show empty message
        const emptyElement = document.createElement('div');
        emptyElement.className = 'prompt-item';
        emptyElement.innerHTML = 'Queue is empty. Add prompts from the Create tab.';
        promptQueueElement.appendChild(emptyElement);
        return;
      }
      
      // Add each prompt to the list
      promptQueue.forEach((prompt, index) => {
        const promptElement = document.createElement('div');
        promptElement.className = 'prompt-item';
        
        // Add sent class if prompt has been sent
        if (prompt.isSent) {
          promptElement.classList.add('sent');
        }
        
        // Create title element with sent badge if needed
        const titleElement = document.createElement('h3');
        titleElement.textContent = prompt.title;
        
        if (prompt.isSent && prompt.sentCount > 0) {
          const badgeSpan = document.createElement('span');
          badgeSpan.className = 'sent-badge';
          badgeSpan.textContent = 'Sent (' + prompt.sentCount + ')';
          titleElement.appendChild(badgeSpan);
        }
        
        promptElement.appendChild(titleElement);
        
        // Create preview element
        const previewElement = document.createElement('p');
        // Truncate long prompts
        previewElement.textContent = prompt.text.length > 100 ? 
          prompt.text.substring(0, 100) + '...' : 
          prompt.text;
        promptElement.appendChild(previewElement);
        
        // Add created date
        if (prompt.createdAt) {
          const dateElement = document.createElement('small');
          dateElement.textContent = 'Added: ' + new Date(prompt.createdAt).toLocaleString();
          promptElement.appendChild(dateElement);
        }
        
        // Add controls
        const controlsElement = document.createElement('div');
        controlsElement.className = 'prompt-controls';
        
        // View button
        const viewButton = document.createElement('button');
        viewButton.className = 'view-prompt';
        viewButton.textContent = 'View';
        viewButton.addEventListener('click', function() {
          alert(prompt.text);
        });
        controlsElement.appendChild(viewButton);
        
        // Edit button
        const editButton = document.createElement('button');
        editButton.className = 'edit-prompt';
        editButton.textContent = 'Edit';
        editButton.addEventListener('click', function() {
          const newText = prompt.text;
          const newTitle = prompt.title;
          // Set values in create tab
          promptInput.value = prompt.text;
          
          // Switch to create tab
          tabs.forEach(t => t.classList.remove('active'));
          document.querySelector('.tab[data-tab="create"]').classList.add('active');
          
          tabContents.forEach(content => content.classList.remove('active'));
          document.getElementById('create-tab').classList.add('active');
          
          // Remove from queue
          removePromptFromQueue(index);
        });
        controlsElement.appendChild(editButton);
        
        // Send now button
        const sendNowButton = document.createElement('button');
        sendNowButton.className = 'send-now-prompt';
        sendNowButton.textContent = 'Send Now';
        sendNowButton.addEventListener('click', function() {
          // Remove from queue
          removePromptFromQueue(index);
          
          // Send to content script
          chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
            if (tabs[0] && tabs[0].url.includes('gemini.google.com')) {
              chrome.tabs.sendMessage(tabs[0].id, {
                action: 'submitPrompt',
                prompt: prompt.text
              });
            } else {
              statusDisplay.textContent = 'Status: Please open Gemini page first';
              statusDisplay.style.backgroundColor = '#f8d7da';
              statusDisplay.style.color = '#721c24';
            }
          });
        });
        controlsElement.appendChild(sendNowButton);
        
        // Remove button
        const removeButton = document.createElement('button');
        removeButton.className = 'remove-prompt';
        removeButton.textContent = 'Remove';
        removeButton.addEventListener('click', function() {
          removePromptFromQueue(index);
        });
        controlsElement.appendChild(removeButton);
        
        promptElement.appendChild(controlsElement);
        promptQueueElement.appendChild(promptElement);
      });
    });
  }
  
  // Remove prompt from queue
  function removePromptFromQueue(index) {
    chrome.storage.local.get('promptQueue', function(data) {
      const promptQueue = data.promptQueue || [];
      
      // Remove the prompt at index
      promptQueue.splice(index, 1);
      
      // Save updated queue
      chrome.storage.local.set({ promptQueue: promptQueue }, function() {
        // Refresh queue display
        loadPromptQueue();
      });
    });
  }
  
  // Clear queue
  clearQueueButtons.forEach(button => {
    button.addEventListener('click', function() {
      if (confirm('Are you sure you want to clear the queue?')) {
        chrome.storage.local.set({ promptQueue: [] }, function() {
          loadPromptQueue();
        });
      }
    });
  });
  
  // Start timers
  function startTimers() {
    // Clear existing timers
    clearInterval(statusCheckTimer);
    clearInterval(autoSubmitTimer);
    
    // Start status check countdown
    statusCheckTimer = setInterval(function() {
      statusCheckCountdown--;
      
      if (statusCheckCountdown <= 0) {
        chrome.storage.local.get('settings', function(data) {
          const settings = data.settings || { checkInterval: 10 };
          statusCheckCountdown = settings.checkInterval;
          updateStatus();
        });
      }
      
      updateCountdowns();
    }, 1000);
    
    // Start auto-submit countdown
    autoSubmitTimer = setInterval(function() {
      autoSubmitCountdown--;
      
      if (autoSubmitCountdown <= 0) {
        chrome.storage.local.get('settings', function(data) {
          const settings = data.settings || { autoSubmitDelay: 65 };
          autoSubmitCountdown = settings.autoSubmitDelay;
        });
      }
      
      updateCountdowns();
    }, 1000);
  }
  
  // Initialize popup
  function initPopup() {
    // Load settings
    loadSettings();
    
    // Load prompt queue
    loadPromptQueue();
    
    // Update status
    updateStatus();
    
    // Start timers
    startTimers();
  }
  
  // Initialize
  initPopup();
});