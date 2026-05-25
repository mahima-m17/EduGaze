export type UserRole = 'student' | 'teacher';

export interface User {
    id: string;
    name: string;
    role: UserRole;
    email?: string;
}

export interface Session {
    id: string;
    meetingLink: string;
    teacherId: string;
    startTime: number;
    isActive: boolean;
}

export type AttentionStatus = 'FOCUSED' | 'DISTRACTED' | 'NO_FACE' | 'OFFLINE' | 'TAB_SWITCHED' | 'PAUSED';

export interface AttentionEvent {
    type: AttentionStatus;
    timestamp: number;
    durationMs?: number;
    sessionId: string;
    userId: string;
    wgtok: string;
}

// Socket.io events
export interface ServerToClientEvents {
    'session:status': (status: { isActive: boolean }) => void;
    'class:update': (data: { studentId?: string; status?: AttentionStatus; event?: string; userId?: string; newName?: string; [key: string]: any }) => void;
    'student:nudge': (data: { targetId: string; message: string }) => void;
    'session:analytics': (data: { time: string; score: number }) => void;
    'recovery:summary': (data: { summary: string }) => void;
    'student:chat': (data: { studentId: string; sender: string; text: string; timestamp: number }) => void;
    'resource:added': (data: { id: string; display_name: string; category: string }) => void;
}

export interface ClientToServerEvents {
    'join:class': (data: { meetingLink: string; user: User; wgtok?: string }) => void;
    'report:attention': (event: AttentionEvent) => void;
    'report:transcript': (data: { sessionId: string; userId: string; speaker?: string; text: string; timestamp: number; wgtok: string }) => void;
    'report:chat': (data: { sessionId: string; userId: string; text: string; sender: string; wgtok: string }) => void;
    'teacher:nudge': (data: { studentId: string; sessionId: string }) => void;
    'user:rename': (data: { userId: string; newName: string; sessionId: string; wgtok?: string }) => void;
}

export function normalizeMeetingLink(link: string): string {
    if (!link) return '';
    // Extract meeting ID (xxx-xxxx-xxx) or just use the cleaned pathname
    const match = link.match(/meet\.google\.com\/([a-z0-9-]+)/);
    if (match) {
        return match[1].toLowerCase();
    }
    // Fallback: strip query and hash
    try {
        const url = new URL(link);
        return (url.hostname + url.pathname).toLowerCase();
    } catch (e) {
        return link.split(/[?#]/)[0].toLowerCase();
    }
}
