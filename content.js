let subtitles = [];
let videoElement = null;
let subtitleOverlay = null;
let explorerPanel = null;
let explorerList = null;

// Sync State
let anchor1 = { videoMs: 0, subMs: 0 };
let anchor2 = null;
let stretchFactor = 1.0;

let isDragging = false;
let dragOffset = { x: 0, y: 0 };

// 1. Initialize UI Elements
function initUI() {
    if (subtitleOverlay) return; // already initialized

    // Find the YouTube video player container
    const playerContainer = document.querySelector('.html5-video-player');
    if (!playerContainer) {
        console.error("KM SubSync: Cannot find YouTube player container.");
        return;
    }

    // A. Create the Subtitle Text Overlay
    subtitleOverlay = document.createElement('div');
    subtitleOverlay.id = 'km-sub-renderer';
    
    // Create an inner span for the actual text line
    const subLine = document.createElement('span');
    subLine.className = 'km-sub-line';
    subLine.innerHTML = ''; // Start empty
    subtitleOverlay.appendChild(subLine);
    
    playerContainer.appendChild(subtitleOverlay);

    // B. Create the Explorer Sidebar Panel
    if (!explorerPanel) {
        explorerPanel = document.createElement('div');
        explorerPanel.id = 'km-sub-explorer-panel';
        document.body.appendChild(explorerPanel);
    }
    explorerPanel.classList.add('km-open');
    explorerPanel.innerHTML = `
        <div id="km-explorer-header">
            <h3>KM Subtitle Explorer</h3>
            <div>
                <button id="km-explorer-settings-btn" style="background:none; border:none; cursor:pointer;" title="Preferences">⚙️</button>
                <button id="km-explorer-close" style="background:none; border:none; color:#ccc; font-size:18px; cursor:pointer;">&times;</button>
            </div>
        </div>
        <div id="km-explorer-settings" style="display:none; padding:15px; border-bottom:1px solid #2a2a2a; font-size:12px; flex-direction: column; gap: 12px; background: #222;">
            <div style="display: flex; justify-content: space-between; align-items:center;">Text Color: <input type="color" id="km-cfg-text" value="#ffffff" style="cursor:pointer"></div>
            <div style="display: flex; justify-content: space-between; align-items:center;">Outline: <input type="color" id="km-cfg-outline" value="#000000" style="cursor:pointer"></div>
            <div style="display: flex; justify-content: space-between; align-items:center;">Bg Color: <input type="color" id="km-cfg-bg" value="#000000" style="cursor:pointer"></div>
            <div style="display: flex; justify-content: space-between; align-items:center;">Bg Opacity: <input type="range" id="km-cfg-opacity" min="0" max="1" step="0.1" value="0" style="cursor:pointer"></div>
        </div>
        <div id="km-explorer-controls">
            <span id="km-sync-status">Status: No Anchors</span>
            <button id="km-reset-sync" class="km-action-btn">Reset Sync</button>
        </div>
        <ul id="km-sub-list"></ul>
    `;
    
    explorerList = document.getElementById('km-sub-list');

    // Close button
    document.getElementById('km-explorer-close').addEventListener('click', () => {
        explorerPanel.classList.remove('km-open');
    });
    
    // Settings Toggle & Logic
    const settingsPanel = document.getElementById('km-explorer-settings');
    document.getElementById('km-explorer-settings-btn').addEventListener('click', () => {
        settingsPanel.style.display = settingsPanel.style.display === 'none' ? 'flex' : 'none';
    });

    const setRootVar = (name, val) => {
        if (subtitleOverlay) subtitleOverlay.style.setProperty(name, val);
    };

    const hexToRgba = (hex, alpha) => {
        const r = parseInt(hex.slice(1, 3), 16) || 0;
        const g = parseInt(hex.slice(3, 5), 16) || 0;
        const b = parseInt(hex.slice(5, 7), 16) || 0;
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    };

    const updateBg = () => {
        const hex = document.getElementById('km-cfg-bg').value;
        const op = document.getElementById('km-cfg-opacity').value;
        setRootVar('--km-bg-color', hexToRgba(hex, op));
    };

    document.getElementById('km-cfg-text').addEventListener('input', (e) => setRootVar('--km-text-color', e.target.value));
    document.getElementById('km-cfg-outline').addEventListener('input', (e) => setRootVar('--km-outline-color', e.target.value));
    document.getElementById('km-cfg-bg').addEventListener('input', updateBg);
    document.getElementById('km-cfg-opacity').addEventListener('input', updateBg);
    
    // Reset sync
    document.getElementById('km-reset-sync').addEventListener('click', () => {
        anchor1 = { videoMs: 0, subMs: 0 };
        anchor2 = null;
        stretchFactor = 1.0;
        updateStatusText();
        renderExplorerList(); // Recolor list
    });

    // C. Inject Button into YouTube bottom controls
    injectControlButton();
}

