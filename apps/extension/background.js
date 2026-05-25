importScripts('socket.io.min.js');

// ── Keepalive ─────────────────────────────────────────────────────────────────
// MV3 service workers die after ~30s of inactivity. A periodic alarm keeps
// the worker alive while a socket connection is active.
chrome.alarms.create('keepalive', { periodInMinutes: 0.4 });
chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'keepalive' && socket?.connected) {
        // Touching chrome API is enough to reset the idle timer
        chrome.storage.local.get(['__ka'], () => {});
    }
});

let socket = null;
let currentMeetingLink = null;
let meetingToken = null;
let serverUrl = 'https://fractal.qzz.io';  // overridden by auto-detect or storage
let user = { id: 'user_' + crypto.randomUUID(), name: 'Student', role: 'student' };

// ── Utility ──────────────────────────────────────────────────────────────────
function normalizeMeetingLink(link) {
    if (!link) return '';
    const match = link.match(/meet\.google\.com\/([a-z0-9-]+)/);
    if (match) return match[1].toLowerCase();
    try {
        const url = new URL(link);
        return (url.hostname + url.pathname).toLowerCase();
    } catch { return link.split(/[?#]/)[0].toLowerCase(); }
}

// ── Server URL auto-detection ─────────────────────────────────────────────────
// Probes fractal.qzz.io first, then localhost:3000. Saves the winner to storage
// so all parts of the extension stay in sync. Runs once at startup.
const CANDIDATE_SERVERS = [
    'https://fractal.qzz.io',
    'http://localhost:3000'
];

async function detectServerUrl() {
    // If the user manually set a URL, honour it
    const stored = await new Promise(res => chrome.storage.local.get(['serverUrl'], res));
    if (stored.serverUrl) {
        console.log('[EduGazer] Using stored server URL:', stored.serverUrl);
        return stored.serverUrl;
    }

    for (const candidate of CANDIDATE_SERVERS) {
        try {
            const ctrl = new AbortController();
            const timeout = setTimeout(() => ctrl.abort(), 3000);
            const res = await fetch(`${candidate}/api/health`, {
                signal: ctrl.signal,
                cache: 'no-store',
                mode: 'cors'
            });
            clearTimeout(timeout);
            if (res.ok) {
                console.log('[EduGazer] Auto-detected server:', candidate);
                chrome.storage.local.set({ serverUrl: candidate });
                return candidate;
            }
        } catch { /* try next */ }
    }

    // All probes failed — fall back silently
    console.warn('[EduGazer] All server probes failed, using localhost fallback');
    return 'http://localhost:3000';
}

// Resolved before any socket connection attempt
const serverUrlReady = detectServerUrl().then(url => { serverUrl = url; });

// ── Extension version & update check ─────────────────────────────────────────
const CURRENT_VERSION = chrome.runtime.getManifest().version;
let latestVersion = null;       // null = not yet checked
let updateAvailable = false;

async function checkForUpdate() {
    try {
        await serverUrlReady;
        const ctrl = new AbortController();
        const timeout = setTimeout(() => ctrl.abort(), 5000);
        const res = await fetch(`${serverUrl}/api/extension/version`, {
            signal: ctrl.signal, cache: 'no-store'
        });
        clearTimeout(timeout);
        if (!res.ok) return;
        const data = await res.json();
        latestVersion = data.version;
        updateAvailable = compareVersions(data.version, CURRENT_VERSION) > 0;
        if (updateAvailable) {
            console.log(`[EduGazer] Update available: v${CURRENT_VERSION} → v${data.version}`);
            // Show badge on extension icon
            chrome.action.setBadgeText({ text: '!' });
            chrome.action.setBadgeBackgroundColor({ color: '#e74c3c' });
        } else {
            chrome.action.setBadgeText({ text: '' });
        }
    } catch (e) {
        console.warn('[EduGazer] Update check failed:', e.message || e);
    }
}

/** Compare semver-like version strings. Returns >0 if a > b, 0 if equal, <0 if a < b */
function compareVersions(a, b) {
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const na = pa[i] || 0;
        const nb = pb[i] || 0;
        if (na !== nb) return na - nb;
    }
    return 0;
}

// Check on startup and then every 30 minutes
checkForUpdate();
chrome.alarms.create('updateCheck', { periodInMinutes: 30 });
chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === 'updateCheck') checkForUpdate();
});

// ── Identity ─────────────────────────────────────────────────────────────────
const identityLoaded = new Promise(resolve => {
    chrome.storage.local.get(['userId', 'username', 'email', 'serverUrl'], result => {
        if (result.userId) {
            user.id = result.userId;
        } else {
            user.id = 'user_' + Math.floor(Math.random() * 100000);
            chrome.storage.local.set({ userId: user.id });
        }
        if (result.username) user.name = result.username;
        if (result.email) user.email = result.email;
        // serverUrl is handled by detectServerUrl()
        console.log('[EduGazer] Identity loaded:', user.name, '|', user.id);
        resolve(true);
    });
});

