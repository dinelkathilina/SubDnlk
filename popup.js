document.getElementById('srtFileInput').addEventListener('change', function(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();

  // Read as text, explicitly assuming UTF-8 to handle Sinhala and other Unicode
  reader.onload = function(e) {
    const srtText = e.target.result;
    document.getElementById('status').innerText = "File loaded. Injecting to YouTube...";
    
    // Send the raw text to the active YouTube tab
    chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
      if (tabs.length === 0 || !tabs[0].url.includes("youtube.com")) {
        document.getElementById('status').innerText = "Error: Please open a YouTube video first.";
        return;
      }
      
      chrome.tabs.sendMessage(tabs[0].id, {
        action: "loadSrt",
        data: srtText,
        filename: file.name
      }, function(response) {
        if (chrome.runtime.lastError) {
           document.getElementById('status').innerText = "Error connecting to YouTube tab. Try refreshing the page.";
        } else {
           document.getElementById('status').innerText = "Success! Check the Subtitle Explorer on the YouTube player.";
           window.close();
        }
      });
    });
  };

  reader.onerror = function() {
    document.getElementById('status').innerText = "Error reading file.";
  };

  reader.readAsText(file, "UTF-8");
});