function injectControlButton() {
    // Wait for YT controls to exist
    const interval = setInterval(() => {
        const rightControls = document.querySelector('.ytp-right-controls');
        if (rightControls && !document.getElementById('km-yt-btn')) {
            const btn = document.createElement('button');
            btn.id = 'km-yt-btn';
            btn.className = 'ytp-button ytp-km-button';
            btn.title = 'KM Subtitle Explorer';
            btn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M4 6h16v12H4z" fill="none" stroke="#fff" stroke-width="2"></path><path d="M6 10h4v2H6zm6 0h6v2h-6zm-6 4h12v2H6z" fill="#fff"></path></svg>`;
            
            btn.addEventListener('click', () => {
                if (explorerPanel) {
                    explorerPanel.classList.toggle('km-open');
                    if (explorerPanel.classList.contains('km-open') && lastActiveIndex !== -1) {
                        const activeLi = document.getElementById('km-row-' + lastActiveIndex);
                        if (activeLi) activeLi.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                }
            });
            
            // Insert it right before the native CC button
            const ccBtn = rightControls.querySelector('.ytp-subtitles-button');
            if (ccBtn && ccBtn.parentNode === rightControls) {
                try {
                    rightControls.insertBefore(btn, ccBtn);
                } catch(e) {
                    rightControls.prepend(btn);
                }
            } else {
                rightControls.prepend(btn);
            }
            clearInterval(interval);
        }
    }, 1000);
}

// 2. Load Data and Render UI
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "loadSrt") {
        initUI();
        
        // srtParser is available from manifest content_scripts
        subtitles = parseSrt(request.data); 
        
        // Reset sync state
        anchor1 = { videoMs: 0, subMs: 0 };
        anchor2 = null;
        stretchFactor = 1.0;
        updateStatusText();

        renderExplorerList();

        // Connect Video Update Loop
        videoElement = document.querySelector('video');
        if (videoElement) {
            videoElement.addEventListener('timeupdate', onTimeUpdate);
        }

        // Auto-open panel
        explorerPanel.classList.add('km-open');
        
        sendResponse({ success: true });
    }
});

function renderExplorerList() {
    explorerList.innerHTML = '';
    
    subtitles.forEach((sub, index) => {
        const li = document.createElement('li');
        li.className = 'km-list-row';
        li.id = 'km-row-' + index;
        
        // Visual indicator if this is an anchor
        const isAnchor1 = (anchor1.subMs === sub.originalStartMs && anchor1.videoMs !== 0);
        const isAnchor2 = (anchor2 && anchor2.subMs === sub.originalStartMs);
        if (isAnchor1 || isAnchor2) li.classList.add('anchor');

        li.innerHTML = `
            <div class="km-list-time">${formatMsToTime(sub.originalStartMs)}</div>
            <div class="km-list-text">${sub.text}</div>
            <div class="km-sync-btn-group">
                <button class="km-action-btn km-sync-btn" title="Sync here">🔄 Sync</button>
                <button class="km-action-btn km-anchor-btn" title="Set Drift Anchor">⚓ Drift</button>
            </div>
        `;
        
        // Sync Logic Handlers
        const syncBtn = li.querySelector('.km-sync-btn');
        const driftBtn = li.querySelector('.km-anchor-btn');

        syncBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!videoElement) return;
            
            // Single Point Focus Offset
            anchor1 = {
                videoMs: videoElement.currentTime * 1000,
                subMs: sub.originalStartMs
            };
            anchor2 = null; // Clear secondary anchor
            stretchFactor = 1.0;
            
            updateStatusText();
            renderExplorerList(); // Re-render to show active styling
        });

        driftBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!videoElement) return;

            // Two-Point Drift Fix
            if (anchor1.videoMs === 0) {
                alert("Please click '🔄 Sync' on an earlier line first to set the primary point.");
                return;
            }

            anchor2 = {
                videoMs: videoElement.currentTime * 1000,
                subMs: sub.originalStartMs
            };

            // Calculate Stretch Factor
            const deltaVideo = anchor2.videoMs - anchor1.videoMs;
            const deltaSub = anchor2.subMs - anchor1.subMs;
            
            if (deltaSub === 0) {
                alert("Invalid anchor point.");
                anchor2 = null;
                return;
            }

            stretchFactor = deltaVideo / deltaSub;
            updateStatusText();
            renderExplorerList();
        });

        // Clicking the row itself jumps the video to that subtitle
        li.addEventListener('click', () => {
             if (videoElement) {
                 // Inverse math: What video time matches this subtitle time?
                 const targetVideoMs = anchor1.videoMs + ((sub.originalStartMs - anchor1.subMs) * stretchFactor);
                 videoElement.currentTime = targetVideoMs / 1000;
             }
        });

        explorerList.appendChild(li);
    });
}

