console.log('WebGazer Content Script Loaded');

let isTracking = false;

function isContextValid() {
    try {
        return !!(chrome.runtime && chrome.runtime.id);
    } catch (e) {
        return false;
    }
}

// ── Shared server URL resolver ────────────────────────────────────────────────
// Always reads from storage so background.js auto-detect is always fresh.
// No caching: the read is ~0.1ms from local storage and avoids stale URL bugs.
async function getServerUrl() {
    const result = await new Promise(resolve => chrome.storage.local.get(['serverUrl'], resolve));
    return result.serverUrl || 'https://fractal.qzz.io';
}

// Inject UI
const ui = document.createElement('div');
ui.id = 'wg-overlay';
ui.innerHTML = `
  <div id="wg-drag-handle" title="Drag to move">
    <div class="wg-grip-line"></div>
    <div class="wg-grip-line"></div>
  </div>
  <div style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
    <div style="display: flex; align-items: center; gap: 8px; cursor: pointer;" id="wg-status-container">
      <div id="wg-status-indicator" class="status-noface"></div>
      <span id="wg-status-text">Ready</span>
    </div>
    <button id="wg-btn-close" title="Minimize" style="background: transparent; border: none; color: var(--wg-text-muted); cursor: pointer; padding: 4px; font-size: 14px; display: flex; align-items: center; justify-content: center;">✕</button>
  </div>
  <div id="wg-controls">
    <button id="wg-btn-calibrate">Calibrate</button>
    <button id="wg-btn-gazedot" title="Toggle gaze dot visibility">🔴 Dot: On</button>
  </div>
  <div id="wg-conn-info">
    <div id="wg-conn-dot" style="background: var(--wg-danger);"></div>
    <span id="wg-conn-text">Disconnected</span>
  </div>
  <div id="wg-recovery-container" class="wg-recovery-hidden">
    <div id="wg-recovery-header">
      <span style="font-weight: 600; font-size: 11px; color: var(--wg-primary);">Missed Content:</span>
      <button id="wg-recovery-dismiss" title="Dismiss">✕</button>
    </div>
    <div id="wg-recovery-text"></div>
  </div>
  <div id="wg-resources" style="display: none;">
    <div class="wg-resources-header">
        <span class="wg-resources-label">Resources</span>
        <a href="#" id="wg-hub-link" class="wg-hub-link" target="_blank">Session Hub ↗</a>
    </div>
    <div id="wg-resource-list"></div>
  </div>
  <div id="wg-toast-container">
    <div id="wg-toast-text"></div>
  </div>
`;
document.body.appendChild(ui);

const statusIndicator = document.getElementById('wg-status-indicator');
const statusText = document.getElementById('wg-status-text');
const calibrateBtn = document.getElementById('wg-btn-calibrate');
const closeBtn = document.getElementById('wg-btn-close');
const gazeDotBtn = document.getElementById('wg-btn-gazedot');
const dragHandle = document.getElementById('wg-drag-handle');

// Gaze dot toggle
let gazeDotVisible = true;
chrome.storage.local.get(['gazeDotVisible'], (res) => {
    if (res.gazeDotVisible === false) {
        gazeDotVisible = false;
        gazeDotBtn.textContent = '⚫ Dot: Off';
        if (typeof webgazer !== 'undefined') webgazer.showPredictionPoints(false);
    }
});
gazeDotBtn.onclick = () => {
    gazeDotVisible = !gazeDotVisible;
    gazeDotBtn.textContent = gazeDotVisible ? '🔴 Dot: On' : '⚫ Dot: Off';
    chrome.storage.local.set({ gazeDotVisible });
    if (typeof webgazer !== 'undefined') webgazer.showPredictionPoints(gazeDotVisible);
};

// Dragging Logic
let isDragging = false;
let currentX;
let currentY;
let initialX;
let initialY;
let xOffset = 0;
let yOffset = 0;

dragHandle.addEventListener('mousedown', dragStart);
document.addEventListener('mousemove', drag);
document.addEventListener('mouseup', dragEnd);

function dragStart(e) {
    initialX = e.clientX - xOffset;
    initialY = e.clientY - yOffset;
    if (e.target === dragHandle || dragHandle.contains(e.target)) {
        isDragging = true;
    }
}

function drag(e) {
    if (isDragging) {
        e.preventDefault();
        currentX = e.clientX - initialX;
        currentY = e.clientY - initialY;
        xOffset = currentX;
        yOffset = currentY;
        setTranslate(currentX, currentY, ui);
    }
}

function setTranslate(xPos, yPos, el) {
    el.style.transform = `translate3d(${xPos}px, ${yPos}px, 0)`;
}

function dragEnd(e) {
    initialX = currentX;
    initialY = currentY;
    isDragging = false;
}

// Visibility Controls
closeBtn.onclick = () => {
    ui.classList.toggle('wg-hidden');
    if (ui.classList.contains('wg-hidden')) {
        closeBtn.innerText = '+';
    } else {
        closeBtn.innerText = '✕';
    }
};

