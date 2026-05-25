"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getSessionTimeline = exports.deleteTranscriptsBySession = exports.getTranscriptsBySession = exports.addTranscript = exports.getReport = exports.saveReport = exports.deleteNote = exports.getNote = exports.getNotesBySession = exports.getAllNotes = exports.addNote = exports.getStudentHistory = exports.searchStudents = exports.getStudentProfile = exports.getStudentEvents = exports.getStudentTimeline = exports.getSessionMetrics = exports.getLastEventTimestamp = exports.getLastFocusedTimestamp = exports.getSessionHistory = exports.getSessionStudents = exports.getSessionAverageScore = exports.getStudentScore = exports.getEvents = exports.logEvent = exports.getActiveSession = exports.endSession = exports.getAllSessions = exports.getSessionByLinkAndToken = exports.getSessionByLink = exports.resolveSessionUUID = exports.getSessionTeachers = exports.addTeacherToSession = exports.createSession = exports.getUserByName = exports.getUser = exports.verifyTeacherPassword = exports.getTeacher = exports.updateTeacher = exports.createTeacher = exports.createUser = exports.setSetting = exports.getSetting = void 0;
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const DB_FILE = path_1.default.resolve(__dirname, '../../database.sqlite');
const db = new better_sqlite3_1.default(DB_FILE);
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
// Initialize Schema
db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT,
        role TEXT,
        email TEXT
    );

    CREATE TABLE IF NOT EXISTS teachers (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE,
        password TEXT,
        name TEXT
    );

    CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        meeting_link TEXT,
        teacher_id TEXT,
        validation_token TEXT,
        start_time INTEGER,
        is_active INTEGER DEFAULT 1,
        name TEXT
    );

    CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT,
        user_id TEXT,
        type TEXT,
        timestamp INTEGER
    );

    CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
    );

    CREATE TABLE IF NOT EXISTS session_teachers (
        session_id TEXT,
        teacher_id TEXT,
        PRIMARY KEY (session_id, teacher_id)
    );

    CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        filename TEXT,
        display_name TEXT,
        uploader_id TEXT,
        timestamp INTEGER,
        category TEXT,
        description TEXT
    );

    CREATE TABLE IF NOT EXISTS reports (
        session_id TEXT PRIMARY KEY,
        content TEXT,
        created_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS transcripts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT,
        user_id TEXT,
        speaker TEXT,
        text TEXT,
        timestamp INTEGER
    );

    -- Seed defaults
    INSERT OR IGNORE INTO settings (key, value) VALUES ('distraction_threshold_ms', '10000');
    INSERT OR IGNORE INTO settings (key, value) VALUES ('auto_nudge_enabled', '0');
    INSERT OR IGNORE INTO settings (key, value) VALUES ('default_nudge_message', '👀 Teacher says: Focus!');
    INSERT OR IGNORE INTO settings (key, value) VALUES ('server_url', 'http://localhost:3000');

    -- Performance Indexes
    CREATE INDEX IF NOT EXISTS idx_events_session ON events (session_id);
    CREATE INDEX IF NOT EXISTS idx_events_user_session ON events (user_id, session_id);
    CREATE INDEX IF NOT EXISTS idx_events_timestamp ON events (timestamp);
    CREATE INDEX IF NOT EXISTS idx_transcripts_session ON transcripts (session_id);
