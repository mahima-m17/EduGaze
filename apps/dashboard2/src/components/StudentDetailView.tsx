import { useState, useEffect } from 'react';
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
    Tabs,
    Timeline,
    ScrollArea,
    Loader,
    UnstyledButton,
    Paper,
    SimpleGrid
} from '@mantine/core';
import { AreaChart } from '@mantine/charts';
import { ArrowLeft, TrendingUp, Eye, Clock, Bell, User, Calendar, Activity, MessageSquare, Video, ShieldAlert } from 'lucide-react';

import type { SessionStudent, StudentProfile, StudentTimelineData, StudentEvent, SessionHistoryEntry } from '../types';
import { COLOR_SUCCESS, COLOR_DANGER, COLOR_PRIMARY } from '../colors';

interface StudentDetailViewProps {
    sessionId: string;
    studentId: string;
    onBack: () => void;
    onNudge: (studentId: string, sessionId: string, message?: string) => void;
    chats: { studentId: string; sender: string; text: string; timestamp: number }[];
}

export function StudentDetailView({ sessionId, studentId, onBack, onNudge, chats }: StudentDetailViewProps) {
    const [studentData, setStudentData] = useState<SessionStudent | null>(null);
    const [timeline, setTimeline] = useState<StudentTimelineData | null>(null);
    const [events, setEvents] = useState<StudentEvent[]>([]);
    const [profile, setProfile] = useState<StudentProfile | null>(null);
    const [studentHistory, setStudentHistory] = useState<SessionHistoryEntry[]>([]);
    const [loading, setLoading] = useState(true);
    const [fetchError, setFetchError] = useState<string | null>(null);

    useEffect(() => {
        setLoading(true);
        const fetchAll = async () => {
            try {
                // Parallel fetches for all independent data
                const [initRes, profileRes, historyRes, timelineRes, eventsRes] = await Promise.all([
                    fetch(`/api/session/init?link=${sessionId}`).then(res => res.json()),
                    fetch(`/api/student/${studentId}/profile`).then(res => res.json()),
                    fetch(`/api/student/${studentId}/history`).then(res => res.json()),
                    fetch(`/api/session/${sessionId}/student/${studentId}/timeline`).then(res => res.json()),
                    fetch(`/api/session/${sessionId}/student/${studentId}/events`).then(res => res.json())
                ]);

                if (initRes.students && initRes.students[studentId]) {
                    setStudentData(initRes.students[studentId]);
                } else {
                    setStudentData({ name: 'Student ' + studentId.slice(-4), status: 'FOCUSED', id: studentId, focusScore: 0 });
                }
                setProfile(profileRes);
                setStudentHistory(historyRes);
                setTimeline(timelineRes);
                setEvents(eventsRes);
            } catch (err) {
                console.error(err);
                setFetchError("Failed to load student data. Please try again.");
            } finally {
                setLoading(false);
            }
        };

        fetchAll();
    }, [sessionId, studentId]);

    const sendNotification = (msg: string) => {
        onNudge(studentId, sessionId, msg);
    };

    if (loading || !studentData) {
        return (
            <Stack align="center" justify="center" h={400} gap="md">
                <Loader color="blue" size="lg" />
                <Text c="dimmed">Synchronizing student data...</Text>
            </Stack>
        );
    }

    if (fetchError) {
        return (
            <Stack align="center" justify="center" h={400} gap="md">
                <Text c="red" fw={700}>Error</Text>
                <Text c="dimmed" ta="center" maw={400}>{fetchError}</Text>
                <Button variant="light" onClick={onBack}>Go Back</Button>
            </Stack>
        );
    }

    const combinedTimeline = [...events, ...chats].sort((a, b) => b.timestamp - a.timestamp);

    return (
        <Stack gap="xl" className="fade-in-up">
            <UnstyledButton onClick={onBack} style={{ width: 'fit-content' }}>
                <Group gap={8}>
                    <ArrowLeft size={16} color="var(--wg-text-muted)" />
                    <Text size="sm" c="dimmed" fw={600}>Back to Session</Text>
                </Group>
            </UnstyledButton>

            <Box style={{ 
                position: 'relative', 
                borderRadius: rem(32), 
                overflow: 'hidden',
                background: 'linear-gradient(135deg, var(--wg-gradient-start) 0%, var(--wg-bg) 100%)',
                border: '1px solid var(--wg-border-subtle)',
                padding: rem(50)
            }}>
                <Box style={{ 
                    position: 'absolute', 
                    top: -100, 
                    right: -100, 
                    width: 400, 
                    height: 400, 
                    background: 'radial-gradient(circle, rgba(59, 130, 246, 0.1) 0%, transparent 70%)',
                    filter: 'blur(60px)',
                    zIndex: 0
                }} />

                <Group justify="space-between" align="center" style={{ position: 'relative', zIndex: 1 }}>
                    <Group gap="xl">
                        <Box style={{ position: 'relative' }}>
                            <Avatar 
                                size={120} 
                                radius={32} 
                                color="blue"
                                style={{ 
                                    border: '4px solid rgba(59, 130, 246, 0.2)',
                                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)'
                                }}
                            >
                                <Box style={{ fontSize: rem(48), fontWeight: 900 }}>{studentData.name[0]}</Box>
                            </Avatar>
                            <Box style={{ 
                                position: 'absolute', 
                                bottom: -5, 
                                right: -5, 
                                width: 28, 
                                height: 28, 
                                backgroundColor: studentData.status === 'FOCUSED' ? COLOR_SUCCESS : COLOR_DANGER,
                                borderRadius: '50%',
                                border: `4px solid var(--wg-bg)`,
                                boxShadow: '0 0 15px rgba(16, 185, 129, 0.3)'
                            }} />
                        </Box>
                        
                        <Stack gap={4}>
                            <Group gap="md">
                                <Title order={1} style={{ fontSize: rem(48), fontWeight: 900, letterSpacing: rem(-2) }}>
                                    {studentData.name}
                                </Title>
                                <Badge 
                                    size="lg" 
                                    radius="sm" 
                                    variant="filled" 
                                    color={studentData.status === 'FOCUSED' ? 'green.6' : 'red.6'}
                                    style={{ fontWeight: 800 }}
                                >
                                    {studentData.status.replace('_', ' ')}
                                </Badge>
                            </Group>
                            <Group gap="xl" mt="xs">
                                <Group gap={8}>
                                    <User size={16} color="var(--wg-text-muted)" />
                                    <Text size="sm" c="dimmed" fw={600}>Student ID:</Text>
                                    <Text size="sm" ff="monospace" c="blue.4" fw={700}>{studentId.slice(-12)}</Text>
                                </Group>
                                <Group gap={8}>
                                    <ShieldAlert size={16} color="var(--wg-text-muted)" />
                                    <Text size="sm" c="dimmed" fw={600}>Compliance:</Text>
                                    <Text size="sm" c="green.4" fw={700}>Standard</Text>
                                </Group>
                            </Group>
                        </Stack>
                    </Group>

                    <Group gap="md">
                        <Button 
                            leftSection={<Bell size={18} />} 
                            size="lg" 
                            radius="xl"
                            variant="gradient"
                            gradient={{ from: 'blue.6', to: 'cyan.6' }}
                            onClick={() => sendNotification("Focus!")}
                            style={{ boxShadow: '0 10px 20px rgba(59, 130, 246, 0.2)' }}
                        >
                            Nudge Student
                        </Button>
                        <Button 
                            variant="light" 
                            color="orange" 
                            size="lg" 
                            radius="xl"
                            leftSection={<Video size={18} />}
                            onClick={() => sendNotification("Turn on camera")}
                        >
                            Request Cam
                        </Button>
                    </Group>
                </Group>
            </Box>

            <Grid grow gutter="xl">
                <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
                    <Card p="xl" radius="xl" withBorder style={{ 
                        borderColor: 'var(--wg-border-subtle)',
                        transition: 'all 0.2s ease'
                    }} onMouseEnter={(e) => {
                        e.currentTarget.style.transform = 'translateY(-4px)';
                        e.currentTarget.style.borderColor = 'rgba(16, 185, 129, 0.3)';
                    }} onMouseLeave={(e) => {
                        e.currentTarget.style.transform = 'translateY(0)';
                        e.currentTarget.style.borderColor = 'var(--wg-border-subtle)';
                    }}>
                        <Group justify="space-between" mb="xs">
                            <Text size="xs" c="dimmed" fw={800} tt="uppercase" style={{ letterSpacing: 1 }}>Real-time Focus</Text>
                            <ThemeIcon variant="light" color={studentData.status === 'FOCUSED' ? 'green' : 'red'} radius="md">
                                <Activity size={14} />
                            </ThemeIcon>
                        </Group>
                        <Text size={rem(28)} fw={900} mt={4} c={studentData.status === 'FOCUSED' ? 'green.4' : 'red.4'}>
                            {studentData.status.replace('_', ' ')}
                        </Text>
                        <TrendingUp size={48} style={{ position: 'absolute', right: -10, bottom: -10, opacity: 0.05, color: COLOR_SUCCESS }} />
                    </Card>
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
                    <Card p="xl" radius="xl" withBorder style={{ 
                        borderColor: 'var(--wg-border-subtle)',
                        transition: 'all 0.2s ease'
                    }} onMouseEnter={(e) => {
                        e.currentTarget.style.transform = 'translateY(-4px)';
                        e.currentTarget.style.borderColor = 'rgba(59, 130, 246, 0.3)';
                    }} onMouseLeave={(e) => {
                        e.currentTarget.style.transform = 'translateY(0)';
                        e.currentTarget.style.borderColor = 'var(--wg-border-subtle)';
                    }}>
                        <Group justify="space-between" mb="xs">
                            <Text size="xs" c="dimmed" fw={800} tt="uppercase" style={{ letterSpacing: 1 }}>Engagement</Text>
                            <ThemeIcon variant="light" color="blue" radius="md">
                                <Eye size={14} />
                            </ThemeIcon>
                        </Group>
                        <Text size={rem(28)} fw={900} mt={4} c="blue.4">
                            {profile ? `${profile.lifetimeEngagement}%` : '--'}
                        </Text>
                        <Eye size={48} style={{ position: 'absolute', right: -10, bottom: -10, opacity: 0.05, color: COLOR_PRIMARY }} />
                    </Card>
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
                    <Card p="xl" radius="xl" withBorder style={{ 
                        borderColor: 'var(--wg-border-subtle)',
                        transition: 'all 0.2s ease'
                    }} onMouseEnter={(e) => {
                        e.currentTarget.style.transform = 'translateY(-4px)';
                        e.currentTarget.style.borderColor = 'rgba(148, 163, 184, 0.3)';
                    }} onMouseLeave={(e) => {
                        e.currentTarget.style.transform = 'translateY(0)';
                        e.currentTarget.style.borderColor = 'var(--wg-border-subtle)';
                    }}>
                        <Group justify="space-between" mb="xs">
                            <Text size="xs" c="dimmed" fw={800} tt="uppercase" style={{ letterSpacing: 1 }}>Total Sessions</Text>
                            <ThemeIcon variant="light" color="gray" radius="md">
                                <Clock size={14} />
                            </ThemeIcon>
                        </Group>
                        <Text size={rem(28)} fw={900} mt={4} >
                            {profile ? profile.totalSessions : '--'}
                        </Text>
                        <Clock size={48} style={{ position: 'absolute', right: -10, bottom: -10, opacity: 0.05, color: 'var(--mantine-color-dimmed)' }} />
                    </Card>
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
                    <Card p="xl" radius="xl" withBorder style={{ 
                        borderColor: 'var(--wg-border-subtle)',
                        transition: 'all 0.2s ease'
                    }} onMouseEnter={(e) => {
                        e.currentTarget.style.transform = 'translateY(-4px)';
                        e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.3)';
                    }} onMouseLeave={(e) => {
                        e.currentTarget.style.transform = 'translateY(0)';
                        e.currentTarget.style.borderColor = 'var(--wg-border-subtle)';
                    }}>
                        <Group justify="space-between" mb="xs">
                            <Text size="xs" c="dimmed" fw={800} tt="uppercase" style={{ letterSpacing: 1 }}>Distractions</Text>
                            <ThemeIcon variant="light" color="red" radius="md">
                                <Bell size={14} />
                            </ThemeIcon>
                        </Group>
                        <Text size={rem(28)} fw={900} mt={4} c="red.4">
                            {profile ? profile.totalNudges : '--'}
                        </Text>
                        <Bell size={48} style={{ position: 'absolute', right: -10, bottom: -10, opacity: 0.05, color: COLOR_DANGER }} />
                    </Card>
                </Grid.Col>
            </Grid>

            <Tabs defaultValue="pulse" radius="md">
                <Tabs.List mb="xl">
                    <Tabs.Tab value="pulse" leftSection={<Activity size={16} />}>Focus Pulse</Tabs.Tab>
                    <Tabs.Tab value="log" leftSection={<MessageSquare size={16} />}>Event Log</Tabs.Tab>
                    <Tabs.Tab value="history" leftSection={<Calendar size={16} />}>Historical</Tabs.Tab>
                </Tabs.List>

                <Tabs.Panel value="pulse">
                    <Card radius="lg" withBorder p={40} >
                        <Group justify="space-between" mb="xl">
                            <Box>
                                <Title order={3}>Engagement Intensity</Title>
                                <Text c="dimmed" size="sm">Visualizing attention flow for the current session</Text>
                            </Box>
                            <Badge variant="dot" color="green" size="lg">Synchronized</Badge>
                        </Group>
                        {(timeline?.aggregated?.length ?? 0) > 0 ? (
                            <Box h={300}>
                                <AreaChart
                                    h={300}
                                    data={timeline!.aggregated!}
                                    dataKey="time"
                                    series={[{ name: 'focusScore', color: 'green.6', label: 'Focus Score' }]}
                                    curveType="monotone"
                                    withDots={false}
                                    gridAxis="y"
                                    yAxisProps={{ domain: [0, 100], hide: false, tickLine: false, axisLine: false }}
                                    xAxisProps={{ hide: true }}
                                    gridColor="var(--wg-border-subtle)"
                                    tooltipProps={{
                                        content: ({ active, payload, label }) => {
                                            if (active && payload && payload.length) {
                                                return (
                                                    <Paper p="sm" radius="md" withBorder style={{ borderColor: 'var(--wg-border)' }}>
                                                        <Stack gap={4}>
                                                            <Text size="xs" c="dimmed" fw={700} tt="uppercase">{label}</Text>
                                                            <Group gap="xs">
                                                                <Box w={8} h={8} bg="green.6" style={{ borderRadius: '50%' }} />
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
                        ) : (
                            <Box h={300}  style={{ borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <Text c="dimmed">Waiting for initial session data flow...</Text>
                            </Box>
                        )}
                    </Card>
                </Tabs.Panel>

                <Tabs.Panel value="log">
                    <Stack gap="lg">
                        {/* Mic / Camera summary mini-cards */}
                        {(() => {
                            const micMutes   = events.filter((e) => e.type === 'MIC_MUTED').length;
                            const micUnmutes = events.filter((e) => e.type === 'MIC_UNMUTED').length;
                            const camOffs    = events.filter((e) => e.type === 'CAM_OFF').length;
                            const camOns     = events.filter((e) => e.type === 'CAM_ON').length;
                            const summaries = [
                                { label: 'Times Muted', value: micMutes, icon: '🔇', color: micMutes > 5 ? 'red' : 'orange' },
                                { label: 'Times Unmuted', value: micUnmutes, icon: '🎙️', color: 'teal' },
                                { label: 'Camera Off', value: camOffs, icon: '📷', color: camOffs > 3 ? 'red' : 'orange' },
                                { label: 'Camera On', value: camOns, icon: '🎥', color: 'green' },
                            ];
                            return (
                                <SimpleGrid cols={4} spacing="sm">
                                    {summaries.map(s => (
                                        <Paper key={s.label} p="sm" radius="lg" withBorder  style={{ borderColor: 'var(--wg-border-subtle)', textAlign: 'center' }}>
                                            <Text size="xl" mb={4}>{s.icon}</Text>
                                            <Text size={rem(22)} fw={900} c={`${s.color}.4`}>{s.value}</Text>
                                            <Text size="10px" tt="uppercase" fw={700} c="dimmed" style={{ letterSpacing: 1 }}>{s.label}</Text>
                                        </Paper>
                                    ))}
                                </SimpleGrid>
                            );
                        })()}

                        {/* Full event log */}
                        <Card radius="lg" withBorder p={0} >
                            <Box p="xl" style={{ borderBottom: '1px solid var(--wg-border-subtle)' }}>
                                <Title order={3}>Session Event Log</Title>
                            </Box>
                            <ScrollArea h={460} p="xl">
                                <Timeline active={combinedTimeline.length} bulletSize={32} lineWidth={3}>
                                    {combinedTimeline.map((item, idx) => {
                                        // Determine icon, color, label per event type
                                        const ev = item as any;
                                        let color = 'green';
                                        let label = ev.type;
                                        let description = `System detected: ${ev.type}`;
                                        let icon = <Activity size={14} />;

                                        if (ev.text) {
                                            color = 'blue'; label = 'Discussion';
                                            description = ev.text;
                                            icon = <MessageSquare size={14} />;
                                        } else if (ev.type === 'MIC_MUTED') {
                                            color = 'orange'; label = 'Mic Muted'; description = 'Student muted their microphone.'; icon = <span style={{ fontSize: 12 }}>🔇</span>;
                                        } else if (ev.type === 'MIC_UNMUTED') {
                                            color = 'teal'; label = 'Mic On'; description = 'Student turned on their microphone.'; icon = <span style={{ fontSize: 12 }}>🎙️</span>;
                                        } else if (ev.type === 'CAM_OFF') {
                                            color = 'red'; label = 'Camera Off'; description = 'Student turned off their camera.'; icon = <span style={{ fontSize: 12 }}>📷</span>;
                                        } else if (ev.type === 'CAM_ON') {
                                            color = 'green'; label = 'Camera On'; description = 'Student turned on their camera.'; icon = <span style={{ fontSize: 12 }}>🎥</span>;
                                        } else if (ev.type === 'DISTRACTED') {
                                            color = 'red'; label = 'Distracted'; description = 'Focus lost — student left the meeting tab or looked away.';
                                        } else if (ev.type === 'FOCUSED') {
                                            color = 'green'; label = 'Focused'; description = 'Student returned to active attention.';
                                        } else if (ev.type === 'NO_FACE') {
                                            color = 'yellow'; label = 'No Face'; description = 'No face detected in camera frame.';
                                        } else if (ev.type === 'NUDGE') {
                                            color = 'blue'; label = 'Nudged'; description = 'Teacher sent a focus nudge to this student.';
                                        }

                                        return (
                                            <Timeline.Item
                                                key={idx}
                                                bullet={
                                                    <ThemeIcon size={24} radius="xl" color={color} variant="light">
                                                        {icon}
                                                    </ThemeIcon>
                                                }
                                                title={
                                                    <Group justify="space-between">
                                                        <Text fw={800} size="sm">{label}</Text>
                                                        <Text size="10px" c="dimmed" fw={700}>{new Date(item.timestamp).toLocaleTimeString()}</Text>
                                                    </Group>
                                                }
                                            >
                                                <Text size="sm" c={ev.text ? 'blue.4' : 'gray.4'} style={{ lineHeight: 1.6 }}>
                                                    {description}
                                                </Text>
                                            </Timeline.Item>
                                        );
                                    })}
                                    {combinedTimeline.length === 0 && (
                                        <Stack align="center" py={60} gap="sm">
                                            <Activity size={32} style={{ opacity: 0.1 }} />
                                            <Text size="sm" c="dimmed">No telemetry events recorded for this session.</Text>
                                        </Stack>
                                    )}
                                </Timeline>
                            </ScrollArea>
                        </Card>
                    </Stack>
                </Tabs.Panel>


                <Tabs.Panel value="history">
                    {studentHistory && studentHistory.length > 0 ? (() => {
                        // Chronological order (oldest → newest) for trend chart
                        const ordered = [...studentHistory].reverse();
                        const scores = ordered.map((s) => s.engagementScore);
                        const avg = Math.round(scores.reduce((a: number, b: number) => a + b, 0) / scores.length);
                        const first = scores[0];
                        const last = scores[scores.length - 1];
                        const delta = last - first;
                        const best = Math.max(...scores);
                        // Streak: consecutive sessions with score ≥ 70 from most recent
                        let streak = 0;
                        for (let i = scores.length - 1; i >= 0; i--) {
                            if (scores[i] >= 70) streak++; else break;
                        }
                        const trendColor = delta >= 10 ? 'green' : delta >= 0 ? 'teal' : delta >= -10 ? 'orange' : 'red';
                        const trendEmoji = delta >= 10 ? '🚀' : delta >= 0 ? '📈' : delta >= -10 ? '📉' : '⚠️';
                        const chartData = ordered.map((s, i: number) => ({
                            session: `#${i + 1}`,
                            date: s.date,
                            score: s.engagementScore
                        }));

                        return (
                            <Stack gap="xl">
                                {/* Trend stats row */}
                                <Grid gutter="md">
                                    {[
                                        { label: 'Trend', value: `${delta >= 0 ? '+' : ''}${delta}%`, sub: `vs. first session`, color: trendColor, icon: trendEmoji },
                                        { label: 'Average Score', value: `${avg}%`, sub: `across ${scores.length} sessions`, color: 'blue', icon: '📊' },
                                        { label: 'Best Session', value: `${best}%`, sub: ordered[scores.indexOf(best)]?.date || '', color: 'green', icon: '🏆' },
                                        { label: 'Focus Streak', value: `${streak}`, sub: streak === 1 ? 'session ≥70%' : 'sessions ≥70%', color: streak >= 3 ? 'green' : 'orange', icon: '🔥' },
                                    ].map(stat => (
                                        <Grid.Col key={stat.label} span={{ base: 6, md: 3 }}>
                                            <Card p="lg" radius="xl" withBorder  style={{ borderColor: 'var(--wg-border-subtle)' }}>
                                                <Text size="xs" c="dimmed" fw={800} tt="uppercase" style={{ letterSpacing: 1 }}>{stat.label}</Text>
                                                <Group gap="xs" align="baseline" mt={4}>
                                                    <Text size={rem(28)} fw={900} c={`${stat.color}.4`}>{stat.value}</Text>
                                                    <Text size="xl">{stat.icon}</Text>
                                                </Group>
                                                <Text size="xs" c="dimmed" mt={2}>{stat.sub}</Text>
                                            </Card>
                                        </Grid.Col>
                                    ))}
                                </Grid>

                                {/* Trend chart */}
                                <Card radius="xl" withBorder p="xl"  style={{ borderColor: 'var(--wg-border-subtle)' }}>
                                    <Group justify="space-between" mb="xl">
                                        <Stack gap={0}>
                                            <Title order={4} fw={800}>Engagement Trend</Title>
                                            <Text c="dimmed" size="sm">Focus score across all recorded sessions</Text>
                                        </Stack>
                                        <Badge variant="light" color={trendColor} size="lg" radius="md">
                                            {delta >= 0 ? '↑ Improving' : '↓ Declining'}
                                        </Badge>
                                    </Group>
                                    <AreaChart
                                        h={240}
                                        data={chartData}
                                        dataKey="session"
                                        series={[{ name: 'score', color: `${trendColor}.5`, label: 'Focus Score' }]}
                                        curveType="monotone"
                                        withDots={true}
                                        gridAxis="y"
                                        yAxisProps={{ domain: [0, 100], tickLine: false, axisLine: false }}
                                        gridColor="var(--wg-border-subtle)"
                                        tooltipProps={{
                                            content: ({ active, payload, label }) => {
                                                if (active && payload && payload.length) {
                                                    const entry = chartData.find((c) => c.session === label);
                                                    return (
                                                        <Paper p="sm" radius="md" withBorder style={{ borderColor: 'var(--wg-border)' }}>
                                                            <Text size="xs" c="dimmed" fw={700}>{entry?.date || label}</Text>
                                                            <Text size="sm" fw={900} c={`${trendColor}.4`}>{payload[0].value}% Focus</Text>
                                                        </Paper>
                                                    );
                                                }
                                                return null;
                                            }
                                        }}
                                    />
                                </Card>

                                {/* Session table */}
                                <Card radius="xl" withBorder p={0}  style={{ borderColor: 'var(--wg-border-subtle)' }}>
                                    <Box p="lg" style={{ borderBottom: '1px solid var(--wg-border-subtle)' }}>
                                        <Title order={5} fw={800}>Session History</Title>
                                    </Box>
                                    <ScrollArea h={280}>
                                        {[...studentHistory].map((s, idx: number) => {
                                            const prevScore = idx < studentHistory.length - 1 ? studentHistory[idx + 1]?.engagementScore : null;
                                            const sessionDelta = prevScore !== null ? s.engagementScore - prevScore : null;
                                            return (
                                                <Box key={idx} p="md" style={{ borderBottom: idx < studentHistory.length - 1 ? '1px solid rgba(255,255,255,0.04)' : 'none' }}>
                                                    <Group justify="space-between">
                                                        <Group gap="md">
                                                            <ThemeIcon
                                                                size={36} radius="lg"
                                                                color={s.engagementScore > 75 ? 'green' : s.engagementScore > 50 ? 'orange' : 'red'}
                                                                variant="light"
                                                            >
                                                                <Calendar size={16} />
                                                            </ThemeIcon>
                                                            <Stack gap={0}>
                                                                <Text size="sm" fw={700} >{s.date}</Text>
                                                                <Text size="xs" c="dimmed" truncate maw={220}>{s.name || s.meeting_link}</Text>
                                                            </Stack>
                                                        </Group>
                                                        <Group gap="lg">
                                                            {sessionDelta !== null && (
                                                                <Text size="xs" fw={700} c={sessionDelta >= 0 ? 'green.4' : 'red.4'}>
                                                                    {sessionDelta >= 0 ? `+${sessionDelta}` : sessionDelta}%
                                                                </Text>
                                                            )}
                                                            <Text fw={800} size="sm" c={s.engagementScore > 75 ? 'green.4' : s.engagementScore > 50 ? 'orange.4' : 'red.4'}>
                                                                {s.engagementScore}%
                                                            </Text>
                                                        </Group>
                                                    </Group>
                                                </Box>
                                            );
                                        })}
                                    </ScrollArea>
                                </Card>
                            </Stack>
                        );
                    })() : (
                        <Stack align="center" py={100} gap="md">
                            <TrendingUp size={48} style={{ opacity: 0.1 }} />
                            <Text c="dimmed">No historical data yet — trend will appear after multiple sessions.</Text>
                        </Stack>
                    )}
                </Tabs.Panel>
            </Tabs>
        </Stack>
    );
}
