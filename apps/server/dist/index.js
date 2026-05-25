"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const http_1 = require("http");
const socket_io_1 = require("socket.io");
const cors_1 = __importDefault(require("cors"));
const shared_1 = require("./shared");
const db = __importStar(require("./db"));
const uuid_1 = require("uuid");
const path_1 = __importDefault(require("path"));
const multer_1 = __importDefault(require("multer"));
const fs_1 = __importDefault(require("fs"));
// Uses Node 18+ native fetch (no extra package needed)
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config({ override: true });
const OLLAMA_HOST = process.env.OLLAMA_HOST || 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen3:8b';
const OLLAMA_TIMEOUT_MS = Number(process.env.OLLAMA_TIMEOUT_MS) || 300000; // 5 min default
const MAX_PROMPT_CHARS = Number(process.env.MAX_PROMPT_CHARS) || 24000; // ~6k tokens approx
function truncateText(text, maxChars) {
    if (text.length <= maxChars)
        return text;
    return text.slice(0, maxChars) + `\n... [truncated — ${text.length - maxChars} chars omitted]`;
}
/** Strip <think>...</think> blocks emitted by reasoning/thinking models (qwen3, deepseek-r1, etc.) */
function stripThinkingTags(text) {
    // Handle both single and multiple think blocks, including nested newlines
    return text.replace(/<think>[\s\S]*?<\/think>\s*/g, '').trim();
}
class OllamaQueue {
    constructor() {
        this.queue = [];
        this.running = false;
        this.nextJobId = 1;
        this.currentJob = null;
        this.completedCount = 0;
        this.failedCount = 0;
    }
    /** Enqueue a generation request. Returns a promise that resolves with the response. */
    enqueue(prompt, label = 'unnamed', retries = 1) {
        return new Promise((resolve, reject) => {
            const jobId = this.nextJobId++;
            this.queue.push({ jobId, label, enqueuedAt: Date.now(), resolve, reject, prompt, retries });
            console.log(`[OLLAMA-Q] Enqueued job #${jobId} "${label}" — queue depth: ${this.queue.length}`);
            this.drain();
        });
    }
    /** Process jobs one-by-one */
    async drain() {
        if (this.running)
            return;
        this.running = true;
        while (this.queue.length > 0) {
            const job = this.queue.shift();
            const waitMs = Date.now() - job.enqueuedAt;
            console.log(`[OLLAMA-Q] Starting job #${job.jobId} "${job.label}" (waited ${Math.round(waitMs / 1000)}s, ${this.queue.length} remaining)`);
            this.currentJob = { jobId: job.jobId, label: job.label, startedAt: Date.now() };
            try {
                const result = await ollamaGenerateRaw(job.prompt, job.retries);
                this.completedCount++;
                console.log(`[OLLAMA-Q] Completed job #${job.jobId} "${job.label}"`);
                job.resolve(result);
            }
            catch (err) {
                this.failedCount++;
                console.error(`[OLLAMA-Q] Failed job #${job.jobId} "${job.label}":`, err.message);
                job.reject(err);
            }
            this.currentJob = null;
        }
        this.running = false;
    }
    /** Status snapshot for monitoring */
    status() {
        return {
            queueLength: this.queue.length,
            pending: this.queue.map((j, i) => ({ position: i + 1, jobId: j.jobId, label: j.label, waitingMs: Date.now() - j.enqueuedAt })),
            currentJob: this.currentJob
                ? { jobId: this.currentJob.jobId, label: this.currentJob.label, runningMs: Date.now() - this.currentJob.startedAt }
                : null,
            completedCount: this.completedCount,
            failedCount: this.failedCount,
        };
    }
}
const ollamaQueue = new OllamaQueue();
/** Raw Ollama call — used only by the queue. Do not call directly. */
async function ollamaGenerateRaw(prompt, retries = 1) {
    const truncatedPrompt = truncateText(prompt, MAX_PROMPT_CHARS);
    let lastError = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), OLLAMA_TIMEOUT_MS);
        try {
            const res = await fetch(`${OLLAMA_HOST}/api/generate`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    model: OLLAMA_MODEL,
                    prompt: truncatedPrompt,
                    stream: false
                }),
                signal: controller.signal
            });
            clearTimeout(timeout);
            if (!res.ok) {
                throw new Error(`Ollama returned ${res.status}`);
            }
            const data = await res.json();
            if (!data.response)
                throw new Error('Empty response from Ollama');
            return stripThinkingTags(data.response);
        }
        catch (err) {
            clearTimeout(timeout);
            lastError = err;
            const isAbort = err.name === 'AbortError';
            console.error(`[OLLAMA] Attempt ${attempt + 1}/${retries + 1} failed: ${isAbort ? 'timeout' : err.message}`);
            if (attempt < retries) {
                // For timeouts, wait longer before retry; for other errors, shorter backoff
                const backoffMs = isAbort ? 5000 : 1000 * (attempt + 1);
                await new Promise(r => setTimeout(r, backoffMs));
            }
        }
    }
    throw lastError || new Error('Ollama generation failed');
}
/** Public interface — all callers use this. Requests are serialized through the queue. */
async function ollamaGenerate(prompt, label = 'request') {
    return ollamaQueue.enqueue(prompt, label);
}
const app = (0, express_1.default)();
app.use((0, cors_1.default)({ origin: true, credentials: true }));
app.use(express_1.default.json({ limit: '1mb' }));
const httpServer = (0, http_1.createServer)(app);
const io = new socket_io_1.Server(httpServer, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});
const PORT = 3000;
// Simple auth middleware — checks that teacherId exists in request
// Public routes are excluded below
function requireAuth(req, res, next) {
    // Allow requests with a valid teacherId query param or body field
    const teacherId = req.query.teacherId || req.body?.teacherId || req.body?.id;
    if (!teacherId) {
        return res.status(401).json({ error: 'Authentication required' });
    }
    next();
}
// Health check (used by extension server auto-detection)
app.get('/api/health', async (_req, res) => {
    // Probe Ollama availability (non-blocking, best-effort)
    let ollamaOk = false;
    let ollamaModel = OLLAMA_MODEL;
    try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 3000);
        const r = await fetch(`${OLLAMA_HOST}/api/tags`, { signal: ctrl.signal });
        clearTimeout(t);
        if (r.ok) {
            const tags = await r.json();
            ollamaOk = true;
            const available = tags.models?.map(m => m.name) || [];
            if (!available.some(n => n.startsWith(OLLAMA_MODEL.split(':')[0]))) {
                ollamaModel = `${OLLAMA_MODEL} (NOT FOUND — available: ${available.join(', ') || 'none'})`;
            }
        }
    }
    catch { /* Ollama unreachable */ }
    res.json({ ok: true, timestamp: Date.now(), ollama: { reachable: ollamaOk, host: OLLAMA_HOST, model: ollamaModel } });
});
// Ollama queue status (for debugging / frontend progress)
app.get('/api/ollama/status', (_req, res) => {
    res.json(ollamaQueue.status());
});
// ── Extension update endpoints ────────────────────────────────────────────────
const EXTENSION_DIR = path_1.default.resolve(__dirname, '../../extension');
/** Read the extension's manifest.json to get the current version */
function getExtensionVersion() {
    try {
        const manifest = JSON.parse(fs_1.default.readFileSync(path_1.default.join(EXTENSION_DIR, 'manifest.json'), 'utf-8'));
        return manifest.version || '0.0';
    }
    catch {
        return '0.0';
    }
}
app.get('/api/extension/version', (_req, res) => {
    const version = getExtensionVersion();
    res.json({ version, model: OLLAMA_MODEL });
});
app.get('/api/extension/download', (_req, res) => {
    const zipPath = path_1.default.join(EXTENSION_DIR, 'webgazer-extension.zip');
    if (!fs_1.default.existsSync(zipPath)) {
        return res.status(404).json({ error: 'Extension package not found. Run the packaging script first.' });
    }
    const version = getExtensionVersion();
    res.download(zipPath, `webgazer-extension-v${version}.zip`);
});
// APIs
// Auth API — Registration endpoint
app.post('/api/auth/register', (req, res) => {
    const { username, password, name } = req.body;
    if (!username || !password)
        return res.status(400).json({ success: false, message: 'Username and password required' });
    const existing = db.getTeacher(username);
    if (existing)
        return res.status(409).json({ success: false, message: 'Username already taken' });
    const id = (0, uuid_1.v4)();
    db.createTeacher(id, username, name || 'Teacher ' + username, password);
    const teacher = db.getTeacher(username);
    res.json({ success: true, user: { id: teacher.id, name: teacher.name, username: teacher.username, role: 'teacher' } });
});
// Auth API — Login endpoint
app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password)
        return res.status(400).json({ success: false, message: 'Username and password required' });
    // Try teacher login with bcrypt
    const teacher = db.getTeacher(username);
    if (teacher && db.verifyTeacherPassword(teacher.password, password)) {
        return res.json({ success: true, user: { id: teacher.id, name: teacher.name, username: teacher.username, role: 'teacher' } });
    }
    // Student login — students don't have passwords, they use wgtok via extension.
    // Dashboard student login: if no teacher account exists, create as student.
    if (!teacher) {
        const studentId = username.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
        db.createUser(studentId, username, 'student');
        return res.json({ success: true, user: { id: studentId, name: username, username, role: 'student' } });
    }
    res.status(401).json({ success: false, message: 'Invalid credentials' });
});
app.post('/api/teacher/update', (req, res) => {
    const { id, name, username } = req.body;
    try {
        db.updateTeacher(id, name, username);
        res.json({ success: true, message: 'Profile updated' });
    }
    catch (err) {
        if (err.message?.includes('UNIQUE')) {
            return res.status(400).json({ success: false, message: 'Username already taken' });
        }
        res.status(500).json({ success: false, message: 'Internal server error' });
    }
});
// Notes API
const UPLOADS_DIR = path_1.default.resolve(__dirname, '../../uploads');
if (!fs_1.default.existsSync(UPLOADS_DIR)) {
    fs_1.default.mkdirSync(UPLOADS_DIR, { recursive: true });
}
const ALLOWED_EXTENSIONS = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.txt', '.csv', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.mp4', '.mp3', '.zip'];
const storage = multer_1.default.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
        const id = (0, uuid_1.v4)();
        cb(null, `${id}-${file.originalname}`);
    }
});
const upload = (0, multer_1.default)({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
    fileFilter: (_req, file, cb) => {
        const ext = path_1.default.extname(file.originalname).toLowerCase();
        if (ALLOWED_EXTENSIONS.includes(ext)) {
            cb(null, true);
        }
        else {
            cb(new Error(`File type ${ext} not allowed`));
        }
    }
});
app.post('/api/notes/upload', upload.single('file'), (req, res) => {
    const file = req.file;
    if (!file)
        return res.status(400).json({ error: 'No file uploaded' });
    const { displayName, uploaderId, sessionId, category, description } = req.body;
    const id = (0, uuid_1.v4)();
    const finalDisplayName = displayName || file.originalname;
    db.addNote(id, file.filename, finalDisplayName, uploaderId, sessionId, category, description);
    let session = db.getAllSessions().sessions.find(s => s.id === sessionId);
    if (!session)
        session = db.getSessionByLink(sessionId);
    if (session) {
        io.to(session.meeting_link).emit('resource:added', {
            id,
            display_name: finalDisplayName,
            category: category || 'Session Resource'
        });
    }
    res.json({ success: true, noteId: id });
});
app.get('/api/session/:id/notes', (req, res) => {
    const notes = db.getNotesBySession(req.params.id);
    res.json(notes);
});
app.get('/api/notes', (req, res) => {
    const notes = db.getAllNotes();
    res.json(notes);
});
app.get('/api/notes/download/:id', (req, res) => {
    const note = db.getNote(req.params.id);
    if (!note)
        return res.status(404).json({ error: 'Note not found' });
    const filePath = path_1.default.join(UPLOADS_DIR, note.filename);
    res.download(filePath, note.display_name);
});
app.delete('/api/notes/:id', (req, res) => {
    const note = db.getNote(req.params.id);
    if (!note)
        return res.status(404).json({ error: 'Note not found' });
    const filePath = path_1.default.join(UPLOADS_DIR, note.filename);
    if (fs_1.default.existsSync(filePath))
        fs_1.default.unlinkSync(filePath);
    db.deleteNote(req.params.id);
    res.json({ success: true });
});
// Session Initialization API
app.get('/api/session/init', (req, res) => {
    const { link } = req.query;
    if (!link)
        return res.status(400).json({ error: 'Meeting link required' });
    // Try to get session by UUID first, then by normalized link
    let session = db.getSessionByLink(link);
    let lookupId = link;
    if (!session) {
        // Might be a UUID, try getting session by ID
        const sessionById = db.getAllSessions().sessions.find(s => s.id === link);
        if (sessionById) {
            session = sessionById;
            lookupId = sessionById.meeting_link;
        }
        else {
            // Try normalizing as a meeting link
            const normalized = (0, shared_1.normalizeMeetingLink)(link);
            session = db.getSessionByLink(normalized);
            lookupId = normalized;
        }
    }
    const students = db.getSessionStudents(lookupId);
    const history = db.getSessionHistory(lookupId);
    res.json({ students, history, wgtok: session?.validation_token });
});
app.get('/api/settings', (req, res) => {
    const settings = {
        distraction_threshold_ms: db.getSetting('distraction_threshold_ms', '10000'),
        auto_nudge_enabled: db.getSetting('auto_nudge_enabled', '0'),
        default_nudge_message: db.getSetting('default_nudge_message', '👀 Teacher says: Focus!'),
        server_url: db.getSetting('server_url', 'http://localhost:3000')
    };
    res.json(settings);
});
app.post('/api/settings', (req, res) => {
    const { key, value } = req.body;
    // Support both single key-value update and full object update
    if (key && value !== undefined) {
        db.setSetting(key, value);
    }
    else {
        // Assume req.body is an object of settings
        Object.entries(req.body).forEach(([k, v]) => {
            if (typeof v === 'string') {
                db.setSetting(k, v);
            }
        });
    }
    res.json({ success: true });
});
// Session Metrics API
app.get('/api/session/:id/metrics', (req, res) => {
    const metrics = db.getSessionMetrics(req.params.id);
    if (!metrics) {
        return res.status(404).json({ error: 'Session not found' });
    }
    res.json(metrics);
});
// Student Timeline API
app.get('/api/session/:sessionId/student/:studentId/timeline', (req, res) => {
    const { sessionId, studentId } = req.params;
    const timeline = db.getStudentTimeline(studentId, sessionId);
    res.json(timeline);
});
// Student Events API
app.get('/api/session/:sessionId/student/:studentId/events', (req, res) => {
    const { sessionId, studentId } = req.params;
    const events = db.getStudentEvents(studentId, sessionId);
    res.json(events);
});
// Sessions List API
app.get('/api/sessions', (req, res) => {
    const { teacherId, page, limit } = req.query;
    const result = db.getAllSessions(teacherId, page ? parseInt(page) : undefined, limit ? parseInt(limit) : undefined);
    res.json(result);
});
// Check if an active session exists for a given meeting link
app.get('/api/session/active-by-link', (req, res) => {
    const { link, teacherId } = req.query;
    if (!link)
        return res.json(null);
    const session = db.getSessionByLink(link, true);
    if (session && teacherId && session.teacher_id !== teacherId) {
        return res.json(null);
    }
    res.json(session || null);
});
// Student Search API
app.get('/api/students/search', (req, res) => {
    const { q, teacherId } = req.query;
    if (!q || q.trim().length === 0) {
        return res.json([]);
    }
    const results = db.searchStudents(q, teacherId);
    res.json(results);
});
// Student Profile API
app.get('/api/student/:id/profile', (req, res) => {
    const profile = db.getStudentProfile(req.params.id);
    if (!profile)
        return res.status(404).json({ error: 'Student not found' });
    res.json(profile);
});
// Debug endpoint - only available in development
if (process.env.NODE_ENV !== 'production') {
    app.get('/api/debug/session/:id', (req, res) => {
        const sessionId = req.params.id;
        const sessionById = db.getAllSessions().sessions.find(s => s.id === sessionId);
        const sessionByLink = db.getSessionByLink(sessionId);
        const eventsById = db.getEvents(sessionId);
        const eventsByLink = sessionByLink ? db.getEvents(sessionByLink.meeting_link) : [];
        const students = db.getSessionStudents(sessionId);
        res.json({
            sessionId, sessionById, sessionByLink,
            eventsById: eventsById.length, eventsByLink: eventsByLink.length,
            students: Object.keys(students).length, studentsDetail: students,
            sampleEvents: eventsById.slice(0, 5), sampleEventsByLink: eventsByLink.slice(0, 5)
        });
    });
}
// Student History API
app.get('/api/student/:id/history', (req, res) => {
    const { teacherId } = req.query;
    const history = db.getStudentHistory(req.params.id, teacherId);
    res.json(history);
});
// Report Generation and Management
app.post('/api/session/:id/report/generate', async (req, res) => {
    const sessionId = req.params.id;
    const resolvedSessionId = db.resolveSessionUUID(sessionId);
    const metrics = db.getSessionMetrics(sessionId);
    const students = db.getSessionStudents(sessionId);
    if (!metrics)
        return res.status(404).json({ error: 'Session not found' });
    const studentList = Object.values(students).map((s) => `- ${s.name}: ${s.status}`).join('\n');
    const sessionTranscripts = db.getTranscriptsBySession(sessionId);
    // Resolve user_id → name for readability in AI report
    const transcriptText = sessionTranscripts.length > 0
        ? sessionTranscripts.map((t) => {
            const u = db.getUser(t.user_id);
            const displayName = u?.name || t.user_id;
            return `[${new Date(t.timestamp).toLocaleTimeString()}] ${displayName}: ${t.text}`;
        }).join('\n')
        : '';
    const sessionEvents = db.getEvents(sessionId);
    const chatMessages = sessionEvents
        .filter((e) => e.type.startsWith('CHAT:'))
        .map((e) => `[${new Date(e.timestamp).toLocaleTimeString()}] ${e.user_id}: ${e.type.replace('CHAT: ', '')}`)
        .join('\n');
    const sessionDate = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const durationMin = Math.round(metrics.sessionDuration / 60000);
    const avgAttn = metrics.averageAttention;
    const hasTranscripts = sessionTranscripts.length > 0;
    const hasChats = chatMessages.length > 0;
    // Per-student enrichment: focus score + nudge count
    const studentDetails = Object.values(students).map((s) => {
        const studentEvents = sessionEvents.filter((e) => e.user_id === s.id);
        const focused = studentEvents.filter((e) => e.type === 'FOCUSED').length;
        const total = studentEvents.filter((e) => ['FOCUSED', 'DISTRACTED', 'NO_FACE'].includes(e.type)).length;
        const score = total > 0 ? Math.round((focused / total) * 100) : 100;
        const nudges = studentEvents.filter((e) => e.type === 'NUDGE').length;
        return `- ${s.name}: focus ${score}%, status=${s.status}, nudges received=${nudges}`;
    }).join('\n');
    // At-risk students (below 50%)
    const atRisk = Object.values(students).map((s) => {
        const ev = sessionEvents.filter((e) => e.user_id === s.id);
        const focused = ev.filter((e) => e.type === 'FOCUSED').length;
        const total = ev.filter((e) => ['FOCUSED', 'DISTRACTED', 'NO_FACE'].includes(e.type)).length;
        const score = total > 0 ? Math.round((focused / total) * 100) : 100;
        return { name: s.name, score };
    }).filter(s => s.score < 50).map(s => `${s.name} (${s.score}%)`).join(', ');
    // Rough topic detection: extract unique noun-like words from transcript > 6 chars, top 10
    const topicWords = hasTranscripts
        ? [...new Set(transcriptText.toLowerCase().split(/\W+/).filter(w => w.length > 6))].slice(0, 15).join(', ')
        : '';
    const prompt = `You are EduGazer, an expert AI pedagogical analyst. Write a detailed, data-driven session report for a teacher.

CRITICAL RULES:
- Use ONLY the data below. Do NOT invent facts, use placeholders, or ask questions.
- Output ONLY the report in Markdown. No preamble, no commentary after the report.
- If a section has no data, write a single italicised sentence: *No data available for this section.*
- Be specific — cite exact numbers, student names, and timestamps when available.

═══════════════════════════════
SESSION DATA
═══════════════════════════════
Date: ${sessionDate}
Duration: ${durationMin} minutes
Students Present: ${metrics.totalStudents}
Average Attention: ${avgAttn}%
Peak Distraction: ${metrics.peakDistraction.percentage}% at ${metrics.peakDistraction.time || 'N/A'}
Status Breakdown: Focused ${metrics.statusBreakdown.focused}% | Distracted ${metrics.statusBreakdown.distracted}% | No Face ${metrics.statusBreakdown.noFace}% | Offline ${metrics.statusBreakdown.offline}%

PER-STUDENT BREAKDOWN:
${studentDetails || 'No student data.'}

AT-RISK STUDENTS (focus < 50%):
${atRisk || 'None identified.'}

TRANSCRIPT TOPICS (inferred keywords):
${topicWords || 'No transcripts available.'}

FULL TRANSCRIPT:
${hasTranscripts ? truncateText(transcriptText, 12000) : 'No transcript recorded.'}

CHAT LOG:
${hasChats ? truncateText(chatMessages, 4000) : 'No chat messages recorded.'}

═══════════════════════════════
REPORT — follow this structure exactly
═══════════════════════════════

## 🧠 Executive Summary
3–4 sentences. State the overall engagement quality, the most notable positive, and the most notable concern. Cite specific numbers.

## 📊 Engagement Analysis
Describe how attention evolved across the session. Reference the peak distraction timestamp and what may have caused it (use transcript context if available). Identify the highest-engagement period.

## 👥 Student Spotlight
For each student in the breakdown, write 1 sentence assessing their participation. Flag at-risk students with ⚠️. Skip this section only if zero students are recorded.

## 💬 Classroom Discourse Analysis
Analyse the transcript and chat for:
- Main topics discussed
- Questions students asked (cite them if present)
- Moments of confusion or high engagement (signal words: "what is", "I don't understand", "great", "interesting")
If no transcript/chat: *No verbal or chat data was recorded.*

## 🎯 Pedagogical Recommendations
Exactly 4 bullet points. Each must be concrete and directly tied to the data above.
- …
- …
- …
- …

## ⚠️ Risk Flags
List any students or patterns that need follow-up (low focus, high nudges, offline for long periods). If none: *No critical flags identified.*

## 📝 Follow-Up Suggestions
2–3 specific activities or checks the teacher can do before or during the next session based on the observed weaknesses.

---
*Generated by EduGazer AI · ${sessionDate}*`;
    try {
        const reportContent = await ollamaGenerate(prompt, `report:${resolvedSessionId}`);
        db.saveReport(resolvedSessionId, reportContent);
        res.json({ success: true, report: reportContent });
    }
    catch (e) {
        console.error('[OLLAMA] Report generation failed:', e.message);
        const isTimeout = e.name === 'AbortError' || e.message?.includes('timeout');
        const isConnection = e.cause?.code === 'ECONNREFUSED' || e.message?.includes('ECONNREFUSED');
        const detail = isTimeout
            ? 'Ollama request timed out. The model may be loading or the prompt is too large.'
            : isConnection
                ? `Cannot reach Ollama at ${OLLAMA_HOST}. Is it running?`
                : 'AI report generation failed. Check server logs.';
        res.status(502).json({ error: detail });
    }
});
app.get('/api/session/:id/report', (req, res) => {
    const report = db.getReport(req.params.id);
    if (!report)
        return res.status(404).json({ error: 'Report not found' });
    res.json(report);
});
app.get('/api/session/:id/timeline', (req, res) => {
    const timeline = db.getSessionTimeline(req.params.id);
    res.json(timeline);
});
// ── Transcript Endpoints ────────────────────────────────────────────────────
// ── Smart transcript deduplication ───────────────────────────────────────────
// Handles both exact duplicates AND progressive speech-to-text chunks where
// a later chunk from the same speaker is a superset (prefix match) of an
// earlier chunk.  Only the longest / final version of each utterance survives.
function deduplicateTranscript(rows, resolveSpeaker) {
    // Pass 1 — exact-text dedup (same text within a 10 s window, across all users)
    const seen = new Set();
    const stage1 = [];
    for (const row of rows) {
        const speaker = resolveSpeaker(row);
        // Key by speaker + text + time-bucket (ignore which user reported it)
        const dedupeKey = `${speaker.toLowerCase()}_${Math.floor(row.timestamp / 10000)}_${row.text.toLowerCase().trim()}`;
        if (seen.has(dedupeKey))
            continue;
        seen.add(dedupeKey);
        stage1.push({
            timestamp: row.timestamp,
            speaker,
            text: row.text,
            userId: row.user_id
        });
    }
    // Pass 2 — fuzzy / near-duplicate collapse (same speaker within 10 s, ≥80% text overlap)
    const fuzzySuperseded = new Set();
    for (let i = 0; i < stage1.length; i++) {
        if (fuzzySuperseded.has(i))
            continue;
        const a = stage1[i];
        const aWords = a.text.toLowerCase().trim().split(/\s+/);
        for (let j = i + 1; j < stage1.length; j++) {
            if (fuzzySuperseded.has(j))
                continue;
            const b = stage1[j];
            if (b.timestamp - a.timestamp > 10000)
                break;
            if (b.speaker.toLowerCase() !== a.speaker.toLowerCase())
                continue;
            const bWords = b.text.toLowerCase().trim().split(/\s+/);
            // Count shared words
            const shared = aWords.filter(w => bWords.includes(w)).length;
            const maxLen = Math.max(aWords.length, bWords.length);
            if (maxLen > 0 && shared / maxLen >= 0.8) {
                // Keep the longer one
                if (b.text.length >= a.text.length) {
                    fuzzySuperseded.add(i);
                    break;
                }
                else {
                    fuzzySuperseded.add(j);
                }
            }
        }
    }
    const stage2 = stage1.filter((_, idx) => !fuzzySuperseded.has(idx));
    // Pass 3 — progressive / prefix collapse
    // If chunk B (later, same speaker, within 60 s) starts with chunk A's text,
    // A is just an intermediate capture → mark it as superseded.
    const PROGRESSIVE_WINDOW_MS = 60000;
    const superseded = new Set(); // indices to drop
    for (let i = 0; i < stage2.length; i++) {
        if (superseded.has(i))
            continue;
        const a = stage2[i];
        const aNorm = a.text.toLowerCase().trim();
        for (let j = i + 1; j < stage2.length; j++) {
            if (superseded.has(j))
                continue;
            const b = stage2[j];
            if (b.timestamp - a.timestamp > PROGRESSIVE_WINDOW_MS)
                break;
            if (b.speaker.toLowerCase() !== a.speaker.toLowerCase())
                continue;
            const bNorm = b.text.toLowerCase().trim();
            if (bNorm.startsWith(aNorm)) {
                // B is a superset of A — drop A, keep B
                superseded.add(i);
                break;
            }
            if (aNorm.startsWith(bNorm)) {
                // A is a superset of B (out-of-order arrival) — drop B
                superseded.add(j);
            }
        }
    }
    return stage2.filter((_, idx) => !superseded.has(idx));
}
// GET /api/session/:id/transcript — merged, deduplicated transcript from all students
app.get('/api/session/:id/transcript', (req, res) => {
    const sessionId = req.params.id;
    const rows = db.getTranscriptsBySession(sessionId);
    if (!rows.length)
        return res.json({ transcript: [], formatted: '' });
    const merged = deduplicateTranscript(rows, (row) => row.speaker || db.getUser(row.user_id)?.name || row.user_id);
    // Format as readable text
    const formatted = merged.map(m => {
        const time = new Date(m.timestamp).toLocaleTimeString('en-US', { hour12: false });
        return `[${time}] ${m.speaker}: ${m.text}`;
    }).join('\n');
    res.json({ transcript: merged, formatted, totalChunks: merged.length });
});
// POST /api/session/:id/transcript/summarize — AI-powered summary of the merged transcript
app.post('/api/session/:id/transcript/summarize', async (req, res) => {
    const sessionId = req.params.id;
    const resolvedSessionId = db.resolveSessionUUID(sessionId);
    const rows = db.getTranscriptsBySession(sessionId);
    if (!rows.length) {
        return res.json({ summary: 'No transcript data available for this session.' });
    }
    // Build merged transcript text using smart dedup
    const merged = deduplicateTranscript(rows, (row) => row.speaker || db.getUser(row.user_id)?.name || 'Speaker');
    const fullTranscript = merged.map(m => {
        const time = new Date(m.timestamp).toLocaleTimeString('en-US', { hour12: false });
        return `[${time}] ${m.speaker}: ${m.text}`;
    }).join('\n');
    const prompt = `You are EduGazer AI — an educational meeting transcript analyser.

Below is a merged, time-ordered transcript from a classroom session. Multiple students captured captions simultaneously, and the transcript has already been deduplicated and merged.

INSTRUCTIONS:
1. Write a concise **Session Summary** (2-3 paragraphs) covering the main topics discussed.
2. List **Key Topics** as bullet points.
3. List any **Questions Asked** during the session.
4. List any **Action Items or Assignments** mentioned.
5. Provide a **Timeline Overview** — major topic shifts with approximate timestamps.

Keep the summary factual. Do not invent information not in the transcript.

TRANSCRIPT (${merged.length} chunks):
${truncateText(fullTranscript, 12000)}

Respond in clean Markdown.`;
    try {
        const summary = await ollamaGenerate(prompt, `transcript-summary:${resolvedSessionId}`);
        res.json({ summary, transcriptLength: merged.length });
    }
    catch (err) {
        console.error('[OLLAMA] Transcript summary failed:', err.message);
        const isConnection = err.cause?.code === 'ECONNREFUSED' || err.message?.includes('ECONNREFUSED');
        const detail = isConnection
            ? `Cannot reach Ollama at ${OLLAMA_HOST}. Is it running?`
            : 'AI summary generation failed. Check server logs.';
        res.status(502).json({ error: detail });
    }
});
// Public Session View (for sharing with students)
app.get('/api/public/session/:id', (req, res) => {
    const sessionId = req.params.id;
    const { wgtok } = req.query;
    // We can use wgtok for semi-private sharing or just sessionId for public
    // Let's check session exists
    let session = db.getAllSessions().sessions.find(s => s.id === sessionId);
    if (!session) {
        const normalized = (0, shared_1.normalizeMeetingLink)(sessionId);
        session = db.getSessionByLink(normalized);
    }
    if (!session)
        return res.status(404).json({ error: 'Session not found' });
    // Security: Optionally verify wgtok if provided, or if we want to enforce it
    // For now, let's allow access via sessionId if it's a valid session
    const notes = db.getNotesBySession(session.id);
    const metrics = db.getSessionMetrics(session.id);
    res.json({
        id: session.id,
        meeting_link: session.meeting_link,
        start_time: session.start_time,
        notes,
        metrics: metrics ? {
            averageAttention: metrics.averageAttention,
            duration: metrics.sessionDuration
        } : null
    });
});
// Monitoring Interval (Auto-Nudge & Stale Detection)
setInterval(() => {
    const autoNudgeEnabled = db.getSetting('auto_nudge_enabled', '0') === '1';
    const nudgeThresholdMs = parseInt(db.getSetting('distraction_threshold_ms', '10000'));
    const staleThresholdMs = 30000; // Mark offline if silent for 30s
    const now = Date.now();
    // Find all active sessions
    const activeSessions = db.getAllSessions().sessions.filter(s => s.is_active);
    activeSessions.forEach(session => {
        const students = db.getSessionStudents(session.id);
        Object.values(students).forEach(student => {
            // 1. Stale/Offline Detection
            const lastEventTime = db.getLastEventTimestamp(student.id, session.id);
            if (lastEventTime && (now - lastEventTime) > staleThresholdMs) {
                if (student.status !== 'OFFLINE') {
                    console.log(`[STALE] Student ${student.id} went offline in session ${session.id}`);
                    // Emit to meeting_link room (the actual joined room, not UUID)
                    io.to(session.meeting_link).emit('class:update', {
                        studentId: student.id,
                        status: 'OFFLINE'
                    });
                }
                return; // Don't nudge if offline
            }
            // 2. Auto-Nudge logic
            if (autoNudgeEnabled && student.status === 'DISTRACTED') {
                const lastFocusedTime = db.getLastFocusedTimestamp(student.id, session.id);
                if (lastFocusedTime && (now - lastFocusedTime) > nudgeThresholdMs) {
                    console.log(`[AUTO-NUDGE] Nudging student ${student.id} in session ${session.id}`);
                    io.to(session.meeting_link).emit('student:nudge', {
                        targetId: student.id,
                        message: db.getSetting('default_nudge_message', '👀 Teacher says: Focus!')
                    });
                }
            }
        });
    });
}, 5000);
// Create/Start a class session
app.post('/api/session', (req, res) => {
    const { teacherId, meetingLink, sessionName } = req.body;
    const sessionId = (0, uuid_1.v4)();
    db.createSession(sessionId, meetingLink, teacherId, sessionName);
    res.json({ sessionId });
});
app.post('/api/session/:id/end', (req, res) => {
    const raw = req.params.id;
    // endSession already handles: WHERE id = ? OR meeting_link = ?
    db.endSession(raw);
    // Clean up in-memory transcripts for this session
    const normalized = (0, shared_1.normalizeMeetingLink)(raw);
    if (transcripts[normalized]) {
        console.log(`[CLEANUP] Freed ${transcripts[normalized].length} in-memory transcript chunks for ${normalized}`);
        delete transcripts[normalized];
    }
    if (transcripts[raw])
        delete transcripts[raw];
    res.json({ success: true });
});
app.get('/api/session/active', (req, res) => {
    const { teacherId } = req.query;
    if (!teacherId)
        return res.status(400).json({ error: 'teacherId required' });
    const session = db.getActiveSession(teacherId);
    res.json(session || null);
});
// Serve static public assets (join page, etc.)
const publicPath = path_1.default.resolve(__dirname, '../public');
app.use(express_1.default.static(publicPath));
// Serve extension zip for download
app.get('/extension/webgazer-extension.zip', (_req, res) => {
    const zipPath = path_1.default.resolve(__dirname, '../../extension/webgazer-extension.zip');
    res.download(zipPath, 'webgazer-extension.zip', (err) => {
        if (err)
            res.status(404).json({ error: 'Extension file not found' });
    });
});
// Join page — students land here from invite link
app.get('/join', (_req, res) => {
    res.sendFile(path_1.default.join(publicPath, 'join.html'));
});
// Serve Dashboard (Static files) — dashboard2 is the active app
const dashboardPath = path_1.default.resolve(__dirname, '../../dashboard2/dist');
app.use(express_1.default.static(dashboardPath));
// For SPA routing
app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api'))
        return next();
    res.sendFile(path_1.default.join(dashboardPath, 'index.html'));
});
// In-memory transcript store (per session)
const transcripts = {};
// EduGazer AI - Summary Generation Function
async function generateRecoverySummary(missedText, contextText, sessionId = 'unknown') {
    if (!missedText.trim())
        return "No content missed.";
    const prompt = `
You are EduGazer AI — a real-time learning recovery assistant.
Your purpose: Help a student recover missed learning content during a live class.

CONTEXT (What the student already heard):
${truncateText(contextText, 2000)}

MISSED CONTENT (What the student missed):
${truncateText(missedText, 2000)}

RECOVERY SUMMARY RULES:
1. Cover ONLY the missed content.
2. Be short enough to read in under 8 seconds.
3. Preserve meaning, not wording.
4. Prioritize: definitions, formulas, examples, conclusions.
5. Avoid filler words, storytelling, and greetings.
6. 1–4 lines maximum, simple academic language, bullet points when useful.
7. No emojis, no conversational tone.

STYLE EXAMPLE:
Missed Content:
• Definition of TCP congestion window
• Slow start doubles cwnd every RTT
• Packet loss triggers multiplicative decrease
`;
    try {
        return await ollamaGenerate(prompt, `recovery-summary:${sessionId}`);
    }
    catch (e) {
        console.error("EduGazer AI Error:", e);
        return "Assistant unavailable.";
    }
}
io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);
    let sessionInterval = null;
    // Track validated session for this socket so attention events don't need re-validation
    let validatedSession = null; // normalized meeting link
    let validatedUserId = null;
    socket.on('join:class', (data) => {
        const { meetingLink, user, wgtok, sessionName } = data;
        const normalized = (0, shared_1.normalizeMeetingLink)(meetingLink);
        if (!user) {
            console.error(`[ERROR] Join attempt without user data for ${meetingLink}`);
            socket.emit('session:status', { isActive: false, error: 'Unauthorized: Missing user data' });
            return;
        }
        console.log(`User attempting join ${meetingLink} (normalized: ${normalized}):`, user.name, user.role, 'wgtok:', wgtok);
        const role = user.role || 'student';
        if (role === 'teacher') {
            let session = db.getSessionByLink(normalized);
            if (!session) {
                console.log(`Creating new session for ${normalized}`);
                const sessionId = (0, uuid_1.v4)();
                db.createSession(sessionId, normalized, user.id, sessionName);
                session = db.getSessionByLink(normalized);
            }
            else {
                db.addTeacherToSession(user.id, session.id);
            }
            // Join room (teachers join by normalized link)
            socket.join(normalized);
            // Send wgtok back to teacher
            socket.emit('session:status', { isActive: true, wgtok: session.validation_token });
            // Send immediate update
            const score = db.getSessionAverageScore(normalized);
            socket.emit('session:analytics', { time: new Date().toLocaleTimeString(), score });
            // Send list of currently connected students in this room
            const sendActiveStudents = async () => {
                const room = io.sockets.adapter.rooms.get(normalized);
                if (!room)
                    return;
                for (const socketId of room) {
                    const s = io.sockets.sockets.get(socketId);
                    if (s && s.id !== socket.id && s.__wgUserId) {
                        const student = db.getUser(s.__wgUserId);
                        if (student) {
                            socket.emit('class:update', {
                                studentId: student.id,
                                studentName: student.name,
                                status: 'FOCUSED'
                            });
                        }
                    }
                }
            };
            sendActiveStudents();
            // Start interval
            if (sessionInterval)
                clearInterval(sessionInterval);
            sessionInterval = setInterval(() => {
                const score = db.getSessionAverageScore(normalized);
                socket.emit('session:analytics', { time: new Date().toLocaleTimeString(), score });
            }, 5000);
        }
        else {
            // Student validation
            const session = db.getSessionByLinkAndToken(normalized, wgtok || '');
            if (!session) {
                console.log(`[AUTH FAILED] Student ${user.name} tried to join ${normalized} with invalid token: ${wgtok}`);
                socket.emit('session:status', { isActive: false, error: 'Invalid or missing session token (wgtok)' });
                return;
            }
            // Store user (with optional email)
            db.createUser(user.id, user.name, user.role, user.email);
            // Track validated session for this socket
            validatedSession = normalized;
            validatedUserId = user.id;
            socket.__wgUserId = user.id;
            // Join room
            socket.join(normalized);
            // Acknowledgement
            socket.emit('session:status', { isActive: true });
            // Broadcast to teacher so student appears immediately in dashboard
            io.to(normalized).emit('class:update', {
                studentId: user.id,
                studentName: user.name,
                status: 'FOCUSED'
            });
            console.log(`[AUTH SUCCESS] Student ${user.name} joined session ${session.id}`);
        }
    });
    // Late name update from extension
    socket.on('user:rename', (data) => {
        const { userId, newName, sessionId, wgtok } = data;
        if (!newName?.trim())
            return;
        const normalized = (0, shared_1.normalizeMeetingLink)(sessionId);
        let session = db.getSessionByLinkAndToken(normalized, wgtok || '');
        if (!session && validatedSession === normalized) {
            session = db.getSessionByLink(normalized);
        }
        if (!session)
            return;
        db.createUser(userId, newName.trim(), 'student');
        console.log(`[user:rename] ${userId} → "${newName}"`);
        // Broadcast on the meeting_link room (the actual joined room)
        io.to(session.meeting_link).emit('class:update', {
            event: 'STUDENT_RENAMED',
            userId,
            newName: newName.trim()
        });
    });
    socket.on('report:transcript', (data) => {
        const { sessionId, userId, speaker, text, timestamp, wgtok } = data;
        // Validate session — trust previously-validated socket as fallback
        let session = db.getSessionByLinkAndToken(sessionId, wgtok || '');
        if (!session && validatedSession === sessionId) {
            session = db.getSessionByLink(sessionId);
        }
        if (!session)
            return;
        // Resolve speaker name: reject "You" (Google Meet local label), then use provided speaker, then look up user, then fallback
        const isYou = speaker && speaker.toLowerCase() === 'you';
        const resolvedSpeaker = (!isYou && speaker) ? speaker : db.getUser(userId)?.name || speaker || 'Speaker';
        // Always key by normalized meeting_link so recovery lookups match
        const key = session.meeting_link;
        if (!transcripts[key])
            transcripts[key] = [];
        transcripts[key].push({ text, timestamp, userId, speaker: resolvedSpeaker });
        // Persist to DB (with speaker attribution)
        db.addTranscript(sessionId, userId, text, timestamp, resolvedSpeaker);
        // Keep last 1000 chunks to avoid memory leak
        if (transcripts[key].length > 1000)
            transcripts[key].shift();
    });
    socket.on('report:attention', async (event) => {
        const { sessionId, userId, type, timestamp, wgtok, startTime, endTime } = event;
        // Validate wgtok — or trust socket if it already passed join:class validation
        let session = db.getSessionByLinkAndToken(sessionId, wgtok || '');
        if (!session && validatedSession === sessionId && validatedUserId === userId) {
            // Socket was previously validated at join time — allow the event
            session = db.getSessionByLink(sessionId);
        }
        if (!session) {
            console.warn(`[SECURITY] Invalid wgtok for attention report: ${userId} in ${sessionId} (token: ${wgtok})`);
            return;
        }
        if (type === 'RECOVERY_REQUEST') {
            console.log(`[EDUGAZER AI] Recovery request for ${userId} in ${sessionId} (${startTime} to ${endTime})`);
            // Use session.meeting_link as the key (consistent with report:transcript store)
            const key = session.meeting_link;
            const sessionTranscripts = transcripts[key] || [];
            const missedChunks = sessionTranscripts.filter(t => t.timestamp >= startTime && t.timestamp <= endTime);
            const contextChunks = sessionTranscripts.filter(t => t.timestamp < startTime).slice(-20);
            const missedText = missedChunks.map(m => m.text).join(' ');
            const contextText = contextChunks.map(c => c.text).join(' ');
            if (missedText) {
                const summary = await generateRecoverySummary(missedText, contextText, session.id);
                socket.emit('recovery:summary', { summary });
            }
            return;
        }
        console.log(`[ATTENTION] Student ${userId} reported: ${type} in session ${sessionId}`);
        // Log to DB
        db.logEvent(sessionId, userId, type);
        // Look up real name so the dashboard never shows a raw user ID
        const student = db.getUser(userId);
        // Broadcast to the room (meeting link)
        io.to(sessionId).emit('class:update', {
            studentId: userId,
            studentName: student?.name || undefined,
            status: type
        });
    });
    socket.on('report:chat', (data) => {
        const { sessionId, userId, text, sender, wgtok } = data;
        const session = db.getSessionByLinkAndToken(sessionId, wgtok || '');
        if (!session)
            return;
        console.log(`[CHAT] Student ${userId} (${sender}) posted in ${sessionId}: ${text}`);
        // Log to DB as a generic event for now
        db.logEvent(sessionId, userId, `CHAT: ${text}`);
        // Broadcast to teacher/room
        io.to(sessionId).emit('student:chat', {
            studentId: userId,
            sender: sender,
            text: text,
            timestamp: Date.now()
        });
    });
    socket.on('teacher:nudge', (data, callback) => {
        // Normalize sessionId to match the room key used in join:class
        const normalized = (0, shared_1.normalizeMeetingLink)(data.sessionId);
        const nudgeMsg = data.message || db.getSetting('default_nudge_message', '👀 Teacher says: Focus!');
        console.log(`[NUDGE] Teacher nudging ${data.studentId} in ${normalized}`);
        db.logEvent(normalized, data.studentId, 'NUDGE');
        io.to(normalized).emit('student:nudge', {
            targetId: data.studentId,
            message: nudgeMsg
        });
        if (callback)
            callback({ sent: true });
    });
    socket.on('disconnect', () => {
        if (sessionInterval)
            clearInterval(sessionInterval);
        console.log('Client disconnected:', socket.id);
    });
});
httpServer.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