`);
// ── Migrations ──────────────────────────────────────────────────────────────
// Add speaker column to transcripts if it doesn't exist (safe for existing DBs)
try {
    db.prepare('SELECT speaker FROM transcripts LIMIT 0').run();
}
catch {
    db.prepare('ALTER TABLE transcripts ADD COLUMN speaker TEXT').run();
}
const getSetting = (key, defaultValue) => {
    const stmt = db.prepare('SELECT value FROM settings WHERE key = ?');
    const row = stmt.get(key);
    return row ? row.value : defaultValue;
};
exports.getSetting = getSetting;
const setSetting = (key, value) => {
    const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
    stmt.run(key, value);
};
exports.setSetting = setSetting;
const createUser = (id, name, role, email) => {
    // If user exists, we only update name/email to allow identity persistence with name changes
    const stmt = db.prepare(`
        INSERT INTO users (id, name, role, email) 
        VALUES (?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET 
            name = excluded.name,
            email = COALESCE(excluded.email, users.email)
    `);
    stmt.run(id, name, role, email || null);
};
exports.createUser = createUser;
const createTeacher = (id, username, name, passwordPlain) => {
    const hash = bcryptjs_1.default.hashSync(passwordPlain, 10);
    const stmt = db.prepare('INSERT INTO teachers (id, username, name, password) VALUES (?, ?, ?, ?)');
    stmt.run(id, username, name, hash);
};
exports.createTeacher = createTeacher;
const updateTeacher = (id, name, username) => {
    const stmt = db.prepare('UPDATE teachers SET name = ?, username = ? WHERE id = ?');
    stmt.run(name, username, id);
};
exports.updateTeacher = updateTeacher;
const getTeacher = (username) => {
    const stmt = db.prepare('SELECT * FROM teachers WHERE username = ?');
    return stmt.get(username);
};
exports.getTeacher = getTeacher;
const verifyTeacherPassword = (storedHash, passwordPlain) => {
    return bcryptjs_1.default.compareSync(passwordPlain, storedHash);
};
exports.verifyTeacherPassword = verifyTeacherPassword;
const getUser = (id) => {
    const stmt = db.prepare('SELECT * FROM users WHERE id = ?');
    return stmt.get(id);
};
exports.getUser = getUser;
const getUserByName = (name) => {
    const stmt = db.prepare('SELECT * FROM users WHERE name = ?');
    return stmt.get(name);
};
exports.getUserByName = getUserByName;
const createSession = (id, meetingLink, teacherId, name) => {
    // End any existing active sessions for this meeting link or teacher to prevent conflicts
    db.prepare('UPDATE sessions SET is_active = 0 WHERE (meeting_link = ? OR teacher_id = ?) AND is_active = 1').run(meetingLink, teacherId);
    // Generate an 8-character token
    const wgtok = crypto_1.default.randomBytes(4).toString('hex');
    // 1. Create session
    const stmt = db.prepare('INSERT INTO sessions (id, meeting_link, teacher_id, validation_token, start_time, is_active, name) VALUES (?, ?, ?, ?, ?, 1, ?)');
    stmt.run(id, meetingLink, teacherId, wgtok, Date.now(), name || null);
    // 2. Add first teacher
    (0, exports.addTeacherToSession)(teacherId, id);
};
exports.createSession = createSession;
const addTeacherToSession = (teacherId, sessionId) => {
    const stmt = db.prepare('INSERT OR IGNORE INTO session_teachers (teacher_id, session_id) VALUES (?, ?)');
    stmt.run(teacherId, sessionId);
};
exports.addTeacherToSession = addTeacherToSession;
const getSessionTeachers = (sessionId) => {
    const stmt = db.prepare('SELECT teacher_id FROM session_teachers WHERE session_id = ?');
    return stmt.all(sessionId);
};
exports.getSessionTeachers = getSessionTeachers;
/** Resolve any session identifier (UUID or meeting_link) to the session's UUID.
 *  Returns the UUID string, or the original value as fallback if no session found. */
const resolveSessionUUID = (sessionId) => {
    const byId = db.prepare('SELECT id FROM sessions WHERE id = ?').get(sessionId);
    if (byId)
        return byId.id;
    const byLink = db.prepare('SELECT id FROM sessions WHERE meeting_link = ? ORDER BY start_time DESC LIMIT 1').get(sessionId);
    if (byLink)
        return byLink.id;
    return sessionId;
};
exports.resolveSessionUUID = resolveSessionUUID;
const getSessionByLink = (meetingLink, activeOnly = true) => {
    const query = activeOnly
        ? 'SELECT * FROM sessions WHERE meeting_link = ? AND is_active = 1 LIMIT 1'
        : 'SELECT * FROM sessions WHERE meeting_link = ? ORDER BY start_time DESC LIMIT 1';
    const stmt = db.prepare(query);
    return stmt.get(meetingLink);
};
exports.getSessionByLink = getSessionByLink;
const getSessionByLinkAndToken = (meetingLink, token) => {
    const stmt = db.prepare('SELECT * FROM sessions WHERE meeting_link = ? AND validation_token = ? AND is_active = 1 LIMIT 1');
    return stmt.get(meetingLink, token);
};
exports.getSessionByLinkAndToken = getSessionByLinkAndToken;
const getAllSessions = (teacherId, page, limit) => {
    const pageNum = page || 1;
    const pageLimit = limit || 50;
    const offset = (pageNum - 1) * pageLimit;
    const baseSelect = `
        SELECT s.*, 
               (SELECT COUNT(*) FROM notes n WHERE n.session_id = s.id OR n.session_id = s.meeting_link) as notes_count,
               (SELECT COUNT(DISTINCT user_id) FROM events e WHERE e.session_id = s.meeting_link) as participant_count,
               (SELECT AVG(CASE 
                    WHEN type = 'FOCUSED' THEN 100 
                    WHEN type = 'DISTRACTED' THEN 0 
                    WHEN type = 'OFFLINE' THEN 0 
                    ELSE 100 
                End) FROM events e WHERE e.session_id = s.meeting_link AND (type = 'FOCUSED' OR type = 'DISTRACTED' OR type = 'OFFLINE')) as avg_attention
    `;
    let query;
    let countQuery;
    let params;
    if (teacherId) {
        query = `${baseSelect}
            FROM sessions s
            JOIN session_teachers st ON s.id = st.session_id
            WHERE st.teacher_id = ?
            ORDER BY s.start_time DESC
            LIMIT ? OFFSET ?`;
        countQuery = `SELECT COUNT(*) as total FROM sessions s JOIN session_teachers st ON s.id = st.session_id WHERE st.teacher_id = ?`;
        params = [teacherId];
    }
    else {
        query = `${baseSelect}
            FROM sessions s
            ORDER BY s.start_time DESC
            LIMIT ? OFFSET ?`;
        countQuery = `SELECT COUNT(*) as total FROM sessions s`;
        params = [];
    }
    const sessions = db.prepare(query).all(...params, pageLimit, offset);
    const { total } = db.prepare(countQuery).get(...params);
    return { sessions, total, page: pageNum, limit: pageLimit, hasMore: offset + sessions.length < total };
};
exports.getAllSessions = getAllSessions;
const endSession = (sessionId) => {
    // Mark inactive and clear validation token so it can't be reused
    const stmt = db.prepare('UPDATE sessions SET is_active = 0, validation_token = NULL WHERE id = ? OR meeting_link = ?');
    stmt.run(sessionId, sessionId);
};
exports.endSession = endSession;
const getActiveSession = (teacherId) => {
    const stmt = db.prepare(`
        SELECT s.* FROM sessions s
        JOIN session_teachers st ON s.id = st.session_id
        WHERE st.teacher_id = ? AND s.is_active = 1
        ORDER BY s.start_time DESC
        LIMIT 1
    `);
    return stmt.get(teacherId);
};
exports.getActiveSession = getActiveSession;
const logEvent = (sessionId, userId, type) => {
    const stmt = db.prepare('INSERT INTO events (session_id, user_id, type, timestamp) VALUES (?, ?, ?, ?)');
    stmt.run(sessionId, userId, type, Date.now());
};
exports.logEvent = logEvent;
const getEvents = (sessionId) => {
    const stmt = db.prepare('SELECT * FROM events WHERE session_id = ?');
    return stmt.all(sessionId);
};
exports.getEvents = getEvents;
const getStudentScore = (userId, sessionId, windowMs = 300000) => {
    // sessionId could be UUID or meeting_link - get the meeting_link for event queries
    let session = db.prepare('SELECT id, meeting_link FROM sessions WHERE id = ?').get(sessionId);
    if (!session) {
        session = db.prepare('SELECT id, meeting_link FROM sessions WHERE meeting_link = ?').get(sessionId);
    }
    // If session not found, assume sessionId might be the meeting_link (e.g. from historical event) or return 0
    const eventSessionId = session ? session.meeting_link : sessionId;
    const now = Date.now();
    const cutoff = now - windowMs;
    const stmt = db.prepare(`
        SELECT type FROM events 
        WHERE user_id = ? AND session_id = ? AND timestamp > ? 
        ORDER BY timestamp ASC
    `);
    const events = stmt.all(userId, eventSessionId, cutoff);
    if (events.length === 0)
        return 100;
    const focusedCount = events.filter(e => e.type === 'FOCUSED').length;
    return Math.round((focusedCount / events.length) * 100);
};
exports.getStudentScore = getStudentScore;
const getSessionAverageScore = (sessionId) => {
    // sessionId could be UUID or meeting_link - get the meeting_link for event queries
    let session = db.prepare('SELECT id, meeting_link FROM sessions WHERE id = ?').get(sessionId);
    if (!session) {
        session = db.prepare('SELECT id, meeting_link FROM sessions WHERE meeting_link = ?').get(sessionId);
    }
    if (!session)
        return 0;
    const eventSessionId = session.meeting_link;
    const stmt = db.prepare('SELECT DISTINCT user_id FROM events WHERE session_id = ?');
    const usersInSession = stmt.all(eventSessionId);
    if (usersInSession.length === 0)
        return 0;
    let totalScore = 0;
    usersInSession.forEach(user => {
        totalScore += (0, exports.getStudentScore)(user.user_id, sessionId);
    });
    return Math.round(totalScore / usersInSession.length);
};
exports.getSessionAverageScore = getSessionAverageScore;
const getSessionStudents = (sessionId) => {
    let session = db.prepare('SELECT id, meeting_link FROM sessions WHERE id = ?').get(sessionId);
    if (!session) {
        session = db.prepare('SELECT id, meeting_link FROM sessions WHERE meeting_link = ?').get(sessionId);
    }
    if (!session)
        return {};
    const eventSessionId = session.meeting_link;
    const students = db.prepare(`
        SELECT DISTINCT u.id, u.name 
        FROM users u
        JOIN events e ON u.id = e.user_id
        WHERE e.session_id = ? AND u.role = 'student'
    `).all(eventSessionId);
    // Load all events for this session once — avoids N+1 queries
    const allEvents = db.prepare('SELECT user_id, type FROM events WHERE session_id = ? ORDER BY timestamp DESC').all(eventSessionId);
    const result = {};
    students.forEach(s => {
        const studentEvents = allEvents.filter(e => e.user_id === s.id);
        const lastEvent = studentEvents[0]; // already sorted DESC
        const attentionEvents = studentEvents.filter(e => e.type === 'FOCUSED' || e.type === 'DISTRACTED' || e.type === 'OFFLINE' || e.type === 'NO_FACE');
        const focusScore = attentionEvents.length > 0
            ? Math.round(attentionEvents.filter(e => e.type === 'FOCUSED').length / attentionEvents.length * 100)
            : 100;
        result[s.id] = {
            id: s.id,
            name: s.name,
            status: lastEvent ? lastEvent.type : 'FOCUSED',
            focusScore
        };
    });
    return result;
};
exports.getSessionStudents = getSessionStudents;
const getSessionHistory = (sessionId) => {
    let session = db.prepare('SELECT id, meeting_link, start_time FROM sessions WHERE id = ?').get(sessionId);
    if (!session) {
        session = db.prepare('SELECT id, meeting_link, start_time FROM sessions WHERE meeting_link = ?').get(sessionId);
    }
    if (!session)
        return [];
    const eventSessionId = session.meeting_link;
    const startTime = session.start_time;
    const now = Date.now();
    const binSizeMs = 10000; // 10 seconds
    const windowMs = 60000; // 60-second scoring window
    // Load all session events once — avoids N-queries-per-bin
    const allEvents = db.prepare('SELECT user_id, type, timestamp FROM events WHERE session_id = ? ORDER BY timestamp ASC').all(eventSessionId);
    const distinctUsers = [...new Set(allEvents.map(e => e.user_id))];
    if (distinctUsers.length === 0)
        return [];
    const history = [];
    for (let time = startTime; time <= now; time += binSizeMs) {
        const binEnd = time + binSizeMs;
        const windowStart = binEnd - windowMs;
        // Only users who have at least one event up to this point
        const activeUsers = distinctUsers.filter(uid => allEvents.some(e => e.user_id === uid && e.timestamp <= binEnd));
        if (activeUsers.length === 0)
            continue;
        let totalScore = 0;
        activeUsers.forEach(uid => {
            const windowEvents = allEvents.filter(e => e.user_id === uid && e.timestamp >= windowStart && e.timestamp <= binEnd &&
                (e.type === 'FOCUSED' || e.type === 'DISTRACTED' || e.type === 'OFFLINE' || e.type === 'NO_FACE'));
            if (windowEvents.length === 0) {
                totalScore += 100; // no data → assume focused
            }
            else {
                totalScore += Math.round(windowEvents.filter(e => e.type === 'FOCUSED').length / windowEvents.length * 100);
            }
        });
        history.push({
            time: new Date(time).toLocaleTimeString(),
            score: Math.round(totalScore / activeUsers.length)
        });
    }
    return history;
};
exports.getSessionHistory = getSessionHistory;
const getLastFocusedTimestamp = (userId, sessionId) => {
    // sessionId could be UUID or meeting_link - get the meeting_link for event queries
    let session = db.prepare('SELECT id, meeting_link FROM sessions WHERE id = ?').get(sessionId);
    if (!session) {
        session = db.prepare('SELECT id, meeting_link FROM sessions WHERE meeting_link = ?').get(sessionId);
    }
    if (!session)
        return null;
    const eventSessionId = session.meeting_link;
    const stmt = db.prepare('SELECT timestamp FROM events WHERE user_id = ? AND session_id = ? AND type = \'FOCUSED\' ORDER BY timestamp DESC LIMIT 1');
    const result = stmt.get(userId, eventSessionId);
    return result ? result.timestamp : null;
};
exports.getLastFocusedTimestamp = getLastFocusedTimestamp;
const getLastEventTimestamp = (userId, sessionId) => {
    // sessionId could be UUID or meeting_link - get the meeting_link for event queries
    let session = db.prepare('SELECT id, meeting_link FROM sessions WHERE id = ?').get(sessionId);
    if (!session) {
        session = db.prepare('SELECT id, meeting_link FROM sessions WHERE meeting_link = ?').get(sessionId);
    }
    if (!session)
        return null;
    const eventSessionId = session.meeting_link;
    const stmt = db.prepare('SELECT timestamp FROM events WHERE user_id = ? AND session_id = ? ORDER BY timestamp DESC LIMIT 1');
    const result = stmt.get(userId, eventSessionId);
    return result ? result.timestamp : null;
};
exports.getLastEventTimestamp = getLastEventTimestamp;
const getSessionMetrics = (sessionId) => {
    // Get session info - sessionId could be either UUID or meeting_link
    let session = db.prepare('SELECT id, meeting_link, start_time FROM sessions WHERE id = ?').get(sessionId);
    // If not found by ID, try by meeting_link
    if (!session) {
        session = db.prepare('SELECT id, meeting_link, start_time FROM sessions WHERE meeting_link = ?').get(sessionId);
    }
    if (!session)
        return null;
    const now = Date.now();
    const sessionDuration = now - session.start_time;
    // IMPORTANT: Events are stored with meeting_link as session_id, not the UUID
    const eventSessionId = session.meeting_link;
    // Get all students in session
    const studentsStmt = db.prepare('SELECT DISTINCT user_id FROM events WHERE session_id = ?');
    const students = studentsStmt.all(eventSessionId);
    const totalStudents = students.length;
    if (totalStudents === 0) {
        return {
            averageAttention: 0,
            peakDistraction: { time: 'N/A', percentage: 0 },
            totalStudents: 0,
            sessionDuration,
            statusBreakdown: { focused: 0, distracted: 0, noFace: 0, offline: 0 }
        };
    }
    // Calculate average attention
    let totalScore = 0;
    students.forEach(s => {
        totalScore += (0, exports.getStudentScore)(s.user_id, eventSessionId, sessionDuration);
    });
    const averageAttention = Math.round(totalScore / totalStudents);
    // Find peak distraction time — load all events once, scan in-memory
    // Avoids O(N×M) queries (N students × M 1-min intervals)
    const allEventsForPeak = db.prepare('SELECT user_id, type, timestamp FROM events WHERE session_id = ? ORDER BY timestamp ASC').all(eventSessionId);
    // Build per-student event lists in a Map for O(1) lookup per student
    const eventsByStudent = new Map();
    allEventsForPeak.forEach(e => {
        if (!eventsByStudent.has(e.user_id))
            eventsByStudent.set(e.user_id, []);
        eventsByStudent.get(e.user_id).push(e);
    });
    let peakDistraction = { time: 'N/A', percentage: 0 };
    const intervalMs = 60000;
    for (let time = session.start_time; time <= now; time += intervalMs) {
        let distractedCount = 0;
        students.forEach(s => {
            const sEvents = eventsByStudent.get(s.user_id) || [];
            // Last event at or before this time bucket
            const last = [...sEvents].reverse().find(e => e.timestamp <= time);
            if (last && last.type === 'DISTRACTED')
                distractedCount++;
        });
        const percentage = Math.round((distractedCount / totalStudents) * 100);
        if (percentage > peakDistraction.percentage) {
            peakDistraction = { time: new Date(time).toLocaleTimeString(), percentage };
        }
    }
    // Calculate status breakdown
    const statusCounts = { FOCUSED: 0, DISTRACTED: 0, NO_FACE: 0, OFFLINE: 0, TAB_SWITCHED: 0, PAUSED: 0 };
    const allEvents = db.prepare('SELECT type FROM events WHERE session_id = ?').all(eventSessionId);
    allEvents.forEach(e => {
        if (e.type in statusCounts) {
            statusCounts[e.type]++;
        }
    });
    const totalEvents = allEvents.length;
    const statusBreakdown = {
        focused: totalEvents > 0 ? Math.round((statusCounts.FOCUSED / totalEvents) * 100) : 0,
        distracted: totalEvents > 0 ? Math.round((statusCounts.DISTRACTED / totalEvents) * 100) : 0,
        noFace: totalEvents > 0 ? Math.round((statusCounts.NO_FACE / totalEvents) * 100) : 0,
        offline: totalEvents > 0 ? Math.round((statusCounts.OFFLINE / totalEvents) * 100) : 0,
        tabSwitched: totalEvents > 0 ? Math.round((statusCounts.TAB_SWITCHED / totalEvents) * 100) : 0,
        paused: totalEvents > 0 ? Math.round((statusCounts.PAUSED / totalEvents) * 100) : 0
    };
    return {
        averageAttention,
        peakDistraction,
        totalStudents,
        sessionDuration,
        statusBreakdown
    };
};
exports.getSessionMetrics = getSessionMetrics;
const getStudentTimeline = (userId, sessionId) => {
    // sessionId could be UUID or meeting_link - get the meeting_link for event queries
    let session = db.prepare('SELECT id, meeting_link, start_time FROM sessions WHERE id = ?').get(sessionId);
    if (!session) {
        session = db.prepare('SELECT id, meeting_link, start_time FROM sessions WHERE meeting_link = ?').get(sessionId);
    }
    if (!session)
        return { timeline: [], aggregated: [] };
    const eventSessionId = session.meeting_link;
    // Get raw events
    const eventsStmt = db.prepare('SELECT type, timestamp FROM events WHERE user_id = ? AND session_id = ? ORDER BY timestamp ASC');
    const events = eventsStmt.all(userId, eventSessionId);
    // Aggregate into 30-second bins for charting
    const binSizeMs = 30000;
    const aggregated = [];
    const now = Date.now();
    for (let time = session.start_time; time <= now; time += binSizeMs) {
        const binEvents = events.filter(e => e.timestamp >= time && e.timestamp < time + binSizeMs);
        if (binEvents.length > 0) {
            const focusedCount = binEvents.filter(e => e.type === 'FOCUSED').length;
            const focusScore = Math.round((focusedCount / binEvents.length) * 100);
            aggregated.push({
                time: new Date(time).toLocaleTimeString(),
                focusScore
            });
        }
    }
    return {
        timeline: events,
        aggregated
    };
};
exports.getStudentTimeline = getStudentTimeline;
const getStudentEvents = (userId, sessionId) => {
    // sessionId could be UUID or meeting_link - get the meeting_link for event queries
    let session = db.prepare('SELECT id, meeting_link FROM sessions WHERE id = ?').get(sessionId);
    if (!session) {
        session = db.prepare('SELECT id, meeting_link FROM sessions WHERE meeting_link = ?').get(sessionId);
    }
    if (!session)
        return [];
    const eventSessionId = session.meeting_link;
    const stmt = db.prepare('SELECT type, timestamp FROM events WHERE user_id = ? AND session_id = ? ORDER BY timestamp DESC');
    return stmt.all(userId, eventSessionId);
};
exports.getStudentEvents = getStudentEvents;
const getStudentProfile = (userId) => {
    // Get user info
    const userStmt = db.prepare('SELECT * FROM users WHERE id = ?');
    const user = userStmt.get(userId);
    if (!user)
        return null;
    // Get total sessions attended
    const sessionsStmt = db.prepare('SELECT COUNT(DISTINCT session_id) as count FROM events WHERE user_id = ?');
    const totalSessions = sessionsStmt.get(userId).count;
    // Get total nudges sent
    const nudgesStmt = db.prepare('SELECT COUNT(*) as count FROM events WHERE user_id = ? AND type = \'NUDGE\'');
    const totalNudges = nudgesStmt.get(userId).count;
    // Calculate lifetime engagement score
    const allSessionsStmt = db.prepare('SELECT DISTINCT session_id FROM events WHERE user_id = ?');
    const userSessions = allSessionsStmt.all(userId);
    let totalScore = 0;
    userSessions.forEach(s => {
        totalScore += (0, exports.getStudentScore)(userId, s.session_id);
    });
    const avgScore = userSessions.length > 0 ? Math.round(totalScore / userSessions.length) : 100;
    return {
        ...user,
        totalSessions,
        totalNudges,
        lifetimeEngagement: avgScore
    };
};
exports.getStudentProfile = getStudentProfile;
const searchStudents = (query, teacherId) => {
    const likeTerm = `%${query}%`;
    let students;
    if (teacherId) {
        // Only return students who appeared in this teacher's sessions
        students = db.prepare(`
            SELECT DISTINCT u.id, u.name
            FROM users u
            JOIN events e ON u.id = e.user_id
            JOIN sessions s ON s.meeting_link = e.session_id
            WHERE u.role = 'student' AND u.name LIKE ? AND s.teacher_id = ?
            ORDER BY u.name ASC
            LIMIT 20
        `).all(likeTerm, teacherId);
    }
    else {
        students = db.prepare(`
            SELECT DISTINCT u.id, u.name
            FROM users u
            WHERE u.role = 'student' AND u.name LIKE ?
            ORDER BY u.name ASC
            LIMIT 20
        `).all(likeTerm);
    }
    return students.map(s => {
        const sessionCount = db.prepare(`
            SELECT COUNT(DISTINCT s.id) as count
            FROM sessions s
            JOIN events e ON s.meeting_link = e.session_id
            WHERE e.user_id = ?
        `).get(s.id).count;
        return { ...s, sessionCount };
    });
};
exports.searchStudents = searchStudents;
const getStudentHistory = (userId, teacherId) => {
    // Get all sessions this student has participated in
    // Note: events table links to sessions via meeting_link, not UUID
    let query = `
        SELECT DISTINCT s.* 
        FROM sessions s
        JOIN events e ON s.meeting_link = e.session_id
        WHERE e.user_id = ?
    `;
    const params = [userId];
    if (teacherId) {
        query += ` AND s.teacher_id = ?`;
        params.push(teacherId);
    }
    query += ` ORDER BY s.start_time DESC`;
    const sessions = db.prepare(query).all(...params);
    return sessions.map(s => ({
        ...s,
        engagementScore: (0, exports.getStudentScore)(userId, s.id),
        date: new Date(s.start_time).toLocaleDateString()
    }));
};
exports.getStudentHistory = getStudentHistory;
const addNote = (id, filename, displayName, uploaderId, sessionId, category, description) => {
    const stmt = db.prepare('INSERT INTO notes (id, filename, display_name, uploader_id, timestamp, session_id, category, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    stmt.run(id, filename, displayName, uploaderId, Date.now(), sessionId || null, category || null, description || null);
};
exports.addNote = addNote;
const getAllNotes = () => {
    const stmt = db.prepare('SELECT * FROM notes ORDER BY timestamp DESC');
    return stmt.all();
};
exports.getAllNotes = getAllNotes;
const getNotesBySession = (sessionId) => {
    // Try direct match first (covers both UUID and meeting_link stored values)
    const stmt = db.prepare('SELECT * FROM notes WHERE session_id = ? ORDER BY timestamp DESC');
    let notes = stmt.all(sessionId);
    if (notes.length > 0)
        return notes;
    // Resolve: if sessionId is a UUID, also try the session's meeting_link (and vice versa)
    let session = db.prepare('SELECT id, meeting_link FROM sessions WHERE id = ?').get(sessionId);
    if (!session) {
        session = db.prepare('SELECT id, meeting_link FROM sessions WHERE meeting_link = ?').get(sessionId);
    }
    if (!session)
        return [];
    // Try both the UUID and meeting_link
    const altId = sessionId === session.id ? session.meeting_link : session.id;
    return stmt.all(altId);
};
exports.getNotesBySession = getNotesBySession;
const getNote = (id) => {
    const stmt = db.prepare('SELECT * FROM notes WHERE id = ?');
    return stmt.get(id);
};
exports.getNote = getNote;
const deleteNote = (id) => {
    const stmt = db.prepare('DELETE FROM notes WHERE id = ?');
    stmt.run(id);
};
exports.deleteNote = deleteNote;
const saveReport = (sessionId, content) => {
    const resolvedId = (0, exports.resolveSessionUUID)(sessionId);
    const stmt = db.prepare('INSERT OR REPLACE INTO reports (session_id, content, created_at) VALUES (?, ?, ?)');
    stmt.run(resolvedId, content, Date.now());
};
exports.saveReport = saveReport;
const getReport = (sessionId) => {
    const resolvedId = (0, exports.resolveSessionUUID)(sessionId);
    const stmt = db.prepare('SELECT * FROM reports WHERE session_id = ?');
    return stmt.get(resolvedId);
};
exports.getReport = getReport;
const addTranscript = (sessionId, userId, text, timestamp, speaker) => {
    const stmt = db.prepare('INSERT INTO transcripts (session_id, user_id, speaker, text, timestamp) VALUES (?, ?, ?, ?, ?)');
    stmt.run(sessionId, userId, speaker || null, text, timestamp);
};
exports.addTranscript = addTranscript;
const getTranscriptsBySession = (sessionId) => {
    // Resolve session to get meeting_link (transcripts are stored with meeting_link)
    let session = db.prepare('SELECT id, meeting_link FROM sessions WHERE id = ?').get(sessionId);
    if (!session) {
        session = db.prepare('SELECT id, meeting_link FROM sessions WHERE meeting_link = ?').get(sessionId);
    }
    const eventSessionId = session ? session.meeting_link : sessionId;
    const stmt = db.prepare('SELECT * FROM transcripts WHERE session_id = ? ORDER BY timestamp ASC');
    return stmt.all(eventSessionId);
};
exports.getTranscriptsBySession = getTranscriptsBySession;
const deleteTranscriptsBySession = (sessionId) => {
    const stmt = db.prepare('DELETE FROM transcripts WHERE session_id = ?');
    stmt.run(sessionId);
};
exports.deleteTranscriptsBySession = deleteTranscriptsBySession;
const getSessionTimeline = (sessionId) => {
    // Resolve session to get both UUID and meeting_link
    let session = db.prepare('SELECT id, meeting_link, start_time, is_active, teacher_id FROM sessions WHERE id = ?').get(sessionId);
    if (!session) {
        session = db.prepare('SELECT id, meeting_link, start_time, is_active, teacher_id FROM sessions WHERE meeting_link = ?').get(sessionId);
    }
    if (!session)
        return [];
    const eventSessionId = session.meeting_link;
    const entries = [];
    // 1. Session Created
    entries.push({
        timestamp: session.start_time,
        category: 'system',
        actor: 'System',
        description: 'Session was created and opened for students to join.',
    });
    // 2. Session end (if inactive)
    if (!session.is_active) {
        const endEvent = db.prepare(`SELECT MAX(timestamp) as ts FROM events WHERE session_id = ?`).get(eventSessionId);
        const endTs = endEvent?.ts || session.start_time;
        entries.push({
            timestamp: endTs,
            category: 'system',
            actor: 'System',
            description: 'Session was ended by the teacher.',
        });
    }
    // 3. First student join (first event per student, role = student)
    const firstJoins = db.prepare(`
        SELECT e.user_id, MIN(e.timestamp) as joined_at, u.name
        FROM events e
        LEFT JOIN users u ON u.id = e.user_id
        WHERE e.session_id = ? AND u.role = 'student'
        GROUP BY e.user_id
    `).all(eventSessionId);
    firstJoins.forEach(j => {
        entries.push({
            timestamp: j.joined_at,
            category: 'student',
            actor: j.name || j.user_id,
            description: `${j.name || 'A student'} joined the session.`,
            meta: { studentId: j.user_id }
        });
    });
    // 4. File uploads (notes)
    const notes = db.prepare(`
        SELECT n.*, u.name as uploader_name
        FROM notes n
        LEFT JOIN users u ON u.id = n.uploader_id
        WHERE n.session_id = ? OR n.session_id = ?
        ORDER BY n.timestamp ASC
    `).all(session.id, eventSessionId);
    notes.forEach(n => {
        entries.push({
            timestamp: n.timestamp,
            category: 'material',
            actor: n.uploader_name || 'Teacher',
            description: `Uploaded material: "${n.display_name}"`,
            meta: { noteId: n.id, size: n.size }
        });
    });
    // 5. Chat messages from events (CHAT: prefix)
    const chatEvents = db.prepare(`
        SELECT e.*, u.name
        FROM events e
        LEFT JOIN users u ON u.id = e.user_id
        WHERE e.session_id = ? AND e.type LIKE 'CHAT:%'
        ORDER BY e.timestamp ASC
    `).all(eventSessionId);
    chatEvents.forEach(e => {
        const text = e.type.replace(/^CHAT:\s*/, '');
        entries.push({
            timestamp: e.timestamp,
            category: 'chat',
            actor: e.name || e.user_id,
            description: text,
            meta: { studentId: e.user_id }
        });
    });
    // 6. Nudge events
    const nudgeEvents = db.prepare(`
        SELECT e.*, u.name
        FROM events e
        LEFT JOIN users u ON u.id = e.user_id
        WHERE e.session_id = ? AND e.type = 'NUDGE'
        ORDER BY e.timestamp ASC
    `).all(eventSessionId);
    nudgeEvents.forEach(e => {
        entries.push({
            timestamp: e.timestamp,
            category: 'nudge',
            actor: 'Teacher',
            description: `Focus nudge sent to ${e.name || e.user_id}.`,
            meta: { studentId: e.user_id }
        });
    });
    // 7. Notable focus change events (first DISTRACTED per student per 5-minute window to avoid noise)
    const distractionEvents = db.prepare(`
        SELECT e.*, u.name,
            (e.timestamp / 300000) as window5
        FROM events e
        LEFT JOIN users u ON u.id = e.user_id
        WHERE e.session_id = ? AND e.type = 'DISTRACTED'
        GROUP BY e.user_id, window5
        ORDER BY e.timestamp ASC
    `).all(eventSessionId);
    distractionEvents.forEach(e => {
        entries.push({
            timestamp: e.timestamp,
            category: 'focus',
            actor: e.name || e.user_id,
            description: `${e.name || 'A student'} became distracted.`,
            meta: { studentId: e.user_id, type: 'DISTRACTED' }
        });
    });
    // Sort everything chronologically
    return entries.sort((a, b) => a.timestamp - b.timestamp);
};
exports.getSessionTimeline = getSessionTimeline;
