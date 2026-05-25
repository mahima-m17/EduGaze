import { useState, useEffect, useRef } from 'react';
import { 
    Stack, 
    Group, 
    Title, 
    Text, 
    Box, 
    rem, 
    Grid, 
    Card, 
    Badge, 
    Button, 
    Avatar, 
    ThemeIcon, 
    UnstyledButton,
    Loader,
    Progress,
    ActionIcon,
    Menu,
    Paper,
    Tooltip,
    Divider,
    ScrollArea,
    Center,
    Tabs,
    SimpleGrid,
    Alert
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { AreaChart } from '@mantine/charts';
import { 
    ArrowLeft, 
    Download, 
    Users, 
    Activity, 
    Calendar, 
    Clock, 
    FileText, 
    Share2, 
    Bot, 
    FilePlus,
    TrendingUp,
    Zap,
    ExternalLink,
    AlertCircle,
    AlertTriangle,
    Info,
    LayoutDashboard,
    UserMinus,
    BookOpen,
    ListOrdered,
    MessageSquareText,
    Sparkles,
    Link as LinkIcon,
    Target,
    RefreshCw
} from 'lucide-react';

const FileIcon = FileText;

import type { Teacher, Session, Note, SessionStudent, SessionMetrics, TimelineEntry, Student } from '../types';
import { COLOR_WARNING, COLOR_SUCCESS, scoreColor } from '../colors';
import { normalizeMeetingLink } from '../utils/shared';

interface SessionDetailViewProps {
    user: Teacher;
    sessionId: string;
    serverUrl: string;
    onBack: () => void;
    onStudentClick: (studentId: string) => void;
    /** Live-mode props — when provided, the view shows real-time controls */
    liveMode?: {
        meetingLink: string;
        rawLink?: string;
        wgtok?: string;
        sessionName?: string;
        students: Record<string, Student>;
        history: { time: string, score: number }[];
        onNudge: (studentId: string, sessionId: string, message?: string) => void;
        getAverageScore: () => number;
        onEndSession: () => void;
    };
}

export function SessionDetailView({ user, sessionId, serverUrl, onBack, onStudentClick, liveMode }: SessionDetailViewProps) {
    const [sessionStudents, setSessionStudents] = useState<Record<string, SessionStudent>>({});
    const [sessionHistory, setSessionHistory] = useState<{ time: string, score: number }[]>([]);
    const [sessionMetrics, setSessionMetrics] = useState<SessionMetrics | null>(null);
    const [sessionInfo, setSessionInfo] = useState<Session | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [fetchError, setFetchError] = useState<string | null>(null);
    const [notes, setNotes] = useState<Note[]>([]);
    const [report, setReport] = useState<string | null>(null);
    const [isGeneratingReport, setIsGeneratingReport] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [showShareSuccess, setShowShareSuccess] = useState(false);
    const [timeline, setTimeline] = useState<TimelineEntry[]>([]);
    const [transcript, setTranscript] = useState<{ timestamp: number; speaker: string; text: string; userId: string }[]>([]);
    const [, setTranscriptFormatted] = useState<string>('');
    const [transcriptSummary, setTranscriptSummary] = useState<string | null>(null);
    const [isSummarizing, setIsSummarizing] = useState(false);
    const [activeTab, setActiveTab] = useState<string>('overview');
    const [isRefreshing, setIsRefreshing] = useState(false);

    const isLive = !!liveMode;

    // ── Live-mode: merge socket students into sessionStudents ──────────
    const liveStudents = liveMode?.students;
    useEffect(() => {
        if (!liveStudents) return;
        setSessionStudents(prev => {
            const merged = { ...prev };
            for (const [id, s] of Object.entries(liveStudents)) {
                merged[id] = {
                    id: s.id,
                    name: s.name,
                    status: s.status,
                    focusScore: (prev[id] as any)?.focusScore ?? 0,
                };
            }
            return merged;
        });
    }, [liveStudents]);

    // ── Live-mode: use socket history for the chart ───────────────────
    const liveHistory = liveMode?.history;
    useEffect(() => {
        if (liveHistory && liveHistory.length > 0) {
            setSessionHistory(liveHistory);
        }
    }, [liveHistory]);

    // ── Live-mode: student join notifications ─────────────────────────
    const prevCountRef = useRef(0);
    const liveTotalStudents = liveMode ? Object.keys(liveMode.students).length : 0;
    useEffect(() => {
        if (!isLive) return;
        if (liveTotalStudents > 0 && prevCountRef.current === 0) {
            const first = Object.values(liveMode!.students)[0];
            notifications.show({ title: 'Student connected', message: `${first?.name || 'A student'} joined the session`, color: 'green', autoClose: 3000 });
        } else if (liveTotalStudents > prevCountRef.current && prevCountRef.current > 0) {
            const names = Object.values(liveMode!.students).slice(prevCountRef.current).map(s => s.name).join(', ');
            notifications.show({ title: 'Student joined', message: names, color: 'green', autoClose: 2000 });
        }
        prevCountRef.current = liveTotalStudents;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [liveTotalStudents]);

    // ── Live-mode: derived stats ──────────────────────────────────────
    const liveDistrCount = isLive ? Object.values(liveMode!.students).filter(s => s.status === 'DISTRACTED').length : 0;
    const liveDistrPercent = isLive && liveTotalStudents > 0 ? Math.round((liveDistrCount / liveTotalStudents) * 100) : 0;
    const showCriticalAlert = isLive && liveDistrPercent > 25;
    const liveAvgScore = isLive ? liveMode!.getAverageScore() : 0;
    const liveWgtok = liveMode?.wgtok;

    useEffect(() => {
        const fetchData = async () => {
            setIsLoading(true);
            try {
                // Parallel fetch for independent data
                const [initRes, metricsRes, sessionsRes] = await Promise.all([
                    fetch(`/api/session/init?link=${sessionId}`),
                    fetch(`/api/session/${sessionId}/metrics`),
                    fetch(`/api/sessions?teacherId=${user?.id || ''}`)
                ]);
                const [initData, metricsData, allSessions] = await Promise.all([
                    initRes.json(), metricsRes.json(), sessionsRes.json()
                ]);

                if (initData.students) setSessionStudents(initData.students);
                if (initData.history) setSessionHistory(initData.history);
                if (metricsRes.ok && metricsData && !metricsData.error) setSessionMetrics(metricsData);

                const currentSession = (allSessions.sessions || allSessions).find((s: Session) => s.id === sessionId || s.meeting_link === sessionId);
                setSessionInfo(currentSession || null);

                const actualSessionId = currentSession?.id || sessionId;

                // Second batch of parallel fetches (depend on actualSessionId)
                const [notesData, reportRes, timelineRes] = await Promise.all([
                    fetch(`/api/session/${actualSessionId}/notes`).then(r => r.json()),
                    fetch(`/api/session/${actualSessionId}/report`),
                    fetch(`/api/session/${actualSessionId}/timeline`)
                ]);
                setNotes(notesData);
                if (reportRes.ok) {
                    const reportData = await reportRes.json();
                    if (reportData) setReport(reportData.content);
                }
                if (timelineRes.ok) setTimeline(await timelineRes.json());

                // Fetch transcript
                try {
                    const txRes = await fetch(`/api/session/${actualSessionId}/transcript`);
                    if (txRes.ok) {
                        const txData = await txRes.json();
                        setTranscript(txData.transcript || []);
                        setTranscriptFormatted(txData.formatted || '');
                    }
                } catch { /* transcript fetch is non-critical */ }
            } catch (_err) {
                console.error("Failed to fetch session details", _err);
                setFetchError("Failed to load session data. Please try again.");
            } finally {
                setIsLoading(false);
            }
        };
        fetchData();
    }, [sessionId, user?.id]);

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIsUploading(true);
        const formData = new FormData();
        formData.append('file', file);
        formData.append('sessionId', sessionInfo?.id || sessionId);
        formData.append('uploaderId', user?.id || 'teacher-id');

        try {
            const res = await fetch('/api/notes/upload', {
                method: 'POST',
                body: formData
            });
            if (res.ok) {
                const notesRes = await fetch(`/api/session/${sessionInfo?.id || sessionId}/notes`);
                setNotes(await notesRes.json());
            }
        } catch (err) {
            console.error("Upload failed", err);
        } finally {
            setIsUploading(false);
        }
    };

    const handleGenerateReport = async () => {
        setIsGeneratingReport(true);
        try {
            const res = await fetch(`/api/session/${sessionInfo?.id || sessionId}/report/generate`, {
                method: 'POST'
            });
            const data = await res.json();
            if (data.success && data.report) {
                setReport(data.report);
                notifications.show({ title: 'Report Generated', message: 'AI insights are ready.', color: 'green' });
            } else {
                notifications.show({ title: 'Report Failed', message: data.error || 'No report was returned. Is Ollama running?', color: 'red', autoClose: 8000 });
            }
        } catch (err) {
            console.error("Report generation failed", err);
            notifications.show({ title: 'Report Failed', message: 'Could not reach the server. Check if Ollama is running.', color: 'red', autoClose: 8000 });
        } finally {
            setIsGeneratingReport(false);
        }
    };

    const handleSummarizeTranscript = async () => {
        setIsSummarizing(true);
        try {
            const res = await fetch(`/api/session/${sessionInfo?.id || sessionId}/transcript/summarize`, {
                method: 'POST'
            });
            const data = await res.json();
            if (data.summary) {
                setTranscriptSummary(data.summary);
            } else if (data.error) {
                notifications.show({ title: 'Summary failed', message: data.error, color: 'red' });
            }
        } catch (err) {
            console.error('Transcript summary failed', err);
            notifications.show({ title: 'Summary failed', message: 'Could not generate summary', color: 'red' });
        } finally {
            setIsSummarizing(false);
        }
    };

    const handleShare = () => {
        const base = serverUrl || window.location.origin;
        const shareUrl = `${base}/share/${sessionInfo?.id || sessionId}`;
        navigator.clipboard.writeText(shareUrl);
        setShowShareSuccess(true);
        setTimeout(() => setShowShareSuccess(false), 2000);
    };

    const handleRefreshTab = async () => {
        setIsRefreshing(true);
        const actualSessionId = sessionInfo?.id || sessionId;
        try {
            if (activeTab === 'overview' || activeTab === 'students') {
                const [initRes, metricsRes] = await Promise.all([
                    fetch(`/api/session/init?link=${sessionId}`),
                    fetch(`/api/session/${sessionId}/metrics`)
                ]);
                const [initData, metricsData] = await Promise.all([initRes.json(), metricsRes.json()]);
                if (initData.students) setSessionStudents(initData.students);
                if (initData.history) setSessionHistory(initData.history);
                if (metricsRes.ok && metricsData && !metricsData.error) setSessionMetrics(metricsData);
            } else if (activeTab === 'materials') {
                const notesRes = await fetch(`/api/session/${actualSessionId}/notes`);
                if (notesRes.ok) setNotes(await notesRes.json());
            } else if (activeTab === 'insights') {
                const reportRes = await fetch(`/api/session/${actualSessionId}/report`);
                if (reportRes.ok) {
                    const reportData = await reportRes.json();
                    if (reportData) setReport(reportData.content);
                }
            } else if (activeTab === 'transcript') {
                const txRes = await fetch(`/api/session/${actualSessionId}/transcript`);
                if (txRes.ok) {
                    const txData = await txRes.json();
                    setTranscript(txData.transcript || []);
                    setTranscriptFormatted(txData.formatted || '');
                }
            } else if (activeTab === 'timeline') {
                const timelineRes = await fetch(`/api/session/${actualSessionId}/timeline`);
                if (timelineRes.ok) setTimeline(await timelineRes.json());
            }
            notifications.show({ title: 'Refreshed', message: `${activeTab.charAt(0).toUpperCase() + activeTab.slice(1)} data updated`, color: 'teal', autoClose: 2000 });
        } catch (err) {
            console.error('Refresh failed', err);
            notifications.show({ title: 'Refresh failed', message: 'Could not refresh data', color: 'red' });
        } finally {
            setIsRefreshing(false);
        }
    };

    const copyInviteLink = () => {
        const meetCode = sessionInfo?.meeting_link || sessionId;
        const token = liveWgtok || sessionInfo?.validation_token;
        const origin = window.location.origin;
        const joinUrl = new URL('/join', origin);
        joinUrl.searchParams.set('meet', meetCode);
        if (token) joinUrl.searchParams.set('wgtok', token);
        if (serverUrl) joinUrl.searchParams.set('srv', btoa(serverUrl));

        navigator.clipboard.writeText(joinUrl.toString());
        notifications.show({ title: 'Copied', message: 'Student invite link copied to clipboard', color: 'green' });
    };

    const renderStyledText = (text: string) => {
        const parts = text.split(/(\*\*.*?\*\*)/g);
        return parts.map((part, i) => {
            if (part.startsWith('**') && part.endsWith('**')) {
                return <strong key={i}>{part.slice(2, -2)}</strong>;
            }
            return part;
        });
    };

    const calculateStudentEngagement = (studentId: string): number => {
        const student = sessionStudents[studentId];
        if (!student) return 0;
        // Prefer the db-computed focusScore (based on full event history)
        if (student.focusScore !== undefined) return student.focusScore;
        // Fallback: status-based approximation (only for older API responses)
        const statusScores: Record<string, number> = {
            'FOCUSED': 95,
            'DISTRACTED': 40,
            'NO_FACE': 20,
            'TAB_SWITCHED': 30,
            'OFFLINE': 0
        };
        return statusScores[student.status] || 50;
    };

    const exportToCSV = () => {
        const students = Object.values(sessionStudents);
        const csvHeader = 'Student Name,Final Status,Estimated Engagement\n';
        const csvRows = students.map((s) => {
            const engagement = calculateStudentEngagement(s.id);
            return `${s.name},${s.status.replace('_', ' ')},${engagement}%`;
        }).join('\n');
        const csv = csvHeader + csvRows;
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const timestamp = sessionInfo?.start_time ? new Date(sessionInfo.start_time).toISOString().split('T')[0] : Date.now();
        a.download = `session-${timestamp}.csv`;
        a.click();
    };

    const avgScore = sessionMetrics?.averageAttention || 0;
    const sessionDate = sessionInfo?.start_time ? new Date(sessionInfo.start_time) : null;
    const sessionDuration = sessionMetrics?.sessionDuration ? Math.round(sessionMetrics.sessionDuration / 60000) : 0;

    if (isLoading) {
        return (
            <Stack align="center" justify="center" h={400}>
                <Loader size="xl" />
                <Text c="dimmed">Loading session analytics...</Text>
            </Stack>
        );
    }

    if (fetchError) {
        return (
            <Stack align="center" justify="center" h={400}>
                <ThemeIcon color="red" size={64} radius="xl" variant="light">
                    <AlertCircle size={32} />
                </ThemeIcon>
                <Title order={3}>Something went wrong</Title>
                <Text c="dimmed" ta="center" maw={400}>{fetchError}</Text>
                <Button variant="light" onClick={onBack}>Go Back</Button>
            </Stack>
        );
    }

    return (
        <Stack gap="xl" className="fade-in">
            {/* ── Critical alert (live only) ──────────────────────────── */}
            {showCriticalAlert && (
                <Alert 
                    icon={<AlertTriangle size={24} />} 
                    title="Active Critical Intervention Needed" 
                    color="red" 
                    variant="filled"
                    radius="md"
                    styles={{ root: { boxShadow: '0 0 20px rgba(239, 68, 68, 0.2)' } }}
                >
                    Large portion ({liveDistrPercent}%) of the class is distracted. Try a quick engagement exercise.
                </Alert>
            )}

            <Paper p="md" radius="md" withBorder>
                <Group justify="space-between">
                    <UnstyledButton onClick={onBack}>
                        <Group gap={8}>
                            <ArrowLeft size={16} color="var(--wg-text-muted)" />
                            <Text size="sm" c="dimmed" fw={600}>{isLive ? 'Back to History' : 'Back to Archive'}</Text>
                        </Group>
                    </UnstyledButton>
                    <Group gap="xs">
                        {isLive && (
                            <>
                                <Button 
                                    variant="light" 
                                    size="compact-xs" 
                                    leftSection={<Zap size={14} />}
                                    onClick={copyInviteLink}
                                    style={{ backgroundColor: 'rgba(59, 130, 246, 0.1)', color: 'var(--mantine-color-blue-4)' }}
                                >
                                    Copy Extension Link
                                </Button>
                                <Button 
                                    variant="light" 
                                    size="compact-xs" 
                                    leftSection={<Activity size={14} />}
                                    onClick={() => {
                                        if (confirm('Are you sure you want to end this class session?')) {
                                            liveMode!.onEndSession();
                                        }
                                    }}
                                    style={{ backgroundColor: 'rgba(239, 68, 68, 0.1)', color: 'var(--mantine-color-red-4)' }}
                                >
                                    End Class
                                </Button>
                            </>
                        )}
                        <Tooltip label="Open meeting in new tab">
                            <ActionIcon variant="light" color="blue" onClick={() => window.open(`https://meet.google.com/${sessionInfo?.meeting_link || sessionId}`, '_blank')}>
                                <LayoutDashboard size={16} />
                            </ActionIcon>
                        </Tooltip>
                    </Group>
                </Group>
            </Paper>

            <Box style={{ 
                position: 'relative', 
                borderRadius: rem(24), 
                overflow: 'hidden',
                background: `linear-gradient(135deg, var(--wg-gradient-start) 0%, var(--wg-bg) 100%)`,
                border: '1px solid var(--wg-border-subtle)',
                padding: rem(40)
            }}>
                <Box style={{ 
                    position: 'absolute', 
                    top: -100, 
                    right: -100, 
                    width: 300, 
                    height: 300, 
                    background: 'radial-gradient(circle, rgba(59, 130, 246, 0.1) 0%, transparent 70%)',
                    filter: 'blur(40px)',
                    zIndex: 0
                }} />

                <Grid align="flex-end" style={{ position: 'relative', zIndex: 1 }}>
                    <Grid.Col span={{ base: 12, md: 7 }}>
                        <Stack gap="xs">
                            <Group gap="sm">
                                {isLive ? (
                                    <>
                                        <Group gap={8}>
                                            <Box style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: COLOR_SUCCESS, animation: 'pulse 2s infinite' }} />
                                            <Text size="xs" fw={700} tt="uppercase" c="green.4" style={{ letterSpacing: 1 }}>Live Session Active</Text>
                                        </Group>
                                    </>
                                ) : (
                                    <>
                                        <Badge color="blue" variant="filled" size="sm" radius="sm">Session Report</Badge>
                                        {sessionInfo?.is_active ? (
                                            <Badge color="green" variant="light" size="sm" radius="sm" leftSection={<Box w={6} h={6} bg="green" style={{ borderRadius: '50%' }} />}>Live Session</Badge>
                                        ) : (
                                            <Badge color="gray" variant="light" size="sm" radius="sm">Archive</Badge>
                                        )}
                                    </>
                                )}
                            </Group>
                            <Title order={1} style={{ fontSize: rem(42), fontWeight: 900, letterSpacing: rem(-1.5) }}>
                                {liveMode?.sessionName || sessionInfo?.name || sessionInfo?.meeting_link || sessionId}
                            </Title>
                            <Group gap="xl" mt="md">
                                {isLive && liveMode?.meetingLink && (
                                    <Group gap={8} p="4px 12px" style={{ background: 'var(--wg-hover)', borderRadius: 8, border: '1px solid var(--wg-border-subtle)' }}>
                                        <LinkIcon size={14} color="var(--wg-text-muted)" />
                                        <Text size="xs" c="dimmed" style={{ fontFamily: 'monospace' }}>{liveMode.meetingLink}</Text>
                                    </Group>
                                )}
                                {sessionDate && (
                                    <Group gap={8}>
                                        <ThemeIcon size="sm" variant="transparent" color="dimmed">
                                            <Calendar size={16} />
                                        </ThemeIcon>
                                        <Text size="sm" c="dimmed" fw={500}>
                                            {sessionDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                                        </Text>
                                    </Group>
                                )}
                                {sessionDuration > 0 && (
                                    <Group gap={8}>
                                        <ThemeIcon size="sm" variant="transparent" color="dimmed">
                                            <Clock size={16} />
                                        </ThemeIcon>
                                        <Text size="sm" c="dimmed" fw={500}>{sessionDuration} minutes duration</Text>
                                    </Group>
                                )}
                                <Group gap={8}>
                                    <ThemeIcon size="sm" variant="transparent" color="dimmed">
                                        <Activity size={16} />
                                    </ThemeIcon>
                                    <Text size="sm" c="dimmed" fw={500}>High fidelity analytics</Text>
                                </Group>
                            </Group>
                        </Stack>
                    </Grid.Col>
                    <Grid.Col span={{ base: 12, md: 5 }}>
                        <Group justify="flex-end" gap="md">
                            <Menu shadow="md" width={200} radius="md">
                                <Menu.Target>
                                    <Button 
                                        variant="filled" 
                                        color={showShareSuccess ? "green" : "blue"} 
                                        size="md"
                                        leftSection={<Share2 size={18} />}
                                    >
                                        {showShareSuccess ? "Link Copied!" : "Share Report"}
                                    </Button>
                                </Menu.Target>
                                <Menu.Dropdown style={{ backgroundColor: 'var(--wg-bg-card)', borderColor: 'var(--wg-border)' }}>
                                    <Menu.Label>Share Options</Menu.Label>
                                    <Menu.Item leftSection={<Share2 size={14} />} onClick={handleShare}>
                                        Copy Public Link
                                    </Menu.Item>
                                    <Menu.Item leftSection={<Zap size={14} />} onClick={copyInviteLink}>
                                        Copy Extension Link
                                    </Menu.Item>
                                    <Menu.Divider style={{ opacity: 0.1 }} />
                                    <Menu.Item leftSection={<ExternalLink size={14} />} onClick={() => window.open(`${window.location.origin}/share/${sessionInfo?.id || sessionId}`, '_blank')}>
                                        Open Public View
                                    </Menu.Item>
                                </Menu.Dropdown>
                            </Menu>
                            <Button 
                                variant="light" 
                                color="gray" 
                                size="md"
                                leftSection={<Download size={18} />}
                                onClick={exportToCSV}
                            >
                                Export CSV
                            </Button>
                        </Group>
                    </Grid.Col>
                </Grid>
            </Box>

            {/* ── Top stat cards ─────────────────────────────────────────── */}
            {(() => {
                const displayAvg = isLive ? liveAvgScore : avgScore;
                const displayTotal = isLive ? liveTotalStudents : (sessionMetrics?.totalStudents || 0);
                const displayPeakPct = isLive ? liveDistrPercent : (sessionMetrics?.peakDistraction?.percentage || 0);
                const displayPeakTime = isLive ? 'Right now' : (sessionMetrics?.peakDistraction?.time || '—');
                const displayDistrCount = isLive ? liveDistrCount : 0;

                return (
            <Grid gutter="xl">
                <Grid.Col span={{ base: 12, md: 4 }}>
                    <Card p="xl" radius="xl" withBorder style={{ 
                        borderColor: 'var(--wg-border-subtle)',
                        transition: 'transform 0.2s ease',
                    }} onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-4px)'} onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}>
                        <Group justify="space-between" mb="xs">
                            <Text size="xs" c="dimmed" fw={800} tt="uppercase" style={{ letterSpacing: 1 }}>
                                {isLive ? 'Avg. Attention' : 'Avg. Engagement'}
                            </Text>
                            <ThemeIcon variant="light" color={displayAvg > 75 ? 'green' : displayAvg > 40 ? 'yellow' : 'red'} radius="md">
                                <TrendingUp size={14} />
                            </ThemeIcon>
                        </Group>
                        <Group align="flex-end" gap="xs">
                            <Text size={rem(36)} fw={900} style={{ color: scoreColor(displayAvg) }}>
                                {displayAvg}%
                            </Text>
                            <Text size="xs" c="dimmed" mb={rem(8)} fw={600}>{isLive ? 'class avg' : 'Performance'}</Text>
                        </Group>
                        <Progress value={displayAvg} color={displayAvg > 75 ? 'green.6' : displayAvg > 40 ? 'yellow.6' : 'red.6'} size="sm" radius="xl" mt="md"  />
                    </Card>
                </Grid.Col>
                
                <Grid.Col span={{ base: 12, md: 4 }}>
                    <Card p="xl" radius="xl" withBorder style={{ 
                        borderColor: 'var(--wg-border-subtle)',
                        transition: 'transform 0.2s ease',
                    }} onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-4px)'} onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}>
                        <Group justify="space-between" mb="xs">
                            <Text size="xs" c="dimmed" fw={800} tt="uppercase" style={{ letterSpacing: 1 }}>
                                {isLive ? 'Active Students' : 'Class Attendance'}
                            </Text>
                            <ThemeIcon variant="light" color="blue" radius="md">
                                <Users size={14} />
                            </ThemeIcon>
                        </Group>
                        <Group align="flex-end" gap="xs">
                            <Text size={rem(36)} fw={900}>{displayTotal}</Text>
                            <Text size="xs" c="dimmed" mb={rem(8)} fw={600}>{isLive ? 'connected' : 'Participants'}</Text>
                        </Group>
                        <Text size="xs" c="dimmed" mt="sm">{isLive ? 'Real-time tracking active' : 'Active tracking during session'}</Text>
                    </Card>
                </Grid.Col>

                <Grid.Col span={{ base: 12, md: 4 }}>
                    <Card p="xl" radius="xl" withBorder style={{ 
                        borderColor: 'var(--wg-border-subtle)',
                        transition: 'transform 0.2s ease',
                    }} onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-4px)'} onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}>
                        <Group justify="space-between" mb="xs">
                            <Text size="xs" c="dimmed" fw={800} tt="uppercase" style={{ letterSpacing: 1 }}>
                                {isLive ? 'Distracted' : 'Critical Moments'}
                            </Text>
                            <ThemeIcon variant="light" color={isLive ? (displayDistrCount > 0 ? 'red' : 'gray') : 'red'} radius="md">
                                {isLive ? <Target size={14} /> : <AlertCircle size={14} />}
                            </ThemeIcon>
                        </Group>
                        <Group align="flex-end" gap="xs">
                            <Text size={rem(36)} fw={900} c={isLive ? (displayDistrCount > 0 ? 'red.4' : 'dimmed') : 'red.6'}>
                                {isLive ? displayDistrCount : `${displayPeakPct}%`}
                            </Text>
                            {isLive ? (
                                displayDistrCount > 0 ? (
                                    <Text size="xs" c="red.4" fw={500}>{displayPeakPct}% of class</Text>
                                ) : (
                                    <Text size="xs" c="dimmed" fw={500}>all focused</Text>
                                )
                            ) : (
                                <Text size="xs" c="dimmed" mb={rem(8)} fw={600}>Peak Distraction</Text>
                            )}
                        </Group>
                        {!isLive && (
                            <Text size="xs" c="dimmed" mt="sm" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                Occurred at <Text span fw={700} c="gray.3">{displayPeakTime}</Text>
                            </Text>
                        )}
                    </Card>
                </Grid.Col>
            </Grid>
                );
            })()}

            <Tabs defaultValue="overview" radius="md" mt="xl" value={activeTab} onChange={(val) => setActiveTab(val || 'overview')}>
                <Group justify="space-between" align="center" style={{ borderBottom: '1px solid var(--wg-border-subtle)', paddingBottom: rem(2) }}>
                    <Tabs.List style={{ borderBottom: 'none', paddingBottom: 0 }}>
                        <Tabs.Tab value="overview" leftSection={<Activity size={16} />} style={{ fontWeight: 700 }}>Overview</Tabs.Tab>
                        <Tabs.Tab value="students" leftSection={<Users size={16} />} style={{ fontWeight: 700 }}>Students</Tabs.Tab>
                        <Tabs.Tab value="materials" leftSection={<BookOpen size={16} />} style={{ fontWeight: 700 }}>Materials</Tabs.Tab>
                        <Tabs.Tab value="insights" leftSection={<Bot size={16} />} style={{ fontWeight: 700 }}>AI Insights</Tabs.Tab>
                        <Tabs.Tab value="transcript" leftSection={<MessageSquareText size={16} />} style={{ fontWeight: 700 }}>Transcript</Tabs.Tab>
                        <Tabs.Tab value="timeline" leftSection={<ListOrdered size={16} />} style={{ fontWeight: 700 }}>Timeline</Tabs.Tab>
                    </Tabs.List>
                    <Tooltip label={`Refresh ${activeTab}`}>
                        <ActionIcon variant="subtle" color="gray" size="lg" onClick={handleRefreshTab} loading={isRefreshing}>
                            <RefreshCw size={16} />
                        </ActionIcon>
                    </Tooltip>
                </Group>

                <Tabs.Panel value="overview" pt="xl">
                    {/* ── Quick-insight mini cards ───────────────────────────── */}
                    {(() => {
                        const studentArr = Object.values(sessionStudents);

                        // Last joined: student whose first event timestamp is most recent
                        const lastJoined = studentArr.length > 0
                            ? studentArr.reduce((a, b) => (((b as any)._joinedAt || 0) > ((a as any)._joinedAt || 0) ? b : a))
                            : null;

                        // At-risk: DISTRACTED or NO_FACE status
                        const atRisk = studentArr.filter(s => s.status === 'DISTRACTED' || s.status === 'NO_FACE');

                        // Offline count
                        const offlineCount = studentArr.filter(s => s.status === 'OFFLINE').length;

                        // Focused count
                        const focusedCount = studentArr.filter(s => s.status === 'FOCUSED').length;

                        const durationMin = sessionMetrics?.sessionDuration
                            ? Math.round(sessionMetrics.sessionDuration / 60000)
                            : null;

                        const cards = [
                            {
                                label: 'Last Joined',
                                value: lastJoined ? lastJoined.name : '—',
                                sub: 'Most recent arrival',
                                color: 'teal',
                                icon: '🚪',
                            },
                            {
                                label: 'At-Risk Students',
                                value: atRisk.length > 0 ? atRisk.length.toString() : '0',
                                sub: atRisk.length > 0 ? atRisk.map((s) => s.name).slice(0, 2).join(', ') + (atRisk.length > 2 ? '…' : '') : 'All focused',
                                color: atRisk.length > 0 ? 'red' : 'green',
                                icon: atRisk.length > 0 ? '⚠️' : '✅',
                            },
                            {
                                label: 'Highest Distraction',
                                value: sessionMetrics?.peakDistraction?.percentage != null
                                    ? `${sessionMetrics.peakDistraction.percentage}%`
                                    : '—',
                                sub: sessionMetrics?.peakDistraction?.time || 'No data',
                                color: (sessionMetrics?.peakDistraction?.percentage || 0) > 50 ? 'red' : 'orange',
                                icon: '📉',
                            },
                            {
                                label: 'Offline Now',
                                value: offlineCount.toString(),
                                sub: offlineCount === 0 ? 'Everyone connected' : `${offlineCount} student${offlineCount > 1 ? 's' : ''} dropped`,
                                color: offlineCount > 0 ? 'gray' : 'teal',
                                icon: '📡',
                            },
                            {
                                label: 'Fully Focused',
                                value: `${focusedCount} / ${studentArr.length}`,
                                sub: studentArr.length > 0 ? `${Math.round((focusedCount / studentArr.length) * 100)}% of class` : 'No students',
                                color: focusedCount / Math.max(studentArr.length, 1) > 0.7 ? 'green' : 'orange',
                                icon: '🎯',
                            },
                            {
                                label: 'Avg Attention',
                                value: sessionMetrics?.averageAttention != null ? `${sessionMetrics.averageAttention}%` : '—',
                                sub: sessionMetrics?.averageAttention != null ? ((sessionMetrics.averageAttention >= 75 ? 'Strong session' : sessionMetrics.averageAttention >= 50 ? 'Moderate' : 'Needs attention')) : 'No data yet',
                                color: (sessionMetrics?.averageAttention ?? 0) >= 75 ? 'blue' : (sessionMetrics?.averageAttention ?? 0) >= 50 ? 'orange' : 'red',
                                icon: '🧠',
                            },
                            {
                                label: 'Session Duration',
                                value: durationMin != null ? `${durationMin}m` : '—',
                                sub: durationMin != null ? (durationMin < 30 ? 'Short session' : durationMin < 60 ? 'Standard' : 'Extended') : 'No data yet',
                                color: 'violet',
                                icon: '⏱️',
                            },
                            {
                                label: 'Materials Shared',
                                value: notes.length.toString(),
                                sub: notes.length === 0 ? 'No files uploaded' : notes.slice(0, 2).map((n) => n.display_name).join(', '),
                                color: notes.length > 0 ? 'indigo' : 'gray',
                                icon: '📎',
                            },
                        ];

                        return (
                            <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm" mb="xl">
                                {cards.map(card => (
                                    <Paper
                                        key={card.label}
                                        p="md"
                                        radius="xl"
                                        withBorder
                                        style={{ borderColor: 'var(--wg-border-subtle)', position: 'relative', overflow: 'hidden', backgroundColor: 'var(--wg-bg-card)' }}
                                    >
                                        <Box
                                            style={{
                                                position: 'absolute', top: -16, right: -12,
                                                fontSize: rem(48), opacity: 0.1, lineHeight: 1,
                                                pointerEvents: 'none', userSelect: 'none'
                                            }}
                                        >
                                            {card.icon}
                                        </Box>
                                        <Text size="10px" tt="uppercase" fw={800} c="dimmed" style={{ letterSpacing: 1 }}>{card.label}</Text>
                                        <Text size="lg" fw={900} c={`${card.color}.4`} mt={4} style={{ lineHeight: 1.2 }}>{card.value}</Text>
                                        <Text size="xs" c="dimmed" mt={4} lineClamp={1}>{card.sub}</Text>
                                    </Paper>
                                ))}
                            </SimpleGrid>
                        );
                    })()}

                    {/* ── Engagement Flow chart ───────────────────────────── */}
                    <Card radius="xl" withBorder p="xl" style={{ borderColor: 'var(--wg-border-subtle)' }}>
                        <Stack gap="lg">
                            <Group justify="space-between">
                                <Stack gap={0}>
                                    <Title order={3} fw={800} style={{ letterSpacing: -0.5 }}>Engagement Flow</Title>
                                    <Text size="sm" c="dimmed">Real-time attention variance across the session</Text>
                                </Stack>
                                <Group gap="xs">
                                    <Badge variant="dot" color="blue" size="sm">{isLive ? 'Real-time Feed' : 'Attention %'}</Badge>
                                    <Tooltip label="Data derived from pupil tracking and tab activity sensors">
                                        <ThemeIcon variant="transparent" color="gray" size="xs">
                                            <Info size={14} />
                                        </ThemeIcon>
                                    </Tooltip>
                                </Group>
                            </Group>
                            
                            <Box h={300}>
                                <AreaChart
                                    h={300}
                                    data={sessionHistory}
                                    dataKey="time"
                                    series={[{ name: 'score', color: 'blue.5', label: 'Score' }]}
                                    curveType="monotone"
                                    withDots={false}
                                    gridAxis="xy"
                                    withYAxis
                                    yAxisProps={{ domain: [0, 100] }}
                                    withXAxis
                                    tickLine="none"
                                    gridColor="var(--wg-border-subtle)"
                                    areaChartProps={{ 
                                        margin: { top: 10, right: 10, left: -20, bottom: 0 }
                                    }}
                                    tooltipProps={{
                                        content: ({ active, payload, label }) => {
                                            if (active && payload && payload.length) {
                                                return (
                                                    <Paper p="sm" radius="md" withBorder style={{ borderColor: 'var(--wg-border)' }}>
                                                        <Stack gap={4}>
                                                            <Text size="xs" c="dimmed" fw={700} tt="uppercase">{label}</Text>
                                                            <Group gap="xs">
                                                                <Box w={8} h={8} bg="blue.5" style={{ borderRadius: '50%' }} />
                                                                <Text size="sm" fw={800}>{payload[0].value}% Focus</Text>
                                                            </Group>
                                                        </Stack>
                                                    </Paper>
                                                );
                                            }
                                            return null;
                                        }
                                    }}
                                />
                            </Box>
                        </Stack>
                    </Card>
                </Tabs.Panel>

                <Tabs.Panel value="students" pt="xl">
                    <Stack gap="xl">
                        <Group justify="space-between" align="center">
                            <Box>
                                <Title order={2} style={{ letterSpacing: -0.5 }}>Student Performance</Title>
                                <Text size="sm" c="dimmed">Individual engagement and status summary</Text>
                            </Box>
                        </Group>

                        {Object.keys(sessionStudents).length === 0 ? (
                            <Paper p={60} radius="xl" withBorder style={{ textAlign: 'center', borderStyle: 'dashed', borderColor: 'var(--wg-border-subtle)' }}>
                                <Stack align="center" gap="md">
                                    <ThemeIcon size={64} radius="xl" color="gray" variant="light">
                                        <UserMinus size={32} />
                                    </ThemeIcon>
                                    <Title order={3} c="dimmed">No student data discovered</Title>
                                    <Text c="dimmed" size="sm" maw={400} mx="auto">
                                        Engagement data is recorded when students join via the extension during a live session.
                                    </Text>
                                </Stack>
                            </Paper>
                        ) : (
                            <Grid gutter="xl">
                                {Object.values(sessionStudents).sort((a, b) => calculateStudentEngagement(a.id) - calculateStudentEngagement(b.id)).map((student) => {
                                    const score = calculateStudentEngagement(student.id);
                                    let scoreColor = "green.6";
                                    if (score < 50) scoreColor = "red.6";
                                    else if (score < 80) scoreColor = "yellow.6";

                                    return (
                                        <Grid.Col key={student.id} span={{ base: 12, sm: 6, lg: 4, xl: 3 }}>
                                            <Card 
                                                radius="xl" 
                                                withBorder 
                                                p="xl"
                                                onClick={() => onStudentClick(student.id)}
                                                style={{ 
                                                    cursor: 'pointer',
                                                    transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                                                    backgroundColor: 'var(--wg-bg-card)',
                                                    borderColor: 'var(--wg-border-subtle)'
                                                }}
                                                onMouseEnter={(e) => {
                                                    e.currentTarget.style.transform = 'translateY(-4px)';
                                                    e.currentTarget.style.borderColor = 'var(--mantine-color-blue-4)';
                                                    e.currentTarget.style.backgroundColor = 'var(--wg-hover)';
                                                }}
                                                onMouseLeave={(e) => {
                                                    e.currentTarget.style.transform = 'translateY(0)';
                                                    e.currentTarget.style.borderColor = 'var(--wg-border-subtle)';
                                                    e.currentTarget.style.backgroundColor = 'var(--wg-bg-card)';
                                                }}
                                            >
                                                <Group justify="space-between" mb="lg">
                                                    <Group gap="sm">
                                                        <Avatar color="blue" radius="md" size="md">{student.name[0]}</Avatar>
                                                        <Box>
                                                            <Text fw={800} size="sm">{student.name}</Text>
                                                            <Text size="10px" c="dimmed" tt="uppercase" fw={700}>Student ID: {student.id.slice(0, 8)}</Text>
                                                        </Box>
                                                    </Group>
                                                    <Tooltip label="Last recorded status">
                                                        <Badge size="xs" variant="light" color={student.status === 'FOCUSED' ? 'green' : 'red'}>
                                                            {student.status.replace('_', ' ')}
                                                        </Badge>
                                                    </Tooltip>
                                                </Group>

                                                <Stack gap={6}>
                                                    <Group justify="space-between">
                                                        <Text size="xs" c="dimmed" fw={700}>ENGAGEMENT</Text>
                                                        <Text size="xs" fw={800} c={scoreColor}>{score}%</Text>
                                                    </Group>
                                                    <Progress value={score} color={scoreColor} size="xs" radius="xl"  />
                                                </Stack>

                                                <Divider my="md" style={{ opacity: 0.03 }} />
                                                
                                                {isLive && student.status !== 'FOCUSED' && student.status !== 'OFFLINE' ? (
                                                    <Group grow gap="sm" mt="auto" onClick={e => e.stopPropagation()}>
                                                        <Button 
                                                            variant="gradient" 
                                                            gradient={{ from: 'blue', to: 'cyan' }}
                                                            size="xs"
                                                            onClick={() => liveMode!.onNudge(student.id, normalizeMeetingLink(liveMode!.meetingLink), "Focus!")}
                                                        >
                                                            Nudge
                                                        </Button>
                                                        <Button 
                                                            variant="outline" 
                                                            color="gray" 
                                                            size="xs"
                                                            onClick={() => liveMode!.onNudge(student.id, normalizeMeetingLink(liveMode!.meetingLink), "Turn on camera")}
                                                        >
                                                            Cam
                                                        </Button>
                                                    </Group>
                                                ) : isLive && (student.status === 'FOCUSED') ? (
                                                    <Box p="xs" style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.1)', borderRadius: rem(8), textAlign: 'center' }}>
                                                        <Text size="xs" fw={700} c="green.4">STABLE CONNECTION</Text>
                                                    </Box>
                                                ) : (
                                                    <Group justify="center">
                                                        <Text size="10px" fw={700} c="blue.4" tt="uppercase">View Full Timeline</Text>
                                                    </Group>
                                                )}
                                            </Card>
                                        </Grid.Col>
                                    );
                                })}
                            </Grid>
                        )}
                    </Stack>
                </Tabs.Panel>

                <Tabs.Panel value="materials" pt="xl">
                    <Grid gutter="xl">
                        <Grid.Col span={{ base: 12, md: 6 }}>
                            <Card radius="xl" withBorder p="xl" style={{ borderColor: 'var(--wg-border-subtle)', height: '100%' }}>
                                <Group justify="space-between" mb="xl">
                                    <Group gap="md">
                                        <ThemeIcon color="orange" variant="light" size="lg" radius="md">
                                            <FileIcon size={20} />
                                        </ThemeIcon>
                                        <Box>
                                            <Title order={3} fw={800} style={{ letterSpacing: -0.5 }}>Repository</Title>
                                            <Text size="sm" c="dimmed">Manage shared handouts</Text>
                                        </Box>
                                    </Group>
                                    <UnstyledButton component="label" style={{ cursor: 'pointer' }}>
                                        <Tooltip label="Upload file (max 10 MB)">
                                            <Group gap={4}>
                                                {isUploading ? <Loader size="xs" /> : <FilePlus size={14} color={COLOR_WARNING} />}
                                                <Text size="xs" fw={800} c="orange.4" tt="uppercase">
                                                    {isUploading ? '...' : 'Upload'}
                                                </Text>
                                            </Group>
                                        </Tooltip>
                                        <input type="file" style={{ display: 'none' }} onChange={handleFileUpload} disabled={isUploading} />
                                    </UnstyledButton>
                                </Group>

                                <Divider mb="xl" style={{ opacity: 0.05 }} />

                                <Stack gap="sm">
                                    {notes.length > 0 ? notes.map((note) => (
                                        <Card 
                                            key={note.id} 
                                            withBorder 
                                            p="md" 
                                            radius="lg" 
                                            component="a" 
                                            href={`/api/notes/download/${note.id}`} 
                                            style={{ 
                                                cursor: 'pointer', 
                                                transition: 'all 0.2s ease',
                                                borderColor: 'var(--wg-border-subtle)'
                                            }}
                                            onMouseEnter={(e) => {
                                                e.currentTarget.style.backgroundColor = 'var(--wg-hover)';
                                                e.currentTarget.style.borderColor = 'var(--wg-border)';
                                            }}
                                            onMouseLeave={(e) => {
                                                e.currentTarget.style.backgroundColor = '';
                                                e.currentTarget.style.borderColor = 'var(--wg-border-subtle)';
                                            }}
                                        >
                                            <Group gap="md" wrap="nowrap">
                                                <ThemeIcon size="lg" variant="light" color="orange" radius="md">
                                                    <FileIcon size={18} />
                                                </ThemeIcon>
                                                <Box style={{ flex: 1, minWidth: 0 }}>
                                                    <Text size="sm" fw={700} truncate>{note.display_name}</Text>
                                                    <Text size="xs" c="dimmed" mt={2}>{new Date(note.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} • {Math.round(((note as any).size || 0) / 1024)} KB</Text>
                                                </Box>
                                                <Download size={14} color="var(--wg-text-muted)" />
                                            </Group>
                                        </Card>
                                    )) : (
                                        <Center py={40}>
                                            <Stack align="center" gap="xs">
                                                <Text c="dimmed" size="xs">No materials shared yet.</Text>
                                            </Stack>
                                        </Center>
                                    )}
                                </Stack>
                            </Card>
                        </Grid.Col>
                        <Grid.Col span={{ base: 12, md: 6 }}>
                             <Paper p="xl" radius="xl" withBorder style={{ height: '100%', borderColor: 'var(--wg-border-subtle)' }}>
                                <Stack align="center" justify="center" h="100%" gap="md">
                                    <ThemeIcon variant="light" color="orange" size={60} radius="xl">
                                        <BookOpen size={30} />
                                    </ThemeIcon>
                                    <Text fw={700}>Resource Center</Text>
                                    <Text size="sm" c="dimmed" ta="center" maw={280}>
                                        Upload PDFs or documents to the session repository. Students will be able to access these during the live meeting.
                                    </Text>
                                </Stack>
                             </Paper>
                        </Grid.Col>
                    </Grid>
                </Tabs.Panel>

                <Tabs.Panel value="insights" pt="xl">
                    <Card radius="xl" withBorder p="xl" style={{ borderColor: 'var(--wg-border-subtle)' }}>
                        <Group justify="space-between" mb="xl">
                            <Group gap="md">
                                <ThemeIcon color="blue" variant="light" size="lg" radius="md">
                                    <Bot size={24} />
                                </ThemeIcon>
                                <Box>
                                    <Title order={3} fw={800} style={{ letterSpacing: -0.5 }}>EduGazer Insight Bot</Title>
                                    <Text size="sm" c="dimmed">AI-powered pedagogical analysis</Text>
                                </Box>
                            </Group>
                            <Button 
                                onClick={handleGenerateReport} 
                                loading={isGeneratingReport}
                                leftSection={!isGeneratingReport && <Zap size={16} />}
                                variant="light"
                                color="blue"
                                radius="md"
                            >
                                {report ? 'Regenerate Analysis' : 'Analyze Session'}
                            </Button>
                        </Group>

                        <Divider mb="xl" style={{ opacity: 0.05 }} />

                        {report ? (
                            <ScrollArea h={600} offsetScrollbars>
                                <Stack gap="md">
                                    {report.split('\n').map((line, i) => {
                                        const trimmed = line.trim();
                                        if (trimmed.startsWith('#')) {
                                            const level = (trimmed.match(/^#+/) || ['#'])[0].length;
                                            return (
                                                <Title 
                                                    key={i} 
                                                    order={Math.min(Math.max(level, 1), 6) as 1 | 2 | 3 | 4 | 5 | 6} 
                                                    size={level === 1 ? 'h3' : 'h4'} 
                                                    mt={level === 1 ? 'xl' : 'md'} 
                                                    mb="xs" 
                                                    c="blue.4"
                                                    fw={800}
                                                >
                                                    {trimmed.replace(/^#+\s*/, '')}
                                                </Title>
                                            );
                                        }
                                        if (trimmed.startsWith('-') || trimmed.startsWith('*')) {
                                            return (
                                                <Group key={i} gap="sm" align="flex-start" wrap="nowrap">
                                                    <Box w={6} h={6} mt={8} bg="blue.5" style={{ borderRadius: '50%', flexShrink: 0 }} />
                                                    <Text size="md" style={{ flex: 1, lineHeight: 1.6 }}>
                                                        {renderStyledText(trimmed.replace(/^[-*]\s*/, ''))}
                                                    </Text>
                                                </Group>
                                            );
                                        }
                                        if (!trimmed) return <Box key={i} h={10} />;
                                        return (
                                            <Text key={i} size="md" style={{ lineHeight: 1.7 }}>
                                                {renderStyledText(trimmed)}
                                            </Text>
                                        );
                                    })}
                                </Stack>
                            </ScrollArea>
                        ) : (
                            <Paper p={100} radius="xl" withBorder style={{ textAlign: 'center', borderStyle: 'dashed', borderColor: 'var(--wg-border-subtle)' }}>
                                <Stack align="center" gap="sm">
                                    <ThemeIcon size={64} radius="xl" color="blue" variant="light">
                                        <Bot size={32} />
                                    </ThemeIcon>
                                    <Text fw={700} size="lg">No Insight Report Yet</Text>
                                    <Text c="dimmed" size="sm" maw={400} mx="auto">The EduGazer Bot can analyze the session transcript and engagement patterns to provide a pedagogical summary.</Text>
                                    <Button mt="md" variant="subtle" onClick={handleGenerateReport} loading={isGeneratingReport}>Generate Analysis Now</Button>
                                </Stack>
                            </Paper>
                        )}
                    </Card>
                </Tabs.Panel>

                <Tabs.Panel value="transcript" pt="xl">
                    <Stack gap="lg">
                        {/* Transcript Card */}
                        <Card radius="xl" withBorder p="xl" style={{ borderColor: 'var(--wg-border-subtle)' }}>
                            <Group justify="space-between" mb="xl">
                                <Group gap="md">
                                    <ThemeIcon color="teal" variant="light" size="lg" radius="md">
                                        <MessageSquareText size={24} />
                                    </ThemeIcon>
                                    <Box>
                                        <Title order={3} fw={800} style={{ letterSpacing: -0.5 }}>Session Transcript</Title>
                                        <Text size="sm" c="dimmed">Merged from all student captures, deduplicated and time-ordered</Text>
                                    </Box>
                                </Group>
                                <Group gap="sm">
                                    <Badge variant="light" color="teal" size="lg" radius="md">
                                        {transcript.length} chunks
                                    </Badge>
                                    {transcript.length > 0 && (
                                        <Button
                                            variant="light"
                                            color="violet"
                                            radius="md"
                                            leftSection={!isSummarizing && <Sparkles size={16} />}
                                            loading={isSummarizing}
                                            onClick={handleSummarizeTranscript}
                                        >
                                            {transcriptSummary ? 'Re-Summarize' : 'AI Summary'}
                                        </Button>
                                    )}
                                </Group>
                            </Group>

                            {transcript.length === 0 ? (
                                <Paper p={80} radius="xl" withBorder style={{ textAlign: 'center', borderStyle: 'dashed', borderColor: 'var(--wg-border-subtle)' }}>
                                    <Stack align="center" gap="sm">
                                        <ThemeIcon size={56} radius="xl" color="teal" variant="light">
                                            <MessageSquareText size={28} />
                                        </ThemeIcon>
                                        <Text fw={700} size="lg">No Transcript Yet</Text>
                                        <Text c="dimmed" size="sm" maw={400} mx="auto">
                                            Transcripts are captured automatically when students have Google Meet's live captions enabled.
                                        </Text>
                                    </Stack>
                                </Paper>
                            ) : (
                                <ScrollArea h={500} offsetScrollbars>
                                    <Stack gap={4}>
                                        {transcript.map((chunk, i) => {
                                            const time = new Date(chunk.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
                                            const speakerColors = ['teal', 'blue', 'violet', 'indigo', 'cyan', 'grape'];
                                            const colorIdx = Math.abs(chunk.speaker.split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % speakerColors.length;
                                            const color = speakerColors[colorIdx];

                                            return (
                                                <Group key={i} gap="sm" align="flex-start" wrap="nowrap" py={6} px="sm" style={{ borderRadius: 8 }}
                                                    onMouseEnter={(e: React.MouseEvent<HTMLDivElement>) => { e.currentTarget.style.background = 'var(--wg-hover)'; }}
                                                    onMouseLeave={(e: React.MouseEvent<HTMLDivElement>) => { e.currentTarget.style.background = 'transparent'; }}
                                                >
                                                    <Text size="xs" c="dimmed" style={{ flexShrink: 0, fontFamily: 'monospace', width: 70 }} mt={2}>
                                                        {time}
                                                    </Text>
                                                    <Badge size="xs" color={color} variant="light" radius="sm" style={{ flexShrink: 0, minWidth: 70 }}>
                                                        {chunk.speaker}
                                                    </Badge>
                                                    <Text size="sm" style={{ flex: 1, lineHeight: 1.5 }}>{chunk.text}</Text>
                                                </Group>
                                            );
                                        })}
                                    </Stack>
                                </ScrollArea>
                            )}
                        </Card>

                        {/* AI Summary Card */}
                        {transcriptSummary && (
                            <Card radius="xl" withBorder p="xl" style={{ borderColor: 'var(--wg-border-subtle)' }}>
                                <Group gap="md" mb="xl">
                                    <ThemeIcon color="violet" variant="light" size="lg" radius="md">
                                        <Sparkles size={24} />
                                    </ThemeIcon>
                                    <Box>
                                        <Title order={3} fw={800} style={{ letterSpacing: -0.5 }}>AI Transcript Summary</Title>
                                        <Text size="sm" c="dimmed">Generated from {transcript.length} transcript chunks</Text>
                                    </Box>
                                </Group>
                                <Divider mb="xl" style={{ opacity: 0.05 }} />
                                <ScrollArea h={500} offsetScrollbars>
                                    <Stack gap="md">
                                        {transcriptSummary.split('\n').map((line, i) => {
                                            const trimmed = line.trim();
                                            if (trimmed.startsWith('#')) {
                                                const level = (trimmed.match(/^#+/) || ['#'])[0].length;
                                                return (
                                                    <Title
                                                        key={i}
                                                        order={Math.min(Math.max(level, 1), 6) as 1 | 2 | 3 | 4 | 5 | 6}
                                                        size={level === 1 ? 'h3' : 'h4'}
                                                        mt={level === 1 ? 'xl' : 'md'}
                                                        mb="xs"
                                                        c="violet.4"
                                                        fw={800}
                                                    >
                                                        {trimmed.replace(/^#+\s*/, '')}
                                                    </Title>
                                                );
                                            }
                                            if (trimmed.startsWith('-') || trimmed.startsWith('*')) {
                                                return (
                                                    <Group key={i} gap="sm" align="flex-start" wrap="nowrap">
                                                        <Box w={6} h={6} mt={8} bg="violet.5" style={{ borderRadius: '50%', flexShrink: 0 }} />
                                                        <Text size="md" style={{ flex: 1, lineHeight: 1.6 }}>
                                                            {renderStyledText(trimmed.replace(/^[-*]\s*/, ''))}
                                                        </Text>
                                                    </Group>
                                                );
                                            }
                                            if (!trimmed) return <Box key={i} h={10} />;
                                            return (
                                                <Text key={i} size="md" style={{ lineHeight: 1.7 }}>
                                                    {renderStyledText(trimmed)}
                                                </Text>
                                            );
                                        })}
                                    </Stack>
                                </ScrollArea>
                            </Card>
                        )}
                    </Stack>
                </Tabs.Panel>

                <Tabs.Panel value="timeline" pt="xl">
                    <Card radius="xl" withBorder p="xl" style={{ borderColor: 'var(--wg-border-subtle)' }}>
                        <Group justify="space-between" mb="xl">
                            <Stack gap={0}>
                                <Title order={3} fw={800} style={{ letterSpacing: -0.5 }}>Session Timeline</Title>
                                <Text size="sm" c="dimmed">Chronological log of every event in this session</Text>
                            </Stack>
                            <Badge variant="light" color="violet" size="lg" radius="md">
                                {timeline.length} events
                            </Badge>
                        </Group>

                        {timeline.length === 0 ? (
                            <Paper p={80} radius="xl" withBorder style={{ textAlign: 'center', borderStyle: 'dashed', borderColor: 'var(--wg-border-subtle)' }}>
                                <Stack align="center" gap="sm">
                                    <ThemeIcon size={56} radius="xl" color="violet" variant="light">
                                        <ListOrdered size={28} />
                                    </ThemeIcon>
                                    <Text fw={700} size="lg">No Timeline Events</Text>
                                    <Text c="dimmed" size="sm">Events are recorded as students interact with the session.</Text>
                                </Stack>
                            </Paper>
                        ) : (
                            <ScrollArea h={560} offsetScrollbars>
                                <Stack gap={0}>
                                    {timeline.map((entry, i: number) => {
                                        const catConfig: Record<string, { color: string; label: string; icon: React.ReactNode }> = {
                                            system:   { color: 'gray',   label: 'System',   icon: <Activity size={13} /> },
                                            student:  { color: 'teal',   label: 'Student',  icon: <Users size={13} /> },
                                            material: { color: 'blue',   label: 'Material', icon: <FileText size={13} /> },
                                            chat:     { color: 'indigo', label: 'Chat',     icon: <Share2 size={13} /> },
                                            nudge:    { color: 'orange', label: 'Nudge',    icon: <Zap size={13} /> },
                                            focus:    { color: 'red',    label: 'Focus',    icon: <AlertCircle size={13} /> },
                                        };
                                        const cfg = catConfig[entry.category] || catConfig.system;
                                        const isLast = i === timeline.length - 1;
                                        const ts = new Date(entry.timestamp);
                                        const timeStr = ts.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

                                        return (
                                            <Group key={i} align="flex-start" gap="md" wrap="nowrap">
                                                {/* timeline spine */}
                                                <Stack align="center" gap={0} style={{ flexShrink: 0, width: 36 }}>
                                                    <ThemeIcon size={32} radius="xl" color={cfg.color} variant="light" style={{ zIndex: 1 }}>
                                                        {cfg.icon}
                                                    </ThemeIcon>
                                                    {!isLast && (
                                                        <Box w={2} style={{ flex: 1, minHeight: 32, background: 'var(--wg-border-subtle)' }} mt={2} />
                                                    )}
                                                </Stack>

                                                {/* event card */}
                                                <Paper
                                                    p="sm"
                                                    radius="lg"
                                                    withBorder
                                                    style={{ borderColor: 'var(--wg-border-subtle)', flex: 1, marginBottom: isLast ? 0 : rem(12) }}
                                                >
                                                    <Group justify="space-between" wrap="nowrap" align="flex-start">
                                                        <Stack gap={2}>
                                                            <Group gap="xs" wrap="nowrap">
                                                                <Badge size="xs" color={cfg.color} variant="light" radius="sm">{cfg.label}</Badge>
                                                                <Text size="sm" fw={600}>{entry.actor}</Text>
                                                            </Group>
                                                            <Text size="sm" c="dimmed" style={{ lineHeight: 1.5 }}>{entry.description}</Text>
                                                        </Stack>
                                                        <Text size="xs" c="dimmed" style={{ flexShrink: 0, whiteSpace: 'nowrap' }} mt={2}>
                                                            {timeStr}
                                                        </Text>
                                                    </Group>
                                                </Paper>
                                            </Group>
                                        );
                                    })}
                                </Stack>
                            </ScrollArea>
                        )}
                    </Card>
                </Tabs.Panel>
            </Tabs>

        </Stack>
    );
}
