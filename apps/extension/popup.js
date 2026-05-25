
document.addEventListener('DOMContentLoaded', () => {
    const statusDiv = document.getElementById('status');
    const serverUrlInput = document.getElementById('server-url');
    const usernameInput = document.getElementById('username');
    const emailInput = document.getElementById('email');
    const saveBtn = document.getElementById('save-btn');
    const downloadBtn = document.getElementById('download-transcript-btn');
    const resetBtn = document.getElementById('reset-transcript-btn');
    const transcriptCount = document.getElementById('transcript-count');
    const mySessionsBtn = document.getElementById('my-sessions-btn');

    // ── Update check ──────────────────────────────────────────────────
    const updateBanner = document.getElementById('update-banner');
    const updateVersions = document.getElementById('update-versions');
    const updateDownloadBtn = document.getElementById('update-download-btn');
    const updateDismissBtn = document.getElementById('update-dismiss-btn');
    const versionTag = document.getElementById('version-tag');

    // Show current version in footer
    const currentVersion = chrome.runtime.getManifest().version;
    if (versionTag) versionTag.textContent = `v${currentVersion}`;

    chrome.runtime.sendMessage({ type: 'CHECK_UPDATE' }, (response) => {
        if (!response) return;
        if (versionTag && response.latestVersion) {
            versionTag.textContent = `v${currentVersion}`;
        }
        if (response.updateAvailable && updateBanner) {
            // Check if user dismissed this version already
            chrome.storage.local.get(['dismissedVersion'], (stored) => {
                if (stored.dismissedVersion === response.latestVersion) return;
                updateBanner.classList.add('visible');
                updateVersions.textContent = `v${response.currentVersion} → v${response.latestVersion}`;
            });
        }
    });

    updateDownloadBtn && updateDownloadBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'CHECK_UPDATE' }, (response) => {
            if (response?.downloadUrl) {
                chrome.tabs.create({ url: response.downloadUrl });
            }
        });
    });

    updateDismissBtn && updateDismissBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'CHECK_UPDATE' }, (response) => {
            if (response?.latestVersion) {
                chrome.storage.local.set({ dismissedVersion: response.latestVersion });
            }
        });
        updateBanner.classList.remove('visible');
    });

    // Show "My Sessions" button if user has an identity saved
    chrome.storage.local.get(['userId'], (result) => {
        if (result.userId && mySessionsBtn) mySessionsBtn.style.display = 'block';
    });

    // Open sessions page in a new tab
    mySessionsBtn && mySessionsBtn.addEventListener('click', () => {
        chrome.tabs.create({ url: chrome.runtime.getURL('sessions.html') });
    });

    // Load saved identity and settings
    chrome.storage.local.get(['username', 'email', 'serverUrl'], (result) => {
        if (result.username) usernameInput.value = result.username;
        if (result.email) emailInput.value = result.email;
        // Show the auto-detected server URL in the input (even if not manually set)
        if (result.serverUrl) serverUrlInput.value = result.serverUrl;
    });

    // Save identity
    saveBtn.addEventListener('click', () => {
        const username = usernameInput.value.trim();
        const email = emailInput.value.trim();
        // Default to fractal.qzz.io (matching background.js probe order)
        const serverUrl = serverUrlInput.value.trim() || 'https://fractal.qzz.io';

        if (!username) { alert('Please enter a name'); return; }

        chrome.storage.local.set({ username, email, serverUrl }, () => {
            chrome.runtime.sendMessage({ type: 'SERVER_URL_UPDATED', serverUrl });
            chrome.runtime.sendMessage({ type: 'IDENTITY_UPDATED', identity: { name: username, email } });

            // Show sessions button now that identity exists
            if (mySessionsBtn) mySessionsBtn.style.display = 'block';

            saveBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px;"><polyline points="20 6 9 17 4 12"/></svg>Saved!';
            saveBtn.classList.remove('wg-btn-primary');
            saveBtn.classList.add('wg-btn-success');
            setTimeout(() => {
                saveBtn.textContent = 'Save Identity';
                saveBtn.classList.remove('wg-btn-success');
                saveBtn.classList.add('wg-btn-primary');
            }, 2000);
        });
    });

    // Connection status + active server URL display
    chrome.runtime.sendMessage({ type: 'GET_STATUS' }, (response) => {
        if (response && response.connected) {
            statusDiv.innerHTML = `<span class="wg-dot wg-dot-success wg-dot-pulse"></span> Connected`;
            statusDiv.className = 'wg-badge wg-badge-success popup-status';
        } else {
            statusDiv.innerHTML = `<span class="wg-dot wg-dot-danger"></span> Disconnected`;
            statusDiv.className = 'wg-badge wg-badge-danger popup-status';
        }
    });

    // Listen for background.js to broadcast the resolved server URL
    chrome.runtime.onMessage.addListener((msg) => {
        if (msg.type === 'SERVER_ACTIVE') {
            // Update input to show auto-detected URL so user can see what's being used
            if (serverUrlInput && !serverUrlInput.value) {
                serverUrlInput.value = msg.serverUrl;
            }
            statusDiv.innerHTML = `<span class="wg-dot wg-dot-success wg-dot-pulse"></span> Connected`;
            statusDiv.className = 'wg-badge wg-badge-success popup-status';
        }
    });

    // ── Transcript helpers ─────────────────────────────
    async function getActiveMeetTab() {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        // Fall back to any Google Meet tab if the popup is open in a different window
        if (tabs[0]?.url?.includes('meet.google.com')) return tabs[0];
        const meetTabs = await chrome.tabs.query({ url: 'https://meet.google.com/*' });
        return meetTabs[0] || null;
    }

    async function fetchTranscript() {
        const tab = await getActiveMeetTab();
        if (!tab) return null;
        return new Promise(resolve => {
            chrome.tabs.sendMessage(tab.id, { type: 'GET_TRANSCRIPT' }, response => {
                if (chrome.runtime.lastError) { resolve(null); return; }
                resolve(response?.transcript || null);
            });
        });
    }

    async function refreshCount() {
        const tab = await getActiveMeetTab();
        if (!tab || !transcriptCount) return;
        chrome.tabs.sendMessage(tab.id, { type: 'GET_TRANSCRIPT' }, response => {
            if (chrome.runtime.lastError || !response) return;
            const lines = (response.transcript || '').split('\n').filter(l => l.startsWith('['));
            transcriptCount.textContent = `${lines.length} line${lines.length !== 1 ? 's' : ''}`;
        });
    }

    // Refresh count immediately and every 3 s while popup is open
    refreshCount();
    const countInterval = setInterval(refreshCount, 3000);
    window.addEventListener('unload', () => clearInterval(countInterval));

    // Download button
    downloadBtn && downloadBtn.addEventListener('click', async () => {
        downloadBtn.disabled = true;
        downloadBtn.textContent = '…';
        downloadBtn.classList.add('wg-btn-success');

        const transcript = await fetchTranscript();

        if (!transcript || transcript.trim().split('\n').length <= 3) {
            alert('No transcript yet. Make sure Google Meet\'s live captions are turned on during the session.');
            downloadBtn.disabled = false;
            downloadBtn.textContent = 'Download .txt';
            return;
        }

        // Build and download the file
        const blob = new Blob([transcript], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const date = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        chrome.downloads.download(
            { url, filename: `edugazer-transcript-${date}.txt`, saveAs: false },
            () => {
                URL.revokeObjectURL(url);
                downloadBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:3px;"><polyline points="20 6 9 17 4 12"/></svg>Downloaded!';
                setTimeout(() => {
                    downloadBtn.textContent = 'Download .txt';
                    downloadBtn.disabled = false;
                }, 2500);
            }
        );
    });

    // Reset button
    resetBtn && resetBtn.addEventListener('click', async () => {
        if (!confirm('Clear the transcript buffer? This cannot be undone.')) return;
        const tab = await getActiveMeetTab();
        if (!tab) return;
        chrome.tabs.sendMessage(tab.id, { type: 'RESET_TRANSCRIPT' }, () => {
            if (transcriptCount) transcriptCount.textContent = '0 lines';
        });
    });
});

