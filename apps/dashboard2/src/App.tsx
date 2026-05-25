import { useState, useEffect, useRef, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import { normalizeMeetingLink } from './utils/shared';
import type { AttentionStatus } from './utils/shared';
import { AppShell, Box, LoadingOverlay } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { Routes, Route } from 'react-router-dom';

// Types and Components
import type { Student, Session, Teacher, ViewState, ActiveLiveSession } from './types';
import { Sidebar } from './components/layout/Sidebar';
import { 
  AuthScreen 
} from './components/AuthScreen';
import { HistoryView } from './components/HistoryView';
import { LivePrompt } from './components/LivePrompt';
import { StudentDetailView } from './components/StudentDetailView';
import { SessionDetailView } from './components/SessionDetailView';
import { SettingsView } from './components/SettingsView';
import { NotesView } from './components/NotesView';
import { SharedSessionView } from './components/SharedSessionView';
import { StudentSearchView } from './components/StudentSearchView';
import { LiveBanner } from './components/LiveBanner';

const socket: Socket = io({ autoConnect: false });

function App() {
  const [viewState, setViewState] = useState<ViewState>({ type: 'HISTORY' });
  const [students, setStudents] = useState<Record<string, Student>>({});
  const [history, setHistory] = useState<{ time: string, score: number }[]>([]);
  const [pastSessions, setPastSessions] = useState<Session[]>([]);
  const [sessionMetrics, setSessionMetrics] = useState<Record<string, unknown>>({});
  const [chats, setChats] = useState<{ studentId: string; sender: string; text: string; timestamp: number }[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [settings, setSettings] = useState({
    distraction_threshold_ms: '10000',
    auto_nudge_enabled: '0',
    default_nudge_message: '👀 Teacher says: Focus!',
    server_url: window.location.origin
  });

  // Auth State
  const [user, setUser] = useState<Teacher | null>(() => {
    const saved = localStorage.getItem('teacher');
    if (!saved) return null;
    try {
      return JSON.parse(saved);
    } catch {
      return null;
    }
  });

  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [meetingLinkInput, setMeetingLinkInput] = useState('');
  const [sessionNameInput, setSessionNameInput] = useState('');

  // Holds the wgtok received from server while still in LIVE_PROMPT, before transition
  const pendingWgtokRef = useRef<string | undefined>(undefined);

  // #10: Active live session state (independent of viewState)
  const [activeLiveSession, setActiveLiveSession] = useState<ActiveLiveSession | null>(null);
  // #18: History error state
  const [historyError, setHistoryError] = useState<string | null>(null);
  // #14: Last fetch timestamp
  const [lastFetchAt, setLastFetchAt] = useState<number | null>(null);
  // #16: Pagination
  const [historyPage, setHistoryPage] = useState(1);
  const [hasMoreSessions, setHasMoreSessions] = useState(false);
  // #7: Deduplicate join:class
  const joinedRoomRef = useRef<string | null>(null);
  // #6: Recovery race guard
  const hasNavigatedRef = useRef(false);
  // #19: Registration display name
  const [nameInput, setNameInput] = useState('');

  // #9: Browser back button — wrap setViewState to push history
  const navigate = useCallback((view: ViewState, replace = false) => {
    hasNavigatedRef.current = true;
    setViewState(view);
    if (!replace) {
      window.history.pushState({ viewType: view.type }, '');
    }
  }, []);

  // Handle initial routing for shared links
  useEffect(() => {
    if (window.location.pathname.startsWith('/share/')) {
      const parts = window.location.pathname.split('/');
      const sid = parts[parts.length - 1];
      if (sid) {
        setViewState({ type: 'SHARED_VIEW', sessionId: sid });
      }
    }
  }, []);

  // #9: Browser back button listener
  useEffect(() => {
    const handlePopState = () => {
      setViewState({ type: 'HISTORY' });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Socket listeners
  useEffect(() => {
    function onConnect() {
      console.log('Connected to server');
      // #4: Rejoin live room on reconnect
      if (joinedRoomRef.current) {
        socket.emit('join:class', {
          meetingLink: joinedRoomRef.current,
          user: { id: user?.id, name: user?.name, role: user?.role },
          wgtok: activeLiveSession?.wgtok,
          sessionName: activeLiveSession?.sessionName
        });
      }
    }

    function onClassUpdate(data: { studentId?: string; studentName?: string; status?: AttentionStatus; event?: string; userId?: string; newName?: string }) {
      // Handle late name rename event broadcast from server
      if (data.event === 'STUDENT_RENAMED' && data.userId && data.newName) {
        setStudents(prev => {
          const existing = prev[data.userId!];
          if (!existing) return prev;
          return { ...prev, [data.userId!]: { ...existing, name: data.newName! } };
        });
        return;
      }

      if (!data.studentId) return;
      setStudents(prev => {
        const existing = prev[data.studentId!];
        const student = existing || {
          id: data.studentId!,
          name: data.studentName || ('Student …' + data.studentId!.slice(-4)),
          status: 'FOCUSED' as AttentionStatus,
          lastUpdate: Date.now()
        };
        // If server sends a name alongside the event, prefer it
        const updatedName = data.studentName || existing?.name || student.name;
        return {
          ...prev,
          [data.studentId!]: { ...student, name: updatedName, status: data.status!, lastUpdate: Date.now() }
        };
      });
    }

    function onAnalytics(data: { time: string, score: number }) {
      setHistory(prev => {
        const newPoints = [...prev, data];
        if (newPoints.length > 20) newPoints.shift();
        return newPoints;
      });
    }

    function onSessionStatus(data: { isActive: boolean, wgtok?: string }) {
      if (data.wgtok) {
        // Update activeLiveSession wgtok
        setActiveLiveSession(prev => prev ? { ...prev, wgtok: data.wgtok } : prev);
        setViewState(prev => {
          if (prev.type === 'LIVE_DASHBOARD' || prev.type === 'STUDENT_DETAIL') {
            return { ...prev, wgtok: data.wgtok };
          }
          // If still in LIVE_PROMPT, save to ref — applied on handleStartLiveSession transition
          if (prev.type === 'LIVE_PROMPT') {
            pendingWgtokRef.current = data.wgtok;
          }
          return prev;
        });
      }
    }

    function onStudentChat(data: { studentId: string, sender: string, text: string, timestamp: number }) {
      setChats(prev => [...prev, data]);
    }

    socket.on('connect', onConnect);
    socket.on('class:update', onClassUpdate);
    socket.on('session:analytics', onAnalytics);
    socket.on('session:status', onSessionStatus);
    socket.on('student:chat', onStudentChat);

    return () => {
      socket.off('connect', onConnect);
      socket.off('class:update', onClassUpdate);
      socket.off('session:analytics', onAnalytics);
      socket.off('session:status', onSessionStatus);
      socket.off('student:chat', onStudentChat);
    };
  }, []);

  // Auto-connect socket when entering LIVE_DASHBOARD (e.g. from history click)
  // #7: Deduplicate join:class using joinedRoomRef
  useEffect(() => {
    if (viewState.type === 'LIVE_DASHBOARD' && user) {
      const meetingLink = viewState.meetingLink;
      if (!socket.connected) socket.connect();
      if (joinedRoomRef.current !== meetingLink) {
        socket.emit('join:class', {
          meetingLink,
          user: { id: user.id, name: user.name, role: user.role },
          wgtok: viewState.wgtok,
          sessionName: viewState.sessionName
        });
        joinedRoomRef.current = meetingLink;
      }
    }
  }, [viewState, user]);

  // Fetch Settings & Active Session Recovery
  useEffect(() => {
    if (user) {
      // 1. Fetch settings
      fetch('/api/settings')
        .then(res => res.json())
        .then(data => setSettings(data))
        .catch(err => console.error(err));

      // 2. Check for active session recovery (#6: guard with hasNavigatedRef)
      fetch(`/api/session/active?teacherId=${user.id}`)
        .then(res => res.json())
        .then(session => {
          if (session && session.meeting_link && !hasNavigatedRef.current) {
            console.log('Recovering active session:', session);
            const liveSession: ActiveLiveSession = {
              meetingLink: session.meeting_link,
              sessionName: session.name,
              wgtok: session.validation_token
            };
            setActiveLiveSession(liveSession);
            setViewState({
              type: 'LIVE_DASHBOARD',
              meetingLink: session.meeting_link,
              rawLink: session.meeting_link,
              sessionName: session.name,
              wgtok: session.validation_token
            });
            // Socket join is handled by the LIVE_DASHBOARD useEffect (#7)
            notifications.show({ title: 'Session recovered', message: `Resumed "${session.name || session.meeting_link}"`, color: 'blue', autoClose: 3000 });
          }
        })
        .catch(err => console.error('Failed to recover active session', err));
    }
  }, [user]);

  // Fetch History (#18: error state, #16: pagination)
  useEffect(() => {
    if (viewState.type === 'HISTORY' && user) {
      setIsLoadingHistory(true);
      setHistoryError(null);
      fetch(`/api/sessions?teacherId=${user.id}&page=${historyPage}`)
        .then(res => {
          if (!res.ok) throw new Error('Failed to fetch sessions');
          return res.json();
        })
        .then((data) => {
          if (historyPage === 1) {
            setPastSessions(data.sessions);
          } else {
            setPastSessions(prev => [...prev, ...data.sessions]);
          }
          setHasMoreSessions(data.hasMore);
          setSessionMetrics({});
          setLastFetchAt(Date.now());
          setIsLoadingHistory(false);
        })
        .catch(err => {
          console.error(err);
          setHistoryError('Could not load sessions. Please try again.');
          setIsLoadingHistory(false);
        });
    }
  }, [viewState.type, user, historyPage]);

  const handleLoadMore = () => setHistoryPage(prev => prev + 1);
  const handleHistoryRetry = () => {
    setHistoryPage(1);
    setHistoryError(null);
    // Trigger refetch by resetting page
    setPastSessions([]);
    if (user) {
      setIsLoadingHistory(true);
      fetch(`/api/sessions?teacherId=${user.id}&page=1`)
        .then(res => {
          if (!res.ok) throw new Error('Failed');
          return res.json();
        })
        .then(data => {
          setPastSessions(data.sessions);
          setHasMoreSessions(data.hasMore);
          setLastFetchAt(Date.now());
        })
        .catch(() => setHistoryError('Could not load sessions.'))
        .finally(() => setIsLoadingHistory(false));
    }
  };

  const handleAuth = async (e: React.FormEvent, mode: 'login' | 'register' = 'login') => {
    e.preventDefault();
    setAuthError('');
    setIsAuthLoading(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: usernameInput, password: passwordInput, name: mode === 'register' ? (nameInput || usernameInput) : usernameInput })
      });
      const data = await res.json();
      if (data.success) {
        const userData = data.user;
        setUser(userData);
        localStorage.setItem('teacher', JSON.stringify(userData));
        navigate(userData.role === 'teacher' ? { type: 'HISTORY' } : { type: 'NOTES' }, true);
      } else {
        setAuthError(data.message || (mode === 'register' ? 'Registration failed.' : 'Login failed. Please check your credentials.'));
      }
    } catch {
      setAuthError('Server connection error. Please try again later.');
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleStartLiveSession = (e: React.FormEvent) => {
    e.preventDefault();
    const link = normalizeMeetingLink(meetingLinkInput);
    if (!link) return;

    socket.connect();
    socket.emit('join:class', { meetingLink: link, user: { id: user!.id, name: user!.name, role: user!.role }, sessionName: sessionNameInput });
    joinedRoomRef.current = link;
    const wgtok = pendingWgtokRef.current;
    // #10: Track active live session
    setActiveLiveSession({ meetingLink: link, sessionName: sessionNameInput, wgtok });
    navigate({ type: 'LIVE_DASHBOARD', meetingLink: link, rawLink: meetingLinkInput, sessionName: sessionNameInput, wgtok });
    pendingWgtokRef.current = undefined;
    setStudents({});
    setHistory([]);
    const name = sessionNameInput;
    setSessionNameInput('');
    notifications.show({ title: 'Session started', message: `Monitoring "${name}" — waiting for students`, color: 'blue' });
  };

  const handleNudge = (studentId: string, sessionId: string, message?: string) => {
    // #13: Check connection first
    if (!socket.connected) {
      notifications.show({ title: 'Nudge failed', message: 'Connection lost. Try again.', color: 'red', autoClose: 3000 });
      return;
    }
    const normalized = normalizeMeetingLink(sessionId) || sessionId;
    const nudgeTimeout = setTimeout(() => {
      notifications.show({ title: 'Nudge may not have been delivered', message: 'No response from server', color: 'yellow', autoClose: 3000 });
    }, 5000);
    socket.emit('teacher:nudge', {
      studentId,
      sessionId: normalized,
      message: message || settings.default_nudge_message
    }, (ack: { sent: boolean }) => {
      clearTimeout(nudgeTimeout);
      if (ack?.sent) {
        notifications.show({ title: 'Nudge sent', message: 'Student has been notified', color: 'blue', autoClose: 2000 });
      } else {
        notifications.show({ title: 'Nudge failed', message: 'Student may be offline', color: 'orange', autoClose: 3000 });
      }
    });
  };

  const handleSettingsChange = async (key: string, value: string) => {
    const newSettings = { ...settings, [key]: value };
    setSettings(newSettings);
    try {
      await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newSettings)
      });
      notifications.show({ title: 'Settings saved', message: '', color: 'green', autoClose: 1500 });
    } catch (err) {
      console.error('Failed to save settings', err);
      notifications.show({ title: 'Error', message: 'Failed to save settings', color: 'red' });
    }
  };
  
  const handleProfileUpdate = async (name: string, username: string) => {
    if (!user) return { success: false, message: 'Not logged in' };
    
    try {
      const res = await fetch('/api/teacher/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: user.id, name, username })
      });
      const data = await res.json();
      if (data.success) {
        const updatedUser = { ...user, name, username };
        setUser(updatedUser);
        localStorage.setItem('teacher', JSON.stringify(updatedUser));
        return { success: true };
      }
      return { success: false, message: data.message || 'Update failed' };
    } catch (err) {
      console.error('Failed to update profile', err);
      return { success: false, message: 'Network error' };
    }
  };

  const handleEndSession = async (meetingLink: string) => {
    try {
      const res = await fetch(`/api/session/${encodeURIComponent(meetingLink)}/end`, { method: 'POST' });
      if (!res.ok) throw new Error(`Failed to end session: ${res.status}`);
      socket.disconnect();
      joinedRoomRef.current = null;
      setActiveLiveSession(null);
      navigate({ type: 'HISTORY' });
      setStudents({});
      setHistory([]);
      setSessionNameInput('');
      notifications.show({ title: 'Session ended', message: 'Class session has been saved to history', color: 'green' });
    } catch (err) {
      console.error('Failed to end session', err);
      notifications.show({ title: 'Error', message: 'Failed to end session', color: 'red' });
    }
  };

  const getAverageScore = () => {
    if (history.length === 0) return 100;
    return history[history.length - 1].score;
  };

  const handleLogout = () => {
    socket.disconnect();
    joinedRoomRef.current = null;
    setActiveLiveSession(null);
    setUser(null);
    localStorage.removeItem('teacher');
  };

  if (!user && viewState.type !== 'SHARED_VIEW') {
    return (
      <AuthScreen 
        handleAuth={handleAuth}
        usernameInput={usernameInput}
        setUsernameInput={setUsernameInput}
        passwordInput={passwordInput}
        setPasswordInput={setPasswordInput}
        isAuthLoading={isAuthLoading}
        authError={authError}
        nameInput={nameInput}
        setNameInput={setNameInput}
      />
    );
  }

  return (
    <AppShell
      navbar={{ width: 280, breakpoint: 'sm' }}
      padding="xl"
    >
      <AppShell.Navbar>
        {user && <Sidebar
          user={user}
          viewState={viewState}
          setViewState={navigate}
          onLogout={handleLogout}
          activeLiveSession={activeLiveSession}
        />}
      </AppShell.Navbar>

      <AppShell.Main style={{ backgroundColor: 'var(--wg-bg)' }}>
        <Box pos="relative" style={{ minHeight: '100%' }}>
          <LoadingOverlay visible={viewState.type === 'HISTORY' && isLoadingHistory} zIndex={1000} overlayProps={{ blur: 2 }} />
          
          {/* #10: Live session banner */}
          {activeLiveSession && viewState.type !== 'LIVE_DASHBOARD' && viewState.type !== 'LIVE_PROMPT' && (
            <LiveBanner
              session={activeLiveSession}
              onReturn={() => navigate({
                type: 'LIVE_DASHBOARD',
                meetingLink: activeLiveSession.meetingLink,
                wgtok: activeLiveSession.wgtok,
                sessionName: activeLiveSession.sessionName
              })}
              onEnd={() => handleEndSession(activeLiveSession.meetingLink)}
            />
          )}

          {viewState.type === 'HISTORY' && (
            <HistoryView 
              isLoadingHistory={isLoadingHistory}
              pastSessions={pastSessions}
              sessionMetrics={sessionMetrics}
              setViewState={navigate}
              historyError={historyError}
              lastFetchAt={lastFetchAt}
              hasMore={hasMoreSessions}
              onLoadMore={handleLoadMore}
              onRetry={handleHistoryRetry}
            />
          )}

          {viewState.type === 'SESSION_DETAIL' && user && (
            <SessionDetailView 
              user={user}
              sessionId={viewState.sessionId}
              serverUrl={settings.server_url}
              onBack={() => navigate({ type: 'HISTORY' })}
              onStudentClick={(studentId) => navigate({ type: 'STUDENT_DETAIL', sessionId: viewState.sessionId, studentId })}
            />
          )}

          {viewState.type === 'STUDENT_DETAIL' && (
             <StudentDetailView 
                sessionId={viewState.sessionId}
                studentId={viewState.studentId}
                chats={chats.filter(c => c.studentId === viewState.studentId)}
                onNudge={handleNudge}
                onBack={() => navigate(viewState.wgtok ? { 
                    type: 'LIVE_DASHBOARD', 
                    meetingLink: viewState.sessionId, 
                    wgtok: viewState.wgtok 
                } : { type: 'HISTORY' })}
             />
          )}

          {viewState.type === 'LIVE_PROMPT' && (
            <LivePrompt 
              meetingLinkInput={meetingLinkInput}
              setMeetingLinkInput={setMeetingLinkInput}
              sessionNameInput={sessionNameInput}
              setSessionNameInput={setSessionNameInput}
              handleStartLiveSession={handleStartLiveSession}
              onResume={(session) => {
                const liveSession: ActiveLiveSession = {
                  meetingLink: session.meeting_link,
                  sessionName: session.name,
                  wgtok: session.validation_token
                };
                setActiveLiveSession(liveSession);
                navigate({
                  type: 'LIVE_DASHBOARD',
                  meetingLink: session.meeting_link,
                  wgtok: session.validation_token,
                  sessionName: session.name
                });
              }}
            />
          )}

          {viewState.type === 'LIVE_DASHBOARD' && user && (
            <SessionDetailView 
              user={user}
              sessionId={normalizeMeetingLink(viewState.meetingLink) || viewState.meetingLink}
              serverUrl={settings.server_url}
              onBack={() => {
                if (confirm('Leave live view? The session will keep recording.')) {
                  navigate({ type: 'HISTORY' });
                }
              }}
              onStudentClick={(studentId) => navigate({ 
                type: 'STUDENT_DETAIL', 
                studentId, 
                sessionId: normalizeMeetingLink(viewState.meetingLink) || '',
                wgtok: viewState.wgtok
              })}
              liveMode={{
                meetingLink: viewState.meetingLink,
                rawLink: viewState.rawLink,
                wgtok: viewState.wgtok,
                sessionName: viewState.sessionName,
                students,
                history,
                onNudge: handleNudge,
                getAverageScore,
                onEndSession: () => handleEndSession(viewState.meetingLink),
              }}
            />
          )}

          {viewState.type === 'SETTINGS' && user && (
            <SettingsView 
              user={user}
              settings={settings}
              handleSettingsChange={handleSettingsChange}
              onProfileUpdate={handleProfileUpdate}
              onLogout={handleLogout}
            />
          )}

          {viewState.type === 'NOTES' && user && (
            <NotesView user={user} />
          )}

          {viewState.type === 'STUDENT_SEARCH' && user && (
            <StudentSearchView user={user} setViewState={navigate} />
          )}

          {viewState.type === 'SHARED_VIEW' && (
            <SharedSessionView sessionId={viewState.sessionId} />
          )}
        </Box>
      </AppShell.Main>
    </AppShell>
  );
}

export default function AppWithRoutes() {
  return (
    <Routes>
      <Route path="/share/:sessionId" element={<SharedSessionView />} />
      <Route path="*" element={<App />} />
    </Routes>
  );
}
