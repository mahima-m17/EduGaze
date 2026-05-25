import { useState, useEffect, useCallback, useRef } from 'react';
import {
    Box, TextInput, Text, Card, Group, Stack, Badge, Avatar, Loader, Alert,
    Title, rem, Center, RingProgress, Paper, SimpleGrid, Divider, Tooltip, ActionIcon
} from '@mantine/core';
import { Search, Users, Calendar, AlertCircle, Clock, ArrowRight, UserSearch, ChevronLeft } from 'lucide-react';
import type { ViewState, Teacher } from '../types';
import { attentionColor } from '../colors';

interface StudentSearchResult {
    id: string;
    name: string;
    sessionCount: number;
}

interface StudentSession {
    id: string;
    name: string;
    meeting_link: string;
    start_time: number;
    is_active: number;
    engagementScore: number;
    date: string;
}

interface StudentSearchViewProps {
    user: Teacher;
    setViewState: (view: ViewState) => void;
}

export function StudentSearchView({ user, setViewState }: StudentSearchViewProps) {
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<StudentSearchResult[]>([]);
    const [selectedStudent, setSelectedStudent] = useState<StudentSearchResult | null>(null);
    const [sessions, setSessions] = useState<StudentSession[]>([]);
    const [searching, setSearching] = useState(false);
    const [loadingSessions, setLoadingSessions] = useState(false);
    const [searchError, setSearchError] = useState<string | null>(null);
    const [historyError, setHistoryError] = useState<string | null>(null);
    const searchAbortRef = useRef<AbortController | null>(null);
    const historyAbortRef = useRef<AbortController | null>(null);

    const searchStudents = useCallback(async (q: string) => {
        if (q.trim().length < 2) {
            setResults([]);
            setSearchError(null);
            return;
        }
        searchAbortRef.current?.abort();
        const controller = new AbortController();
        searchAbortRef.current = controller;

        setSearching(true);
        setSearchError(null);
        try {
            const res = await fetch(
                `/api/students/search?q=${encodeURIComponent(q)}&teacherId=${user.id}`,
                { signal: controller.signal }
            );
            if (!res.ok) throw new Error('Search failed');
            const data = await res.json();
            setResults(data);
        } catch (e: any) {
            if (e.name === 'AbortError') return;
            setResults([]);
            setSearchError('Could not search students. Try again.');
        } finally {
            setSearching(false);
        }
    }, [user.id]);

    useEffect(() => {
        const timeout = setTimeout(() => searchStudents(query), 300);
        return () => clearTimeout(timeout);
    }, [query, searchStudents]);

    const selectStudent = async (student: StudentSearchResult) => {
        setSelectedStudent(student);
        setHistoryError(null);
        historyAbortRef.current?.abort();
        const controller = new AbortController();
        historyAbortRef.current = controller;

        setLoadingSessions(true);
        try {
            const res = await fetch(
                `/api/student/${student.id}/history?teacherId=${user.id}`,
                { signal: controller.signal }
            );
            if (!res.ok) throw new Error('Failed to load history');
            const data = await res.json();
            setSessions(data);
        } catch (e: any) {
            if (e.name === 'AbortError') return;
            setSessions([]);
            setHistoryError('Could not load session history.');
        } finally {
            setLoadingSessions(false);
        }
    };

    const avgEngagement = sessions.length > 0
        ? Math.round(sessions.reduce((sum, s) => sum + (s.engagementScore || 0), 0) / sessions.length)
        : 0;

    const activeSessions = sessions.filter(s => s.is_active === 1).length;

    const formatDuration = (startTime: number) => {
        const mins = Math.round((Date.now() - startTime) / 60000);
        if (mins < 60) return `${mins}m`;
        return `${Math.floor(mins / 60)}h ${mins % 60}m`;
    };

    return (
        <Box p="xl" maw={1100} mx="auto">
            {/* Header */}
            <Group mb="xs" gap={12}>
                {selectedStudent && (
                    <ActionIcon
                        variant="subtle"
                        color="gray"
                        size="lg"
                        onClick={() => { setSelectedStudent(null); setSessions([]); }}
                        aria-label="Back to search"
                        hiddenFrom="sm"
                    >
                        <ChevronLeft size={20} />
                    </ActionIcon>
                )}
                <Box
                    style={{
                        width: 42, height: 42,
                        borderRadius: rem(12),
                        background: 'linear-gradient(135deg, rgba(99,102,241,.15), rgba(139,92,246,.15))',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                >
                    <UserSearch size={22} color="var(--mantine-color-indigo-4)" />
                </Box>
                <div>
                    <Title order={3} style={{ lineHeight: 1.2 }}>Student Lookup</Title>
                    <Text size="xs" c="dimmed">Search across all your sessions</Text>
                </div>
            </Group>

            {/* Search bar */}
            <TextInput
                aria-label="Search students by name"
                placeholder="Type a student name…"
                leftSection={<Search size={16} />}
                rightSection={searching ? <Loader size={14} /> : null}
                value={query}
                onChange={(e) => {
                    setQuery(e.currentTarget.value);
                    setSelectedStudent(null);
                    setSessions([]);
                    setHistoryError(null);
                }}
                size="md"
                mb="lg"
                radius="xl"
                styles={{
                    input: {
                        backgroundColor: 'var(--wg-surface)',
                        border: '1px solid var(--wg-border-subtle)',
                        '&:focus': { borderColor: 'var(--mantine-color-indigo-5)' },
                    },
                }}
            />

            {searchError && (
                <Alert icon={<AlertCircle size={16} />} color="red" mb="md" variant="light" radius="md">
                    {searchError}
                </Alert>
            )}

            {/* Empty state — no query yet */}
            {!selectedStudent && results.length === 0 && query.trim().length < 2 && !searching && (
                <Center h={350} style={{ border: '1px dashed var(--wg-border)', borderRadius: rem(20), background: 'var(--wg-hover)' }}>
                    <Stack align="center" gap={12}>
                        <Box
                            style={{
                                width: 72, height: 72, borderRadius: '50%',
                                background: 'rgba(99,102,241,.08)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                            }}
                        >
                            <Users size={32} color="var(--mantine-color-indigo-4)" strokeWidth={1.5} />
                        </Box>
                        <Text fw={600} size="md" c="dimmed">Search for a student</Text>
                        <Text size="xs" c="dimmed" maw={280} ta="center">
                            Find any student who has attended your sessions and view their engagement history
                        </Text>
                        {query.trim().length === 1 && (
                            <Badge variant="light" color="gray" size="sm" mt={4}>
                                Type at least 2 characters
                            </Badge>
                        )}
                    </Stack>
                </Center>
            )}

            {/* Master-detail layout */}
            {(results.length > 0 || selectedStudent) && (
                <Group align="flex-start" gap="lg" wrap="nowrap" style={{ minHeight: 400 }}>
                    {/* Student results list */}
                    <Stack
                        gap={6}
                        style={{
                            width: 280, flexShrink: 0,
                            ...(selectedStudent ? { display: 'block' } : {}),
                        }}
                        visibleFrom={selectedStudent ? 'sm' : undefined}
                    >
                        {query.trim().length >= 2 && results.length > 0 && (
                            <Text size="xs" c="dimmed" fw={500} tt="uppercase" style={{ letterSpacing: 0.5 }} mb={4} ml={4}>
                                {results.length >= 20 ? '20+ results — refine search' : `${results.length} student${results.length !== 1 ? 's' : ''}`}
                            </Text>
                        )}
                        {results.length === 0 && query.trim().length >= 2 && !searching && !searchError && (
                            <Center h={200}>
                                <Stack align="center" gap={8}>
                                    <UserSearch size={32} color="var(--wg-text-muted)" strokeWidth={1.5} />
                                    <Text c="dimmed" size="sm">No students found</Text>
                                    <Text c="dimmed" size="xs">Try a different name</Text>
                                </Stack>
                            </Center>
                        )}
                        {results.map(student => (
                            <Card
                                key={student.id}
                                padding="sm"
                                radius="lg"
                                role="button"
                                tabIndex={0}
                                aria-label={`View history for ${student.name}`}
                                aria-selected={selectedStudent?.id === student.id}
                                onClick={() => selectStudent(student)}
                                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectStudent(student); } }}
                                style={{
                                    cursor: 'pointer',
                                    backgroundColor: selectedStudent?.id === student.id ? 'rgba(99,102,241,.1)' : 'transparent',
                                    border: selectedStudent?.id === student.id
                                        ? '1px solid rgba(99,102,241,.3)'
                                        : '1px solid transparent',
                                    transition: 'all 0.15s ease',
                                }}
                                onMouseEnter={(e) => {
                                    if (selectedStudent?.id !== student.id)
                                        e.currentTarget.style.backgroundColor = 'var(--wg-hover)';
                                }}
                                onMouseLeave={(e) => {
                                    if (selectedStudent?.id !== student.id)
                                        e.currentTarget.style.backgroundColor = 'transparent';
                                }}
                            >
                                <Group gap={12} wrap="nowrap">
                                    <Avatar
                                        radius="xl"
                                        size={38}
                                        color="indigo"
                                        variant={selectedStudent?.id === student.id ? 'filled' : 'light'}
                                    >
                                        {student.name.charAt(0).toUpperCase()}
                                    </Avatar>
                                    <div style={{ flex: 1, overflow: 'hidden' }}>
                                        <Text fw={600} size="sm" truncate>{student.name}</Text>
                                        <Text size="xs" c="dimmed">
                                            {student.sessionCount} session{student.sessionCount !== 1 ? 's' : ''}
                                        </Text>
                                    </div>
                                    {selectedStudent?.id === student.id && (
                                        <ArrowRight size={14} color="var(--mantine-color-indigo-4)" />
                                    )}
                                </Group>
                            </Card>
                        ))}
                    </Stack>

                    {/* Divider */}
                    {selectedStudent && <Divider orientation="vertical" visibleFrom="sm" />}

                    {/* Detail panel */}
                    {selectedStudent && (
                        <Box style={{ flex: 1, minWidth: 0 }}>
                            {/* Student header card */}
                            <Paper
                                p="lg"
                                radius="xl"
                                mb="lg"
                                style={{
                                    background: 'linear-gradient(135deg, rgba(99,102,241,.06), rgba(139,92,246,.04))',
                                    border: '1px solid var(--wg-border-subtle)',
                                }}
                            >
                                <Group justify="space-between" wrap="nowrap">
                                    <Group gap="md" wrap="nowrap">
                                        <Avatar size={48} radius="xl" color="indigo" variant="filled">
                                            {selectedStudent.name.charAt(0).toUpperCase()}
                                        </Avatar>
                                        <div>
                                            <Text fw={700} size="lg" style={{ lineHeight: 1.2 }}>
                                                {selectedStudent.name}
                                            </Text>
                                            <Text size="xs" c="dimmed" mt={2}>
                                                {selectedStudent.sessionCount} session{selectedStudent.sessionCount !== 1 ? 's' : ''} attended
                                            </Text>
                                        </div>
                                    </Group>

                                    {sessions.length > 0 && (
                                        <SimpleGrid cols={3} spacing="xs" visibleFrom="sm">
                                            <Tooltip label="Average engagement across sessions">
                                                <Paper p="xs" radius="md" style={{ textAlign: 'center', background: 'rgba(255,255,255,.03)' }}>
                                                    <RingProgress
                                                        size={44}
                                                        thickness={4}
                                                        roundCaps
                                                        mx="auto"
                                                        sections={[{ value: avgEngagement, color: attentionColor(avgEngagement) }]}
                                                        label={
                                                            <Text size="10px" fw={700} ta="center">
                                                                {avgEngagement}%
                                                            </Text>
                                                        }
                                                    />
                                                    <Text size="9px" c="dimmed" tt="uppercase" fw={600} mt={4}>Avg</Text>
                                                </Paper>
                                            </Tooltip>
                                            <Paper p="xs" radius="md" style={{ textAlign: 'center', background: 'rgba(255,255,255,.03)' }}>
                                                <Text fw={700} size="lg" style={{ lineHeight: 1 }}>{sessions.length}</Text>
                                                <Text size="9px" c="dimmed" tt="uppercase" fw={600} mt={4}>Sessions</Text>
                                            </Paper>
                                            <Paper p="xs" radius="md" style={{ textAlign: 'center', background: 'rgba(255,255,255,.03)' }}>
                                                <Text fw={700} size="lg" style={{ lineHeight: 1 }} c={activeSessions > 0 ? 'green' : 'dimmed'}>
                                                    {activeSessions}
                                                </Text>
                                                <Text size="9px" c="dimmed" tt="uppercase" fw={600} mt={4}>Live</Text>
                                            </Paper>
                                        </SimpleGrid>
                                    )}
                                </Group>
                            </Paper>

                            {historyError && (
                                <Alert icon={<AlertCircle size={16} />} color="red" mb="md" variant="light" radius="md">
                                    {historyError}
                                </Alert>
                            )}

                            {loadingSessions ? (
                                <Stack gap="sm">
                                    {[1, 2, 3].map(i => (
                                        <Paper key={i} p="md" radius="lg" style={{ border: '1px solid var(--wg-border-subtle)' }}>
                                            <Group justify="space-between">
                                                <Stack gap={6}>
                                                    <Box style={{ width: 180, height: 14, borderRadius: 4, background: 'var(--wg-hover)', animation: 'pulse 1.5s infinite' }} />
                                                    <Box style={{ width: 120, height: 10, borderRadius: 4, background: 'var(--wg-hover)', animation: 'pulse 1.5s infinite', animationDelay: '0.2s' }} />
                                                </Stack>
                                                <Box style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--wg-hover)', animation: 'pulse 1.5s infinite', animationDelay: '0.4s' }} />
                                            </Group>
                                        </Paper>
                                    ))}
                                </Stack>
                            ) : sessions.length === 0 && !historyError ? (
                                <Center h={200} style={{ border: '1px dashed var(--wg-border)', borderRadius: rem(16), background: 'var(--wg-hover)' }}>
                                    <Stack align="center" gap={8}>
                                        <Calendar size={28} color="var(--wg-text-muted)" strokeWidth={1.5} />
                                        <Text c="dimmed" size="sm">No session history found</Text>
                                    </Stack>
                                </Center>
                            ) : (
                                <Stack gap={8}>
                                    <Text size="xs" c="dimmed" fw={500} tt="uppercase" style={{ letterSpacing: 0.5 }} ml={4}>
                                        Session History
                                    </Text>
                                    {sessions.map(session => (
                                        <Paper
                                            key={session.id}
                                            p="md"
                                            radius="lg"
                                            role="button"
                                            tabIndex={0}
                                            aria-label={`Open session ${session.name || session.meeting_link}`}
                                            onClick={() => setViewState({ type: 'SESSION_DETAIL', sessionId: session.id })}
                                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setViewState({ type: 'SESSION_DETAIL', sessionId: session.id }); } }}
                                            style={{
                                                cursor: 'pointer',
                                                border: '1px solid var(--wg-border-subtle)',
                                                transition: 'all 0.15s ease',
                                                backgroundColor: 'transparent',
                                            }}
                                            onMouseEnter={(e) => {
                                                e.currentTarget.style.backgroundColor = 'var(--wg-hover)';
                                                e.currentTarget.style.borderColor = 'var(--wg-border)';
                                            }}
                                            onMouseLeave={(e) => {
                                                e.currentTarget.style.backgroundColor = 'transparent';
                                                e.currentTarget.style.borderColor = 'var(--wg-border-subtle)';
                                            }}
                                        >
                                            <Group justify="space-between" wrap="nowrap">
                                                <div style={{ minWidth: 0, flex: 1 }}>
                                                    <Group gap={8} mb={4} wrap="nowrap">
                                                        <Text fw={600} size="sm" truncate>
                                                            {session.name || session.meeting_link}
                                                        </Text>
                                                        {session.is_active === 1 && (
                                                            <Badge color="green" size="xs" variant="dot">Live</Badge>
                                                        )}
                                                    </Group>
                                                    <Group gap={12}>
                                                        <Group gap={4} wrap="nowrap">
                                                            <Calendar size={12} color="var(--wg-text-muted)" />
                                                            <Text size="xs" c="dimmed">{session.date}</Text>
                                                        </Group>
                                                        {session.is_active === 1 && session.start_time > 0 && (
                                                            <Group gap={4} wrap="nowrap">
                                                                <Clock size={12} color="var(--wg-text-muted)" />
                                                                <Text size="xs" c="dimmed">{formatDuration(session.start_time)}</Text>
                                                            </Group>
                                                        )}
                                                    </Group>
                                                </div>
                                                <Tooltip label={`${session.engagementScore}% engagement`}>
                                                    <RingProgress
                                                        size={44}
                                                        thickness={4}
                                                        roundCaps
                                                        sections={[{
                                                            value: session.engagementScore || 0,
                                                            color: attentionColor(session.engagementScore || 0),
                                                        }]}
                                                        label={
                                                            <Text size="10px" fw={700} ta="center">
                                                                {session.engagementScore ?? 0}%
                                                            </Text>
                                                        }
                                                    />
                                                </Tooltip>
                                            </Group>
                                        </Paper>
                                    ))}
                                </Stack>
                            )}
                        </Box>
                    )}

                    {/* Prompt to select */}
                    {!selectedStudent && results.length > 0 && (
                        <Box style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Stack align="center" gap={8}>
                                <ArrowRight size={24} color="var(--wg-text-muted)" strokeWidth={1.5} />
                                <Text c="dimmed" size="sm">Select a student to view their history</Text>
                            </Stack>
                        </Box>
                    )}
                </Group>
            )}

            {/* No results state */}
            {results.length === 0 && query.trim().length >= 2 && !searching && !searchError && !selectedStudent && (
                <Center h={300} style={{ border: '1px dashed var(--wg-border)', borderRadius: rem(20), background: 'var(--wg-hover)' }}>
                    <Stack align="center" gap={8}>
                        <UserSearch size={32} color="var(--wg-text-muted)" strokeWidth={1.5} />
                        <Text fw={500} c="dimmed">No students match "{query}"</Text>
                        <Text size="xs" c="dimmed">Try a different name or spelling</Text>
                    </Stack>
                </Center>
            )}
        </Box>
    );
}
