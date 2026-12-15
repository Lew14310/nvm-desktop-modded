// Load saved URL when options page opens
document.addEventListener('DOMContentLoaded', () => {
  chrome.storage.sync.get(['redirectUrl'], (result) => {
    if (result.redirectUrl) {
      document.getElementById('redirectUrl').value = result.redirectUrl;
    }
  });
});

// Save URL when form is submitted
document.getElementById('settingsForm').addEventListener('submit', (e) => {
  e.preventDefault();
  
  const url = document.getElementById('redirectUrl').value.trim();
  const statusDiv = document.getElementById('status');
  
  if (!url) {
    showStatus('Please enter a valid URL', 'error');
    return;
  }
  
  // Validate URL format
  try {
    new URL(url);
  } catch (e) {
    showStatus('Please enter a valid URL (must start with http:// or https://)', 'error');
    return;
  }
  
  // Save to storage
  chrome.storage.sync.set({ redirectUrl: url }, () => {
    showStatus('Settings saved successfully!', 'success');
  });
});

function showStatus(message, type) {
  const statusDiv = document.getElementById('status');
  statusDiv.textContent = message;
  statusDiv.className = `status ${type}`;
  statusDiv.style.display = 'block';
  
  // Hide status after 3 seconds
  setTimeout(() => {
    statusDiv.style.display = 'none';
  }, 3000);
}
