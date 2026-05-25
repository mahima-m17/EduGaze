import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import {
    Stack,
    Title,
    Text,
    Group,
    Card,
    Badge,
    ThemeIcon,
    Box,
    rem,
    SimpleGrid,
    Button,
    Loader,
    Container,
    Paper,
    Divider
} from '@mantine/core';
import { FileText, Download, Calendar, Clock, BookOpen, Layers, ExternalLink, AlertCircle } from 'lucide-react';

const EXT_COLORS: Record<string, string> = {
    pdf: 'red', docx: 'blue', doc: 'blue',
    pptx: 'orange', ppt: 'orange',
    xlsx: 'green', xls: 'green',
    mp4: 'violet', mov: 'violet',
    zip: 'yellow',
    jpg: 'pink', png: 'pink', jpeg: 'pink',
};
const EXT_HEX: Record<string, string> = FILE_TYPE_COLORS;
const PALETTE_HEX = CHART_PALETTE;
const PALETTE_MNT = ['blue', 'violet', 'green', 'yellow', 'pink', 'cyan'];

function fileExt(name: string) { return (name?.split('.').pop() || '').toLowerCase(); }
function fileHex(name: string, idx: number) { return EXT_HEX[fileExt(name)] || PALETTE_HEX[idx % PALETTE_HEX.length]; }
function fileMantineColor(name: string, idx: number) { return EXT_COLORS[fileExt(name)] || PALETTE_MNT[idx % PALETTE_MNT.length]; }
function fileEmoji(name: string) {
    const e = fileExt(name);
    if (['jpg','png','jpeg','gif','webp','svg'].includes(e)) return '🖼️';
    if (['mp4','mov','avi','webm'].includes(e)) return '🎬';
    if (['mp3','wav','ogg'].includes(e)) return '🎵';
    if (['zip','rar','tar'].includes(e)) return '📦';
    if (['ppt','pptx'].includes(e)) return '📊';
    if (['xls','xlsx'].includes(e)) return '📈';
    if (['doc','docx'].includes(e)) return '📝';
    if (e === 'pdf') return '📄';
    return '📁';
}

import { FILE_TYPE_COLORS, CHART_PALETTE, COLOR_PRIMARY_LIGHT, COLOR_VIOLET_LIGHT, COLOR_EMERALD_LIGHT } from '../colors';

import type { Note } from '../types';

type SharedSessionData = {
    id: string;
    meeting_link: string;
    start_time: number;
    notes: Note[];
    metrics: { averageAttention: number; duration: number } | null;
};