function updateStatusText() {
    const statEl = document.getElementById('km-sync-status');
    if (anchor2) {
        statEl.innerText = `Drift Fixed (Stretch: ${stretchFactor.toFixed(3)}x)`;
        statEl.style.color = "#FFC107";
    } else if (anchor1.videoMs !== 0) {
        const offsetSec = ((anchor1.videoMs - anchor1.subMs) / 1000).toFixed(1);
        statEl.innerText = `Offset Active (${offsetSec}s)`;
        statEl.style.color = "#4CAF50";
    } else {
        statEl.innerText = "Status: Default Time";
        statEl.style.color = "#aaa";
    }
}

// 3. Render Loop
let lastActiveIndex = -1;

function onTimeUpdate() {
    if (!videoElement || subtitles.length === 0) return;

    const currentVideoMs = videoElement.currentTime * 1000;
    
    // Calculate Virtual Subtitle Time mapping linearly
    // VirtualTime = SubTimeA + (CurrentVideoTime - VideoTimeA) / StretchFactor
    const virtualMs = anchor1.subMs + ((currentVideoMs - anchor1.videoMs) / stretchFactor);

    // Find the current subtitle
    // For production, use binary search. We iterate since arrays are relatively small.
    let activeSub = null;
    let newIndex = -1;

    for (let i = 0; i < subtitles.length; i++) {
        const sub = subtitles[i];
        if (virtualMs >= sub.originalStartMs && virtualMs <= sub.originalEndMs) {
            activeSub = sub;
            newIndex = i;
            break;
        }
    }

    const subLineEl = subtitleOverlay.querySelector('.km-sub-line');

    if (activeSub) {
        if (newIndex !== lastActiveIndex) {
            if (lastActiveIndex !== -1) {
                const oldLi = document.getElementById('km-row-' + lastActiveIndex);
                if (oldLi) oldLi.classList.remove('playing');
            }

            subLineEl.innerHTML = activeSub.text;
            lastActiveIndex = newIndex;
            
            const newLi = document.getElementById('km-row-' + newIndex);
            if (newLi) {
                newLi.classList.add('playing');
                if (explorerPanel.classList.contains('km-open')) {
                    newLi.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
            }
        }
    } else {
        if (lastActiveIndex !== -1) {
            subLineEl.innerHTML = '';
            const oldLi = document.getElementById('km-row-' + lastActiveIndex);
            if (oldLi) oldLi.classList.remove('playing');
            lastActiveIndex = -1;
        }
    }
}

// 4. Hotkeys for Quick Syncing (Like VLC)
document.addEventListener('keydown', (e) => {
    if (subtitles.length === 0) return;
    
    // Ignore if user is typing in a YouTube comment or search box
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) return;

    // Use [ and ] keys to shift subtitles by 500ms
    if (e.key === '[' || e.key === ']') {
        // If anchor1 doesn't exist yet, initialize it to current time
        if (anchor1.videoMs === 0) {
            anchor1.videoMs = videoElement.currentTime * 1000;
            anchor1.subMs = anchor1.videoMs; 
        }

        if (e.key === '[') {
            anchor1.subMs += 500; // Delay subtitles by 0.5s
        } else if (e.key === ']') {
            anchor1.subMs -= 500; // Hasten subtitles by 0.5s
        }
        
        // Disable drift stretch temporarily since user is doing manual offset tweaking
        anchor2 = null;
        stretchFactor = 1.0;
        
        updateStatusText();
        onTimeUpdate(); // Force a re-render immediately
        
        // Show a brief on-screen notification
        const statEl = document.getElementById('km-sync-status');
        if (statEl) {
            const originalText = statEl.innerText;
            statEl.innerText = (e.key === '[' ? 'Delayed -0.5s' : 'Hasten +0.5s');
            setTimeout(() => { updateStatusText(); }, 1000);
        }
    }
});