// Initialize WebGazer
try {
    setTimeout(init, 2000);
} catch (e) {
    console.error("WebGazer Extension: Error during init timeout", e);
}

// Nudge Handler - Native only now, but keep listener for other potential messages
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    try {
        if (!isContextValid()) return;
        if (request.type === 'RECOVERY_SUMMARY') {
            showRecoverySummary(request.summary);
        } else if (request.type === 'RESOURCE_ADDED') {
            const note = request.resource;
            getServerUrl().then(serverUrl => addNoteToUI(note, serverUrl));
            showToast(`New Resource: ${note.display_name}`);
            ui.classList.remove('wg-minimized');
        } else if (request.type === 'IDENTITY_SYNCED') {
            // Popup saved identity — dismiss name prompt if showing
            const identity = request.identity;
            if (identity && identity.name) {
                studentName = identity.name;
                const prompt = document.getElementById('wg-name-prompt');
                if (prompt) {
                    prompt.remove();
                    if (calibrateBtn) calibrateBtn.style.display = 'block';
                    // Auto-join since we now have a name
                    const urlParams = new URLSearchParams(window.location.search);
                    const wgtok = urlParams.get('wgtok');
                    if (isContextValid()) {
                        chrome.runtime.sendMessage({
                            type: 'MEETING_DETECTED',
                            link: window.location.href,
                            name: studentName,
                            wgtok: wgtok
                        });
                    }
                    getServerUrl().then(serverUrl => {
                        const hubBase = serverUrl.includes('localhost')
                            ? serverUrl.replace(':3000', ':5173')
                            : serverUrl;
                        const hubEl = document.getElementById('wg-hub-link');
                        if (hubEl) hubEl.href = hubBase + '/share/' + normalizeMeetingLink(window.location.href);
                    });
                    fetchSessionNotes(window.location.href);
                    startTracking();
                    startLateNamePolling();
                }
            }
        }
    } catch (e) {
        console.error("WebGazer Extension: Error in message listener", e);
    }
});

function showRecoverySummary(summary) {
    const container = document.getElementById('wg-recovery-container');
    const text = document.getElementById('wg-recovery-text');
    const dismissBtn = document.getElementById('wg-recovery-dismiss');
    if (!container || !text) return;

    text.innerText = summary;
    container.classList.remove('wg-recovery-hidden');
    ui.classList.remove('wg-minimized'); // Force expand to show summary

    const dismiss = () => container.classList.add('wg-recovery-hidden');
    if (dismissBtn) dismissBtn.onclick = dismiss;
    setTimeout(dismiss, 15000);
}

async function getStudentName() {
    // 1. Try storage first (unified with popup — this is the primary source)
    const saved = await chrome.storage.local.get(['username', 'studentName']);
    if (saved.username) return saved.username;
    if (saved.studentName) return saved.studentName;

    // 2. Try Google Meet DOM patterns (quick, no polling)
    const emailName = detectViaEmail();
    if (emailName) return saveName(emailName);

    const xpathName = detectViaXPath();
    if (xpathName) return saveName(xpathName);

    // 3. Brief retry — Meet DOM may not have loaded participant info yet
    //    3 attempts × 2s = 6s max (down from 30s)
    for (let i = 0; i < 3; i++) {
        await new Promise(r => setTimeout(r, 2000));
        const retryEmail = detectViaEmail();
        if (retryEmail) return saveName(retryEmail);
        const retryXpath = detectViaXPath();
        if (retryXpath) return saveName(retryXpath);
        // Check if popup saved identity while we were waiting
        const freshStorage = await chrome.storage.local.get(['username']);
        if (freshStorage.username) return freshStorage.username;
    }

    return null;
}

function detectViaXPath() {
    try {
        const xpath = "/html/body/div[1]/c-wiz/div/div/div[66]/div[3]/div/div[2]/main/div[1]/div/div/div[2]/div[5]/div[2]/div[2]/div/div/div/span/span/span/div/div/span";
        const result = document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
        const node = result.singleNodeValue;
        if (node && node.textContent.trim()) {
            return node.textContent.trim();
        }
    } catch (e) {
        // XPath might be very specific to one UI version
    }
    return null;
}