// ── Socket connection ─────────────────────────────────────────────────────────
async function connectSocket(rawLink, providedName) {
    await Promise.all([identityLoaded, serverUrlReady]);
    const meetingLink = normalizeMeetingLink(rawLink);
    if (providedName) user.name = providedName;

    if (socket && socket.connected) {
        if (currentMeetingLink === meetingLink) {
            socket.emit('join:class', { meetingLink, user, wgtok: meetingToken });
            return;
        }
        socket.disconnect();
    }

    console.log('[EduGazer] Connecting to', serverUrl, 'for', meetingLink);
    socket = io(serverUrl, {
        transports: ['websocket'],
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 2000
    });

    socket.on('connect', () => {
        console.log('[EduGazer] Socket connected');
        currentMeetingLink = meetingLink;
        socket.emit('join:class', { meetingLink, user, wgtok: meetingToken });
        // Broadcast active server so popup can display it
        chrome.runtime.sendMessage({ type: 'SERVER_ACTIVE', serverUrl }).catch(() => {});
    });

    socket.on('connect_error', err => console.error('[EduGazer] Socket error:', err));

    socket.on('student:nudge', data => {
        try {
            if (data.targetId === user.id) {
                chrome.notifications.create({
                    type: 'basic', iconUrl: 'icon128.png',
                    title: 'Attention Required',
                    message: data.message || 'Please focus on the meeting!',
                    priority: 2, requireInteraction: true
                });
            }
        } catch (e) { console.error('Nudge error', e); }
    });

    socket.on('disconnect', reason => {
        console.log('[EduGazer] Disconnected:', reason);
        currentMeetingLink = null;
    });

    socket.on('recovery:summary', data => {
        chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
            if (tabs[0]) chrome.tabs.sendMessage(tabs[0].id, { type: 'RECOVERY_SUMMARY', summary: data.summary });
        });
    });

    socket.on('resource:added', data => {
        chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
            if (tabs[0]) chrome.tabs.sendMessage(tabs[0].id, { type: 'RESOURCE_ADDED', resource: data });
        });
    });
}

// ── Message router ────────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    try {
        if (message.type === 'MEETING_DETECTED') {
            meetingToken = message.wgtok || null;
            connectSocket(message.link, message.name);

        } else if (message.type === 'ATTENTION_EVENT') {
            if (socket && socket.connected) {
                socket.emit('report:attention', {
                    sessionId: normalizeMeetingLink(currentMeetingLink),
                    userId: user.id, type: message.status,
                    timestamp: Date.now(), wgtok: meetingToken
                });
            }

        } else if (message.type === 'GET_STATUS') {
            sendResponse({
                connected: !!(socket && socket.connected),
                meetingLink: currentMeetingLink,
                serverUrl
            });
            return true;

        } else if (message.type === 'CHECK_UPDATE') {
            // Return cached update info; popup uses this to show/hide the banner
            sendResponse({
                currentVersion: CURRENT_VERSION,
                latestVersion,
                updateAvailable,
                downloadUrl: `${serverUrl}/api/extension/download`
            });
            return true;

        } else if (message.type === 'SERVER_URL_UPDATED') {
            serverUrl = message.serverUrl;
            chrome.storage.local.set({ serverUrl });
            console.log('[EduGazer] Server URL manually set:', serverUrl);
            if (currentMeetingLink) connectSocket(currentMeetingLink, null);

        } else if (message.type === 'IDENTITY_UPDATED') {
            user.name = message.identity.name;
            if (message.identity.email) user.email = message.identity.email;
            chrome.storage.local.set({ username: user.name });
            console.log('[EduGazer] Identity updated:', user.name);
            if (socket && socket.connected && currentMeetingLink) {
                socket.emit('join:class', { meetingLink: currentMeetingLink, user, wgtok: meetingToken });
            }
            // Relay identity to all Meet tabs so overlay can dismiss name prompt
            chrome.tabs.query({ url: 'https://meet.google.com/*' }, tabs => {
                for (const tab of tabs) {
                    chrome.tabs.sendMessage(tab.id, {
                        type: 'IDENTITY_SYNCED',
                        identity: { name: user.name, email: user.email }
                    }).catch(() => {});
                }
            });

        } else if (message.type === 'IDENTITY_UPDATE') {
            // Late name discovery from content.js scraping
            const newName = message.name;
            if (newName && newName !== user.name && !user.name.startsWith('user_')) return;
            if (!newName) return;
            user.name = newName;
            chrome.storage.local.set({ username: newName });
            console.log('[EduGazer] Late name update:', newName);
            if (socket && socket.connected) {
                socket.emit('user:rename', {
                    userId: user.id,
                    newName,
                    sessionId: normalizeMeetingLink(currentMeetingLink),
                    wgtok: meetingToken
                });
            }

        } else if (message.type === 'REPORT_TRANSCRIPT') {
            if (socket && socket.connected) {
                // Resolve "You" speaker to actual user name
                let resolvedSpeaker = message.speaker;
                if (!resolvedSpeaker || resolvedSpeaker.toLowerCase() === 'you') {
                    resolvedSpeaker = user.name;
                }
                socket.emit('report:transcript', {
                    sessionId: normalizeMeetingLink(currentMeetingLink),
                    userId: user.id,
                    speaker: resolvedSpeaker,
                    text: message.text,
                    timestamp: message.timestamp, wgtok: meetingToken
                });
            }

        } else if (message.type === 'REQUEST_RECOVERY') {
            if (socket && socket.connected) {
                socket.emit('report:attention', {
                    sessionId: normalizeMeetingLink(currentMeetingLink),
                    userId: user.id, type: 'RECOVERY_REQUEST',
                    timestamp: Date.now(), startTime: message.startTime,
                    endTime: message.endTime, durationMs: message.durationMs,
                    wgtok: meetingToken
                });
            }

        } else if (message.type === 'MEDIA_STATE_CHANGE') {
            if (socket && socket.connected) {
                socket.emit('report:attention', {
                    sessionId: normalizeMeetingLink(currentMeetingLink),
                    userId: user.id, type: message.eventType,
                    timestamp: Date.now(), wgtok: meetingToken
                });
            }
        }
    } catch (e) {
        console.error('[EduGazer] Message handler error:', e);
    }
});
