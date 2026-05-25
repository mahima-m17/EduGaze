// EduGazer — My Sessions page logic
// Reads userId + serverUrl from chrome.storage.local, fetches profile & history,
// renders session cards with accordion-expanding materials panels.

(function () {
    const $ = (sel) => document.querySelector(sel);
    const contentEl = $('#content');
    let serverUrl = '';
    let userId = '';

    // ── Inline SVG icons (no external deps, CSP-safe) ───────────────────────

    const svgAttrs = 'xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';

    const ICONS = {
        // File types
        pdf:      `<svg ${svgAttrs} style="color:#dc2626"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><path d="M10 12l-2 4h4l-2 4"/></svg>`,
        doc:      `<svg ${svgAttrs} style="color:#2563eb"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></svg>`,
        docx:     `<svg ${svgAttrs} style="color:#2563eb"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></svg>`,
        ppt:      `<svg ${svgAttrs} style="color:#ea580c"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>`,
        pptx:     `<svg ${svgAttrs} style="color:#ea580c"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>`,
        xls:      `<svg ${svgAttrs} style="color:#16a34a"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><path d="M8 13h2v4H8z"/><path d="M14 11h2v6h-2z"/><path d="M11 15h2v2h-2z"/></svg>`,
        xlsx:     `<svg ${svgAttrs} style="color:#16a34a"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><path d="M8 13h2v4H8z"/><path d="M14 11h2v6h-2z"/><path d="M11 15h2v2h-2z"/></svg>`,
        csv:      `<svg ${svgAttrs} style="color:#16a34a"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><path d="M8 13h2v4H8z"/><path d="M14 11h2v6h-2z"/><path d="M11 15h2v2h-2z"/></svg>`,
        txt:      `<svg ${svgAttrs} style="color:#64748b"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>`,
        md:       `<svg ${svgAttrs} style="color:#64748b"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>`,
        png:      `<svg ${svgAttrs} style="color:#a855f7"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`,
        jpg:      `<svg ${svgAttrs} style="color:#a855f7"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`,
        jpeg:     `<svg ${svgAttrs} style="color:#a855f7"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`,
        gif:      `<svg ${svgAttrs} style="color:#a855f7"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`,
        svg:      `<svg ${svgAttrs} style="color:#a855f7"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`,
        webp:     `<svg ${svgAttrs} style="color:#a855f7"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`,
        mp4:      `<svg ${svgAttrs} style="color:#7c3aed"><polygon points="5 3 19 12 5 21 5 3"/></svg>`,
        mp3:      `<svg ${svgAttrs} style="color:#db2777"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
        zip:      `<svg ${svgAttrs} style="color:#ca8a04"><path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/></svg>`,
    };

    // State icons
    ICONS._default  = `<svg ${svgAttrs} style="color:#94a3b8"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>`;
    ICONS._download = `<svg ${svgAttrs} width="16" height="16" style="color:var(--accent)"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
    ICONS._warning  = `<svg ${svgAttrs} width="40" height="40" style="color:#f59e0b"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;
    ICONS._inbox    = `<svg ${svgAttrs} width="40" height="40" style="color:var(--text-hint)"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>`;
    ICONS._key      = `<svg ${svgAttrs} width="40" height="40" style="color:var(--text-hint)"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>`;
    ICONS._chevron  = `<svg ${svgAttrs} width="14" height="14" style="color:var(--text-hint)"><polyline points="9 18 15 12 9 6"/></svg>`;
    ICONS._header   = `<svg ${svgAttrs} width="22" height="22" style="color:#fff"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 12 3 12 0v-5"/></svg>`;

    const BADGE_COLORS = {
        pdf: ['#fef2f2', '#dc2626'], doc: ['#eff6ff', '#2563eb'], docx: ['#eff6ff', '#2563eb'],
        ppt: ['#fff7ed', '#ea580c'], pptx: ['#fff7ed', '#ea580c'],
        xls: ['#f0fdf4', '#16a34a'], xlsx: ['#f0fdf4', '#16a34a'], csv: ['#f0fdf4', '#16a34a'],
        txt: ['#f8fafc', '#64748b'], md: ['#f8fafc', '#64748b'],
        png: ['#fdf4ff', '#a855f7'], jpg: ['#fdf4ff', '#a855f7'], jpeg: ['#fdf4ff', '#a855f7'],
        gif: ['#fdf4ff', '#a855f7'], svg: ['#fdf4ff', '#a855f7'], webp: ['#fdf4ff', '#a855f7'],
        mp4: ['#faf5ff', '#7c3aed'], mp3: ['#fdf2f8', '#db2777'], zip: ['#fefce8', '#ca8a04']
    };

    function getExt(filename) {
        return (filename || '').split('.').pop().toLowerCase();
    }

    function fileIcon(filename) {
        return ICONS[getExt(filename)] || ICONS._default;
    }

    function badgeStyle(filename) {
        const c = BADGE_COLORS[getExt(filename)];
        if (!c) return 'background:rgba(148,163,184,0.15);color:#94a3b8;';
        return `background:${c[0]};color:${c[1]};`;
    }

    // ── Engagement badge ────────────────────────────────────────────────────

    function engagementClass(score) {
        if (score >= 70) return 'engagement-high';
        if (score >= 40) return 'engagement-mid';
        return 'engagement-low';
    }

    // ── Date formatting ─────────────────────────────────────────────────────

    function formatDate(ts) {
        const d = new Date(typeof ts === 'number' ? ts : Number(ts));
        if (isNaN(d.getTime())) return '—';
        return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) +
            ' · ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    }

    // ── Render helpers ──────────────────────────────────────────────────────

    function escapeHtml(s) {
        const d = document.createElement('div');
        d.textContent = s || '';
        return d.innerHTML;
    }

    function showError(msg, retryFn) {
        contentEl.innerHTML = `
            <div class="state-msg">
                <div class="icon">${ICONS._warning}</div>
                <h2>Something went wrong</h2>
                <p>${escapeHtml(msg)}</p>
                ${retryFn ? '<button class="btn-retry" id="retry-btn">Retry</button>' : ''}
            </div>`;
        if (retryFn) {
            document.getElementById('retry-btn').addEventListener('click', retryFn);
        }
    }

    function showEmpty() {
        contentEl.innerHTML = `
            <div class="state-msg">
                <div class="icon">${ICONS._inbox}</div>
                <h2>No sessions yet</h2>
                <p>Once you attend a class through Google Meet with EduGazer active, your sessions will appear here.</p>
            </div>`;
    }

    // ── Fetch with timeout ──────────────────────────────────────────────────

    async function apiFetch(path) {
        const ctrl = new AbortController();
        const timeout = setTimeout(() => ctrl.abort(), 8000);
        try {
            const res = await fetch(`${serverUrl}${path}`, { signal: ctrl.signal, cache: 'no-store' });
            clearTimeout(timeout);
            if (!res.ok) throw new Error(`Server returned ${res.status}`);
            return await res.json();
        } catch (err) {
            clearTimeout(timeout);
            throw err;
        }
    }

    // ── Render session cards ────────────────────────────────────────────────

    function renderSessions(sessions) {
        if (!sessions || sessions.length === 0) { showEmpty(); return; }

        const title = document.createElement('div');
        title.className = 'section-title';
        title.textContent = `${sessions.length} Past Session${sessions.length !== 1 ? 's' : ''}`;

        contentEl.innerHTML = '';
        contentEl.appendChild(title);

        sessions.forEach((s) => {
            const score = Math.round(s.engagementScore ?? 0);
            const card = document.createElement('div');
            card.className = 'session-card';
            card.innerHTML = `
                <div class="session-head">
                    <div class="session-info">
                        <div class="session-name">${escapeHtml(s.name || s.meeting_link || 'Untitled Session')}</div>
                        <div class="session-meta">${formatDate(s.start_time)}${s.is_active ? ' · <span style="color:#10b981;">Live</span>' : ''}</div>
                    </div>
                    <div class="engagement-badge ${engagementClass(score)}">${score}%</div>
                    <span class="expand-arrow">${ICONS._chevron}</span>
                </div>
                <div class="materials-panel" data-session-id="${escapeHtml(s.id)}" data-loaded="false">
                    <div class="materials-loading"><div class="spinner"></div></div>
                </div>`;

            card.querySelector('.session-head').addEventListener('click', () => {
                const wasExpanded = card.classList.contains('expanded');
                // Collapse all others
                contentEl.querySelectorAll('.session-card.expanded').forEach(c => {
                    if (c !== card) c.classList.remove('expanded');
                });
                card.classList.toggle('expanded');
                if (!wasExpanded) loadMaterials(card);
            });

            contentEl.appendChild(card);
        });
    }

    // ── Load materials for a session ────────────────────────────────────────

    async function loadMaterials(card) {
        const panel = card.querySelector('.materials-panel');
        const sessionId = panel.dataset.sessionId;
        if (panel.dataset.loaded === 'true') return;

        panel.innerHTML = '<div class="materials-loading"><div class="spinner"></div></div>';

        try {
            const notes = await apiFetch(`/api/session/${encodeURIComponent(sessionId)}/notes`);
            panel.dataset.loaded = 'true';

            if (!notes || notes.length === 0) {
                panel.innerHTML = '<div class="materials-empty">No materials shared for this session.</div>';
                return;
            }

            panel.innerHTML = '';
            notes.forEach(n => {
                const ext = getExt(n.filename || n.display_name);
                const a = document.createElement('a');
                a.className = 'material-item';
                a.href = `${serverUrl}/api/notes/download/${encodeURIComponent(n.id)}`;
                a.target = '_blank';
                a.rel = 'noopener';
                a.innerHTML = `
                    <span class="material-icon">${fileIcon(n.filename || n.display_name)}</span>
                    <div class="material-details">
                        <div class="material-name">${escapeHtml(n.display_name || n.filename)}</div>
                        <div class="material-desc">${escapeHtml(n.description || (n.category ? n.category : ''))}</div>
                    </div>
                    ${ext ? `<span class="material-badge" style="${badgeStyle(n.filename || n.display_name)}">${escapeHtml(ext)}</span>` : ''}
                    <span class="material-dl" title="Download">${ICONS._download}</span>`;
                panel.appendChild(a);
            });
        } catch (err) {
            panel.innerHTML = `<div class="materials-empty">Could not load materials. ${escapeHtml(err.message)}</div>`;
        }
    }

    // ── Load profile ────────────────────────────────────────────────────────

    async function loadProfile() {
        try {
            const profile = await apiFetch(`/api/student/${encodeURIComponent(userId)}/profile`);
            if (profile) {
                $('#student-name').textContent = profile.name || 'Student';
                $('#stat-sessions').textContent = profile.totalSessions ?? 0;
                $('#stat-engagement').textContent = (profile.lifetimeEngagement != null ? Math.round(profile.lifetimeEngagement) + '%' : '–');
                $('#stat-nudges').textContent = profile.totalNudges ?? 0;
                $('#profile-bar').style.display = 'flex';
            }
        } catch {
            // Profile fetch is non-critical; header stays as-is
        }
    }

    // ── Main boot ───────────────────────────────────────────────────────────

    async function boot() {
        const stored = await new Promise(resolve =>
            chrome.storage.local.get(['userId', 'username', 'serverUrl'], resolve)
        );

        userId = stored.userId;
        serverUrl = stored.serverUrl || 'https://fractal.qzz.io';

        if (!userId) {
            contentEl.innerHTML = `
                <div class="state-msg">
                    <div class="icon">${ICONS._key}</div>
                    <h2>Identity not set</h2>
                    <p>Open the EduGazer extension popup and save your name first.</p>
                </div>`;
            $('#student-name').textContent = '';
            return;
        }

        if (stored.username) {
            $('#student-name').textContent = stored.username;
        }

        // Load profile and history in parallel
        loadProfile();

        try {
            const history = await apiFetch(`/api/student/${encodeURIComponent(userId)}/history`);
            renderSessions(history);
        } catch (err) {
            showError(
                `Could not reach the server at ${serverUrl}. Make sure it's running.`,
                boot
            );
        }
    }

    boot();
})();
