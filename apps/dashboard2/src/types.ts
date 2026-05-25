import type { AttentionStatus } from '../../server/src/shared';

export type Student = {
    id: string;
    name: string;
    status: AttentionStatus;
    lastUpdate: number;
};

export type Session = {
    id: string;
    meeting_link: string;
    start_time: number;
    is_active: number;
    validation_token?: string;
    name?: string;
    notes_count?: number;
    avg_attention?: number;
    participant_count?: number;
};

export type Teacher = {
    id: string;
    username: string;
    name: string;
    role: 'teacher' | 'student';
};

export type Note = {
    id: string;
    session_id?: string;
    filename: string;
    display_name: string;
    uploader_id: string;
    timestamp: number;
    category?: string;
    description?: string;
};

export type ViewState =
    | { type: 'HISTORY' }
    | { type: 'SESSION_DETAIL', sessionId: string }
    | { type: 'STUDENT_DETAIL', sessionId: string, studentId: string, wgtok?: string }
    | { type: 'STUDENT_SEARCH' }
    | { type: 'LIVE_PROMPT' }
    | { type: 'LIVE_DASHBOARD', meetingLink: string, rawLink?: string, wgtok?: string, sessionName?: string }
    | { type: 'SETTINGS' }
    | { type: 'NOTES' }
    | { type: 'SHARED_VIEW', sessionId: string };

export interface ActiveLiveSession {
    meetingLink: string;
    sessionName?: string;
    wgtok?: string;
}

// Server response types
export type SessionStudent = {
    id: string;
    name: string;
    status: string;
    focusScore: number;
};

export type SessionMetrics = {
    averageAttention: number;
    peakDistraction: { time: string; percentage: number };
    totalStudents: number;
    sessionDuration: number;
    statusBreakdown: {
        focused: number;
        distracted: number;
        noFace: number;
        offline: number;
        tabSwitched?: number;
        paused?: number;
    };
};

export type TimelineEntry = {
    timestamp: number;
    category: 'system' | 'student' | 'material' | 'chat' | 'nudge' | 'focus';
    actor: string;
    description: string;
    meta?: Record<string, unknown>;
};

export type StudentProfile = {
    id: string;
    name: string;
    email: string | null;
    totalSessions: number;
    totalNudges: number;
    lifetimeEngagement: number;
};

export type StudentEvent = {
    type: string;
    timestamp: number;
};

export type StudentTimelineData = {
    timeline: StudentEvent[];
    aggregated: { time: string; focusScore: number }[];
};

export type SessionHistoryEntry = {
    id: string;
    meeting_link: string;
    start_time: number;
    is_active: number;
    name?: string;
    engagementScore: number;
    date: string;
};
