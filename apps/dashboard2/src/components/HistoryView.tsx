import { useState, useMemo } from 'react';
import { 
    Stack, 
    Group, 
    Title, 
    Text, 
    Box, 
    rem, 
    Grid, 
    Card, 
    Skeleton, 
    Divider,
    Center,
    Badge,
    TextInput,
    Select,
    ThemeIcon,
    Tabs,
    Button,
    Alert
} from '@mantine/core';
import { 
    History as HistoryIcon,
    Calendar, 
    Users, 
    Activity, 
    RefreshCcw, 
    FileText, 
    Search, 
    SlidersHorizontal,
    ArrowUpRight,
    Clock,
    Radio,
    AlertCircle
} from 'lucide-react';
import type { Session, ViewState } from '../types';
import { attentionColor as getAttentionColor, COLOR_SUCCESS, COLOR_PRIMARY, COLOR_WARNING } from '../colors';

function getRelativeTime(timestamp: number): string {
    const diff = Math.floor((Date.now() - timestamp) / 1000);
    if (diff < 10) return 'Just now';
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    return `${Math.floor(diff / 3600)}h ago`;
}

interface HistoryViewProps {
    isLoadingHistory: boolean;
    pastSessions: Session[];
    sessionMetrics: Record<string, unknown>;
    setViewState: (view: ViewState) => void;
    historyError?: string | null;
    lastFetchAt?: number | null;
    hasMore?: boolean;
    onLoadMore?: () => void;
    onRetry?: () => void;
}

