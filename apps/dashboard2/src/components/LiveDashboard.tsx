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
    Alert,
    Avatar,
    ThemeIcon
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { AreaChart } from '@mantine/charts';
import { AlertTriangle, Link as LinkIcon, Users, Activity, Target, Zap, Waves, TrendingUp } from 'lucide-react';
import { normalizeMeetingLink } from '../utils/shared';
import type { Student } from '../types';
import { COLOR_SUCCESS, COLOR_WARNING, COLOR_DANGER, COLOR_PRIMARY } from '../colors';

interface LiveDashboardProps {
    meetingLink: string;
    rawLink?: string;
    wgtok?: string;
    sessionName?: string;
    serverUrl?: string;
    students: Record<string, Student>;
    history: { time: string, score: number }[];
    onNudge: (studentId: string, sessionId: string, message?: string) => void;
    getAverageScore: () => number;
    onStudentClick: (studentId: string) => void;
    onEndSession: () => void;
}

export function LiveDashboard({ 
    meetingLink, 
    rawLink: _rawLink, 
    wgtok: propWgtok, 
    sessionName, 
    serverUrl,
    students, 
    history, 
    onNudge, 
    getAverageScore, 
    onStudentClick,
    onEndSession
}: LiveDashboardProps) {
    const [fetchedWgtok, setFetchedWgtok] = useState<string>('');
    const internalWgtok = propWgtok || fetchedWgtok;
    const distractedCount = Object.values(students).filter(s => s.status === 'DISTRACTED').length;
    const totalStudents = Object.keys(students).length;
    const distractedPercentage = totalStudents > 0 ? Math.round((distractedCount / totalStudents) * 100) : 0;
    const avgScore = getAverageScore();
    const showAlert = distractedPercentage > 25;

    useEffect(() => {
        if (!internalWgtok) {
            fetch(`/api/session/init?link=${meetingLink}`)
                .then(res => res.json())
                .then(data => {
                    if (data.wgtok) setFetchedWgtok(data.wgtok);
                })
                .catch(_err => console.error("Fallback fetch failed", _err));
        }
    }, [meetingLink, internalWgtok]);

    // Notify teacher when students join
    const prevCountRef = useRef(0);
    useEffect(() => {
        if (totalStudents > 0 && prevCountRef.current === 0) {
            notifications.show({ title: 'Student connected', message: `${Object.values(students)[0]?.name || 'A student'} joined the session`, color: 'green', autoClose: 3000 });
        } else if (totalStudents > prevCountRef.current && prevCountRef.current > 0) {
            const newNames = Object.values(students).slice(prevCountRef.current).map(s => s.name).join(', ');
            notifications.show({ title: 'Student joined', message: newNames, color: 'green', autoClose: 2000 });
        }
        prevCountRef.current = totalStudents;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [totalStudents]);

    const copyInviteLink = () => {
        // Build a link to the join page on this server, not directly to Google Meet
        const origin = window.location.origin;
        const joinUrl = new URL('/join', origin);
        joinUrl.searchParams.set('meet', meetingLink);
        if (internalWgtok) joinUrl.searchParams.set('wgtok', internalWgtok);
        if (serverUrl) joinUrl.searchParams.set('srv', btoa(serverUrl));

        navigator.clipboard.writeText(joinUrl.toString());
        notifications.show({ title: 'Copied', message: 'Student invite link copied to clipboard', color: 'green' });
    };

    return (
        <Stack gap="xl" className="fade-in-up">
            {showAlert && (
                <Alert 
                    icon={<AlertTriangle size={24} />} 
                    title="Active Critical Intervention Needed" 
                    color="red" 
                    variant="filled"
                    radius="md"
                    styles={{
                        root: { boxShadow: '0 0 20px rgba(239, 68, 68, 0.2)' }
                    }}
                >
                    Large portion ({distractedPercentage}%) of the class is distracted. Try a quick engagement exercise.
                    <Box mt="md">
                        <Button color="white" variant="white" size="xs">Ignore</Button>
                    </Box>
                </Alert>
            )}

            <Group justify="space-between" align="flex-end">
                <Stack gap={4}>
                    <Group gap={8}>
                        <Box style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: COLOR_SUCCESS, animation: 'pulse 2s infinite' }} />
                        <Text size="xs" fw={700} tt="uppercase" c="green.4" style={{ letterSpacing: 1 }}>Live Session Active</Text>
                    </Group>
                    <Title order={1} style={{ letterSpacing: rem(-1.5) }}>
                        {sessionName || 'Live Monitoring'}
                    </Title>
                    <Group gap="md" mt={4}>
                        <Group gap={8} p="4px 12px" style={{ background: 'var(--wg-hover)', borderRadius: 8, border: '1px solid var(--wg-border-subtle)' }}>
                            <LinkIcon size={14} color="var(--wg-text-muted)" />
                            <Text size="xs" c="dimmed" style={{ fontFamily: 'monospace' }}>{meetingLink}</Text>
                        </Group>
                        <Button 
                            variant="light" 
                            size="compact-xs" 
                            leftSection={<Activity size={14} />}
                            onClick={() => {
                                if (confirm('Are you sure you want to end this class session?')) {
                                    onEndSession();
                                }
                            }}
                            style={{ backgroundColor: 'rgba(239, 68, 68, 0.1)', color: 'var(--mantine-color-red-4)' }}
                        >
                            End Class
                        </Button>
                        <Button 
                            variant="light" 
                            size="compact-xs" 
                            leftSection={<Zap size={14} />}
                            onClick={copyInviteLink}
                            style={{ backgroundColor: 'rgba(59, 130, 246, 0.1)', color: 'var(--mantine-color-blue-4)' }}
                        >
                            Copy Extension Link
                        </Button>
                    </Group>
                </Stack>

                <Grid grow style={{ maxWidth: rem(700), width: '100%' }}>
                    <Grid.Col span={4}>
                        <Card p={0} radius="lg" withBorder style={{ position: 'relative', overflow: 'hidden' }}>
                            <Box style={{ height: 3, background: `linear-gradient(90deg, ${COLOR_PRIMARY}, ${COLOR_PRIMARY}88)` }} />
                            <Box p="lg" pt="md">
                                <Group justify="space-between" align="center" mb="sm">
                                    <Text size="xs" c="dimmed" fw={600} tt="uppercase" style={{ letterSpacing: 0.8 }}>Active Students</Text>
                                    <ThemeIcon variant="light" color="blue" size="sm" radius="xl">
                                        <Users size={12} />
                                    </ThemeIcon>
                                </Group>
                                <Group align="baseline" gap={8}>
                                    <Text size={rem(32)} fw={800} style={{ lineHeight: 1 }}>{totalStudents}</Text>
                                    <Text size="xs" c="dimmed" fw={500}>connected</Text>
                                </Group>
                            </Box>
                            <Users size={56} style={{ position: 'absolute', right: -8, bottom: -8, opacity: 0.04, color: COLOR_PRIMARY }} />
                        </Card>
                    </Grid.Col>
                    <Grid.Col span={4}>
                        <Card p={0} radius="lg" withBorder style={{ position: 'relative', overflow: 'hidden' }}>
                            <Box style={{ height: 3, background: `linear-gradient(90deg, ${avgScore > 75 ? COLOR_SUCCESS : avgScore > 40 ? COLOR_WARNING : COLOR_DANGER}, ${avgScore > 75 ? COLOR_SUCCESS : avgScore > 40 ? COLOR_WARNING : COLOR_DANGER}88)` }} />
                            <Box p="lg" pt="md">
                                <Group justify="space-between" align="center" mb="sm">
                                    <Text size="xs" c="dimmed" fw={600} tt="uppercase" style={{ letterSpacing: 0.8 }}>Avg. Attention</Text>
                                    <ThemeIcon variant="light" color={avgScore > 75 ? 'green' : avgScore > 40 ? 'yellow' : 'red'} size="sm" radius="xl">
                                        <TrendingUp size={12} />
                                    </ThemeIcon>
                                </Group>
                                <Group align="baseline" gap={8}>
                                    <Text size={rem(32)} fw={800} c={avgScore > 75 ? 'green.4' : avgScore > 40 ? 'yellow.4' : 'red.4'} style={{ lineHeight: 1 }}>
                                        {avgScore}%
                                    </Text>
                                    <Text size="xs" c="dimmed" fw={500}>class avg</Text>
                                </Group>
                            </Box>
                            <Activity size={56} style={{ position: 'absolute', right: -8, bottom: -8, opacity: 0.04, color: avgScore > 75 ? COLOR_SUCCESS : COLOR_DANGER }} />
                        </Card>
                    </Grid.Col>
                    <Grid.Col span={4}>
                        <Card p={0} radius="lg" withBorder style={{ position: 'relative', overflow: 'hidden' }}>
                            <Box style={{ height: 3, background: distractedCount > 0 ? `linear-gradient(90deg, ${COLOR_DANGER}, ${COLOR_DANGER}88)` : `linear-gradient(90deg, var(--wg-border), var(--wg-border))` }} />
                            <Box p="lg" pt="md">
                                <Group justify="space-between" align="center" mb="sm">
                                    <Text size="xs" c="dimmed" fw={600} tt="uppercase" style={{ letterSpacing: 0.8 }}>Distracted</Text>
                                    <ThemeIcon variant="light" color={distractedCount > 0 ? 'red' : 'gray'} size="sm" radius="xl">
                                        <Target size={12} />
                                    </ThemeIcon>
                                </Group>
                                <Group align="baseline" gap={8}>
                                    <Text size={rem(32)} fw={800} c={distractedCount > 0 ? 'red.4' : 'dimmed'} style={{ lineHeight: 1 }}>
                                        {distractedCount}
                                    </Text>
                                    {totalStudents > 0 && distractedCount > 0 && (
                                        <Text size="xs" c="red.4" fw={500}>{distractedPercentage}% of class</Text>
                                    )}
                                    {distractedCount === 0 && (
                                        <Text size="xs" c="dimmed" fw={500}>all focused</Text>
                                    )}
                                </Group>
                            </Box>
                            <Target size={56} style={{ position: 'absolute', right: -8, bottom: -8, opacity: 0.04, color: COLOR_DANGER }} />
                        </Card>
                    </Grid.Col>
                </Grid>
            </Group>

            <Card radius="lg" withBorder p={0} style={{ overflow: 'hidden' }}>
                <Group justify="space-between" p="xl" pb={0}>
                    <Group gap="md">
                        <ThemeIcon color="blue" variant="light" size="md">
                            <TrendingUp size={16} />
                        </ThemeIcon>
                        <Text fw={700} size="sm" tt="uppercase" style={{ letterSpacing: 1.5 }}>Engagement Flow</Text>
                    </Group>
                    <Badge variant="dot" color="blue" size="sm">Real-time Feed</Badge>
                </Group>
                <Box h={200} mt="lg">
                    <AreaChart
                        h={200}
                        data={history}
                        dataKey="time"
                        series={[{ name: 'score', color: 'blue.6' }]}
                        curveType="monotone"
                        withDots={false}
                        gridAxis="none"
                        withYAxis={false}
                        withXAxis={false}
                        areaChartProps={{ margin: { top: 0, right: 0, left: 0, bottom: 0 } }}
                    />
                </Box>
            </Card>

            <Grid gutter="xl">
                {Object.values(students).map((student, idx) => (
                    <Grid.Col key={student.id} span={{ base: 12, sm: 6, lg: 4, xl: 3 }}>
                        <Card 
                            radius="lg" 
                            withBorder 
                            p="xl"
                            className={`fade-in-up stagger-${(idx % 4) + 1}`}
                            onClick={() => onStudentClick(student.id)}
                            style={{ 
                                cursor: 'pointer',
                                transition: 'all 0.2s ease',
                                backgroundColor: undefined,
                                borderColor: 'var(--wg-border-subtle)'
                            }}
                            onMouseEnter={(e) => {
                                e.currentTarget.style.transform = 'translateY(-4px)';
                                e.currentTarget.style.borderColor = student.status === 'DISTRACTED' ? 'rgba(239, 68, 68, 0.3)' : 'rgba(59, 130, 246, 0.3)';
                                e.currentTarget.style.backgroundColor = 'var(--wg-hover)';
                            }}
                            onMouseLeave={(e) => {
                                e.currentTarget.style.transform = 'translateY(0)';
                                e.currentTarget.style.borderColor = 'var(--wg-border-subtle)';
                                e.currentTarget.style.backgroundColor = '';
                            }}
                        >
                            <Group justify="space-between" align="flex-start" mb="xl">
                                <Avatar color="blue" radius="md" size="lg">{student.name[0]}</Avatar>
                                <Group gap={6}>
                                    {student.status === 'FOCUSED' && <Waves size={14} color={COLOR_SUCCESS} style={{ opacity: 0.5 }} />}
                                    <Badge 
                                        variant="light" 
                                        color={student.status === 'FOCUSED' ? 'green' : student.status === 'DISTRACTED' ? 'red' : 'gray'}
                                        size="xs"
                                    >
                                        {student.status.replace('_', ' ')}
                                    </Badge>
                                </Group>
                            </Group>

                            <Box mb="xl">
                                <Text fw={700} size="lg">{student.name}</Text>
                                <Group gap={6} mt={4}>
                                    <Box style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: student.status === 'OFFLINE' ? 'var(--wg-text-muted)' : COLOR_SUCCESS }} />
                                    <Text size="xs" c="dimmed">
                                        {student.status === 'OFFLINE' ? 'Last seen recently' : 'Connected via Extension'}
                                    </Text>
                                </Group>
                            </Box>

                            {(student.status !== 'FOCUSED' && student.status !== 'OFFLINE') ? (
                                <Group grow gap="sm" mt="auto" onClick={e => e.stopPropagation()}>
                                    <Button 
                                        variant="gradient" 
                                        gradient={{ from: 'blue', to: 'cyan' }}
                                        size="xs"
                                        onClick={() => onNudge(student.id, normalizeMeetingLink(meetingLink), "Focus!")}
                                    >
                                        Nudge
                                    </Button>
                                    <Button 
                                        variant="outline" 
                                        color="gray" 
                                        size="xs"
                                        onClick={() => onNudge(student.id, normalizeMeetingLink(meetingLink), "Turn on camera")}
                                    >
                                        Cam
                                    </Button>
                                </Group>
                            ) : (
                                <Box mt="auto" p="xs" style={{ background: 'rgba(16, 185, 129, 0.05)', border: '1px solid rgba(16, 185, 129, 0.1)', borderRadius: rem(8), textAlign: 'center' }}>
                                    <Text size="xs" fw={700} c="green.4">STABLE CONNECTION</Text>
                                </Box>
                            )}
                        </Card>
                    </Grid.Col>
                ))}
            </Grid>
        </Stack>
    );
}