export function SharedSessionView({ sessionId: propSessionId }: { sessionId?: string }) {
    const { sessionId: paramSessionId } = useParams<{ sessionId: string }>();
    const sessionId = propSessionId || paramSessionId;
    const [data, setData] = useState<SharedSessionData | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        fetch(`/api/public/session/${sessionId}`)
            .then(r => r.ok ? r.json() : null)
            .then(d => { setData(d); setIsLoading(false); })
            .catch(() => setIsLoading(false));
    }, [sessionId]);

    /* ── Loading ─────────────────────────── */
    if (isLoading) return (
        <Container size="sm" py={120}>
            <Stack align="center" gap="xl">
                <ThemeIcon size={72} radius="xl" variant="gradient" gradient={{ from: 'blue', to: 'violet' }}>
                    <BookOpen size={36} />
                </ThemeIcon>
                <Loader size="md" color="blue" />
                <Text c="dimmed" fw={600}>Fetching your session materials…</Text>
            </Stack>
        </Container>
    );

    /* ── Not found ───────────────────────── */
    if (!data) return (
        <Container size="sm" py={100}>
            <Card radius="xl" p={48} withBorder style={{ borderColor: 'var(--mantine-color-red-light)', textAlign: 'center' }}>
                <Stack align="center" gap="md">
                    <ThemeIcon color="red" size={64} radius="xl" variant="light">
                        <AlertCircle size={32} />
                    </ThemeIcon>
                    <Title order={2}>Session Not Found</Title>
                    <Text c="dimmed" maw={360} ta="center">
                        This link may be invalid or expired. Ask your teacher for a fresh link.
                    </Text>
                </Stack>
            </Card>
        </Container>
    );

    const sessionDate = new Date(data.start_time);
    const durationMin = data.metrics?.duration ? Math.round(data.metrics.duration / 60000) : null;
    const notes: Note[] = data.notes || [];

    return (
        <Box style={{ background: `linear-gradient(160deg, var(--wg-bg) 0%, var(--wg-gradient-start) 60%, var(--wg-bg) 100%)`, minHeight: '100vh' }}>
            <Container size="md" py={0}>

                {/* ── Hero ─────────────────────────────────────── */}
                <Box py={80} style={{ textAlign: 'center', position: 'relative', overflow: 'hidden' }}>
                    {/* background glow */}
                    <Box style={{ position:'absolute', top:-100, left:'50%', transform:'translateX(-50%)', width:500, height:320, background:'radial-gradient(ellipse,rgba(59,130,246,0.1) 0%,transparent 70%)', pointerEvents:'none', zIndex:0 }} />

                    <Box style={{ position: 'relative', zIndex: 1 }}>
                        <Badge variant="light" color="blue" size="lg" radius="xl" px="xl" mb="xl">
                            <Group gap={6}>
                                <BookOpen size={13} />
                                <Text fw={800} tt="uppercase" style={{ letterSpacing: 1.5 }}>Session Materials</Text>
                            </Group>
                        </Badge>

                        <Title
                            order={1}
                            ta="center"
                            mb="lg"
                            style={{
                                fontSize: 'clamp(28px,5vw,52px)',
                                fontWeight: 900,
                                letterSpacing: '-1.5px',
                                background: `linear-gradient(135deg, var(--wg-text) 30%, var(--wg-text-muted) 100%)`,
                                WebkitBackgroundClip: 'text',
                                WebkitTextFillColor: 'transparent',
                                lineHeight: 1.1,
                            }}
                        >
                            {(data as any).name || "Today's Session"}
                        </Title>

                        <Text c="dimmed" size="md" maw={440} mx="auto" mb="xl" style={{ lineHeight: 1.7 }}>
                            Here are all the files your teacher shared during this session. Download them anytime.
                        </Text>

                        {/* meta pills */}
                        <Group justify="center" gap="sm" wrap="wrap">
                            <Paper px="md" py="xs" radius="xl" withBorder style={{ borderColor: 'var(--wg-border)' }}>
                                <Group gap={8}>
                                    <Calendar size={14} color={COLOR_PRIMARY_LIGHT} />
                                    <Text size="sm" c="dimmed">{sessionDate.toLocaleDateString('en-US', { weekday:'short', month:'long', day:'numeric' })}</Text>
                                </Group>
                            </Paper>
                            {durationMin && (
                                <Paper px="md" py="xs" radius="xl" withBorder style={{ borderColor: 'var(--wg-border)' }}>
                                    <Group gap={8}>
                                        <Clock size={14} color={COLOR_VIOLET_LIGHT} />
                                        <Text size="sm" c="dimmed">{durationMin} min session</Text>
                                    </Group>
                                </Paper>
                            )}
                            <Paper px="md" py="xs" radius="xl" withBorder style={{ borderColor: 'var(--wg-border)' }}>
                                <Group gap={8}>
                                    <Layers size={14} color={COLOR_EMERALD_LIGHT} />
                                    <Text size="sm" c="dimmed">{notes.length} {notes.length === 1 ? 'file' : 'files'} shared</Text>
                                </Group>
                            </Paper>
                        </Group>
                    </Box>
                </Box>

                <Divider style={{ borderColor: 'rgba(255,255,255,0.06)' }} mb={52} />

                {/* ── Files ────────────────────────────────────── */}
                {notes.length === 0 ? (
                    <Card radius="xl" py={80} withBorder  style={{ borderStyle:'dashed', borderColor:'var(--wg-border-subtle)', textAlign:'center' }} mb={80}>
                        <Stack align="center" gap="md">
                            <Text size={rem(56)}>📭</Text>
                            <Title order={3}>No materials yet</Title>
                            <Text c="dimmed" maw={360}>
                                Your teacher hasn't uploaded any files for this session. Check back or ask them directly.
                            </Text>
                        </Stack>
                    </Card>
                ) : (
                    <Stack gap="xl" mb={80}>
                        <Group gap="md">
                            <ThemeIcon variant="light" color="blue" size="lg" radius="md">
                                <FileText size={18} />
                            </ThemeIcon>
                            <Box>
                                <Title order={3} fw={800}>Shared Files</Title>
                                <Text size="xs" c="dimmed" tt="uppercase" fw={700} style={{ letterSpacing: 1 }}>{notes.length} resource{notes.length > 1 ? 's' : ''} from your teacher</Text>
                            </Box>
                        </Group>

                        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
                            {notes.map((note, idx: number) => {
                                const accent   = fileHex(note.filename || note.display_name, idx);
                                const mntColor = fileMantineColor(note.filename || note.display_name, idx);
                                const emoji    = fileEmoji(note.filename || note.display_name);
                                const ext      = fileExt(note.filename || note.display_name).toUpperCase();
                                const uploadedAt = note.timestamp
                                    ? new Date(note.timestamp).toLocaleString('en-US', { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' })
                                    : null;

                                return (
                                    <Card
                                        key={note.id}
                                        radius="xl"
                                        withBorder
                                        p={0}
                                        
                                        style={{
                                            borderColor: 'var(--wg-border)',
                                            overflow: 'hidden',
                                            transition: 'transform 0.2s, box-shadow 0.2s',
                                        }}
                                        onMouseEnter={e => {
                                            (e.currentTarget as HTMLDivElement).style.transform = 'translateY(-4px)';
                                            (e.currentTarget as HTMLDivElement).style.boxShadow = `0 16px 40px ${accent}22`;
                                        }}
                                        onMouseLeave={e => {
                                            (e.currentTarget as HTMLDivElement).style.transform = 'translateY(0)';
                                            (e.currentTarget as HTMLDivElement).style.boxShadow = 'none';
                                        }}
                                    >
                                        {/* top accent line */}
                                        <Box h={3} style={{ background: `linear-gradient(90deg,${accent},${accent}55)` }} />

                                        <Box p="xl">
                                            {/* icon + name */}
                                            <Group gap="md" mb="md" wrap="nowrap">
                                                <ThemeIcon size={52} radius="xl" color={mntColor} variant="light" style={{ fontSize: rem(26), flexShrink:0 }}>
                                                    <Text size={rem(22)}>{emoji}</Text>
                                                </ThemeIcon>
                                                <Box style={{ minWidth:0, flex:1 }}>
                                                    <Badge variant="light" color={mntColor} size="xs" mb={4}>{ext || 'FILE'}</Badge>
                                                    <Text fw={700} size="md" truncate>{note.display_name}</Text>
                                                    {note.category && <Text size="xs" c="dimmed" mt={2}>{note.category}</Text>}
                                                </Box>
                                            </Group>

                                            {note.description && (
                                                <Text size="sm" c="dimmed" mb="md" style={{ lineHeight: 1.6 }}>{note.description}</Text>
                                            )}

                                            {uploadedAt && (
                                                <Text size="xs" c="dimmed" mb="md">Shared {uploadedAt}</Text>
                                            )}

                                            <Button
                                                component="a"
                                                href={`/api/notes/download/${note.id}`}
                                                download
                                                variant="light"
                                                color={mntColor}
                                                fullWidth
                                                radius="xl"
                                                leftSection={<Download size={15} />}
                                                rightSection={<ExternalLink size={12} />}
                                                style={{ fontWeight: 700 }}
                                            >
                                                Download
                                            </Button>
                                        </Box>
                                    </Card>
                                );
                            })}
                        </SimpleGrid>
                    </Stack>
                )}

                {/* footer */}
                <Text ta="center" c="dimmed" size="xs" pb={40} style={{ letterSpacing: 1 }}>
                    <Group justify="center" gap={8}>
                        <BookOpen size={13} />
                        POWERED BY EDUGAZER
                    </Group>
                </Text>
            </Container>
        </Box>
    );
}