export function HistoryView({ isLoadingHistory, pastSessions, setViewState, historyError, lastFetchAt, hasMore, onLoadMore, onRetry }: HistoryViewProps) {
    const [activeTab, setActiveTab] = useState<string>(() => {
        const hasActive = pastSessions.some(s => s.is_active === 1);
        return hasActive ? 'active' : 'past';
    });
    const [searchQuery, setSearchQuery] = useState('');
    const [sortBy, setSortBy] = useState('newest');

    const activeSessions   = useMemo(() => pastSessions.filter(s => s.is_active === 1), [pastSessions]);
    const finishedSessions = useMemo(() => pastSessions.filter(s => s.is_active !== 1), [pastSessions]);

    const filteredFinished = useMemo(() => finishedSessions
        .filter(s =>
            (s.name?.toLowerCase() || '').includes(searchQuery.toLowerCase()) ||
            (s.meeting_link ?? '').toLowerCase().includes(searchQuery.toLowerCase())
        )
        .sort((a, b) => {
            if (sortBy === 'newest') return b.start_time - a.start_time;
            if (sortBy === 'oldest') return a.start_time - b.start_time;
            return 0;
        }), [finishedSessions, searchQuery, sortBy]);

    function renderSessionCard(session: Session, idx: number, isLive: boolean) {
        const date = new Date(session.start_time);
        const avgAttention = Math.round(session.avg_attention || 0);

        const attentionColor = getAttentionColor(avgAttention);

        const liveBorder = isLive ? '1px solid rgba(16,185,129,0.25)' : 'var(--wg-border-subtle)';
        const liveShadow = isLive ? '0 0 0 1px rgba(16,185,129,0.1) inset' : undefined;

        return (
            <Grid.Col key={session.id} span={{ base: 12, md: 6 }}>
                <Card
                    padding="xl"
                    radius="lg"
                    withBorder
                    className={`fade-in-up stagger-${(idx % 4) + 1}`}
                    onClick={() => {
                        if (isLive) {
                            setViewState({ 
                                type: 'LIVE_DASHBOARD', 
                                meetingLink: session.meeting_link,
                                wgtok: session.validation_token,
                                sessionName: session.name
                            });
                        } else {
                            setViewState({ type: 'SESSION_DETAIL', sessionId: session.id });
                        }
                    }}
                    style={{
                        cursor: 'pointer',
                        transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                        backgroundColor: isLive ? 'rgba(16,185,129,0.04)' : undefined,
                        borderColor: liveBorder,
                        boxShadow: liveShadow,
                        position: 'relative'
                    }}
                    onMouseEnter={(e) => {
                        e.currentTarget.style.transform = 'translateY(-6px) scale(1.02)';
                        e.currentTarget.style.borderColor = isLive ? 'rgba(16,185,129,0.5)' : 'rgba(59,130,246,0.4)';
                        e.currentTarget.style.boxShadow = '0 20px 25px -5px rgba(0,0,0,0.2)';
                    }}
                    onMouseLeave={(e) => {
                        e.currentTarget.style.transform = 'translateY(0) scale(1)';
                        e.currentTarget.style.borderColor = liveBorder;
                        e.currentTarget.style.boxShadow = liveShadow || 'none';
                    }}
                >
                    <Group justify="space-between" align="flex-start" mb="xl">
                        <Group gap="lg">
                            <Box style={{
                                width: 54, height: 54, borderRadius: rem(14),
                                background: isLive
                                    ? 'linear-gradient(135deg, rgba(16,185,129,0.18) 0%, rgba(5,150,105,0.06) 100%)'
                                    : 'linear-gradient(135deg, rgba(59,130,246,0.15) 0%, rgba(37,99,235,0.05) 100%)',
                                color: isLive ? COLOR_SUCCESS : COLOR_PRIMARY,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                border: isLive ? '1px solid rgba(16,185,129,0.25)' : '1px solid rgba(59,130,246,0.2)'
                            }}>
                                {isLive ? <Radio size={26} strokeWidth={1.5} /> : <Calendar size={26} strokeWidth={1.5} />}
                            </Box>
                            <Box maw={rem(300)}>
                                <Group gap="xs" wrap="nowrap">
                                    <Title order={4} fw={700} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                        {session.name || session.meeting_link}
                                    </Title>
                                    {isLive ? (
                                        <Badge color="green" variant="filled" size="xs" style={{ animation: 'pulse 1.8s ease-in-out infinite' }}>Live</Badge>
                                    ) : (
                                        <Badge color="gray.7" variant="outline" size="xs">Finished</Badge>
                                    )}
                                </Group>
                                <Text size="xs" c="dimmed" mt={4} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                    <Clock size={12} />
                                    {date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} at {date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                                </Text>
                            </Box>
                        </Group>
                        <ThemeIcon variant="light" color={isLive ? 'green' : 'blue'} radius="xl" size="sm">
                            <ArrowUpRight size={14} />
                        </ThemeIcon>
                    </Group>

                    <Divider mb="xl" color="var(--wg-border-subtle)" />

                    <Grid gutter="xs">
                        <Grid.Col span={4}>
                            <Group gap="xs" wrap="nowrap">
                                <Activity size={16} color={attentionColor} />
                                <Box>
                                    <Text fw={800} size="md" c={avgAttention > 0 ? 'white' : 'dimmed'}>
                                        {avgAttention > 0 ? `${avgAttention}%` : '—'}
                                    </Text>
                                    <Text size="10px" c="dimmed" tt="uppercase" fw={700} style={{ letterSpacing: 0.5 }}>Attention</Text>
                                </Box>
                            </Group>
                        </Grid.Col>
                        <Grid.Col span={4}>
                            <Group gap="xs" wrap="nowrap">
                                <Users size={16} color={COLOR_PRIMARY} />
                                <Box>
                                    <Text fw={800} size="md" c={session.participant_count ? 'white' : 'dimmed'}>
                                        {session.participant_count || 0}
                                    </Text>
                                    <Text size="10px" c="dimmed" tt="uppercase" fw={700} style={{ letterSpacing: 0.5 }}>Students</Text>
                                </Box>
                            </Group>
                        </Grid.Col>
                        <Grid.Col span={4}>
                            <Group gap="xs" wrap="nowrap">
                                <FileText size={16} color={COLOR_WARNING} />
                                <Box>
                                    <Text fw={800} size="md" c={session.notes_count ? 'white' : 'dimmed'}>
                                        {session.notes_count || 0}
                                    </Text>
                                    <Text size="10px" c="dimmed" tt="uppercase" fw={700} style={{ letterSpacing: 0.5 }}>Notes</Text>
                                </Box>
                            </Group>
                        </Grid.Col>
                    </Grid>
                </Card>
            </Grid.Col>
        );
    }

    return (
        <Stack gap="xl" className="fade-in-up">
            <Group justify="space-between" align="flex-end">
                <Box>
                    <Title order={1} style={{ letterSpacing: rem(-1.5), background: `linear-gradient(to bottom right, var(--wg-text), var(--wg-text-muted))`, WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                        Session Archive
                    </Title>
                    <Text c="dimmed" size="lg" mt={8}>
                        Review and analyze historical student engagement trends
                    </Text>
                </Box>
                <Group visibleFrom="sm">
                    <Box p="8px 16px" style={{ background: 'var(--wg-hover)', borderRadius: rem(8), border: '1px solid var(--wg-border-subtle)' }}>
                        <Group gap={8}>
                            <RefreshCcw size={14} color={COLOR_PRIMARY} style={{ animation: 'spin 4s linear infinite' }} />
                            <Text size="xs" c="dimmed">{lastFetchAt ? `Last sync: ${getRelativeTime(lastFetchAt)}` : 'Syncing...'}</Text>
                        </Group>
                    </Box>
                </Group>
            </Group>

            {historyError && (
                <Alert icon={<AlertCircle size={16} />} color="red" variant="light" mb="lg"
                    title="Connection Error"
                    withCloseButton
                    onClose={() => {}}
                >
                    <Group justify="space-between" align="center">
                        <Text size="sm">{historyError}</Text>
                        {onRetry && <Button size="xs" variant="light" color="red" onClick={onRetry}>Retry</Button>}
                    </Group>
                </Alert>
            )}

            {isLoadingHistory ? (
                <Grid>
                    {[...Array(6)].map((_, i) => (
                        <Grid.Col key={i} span={{ base: 12, md: 6, lg: 4 }}>
                            <Card padding="xl" radius="md" withBorder h={220}>
                                <Skeleton height={28} width="60%" radius="md" mb="md" />
                                <Skeleton height={16} width="40%" radius="md" mb="xl" />
                                <Divider mb="xl" color="var(--wg-border-subtle)" />
                                <Group grow>
                                    <Skeleton height={32} radius="md" />
                                    <Skeleton height={32} radius="md" />
                                </Group>
                            </Card>
                        </Grid.Col>
                    ))}
                </Grid>
            ) : (
                <Tabs value={activeTab} onChange={v => setActiveTab(v || 'active')}>
                    <Tabs.List mb="xl">
                        <Tabs.Tab
                            value="active"
                            leftSection={<Radio size={14} />}
                            rightSection={
                                activeSessions.length > 0 ? (
                                    <Badge size="xs" color="green" variant="filled" style={{ animation: 'pulse 1.8s ease-in-out infinite' }}>
                                        {activeSessions.length}
                                    </Badge>
                                ) : undefined
                            }
                        >
                            Live Now
                        </Tabs.Tab>
                        <Tabs.Tab value="past" leftSection={<HistoryIcon size={14} />}>
                            Past Sessions
                        </Tabs.Tab>
                    </Tabs.List>

                    {/* ── ACTIVE tab ── */}
                    <Tabs.Panel value="active">
                        {activeSessions.length === 0 ? (
                            <Center h={300} style={{ border: '1px dashed var(--wg-border)', borderRadius: rem(20), background: 'var(--wg-hover)' }}>
                                <Stack align="center" gap="md">
                                    <Box style={{ background: 'rgba(16,185,129,0.08)', width: 72, height: 72, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        <Radio size={34} color={COLOR_SUCCESS} />
                                    </Box>
                                    <Title order={4}>No active sessions</Title>
                                    <Text c="dimmed" size="sm" ta="center" maw={320}>
                                        Start a session from <b>Go Live</b> to see it appear here in real time.
                                    </Text>
                                    <Button variant="light" color="green" mt="md" onClick={() => setViewState({ type: 'LIVE_PROMPT' })}>
                                        Go Live
                                    </Button>
                                </Stack>
                            </Center>
                        ) : (
                            <Grid gutter="xl">
                                {activeSessions.map((session, idx) => renderSessionCard(session, idx, true))}
                            </Grid>
                        )}
                    </Tabs.Panel>

                    {/* ── PAST tab ── */}
                    <Tabs.Panel value="past">
                        <Group grow mb="xl">
                            <TextInput
                                placeholder="Search by class name or link..."
                                leftSection={<Search size={16} />}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.currentTarget.value)}
                            />
                            <Select
                                placeholder="Sort order"
                                leftSection={<SlidersHorizontal size={16} />}
                                data={[
                                    { value: 'newest', label: 'Newest First' },
                                    { value: 'oldest', label: 'Oldest First' }
                                ]}
                                value={sortBy}
                                onChange={val => setSortBy(val || 'newest')}
                            />
                        </Group>

                        {filteredFinished.length === 0 ? (
                            <Center h={300} style={{ border: '1px dashed var(--wg-border)', borderRadius: rem(20), background: 'var(--wg-hover)' }}>
                                <Stack align="center" gap="md">
                                    <Box style={{ background: 'rgba(59,130,246,0.1)', width: 80, height: 80, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        <HistoryIcon size={40} color={COLOR_PRIMARY} />
                                    </Box>
                                    <Title order={3}>No session history yet</Title>
                                    <Text c="dimmed" ta="center" maw={400}>
                                        Your past sessions will appear here once they end.
                                    </Text>
                                </Stack>
                            </Center>
                        ) : (
                            <>
                                <Grid gutter="xl">
                                    {filteredFinished.map((session, idx) => renderSessionCard(session, idx, false))}
                                </Grid>
                                {hasMore && (
                                    <Group justify="center" mt="xl">
                                        <Button variant="subtle" onClick={onLoadMore}>
                                            Load more sessions
                                        </Button>
                                    </Group>
                                )}
                            </>
                        )}
                    </Tabs.Panel>
                </Tabs>
            )}
        </Stack>
    );
}