function detectViaEmail() {
    try {
        // 1. data-self-name attribute (most reliable when present)
        const selfNameAttr = document.querySelector('[data-self-name]')?.getAttribute('data-self-name');
        if (selfNameAttr) return selfNameAttr;

        // 2. Meet's participant chip for the local user
        const localChip = document.querySelector('[data-requested-participant-id="local"] [data-participant-id]');
        if (localChip?.textContent?.trim()) return localChip.textContent.trim();

        // 3. Meeting info panel — your own name sometimes appears here
        const selfLabel = document.querySelector('[data-initial-dark], [jsname="GKMLsb"]');
        if (selfLabel?.textContent?.trim()) return selfLabel.textContent.trim();

        // 4. Google profile picture alt text
        const localImg = document.querySelector('img[src*="googleusercontent"]');
        if (localImg?.alt?.includes('Profile picture')) {
            return localImg.alt.replace('Profile picture of ', '').trim();
        }

        // 5. Aria-label on the self-view tile ("You" button or similar)
        const selfTile = document.querySelector('[data-self-name], [aria-label*="(You)"]');
        if (selfTile) {
            const label = selfTile.getAttribute('aria-label') || selfTile.textContent;
            const cleaned = label?.replace(/\(You\)/i, '').trim();
            if (cleaned && cleaned.length > 1) return cleaned;
        }

        // 6. Email prefix as absolute fallback
        const bodyText = document.body.innerText;
        const emailMatch = bodyText.match(/([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.[a-zA-Z0-9._-]+)/);
        if (emailMatch) return emailMatch[1].split('@')[0];
    } catch (e) { }
    return null;
}

function saveName(name) {
    // Write both keys for backwards compatibility:
    // 'username' is the canonical key (used by background.js + getStudentName first)
    // 'studentName' kept for old reads during any transition period
    chrome.storage.local.set({ username: name, studentName: name });
    return name;
}

function showNamePrompt() {
    try {
        const controls = document.getElementById('wg-controls');
        if (!controls) return;

        if (calibrateBtn) calibrateBtn.style.display = 'none'; // Hide calibrate until name is set

        const prompt = document.createElement('div');
        prompt.id = 'wg-name-prompt';
        prompt.innerHTML = `
            <div class="wg-prompt-label">Identify yourself:</div>
            <input type="text" id="wg-input-name" placeholder="Enter Name">
            <button id="wg-btn-save-name">Join Class</button>
        `;
        controls.appendChild(prompt);

        const saveBtn = document.getElementById('wg-btn-save-name');
        if (saveBtn) {
            saveBtn.onclick = () => {
                const input = document.getElementById('wg-input-name');
                const val = input ? input.value.trim() : "";
                if (val) {
                    studentName = val;
                    saveName(val);
                    prompt.remove();
                    if (calibrateBtn) calibrateBtn.style.display = 'block';

                    const urlParams = new URLSearchParams(window.location.search);
                    const wgtok = urlParams.get('wgtok');

                    console.log("WebGazer Extension: Name saved, joining with token:", wgtok);
                    if (isContextValid()) {
                        chrome.runtime.sendMessage({
                            type: 'MEETING_DETECTED',
                            link: window.location.href,
                            name: studentName,
                            wgtok: wgtok
                        });
                    }
                getServerUrl().then(serverUrl => {
                    // For localhost dev: dashboard runs on :5173. For prod: same host as API.
                    const hubBase = serverUrl.includes('localhost')
                        ? serverUrl.replace(':3000', ':5173')
                        : serverUrl;  // prod API and dashboard share the same host
                    const hubEl = document.getElementById('wg-hub-link');
                    if (hubEl) hubEl.href = hubBase + '/share/' + normalizeMeetingLink(window.location.href);
                });
                    fetchSessionNotes(window.location.href);
                    startTracking();
                    startLateNamePolling();
                }
            };
        }
    } catch (e) {
        console.error("WebGazer Extension: Error in showNamePrompt", e);
    }
}

let studentName = "";

// ── Late name polling ─────────────────────────────────────────────────────────
// After join, the Meet DOM may not have rendered the local participant's name
// yet. We poll for up to 30s and emit IDENTITY_UPDATE if we find a better name.
function startLateNamePolling() {
    let attempts = 0;
    const maxAttempts = 6;
    const pollId = setInterval(async () => {
        attempts++;
        if (attempts >= maxAttempts) { clearInterval(pollId); return; }

        const detected = detectViaEmail() || detectViaXPath();
        if (!detected) return;

        // Determine if current name is a placeholder that should be replaced
        const isPlaceholder = !studentName || studentName === 'Student' || studentName.startsWith('user_');

        if (detected !== studentName && isPlaceholder) {
            // Upgrade from placeholder to real name
            studentName = detected;
            saveName(detected);
            clearInterval(pollId);
            console.log('[EduGazer] Late name discovered:', detected);
            if (isContextValid()) {
                chrome.runtime.sendMessage({ type: 'IDENTITY_UPDATE', name: detected });
            }
        } else if (!isPlaceholder) {
            // Already have a real name — stop polling, nothing to upgrade
            clearInterval(pollId);
        }
    }, 5000);
}

async function init() {
    try {
        console.log("WebGazer Extension: Initializing...");

        // Scrape student name
        studentName = await getStudentName();
        console.log("WebGazer Extension: Detected student name:", studentName);

        // Check if we are in a meeting - look for Google Meet specific elements
        const isInMeeting = (window.location.pathname.length > 5 && !window.location.pathname.includes('home')) ||
            document.querySelector('[data-meeting-title]') ||
            document.querySelector('[data-unlimited-meeting]');

        if (isInMeeting) {
            console.log("WebGazer Extension: Session detected");

            const urlParams = new URLSearchParams(window.location.search);
            const wgtok = urlParams.get('wgtok');

            if (!studentName) {
                showNamePrompt();
                // We DON'T send MEETING_DETECTED yet, wait for prompt
            } else {
                if (isContextValid()) {
                    chrome.runtime.sendMessage({
                        type: 'MEETING_DETECTED',
                        link: window.location.href,
                        name: studentName,
                        wgtok: wgtok
                    });
                }
                getServerUrl().then(serverUrl => {
                    const hubUrl = serverUrl.replace(':3000', ':5173').replace('fractal.qzz.io', 'fractal.qzz.io');
                    const hubEl = document.getElementById('wg-hub-link');
                    if (hubEl) hubEl.href = hubUrl + '/share/' + normalizeMeetingLink(window.location.href);
                });
                fetchSessionNotes(window.location.href);
                startTracking();
                startLateNamePolling();
            }
        } else {
            console.log("WebGazer Extension: Not in a meeting (pathname: " + window.location.pathname + ")");
        }
    } catch (e) {
        console.error("WebGazer Extension: Init failed", e);
    }
}

async function fetchSessionNotes(meetingLink) {
    const normalizedId = normalizeMeetingLink(meetingLink);
    try {
        const serverUrl = await getServerUrl();
        
        const res = await fetch(`${serverUrl}/api/session/${normalizedId}/notes`);
        if (res.ok) {
            const notes = await res.json();
            if (notes && notes.length > 0) {
                document.getElementById('wg-resources').style.display = 'block';
                const list = document.getElementById('wg-resource-list');
                list.innerHTML = '';
                notes.forEach(note => addNoteToUI(note, serverUrl));
            }
        }
    } catch (e) {
        console.error("EduGazer: Failed to fetch notes", e);
    }
}

function normalizeMeetingLink(link) {
    if (!link) return '';
    const match = link.match(/meet\.google\.com\/([a-z0-9-]+)/);
    if (match) return match[1].toLowerCase();
    try {
        const url = new URL(link);
        return (url.hostname + url.pathname).toLowerCase();
    } catch (e) {
        return link.split(/[?#]/)[0].toLowerCase();
    }
}

function addNoteToUI(note, serverUrl) {
    document.getElementById('wg-resources').style.display = 'block';
    const list = document.getElementById('wg-resource-list');
    const a = document.createElement('a');
    a.href = `${serverUrl}/api/notes/download/${note.id}`;
    a.target = '_blank';
    a.innerText = `📄 ${note.display_name}`;
    list.appendChild(a);
}

function showToast(message) {
    const container = document.getElementById('wg-toast-container');
    const text = document.getElementById('wg-toast-text');
    if (!container || !text) return;
    text.innerText = message;
    container.style.opacity = '1';
    container.style.transform = 'translateY(-10px)';
    
    setTimeout(() => {
        container.style.opacity = '0';
        container.style.transform = 'translateY(0)';
    }, 4000);
}

// Calibration Logic
let isCalibrating = false;
calibrateBtn.addEventListener('click', startCalibration);

function startCalibration() {
    if (isCalibrating) return;
    isCalibrating = true;

    // Create Backdrop
    const backdrop = document.createElement('div');
    backdrop.id = 'wg-calibration-backdrop';
    backdrop.innerHTML = `
        <div class="wg-calibration-title">Calibrate Your Gaze</div>
        <div class="wg-calibration-subtitle">Click each target while looking at its center</div>
        <div class="wg-calibration-progress"><span id="wg-cal-progress">0</span> of 9</div>
    `;
    document.body.appendChild(backdrop);

    // Clear existing dots
    document.querySelectorAll('.wg-calibration-dot').forEach(e => e.remove());

    const positions = [
        { top: '10%', left: '10%' }, { top: '10%', left: '50%' }, { top: '10%', right: '10%' },
        { top: '50%', left: '10%' }, { top: '50%', left: '50%' }, { top: '50%', right: '10%' },
        { bottom: '10%', left: '10%' }, { bottom: '10%', left: '50%' }, { bottom: '10%', right: '10%' }
    ];

    let clicks = 0;

    positions.forEach(pos => {
        const dot = document.createElement('div');
        dot.className = 'wg-calibration-dot';
        Object.assign(dot.style, pos);

        dot.addEventListener('click', (e) => {
            // Record point
            const rect = dot.getBoundingClientRect();
            const x = rect.left + rect.width / 2;
            const y = rect.top + rect.height / 2;

            webgazer.recordScreenPosition(x, y, 'click');

            dot.classList.add('calibrated');
            clicks++;

            // Update progress
            const progressEl = document.getElementById('wg-cal-progress');
            if (progressEl) progressEl.textContent = String(clicks);

            if (clicks >= 9) {
                setTimeout(() => {
                    finishCalibration();
                }, 500);
            }
        });

        document.body.appendChild(dot);
    });

    webgazer.showVideoPreview(true);
    statusText.innerText = 'Calibrating...';
}

function finishCalibration() {
    isCalibrating = false;
    document.getElementById('wg-calibration-backdrop')?.remove();
    document.querySelectorAll('.wg-calibration-dot').forEach(e => e.remove());

    webgazer.showVideoPreview(false);
    statusText.innerText = 'Active';

    // Auto-hide after calibration as requested
    setTimeout(() => {
        if (!ui.classList.contains('wg-hidden')) {
            ui.classList.add('wg-hidden');
            if (closeBtn) closeBtn.innerText = '+';
        }
    }, 2000);
}

function startTracking() {
    if (isTracking) return;

    webgazer.setGazeListener((data, elapsedTime) => {
        if (isCalibrating) return;

        if (data == null) {
            updateStatus('NO_FACE');
            return;
        }

        const x = data.x;
        const y = data.y;

        const width = window.innerWidth;
        const height = window.innerHeight;

        const isDistracted = x < 0 || x > width || y < 0 || y > height;

        updateStatus(isDistracted ? 'DISTRACTED' : 'FOCUSED');
    }).begin();

    webgazer.showVideoPreview(false);
    if (!gazeDotVisible) webgazer.showPredictionPoints(false);
    isTracking = true;
}

let lastStatus = 'NO_FACE';
let statusBuffer = [];
let isWindowFocused = true;
let isTabVisible = true;

window.addEventListener('blur', () => {
    isWindowFocused = false;
    updateStatus('TAB_SWITCHED');
});

window.addEventListener('focus', () => {
    isWindowFocused = true;
    updateStatus('FOCUSED');
});

document.addEventListener('visibilitychange', () => {
    isTabVisible = !document.hidden;
    if (!isTabVisible) {
        updateStatus('TAB_SWITCHED');
    } else {
        updateStatus('FOCUSED');
    }
});

function updateStatus(frameStatus) {
    // Priority: TAB_SWITCHED > NO_FACE > DISTRACTED/FOCUSED
    let finalStatus = frameStatus;
    if (!isWindowFocused || !isTabVisible) {
        finalStatus = 'TAB_SWITCHED';
    }

    statusBuffer.push(finalStatus);
    if (statusBuffer.length > 30) statusBuffer.shift();

    // Majority vote
    const counts = statusBuffer.reduce((acc, curr) => {
        acc[curr] = (acc[curr] || 0) + 1;
        return acc;
    }, {});

    let majorityStatus = Object.keys(counts).reduce((a, b) => counts[a] > counts[b] ? a : b);

    // If active frame is TAB_SWITCHED, force it immediately to avoid lag in reporting distraction
    if (finalStatus === 'TAB_SWITCHED') majorityStatus = 'TAB_SWITCHED';
    if (frameStatus === 'NO_FACE' && majorityStatus !== 'TAB_SWITCHED') majorityStatus = 'NO_FACE';

    // UI Update
    const labels = {
        'FOCUSED': 'Focused',
        'DISTRACTED': 'Distracted',
        'NO_FACE': 'No Face',
        'TAB_SWITCHED': 'Tab Switched'
    };

    statusText.innerText = labels[majorityStatus] || majorityStatus;
    statusIndicator.className = '';

    if (majorityStatus === 'FOCUSED') statusIndicator.classList.add('status-focused');
    else if (majorityStatus === 'DISTRACTED') statusIndicator.classList.add('status-distracted');
    else statusIndicator.classList.add('status-noface');

    // Smart Overlay Logic
    handleSmartOverlay(majorityStatus);

    // Send to background if changed OR if forced (heartbeat)
    if (majorityStatus !== lastStatus) {
        handleAttentionChange(lastStatus, majorityStatus);
        if (majorityStatus === 'NO_FACE' && lastStatus === 'NO_FACE') return;
        lastStatus = majorityStatus;
        sendStatusUpdate();
    }
}

let distractionStartTime = null;

function handleAttentionChange(oldStatus, newStatus) {
    const now = Date.now();
    const isAttentive = (status) => status === 'FOCUSED';
    const wasAttentive = isAttentive(oldStatus);
    const currentlyAttentive = isAttentive(newStatus);

    if (wasAttentive && !currentlyAttentive) {
        // Just became distracted
        distractionStartTime = now;
        console.log("EduGazer AI: Distraction started at", distractionStartTime);
    } else if (!wasAttentive && currentlyAttentive) {
        // Just returned to being attentive
        if (distractionStartTime) {
            const distractionDuration = now - distractionStartTime;
            console.log("EduGazer AI: Returned from distraction. Duration:", distractionDuration);
            
            if (distractionDuration >= 5000) { // Rules: If distraction < 5 seconds, do nothing
                if (isContextValid()) {
                    chrome.runtime.sendMessage({
                        type: 'REQUEST_RECOVERY',
                        startTime: distractionStartTime,
                        endTime: now,
                        durationMs: distractionDuration
                    });
                }
            }
            distractionStartTime = null;
        }
    }
}

let overlayTimeout = null;
let isHovered = false;

ui.addEventListener('mouseenter', () => {
    isHovered = true;
    showOverlay();
});

ui.addEventListener('mouseleave', () => {
    isHovered = false;
    if (lastStatus === 'FOCUSED') {
        startAutoHideTimer();
    }
});

function handleSmartOverlay(status) {
    if (isHovered) return;

    if (status === 'DISTRACTED' || status === 'NO_FACE') {
        showOverlay();
        clearTimeout(overlayTimeout);
    } else if (status === 'FOCUSED') {
        startAutoHideTimer();
    }
}

function showOverlay() {
    ui.classList.remove('wg-minimized');
    clearTimeout(overlayTimeout);
}

function startAutoHideTimer() {
    clearTimeout(overlayTimeout);
    overlayTimeout = setTimeout(() => {
        if (!isHovered && lastStatus === 'FOCUSED') {
            ui.classList.add('wg-minimized');
        }
    }, 3000);
}

let heartbeatInterval = null;

function sendStatusUpdate() {
    if (!isContextValid()) {
        console.warn('Extension context invalidated. Stopping tracker.');
        if (typeof webgazer !== 'undefined') webgazer.pause();
        if (heartbeatInterval) clearInterval(heartbeatInterval);
        return;
    }

    try {
        chrome.runtime.sendMessage({
            type: 'ATTENTION_EVENT',
            status: lastStatus
        });
    } catch (e) {
        if (e.message.includes('context invalidated')) {
            if (typeof webgazer !== 'undefined') webgazer.pause();
            if (heartbeatInterval) clearInterval(heartbeatInterval);
        }
    }
}

// Connection Status Heartbeat
setInterval(() => {
    if (isContextValid()) {
        chrome.runtime.sendMessage({ type: 'GET_STATUS' }, (response) => {
            if (chrome.runtime.lastError) return;
            updateConnectionUI(response?.connected);
        });
    }
}, 3000);

function updateConnectionUI(isConnected) {
    const dot = document.getElementById('wg-conn-dot');
    const text = document.getElementById('wg-conn-text');
    if (dot && text) {
        dot.style.background = isConnected ? 'var(--wg-success)' : 'var(--wg-danger)';
        text.innerText = isConnected ? 'Connected' : 'Disconnected';
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// TRANSCRIPT ENGINE  (based on s.ts pattern + 2 fallback strategies)
// Strategy 1 — preferred: specific Meet selectors (.nMcdL / .NWpY1d / .ygicle)
// Strategy 2 — fallback A: [data-captions-display-area] container
// Strategy 3 — fallback B: full-body subtree scan (last resort)
// All strategies feed commitChunk() → localTranscript[] → server
// ═══════════════════════════════════════════════════════════════════════════

let localTranscript = [];          // committed chunks { timestamp, speaker, text }
const sessionStartTime = Date.now();

function formatTime(ms) {
    const t = Math.floor(ms / 1000);
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = t % 60;
    return [h, m, s].map(v => String(v).padStart(2, '0')).join(':');
}

const normalize = (str) =>
    str.toLowerCase().replace(/[.,?!'"']/g, '').replace(/\s+/g, ' ').trim();

// Pending (open) chunks keyed by speaker key — grace timer before commit
const pendingChunks = new Map();   // key → { speaker, text, timer }
const lastSeen      = new Map();   // key → normalised text (dedup)

const GRACE_MS = 2000;             // wait for caption to settle

function commitChunk(key) {
    const entry = pendingChunks.get(key);
    if (!entry) return;
    clearTimeout(entry.timer);
    pendingChunks.delete(key);

    const elapsed = Date.now() - sessionStartTime;
    const wallClock = Date.now();
    const committed = { timestamp: formatTime(elapsed), speaker: entry.speaker, text: entry.text, wallClock };
    localTranscript.push(committed);
    console.log(`[EduGazer Tx] ${committed.timestamp} ${committed.speaker}: ${committed.text}`);

    // Ship to server (include speaker for proper attribution)
    if (isContextValid()) {
        chrome.runtime.sendMessage({
            type: 'REPORT_TRANSCRIPT',
            text: committed.text,
            speaker: committed.speaker,
            timestamp: wallClock
        });
    }
}

// Speech validity gate — rejects UI noise / gibberish before it reaches the transcript
function looksLikeSpeech(text) {
    // Must be at least 4 characters
    if (!text || text.length < 4) return false;

    // Must contain at least one real word (2+ letters)
    if (!/[a-zA-Z]{2,}/.test(text)) return false;

    // Reject suspiciously high proportion of non-alpha/space chars (emoji soup, HTML artefacts)
    const nonAlpha = text.replace(/[a-zA-Z0-9\s'\-,.?!]/g, '').length;
    if (nonAlpha / text.length > 0.35) return false;

    // Reject all-caps UI labels (e.g. "RAISE HAND", "TURN ON CAPTIONS")
    if (text === text.toUpperCase() && text.length < 40) return false;

    // Reject known Google Meet UI strings
    const UI_STRINGS = [
        'turn on captions', 'turn off captions', 'recording', 'raise hand',
        'lower hand', 'leave call', 'present now', 'people', 'chat',
        'activities', 'more options', 'microphone', 'camera', 'you are muted',
        'pin', 'unpin', 'spotlight', 'remove from call'
    ];
    const lower = text.toLowerCase();
    if (UI_STRINGS.some(s => lower === s || lower.startsWith(s + ' ') || lower.endsWith(' ' + s))) return false;

    return true;
}

function handleCaption(key, speakerName, rawText) {
    const text = rawText.trim();
    if (!text) return;
    if (!looksLikeSpeech(text)) return;   // ← filter gibberish / UI noise

    const norm = normalize(text);
    if (lastSeen.get(key) === norm) return;   // dedup
    lastSeen.set(key, norm);

    const existing = pendingChunks.get(key);
    if (existing) {
        // Same speaker still speaking — extend the grace window
        existing.text = text;
        existing.speaker = speakerName;
        clearTimeout(existing.timer);
        existing.timer = setTimeout(() => commitChunk(key), GRACE_MS);
    } else {
        const timer = setTimeout(() => commitChunk(key), GRACE_MS);
        pendingChunks.set(key, { speaker: speakerName, text, timer });
    }
}

// ── Strategy 1 helpers (s.ts selectors) ─────────────────────────────────────
const CAPTION_PARENT  = '.nMcdL';
const CAPTION_TEXT    = '.ygicle';
const CAPTION_SPEAKER = '.NWpY1d';

function scanCaptionNode(node) {
    const textEl    = node.querySelector(CAPTION_TEXT);
    if (!textEl) return;
    const speakerEl = node.querySelector(CAPTION_SPEAKER);
    let speaker   = speakerEl?.textContent?.trim() || 'Speaker';
    const key       = node.getAttribute('data-participant-id') || speaker;

    // Google Meet shows "You" for the local user — resolve to actual name
    if (speaker.toLowerCase() === 'you' && studentName) {
        speaker = studentName;
    }

    const push = () => {
        const text = textEl.textContent?.trim() || '';
        // Re-read speaker in case it was "You" initially but studentName resolved later
        let currentSpeaker = speakerEl?.textContent?.trim() || speaker;
        if (currentSpeaker.toLowerCase() === 'you' && studentName) {
            currentSpeaker = studentName;
        }
        if (text) handleCaption(key, currentSpeaker, text);
    };

    push();
    new MutationObserver(push).observe(textEl, { childList: true, subtree: true, characterData: true });
}

function attachStrategy1(captionsRegion) {
    captionsRegion.querySelectorAll(CAPTION_PARENT).forEach(scanCaptionNode);

    const obs = new MutationObserver(mutations => {
        mutations.forEach(m => {
            m.addedNodes.forEach(n => {
                if (n instanceof HTMLElement && n.matches(CAPTION_PARENT)) scanCaptionNode(n);
            });
        });
    });
    obs.observe(captionsRegion, { childList: true, subtree: true });
    console.log('[EduGazer] Strategy 1 (specific selectors) attached');
    return obs;
}

// ── Strategy 2 — [data-captions-display-area] fallback ───────────────────────
let lastFallbackText = '';
function processFallbackCaption(container) {
    // Only accept text inside a known caption-area ancestor (extra safety guard)
    const inCaptionArea = !!container.closest(
        '[data-captions-display-area], [role="region"][aria-label="Captions"], [aria-label="Captions"]'
    );
    if (!inCaptionArea) return;

    // Try speaker from a nearby NWpY1d
    const speakerEl = container.querySelector?.('.NWpY1d, [data-self-name], [jsname="ZF6nie"]');
    let speaker = speakerEl?.textContent?.trim() || 'Speaker';
    if (speaker.toLowerCase() === 'you' && studentName) {
        speaker = studentName;
    }
    const key = speaker;

    // Take the last non-empty line (in-progress caption text)
    const lines = (container.innerText || '').split('\n').map(l => l.trim()).filter(Boolean);
    const text  = lines[lines.length - 1] || '';
    if (text && text !== lastFallbackText) {
        lastFallbackText = text;
        handleCaption(key, speaker, text);
    }
}

// ── Auto-enable closed captions if not already on ───────────────────────────
let ccAutoEnabled = false;
function tryAutoEnableCC() {
    if (ccAutoEnabled) return;
    // Check if captions region already exists → CC is already on
    if (document.querySelector('div[role="region"][aria-label="Captions"]') ||
        document.querySelector('[data-captions-display-area]')) {
        ccAutoEnabled = true;
        console.log('[EduGazer] Captions already enabled');
        return;
    }

    // Find the CC toggle button in Google Meet's toolbar
    // Meet uses aria-label like "Turn on captions (c)" or similar
    const buttons = document.querySelectorAll('button[aria-label]');
    for (const btn of buttons) {
        const label = (btn.getAttribute('aria-label') || '').toLowerCase();
        if ((label.includes('caption') || label.includes('subtitle')) && label.includes('turn on')) {
            btn.click();
            ccAutoEnabled = true;
            console.log('[EduGazer] Auto-enabled closed captions');
            return;
        }
    }

    // Also try the keyboard shortcut 'c' which toggles CC in Meet
    // Only if we haven't found the button — avoids toggling off if already on
}

// Retry auto-enable CC a few times as the Meet toolbar may load late
let ccRetryCount = 0;
function scheduleAutoEnableCC() {
    if (ccAutoEnabled || ccRetryCount >= 10) return;
    ccRetryCount++;
    setTimeout(() => {
        tryAutoEnableCC();
        scheduleAutoEnableCC();
    }, 3000);
}

// ── Bootstrap: try Strategy 1, fall back gracefully ─────────────────────────
let strategy1Active = false;
let captionObserver = null;

function startCaptionObserver() {
    if (captionObserver) return;

    // Watch for the captions region to appear (or use it immediately if already present)
    const boot = new MutationObserver(() => {
        const region = document.querySelector('div[role="region"][aria-label="Captions"]');
        if (region && !strategy1Active) {
            strategy1Active = true;
            attachStrategy1(region);
            boot.disconnect();
        }
    });
    boot.observe(document.body, { childList: true, subtree: true });

    // Check if region is already in the DOM
    const existingRegion = document.querySelector('div[role="region"][aria-label="Captions"]');
    if (existingRegion) {
        strategy1Active = true;
        attachStrategy1(existingRegion);
        boot.disconnect();
    }

    // Strategy 2 (fallback A) — always runs alongside Strategy 1 for resilience
    captionObserver = new MutationObserver(mutations => {
        if (strategy1Active) return;   // Strategy 1 is handling it
        for (const m of mutations) {
            if (m.type === 'childList') {
                const containers = document.querySelectorAll('[data-captions-display-area]');
                containers.forEach(c => processFallbackCaption(c));
            }
        }
    });
    captionObserver.observe(document.body, { childList: true, subtree: true });

    console.log('[EduGazer] Transcript engine started (Strategy 1 preferred, fallback ready)');
}

// ── Popup message handlers ───────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === 'GET_TRANSCRIPT') {
        // Flush any pending grace-timer chunks before returning
        [...pendingChunks.keys()].forEach(commitChunk);
        const lines = localTranscript.map(e => `[${e.timestamp}] ${e.speaker}: ${e.text}`);
        const header = `EduGazer Session Transcript\nRecorded: ${new Date().toLocaleString()}\n${'─'.repeat(60)}\n\n`;
        sendResponse({ transcript: header + lines.join('\n'), lineCount: lines.length });
        return true;
    }
    if (message.type === 'RESET_TRANSCRIPT') {
        [...pendingChunks.keys()].forEach(k => { clearTimeout(pendingChunks.get(k).timer); });
        pendingChunks.clear();
        lastSeen.clear();
        localTranscript = [];
        lastFallbackText = '';
        sendResponse({ ok: true });
        return true;
    }
});

// Start caption observer — short delay for DOM to initialize, then retry if Strategy 1 not found
setTimeout(startCaptionObserver, 1500);

// Try to auto-enable CC after Meet UI loads
setTimeout(scheduleAutoEnableCC, 5000);

// Flush pending transcript chunks before the page unloads (session end, tab close, navigation)
window.addEventListener('beforeunload', () => {
    [...pendingChunks.keys()].forEach(commitChunk);
});



// ─── Mic / Camera State Monitor ─────────────────────────────────────────────
// Google Meet renders mic/cam toggle buttons with aria-label that changes
// to reflect the current mute state. We poll these every 2s and emit an event
// only when the state flips, so we don't flood the server.

let lastMicState = null;   // 'muted' | 'unmuted'
let lastCamState = null;   // 'on' | 'off'

function getMicCamState() {
    // Meet's bottom toolbar buttons carry aria-label like:
    //   "Turn off microphone (ctrl+d)"  → active (unmuted)
    //   "Turn on microphone (ctrl+d)"   → muted
    //   "Turn off camera (ctrl+e)"      → active (on)
    //   "Turn on camera (ctrl+e)"       → off
    // We look for buttons whose aria-label contains "microphone" or "camera".

    let micState = null;
    let camState = null;

    // Also try data-is-muted attribute which some Meet versions expose
    const buttons = document.querySelectorAll('button[aria-label]');
    buttons.forEach(btn => {
        const label = (btn.getAttribute('aria-label') || '').toLowerCase();
        if (label.includes('microphone')) {
            // "turn off microphone" means it's currently ON (unmuted)
            micState = label.includes('turn off') ? 'unmuted' : 'muted';
        } else if (label.includes('camera')) {
            camState = label.includes('turn off') ? 'on' : 'off';
        }
    });

    return { micState, camState };
}

function pollMediaState() {
    if (!isContextValid()) return;

    const { micState, camState } = getMicCamState();

    if (micState && micState !== lastMicState) {
        const eventType = micState === 'muted' ? 'MIC_MUTED' : 'MIC_UNMUTED';
        lastMicState = micState;
        console.log(`[EduGazer] Mic state changed → ${eventType}`);
        chrome.runtime.sendMessage({ type: 'MEDIA_STATE_CHANGE', eventType });
    }

    if (camState && camState !== lastCamState) {
        const eventType = camState === 'on' ? 'CAM_ON' : 'CAM_OFF';
        lastCamState = camState;
        console.log(`[EduGazer] Camera state changed → ${eventType}`);
        chrome.runtime.sendMessage({ type: 'MEDIA_STATE_CHANGE', eventType });
    }
}

// Start polling after Meet UI is ready (10 s delay to let the toolbar render)
setTimeout(() => {
    setInterval(pollMediaState, 2000);
}, 10000);

