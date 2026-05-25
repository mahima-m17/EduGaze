import { useState } from 'react';
import { 
    Container, 
    Paper, 
    Stack, 
    Title, 
    Text, 
    Box, 
    TextInput, 
    Button, 
    rem,
    ThemeIcon,
    Modal,
    Group
} from '@mantine/core';
import { Activity, ArrowRight, Hash, Link } from 'lucide-react';
import { normalizeMeetingLink } from '../utils/shared';

interface LivePromptProps {
    meetingLinkInput: string;
    setMeetingLinkInput: (val: string) => void;
    sessionNameInput: string;
    setSessionNameInput: (val: string) => void;
    handleStartLiveSession: (e: React.FormEvent) => void;
    onResume?: (session: { meeting_link: string; name: string; validation_token: string }) => void;
}

export function LivePrompt({ 
    meetingLinkInput, 
    setMeetingLinkInput, 
    sessionNameInput, 
    setSessionNameInput, 
    handleStartLiveSession,
    onResume
}: LivePromptProps) {
    const [linkError, setLinkError] = useState('');
    const [existingSession, setExistingSession] = useState<any>(null);
    const [showResumeModal, setShowResumeModal] = useState(false);
    const [checking, setChecking] = useState(false);

    const onSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const normalized = normalizeMeetingLink(meetingLinkInput);
        if (!normalized) {
            setLinkError('Please enter a valid Google Meet link (e.g. meet.google.com/abc-defg-hij)');
            return;
        }
        setLinkError('');
        
        // Check for existing active session with this link
        setChecking(true);
        try {
            const res = await fetch(`/api/session/active-by-link?link=${encodeURIComponent(normalized)}`);
            const session = await res.json();
            if (session) {
                setExistingSession(session);
                setShowResumeModal(true);
                return;
            }
        } catch { /* proceed if check fails */ }
        finally { setChecking(false); }
        
        handleStartLiveSession(e);
    };

    return (
        <>
        <Container size={500} py={100} className="fade-in">
            <Paper radius="lg" p={40} withBorder style={{ 
                textAlign: 'center'
            }}>
                <Stack align="center" gap="xl">
                    <ThemeIcon size={64} radius={20} variant="light" color="blue">
                        <Activity size={32} />
                    </ThemeIcon>

                    <Box>
                        <Title order={1} mb={12} style={{ fontSize: rem(32) }}>
                            Start Live Session
                        </Title>
                        <Text c="dimmed" size="sm" maw={400} mx="auto" style={{ lineHeight: 1.6 }}>
                            Connect to a Google Meet session to begin monitoring real-time student engagement and attention.
                        </Text>
                    </Box>

                    <form onSubmit={onSubmit} style={{ width: '100%', textAlign: 'left' }}>
                        <Stack gap="md">
                            <TextInput
                                label="Session Name"
                                placeholder="e.g. Intro to Computer Science"
                                value={sessionNameInput}
                                onChange={(e) => setSessionNameInput(e.currentTarget.value)}
                                required
                                leftSection={<Hash size={16} />}
                            />

                            <TextInput
                                label="Meeting URL or Code"
                                placeholder="meet.google.com/abc-defg-hij"
                                value={meetingLinkInput}
                                onChange={(e) => { setMeetingLinkInput(e.currentTarget.value); setLinkError(''); }}
                                required
                                error={linkError}
                                leftSection={<Link size={16} />}
                                mb="xl"
                            />

                            <Button 
                                type="submit" 
                                size="lg" 
                                fullWidth
                                loading={checking}
                                rightSection={<ArrowRight size={18} />}
                                variant="gradient"
                                gradient={{ from: 'blue', to: 'cyan' }}
                                style={{ height: rem(56) }}
                            >
                                Initialize Tracking
                            </Button>

                            <Text ta="center" size="xs" c="dimmed" mt="xs">
                                Ensure your extension is active before starting.
                            </Text>
                        </Stack>
                    </form>
                </Stack>
            </Paper>
        </Container>
        <Modal opened={showResumeModal} onClose={() => setShowResumeModal(false)} title="Active Session Found" centered>
            <Stack>
                <Text size="sm">
                    A live session already exists for this meeting link: <b>{existingSession?.name || existingSession?.meeting_link}</b>
                </Text>
                <Group justify="flex-end" mt="md">
                    <Button variant="subtle" onClick={() => setShowResumeModal(false)}>Cancel</Button>
                    <Button color="green" onClick={() => {
                        setShowResumeModal(false);
                        if (onResume && existingSession) {
                            onResume(existingSession);
                        }
                    }}>
                        Resume Existing
                    </Button>
                    <Button color="blue" onClick={(e: any) => {
                        setShowResumeModal(false);
                        handleStartLiveSession(e);
                    }}>
                        Start New Anyway
                    </Button>
                </Group>
            </Stack>
        </Modal>
        </>
    );
}
