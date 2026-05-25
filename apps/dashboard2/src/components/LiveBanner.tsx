import { Group, Text, Button, Box } from '@mantine/core';
import { Radio, ArrowRight, StopCircle } from 'lucide-react';
import type { ActiveLiveSession } from '../types';

interface LiveBannerProps {
    session: ActiveLiveSession;
    onReturn: () => void;
    onEnd: () => void;
}

export function LiveBanner({ session, onReturn, onEnd }: LiveBannerProps) {
    return (
        <Box
            mb="md"
            p="sm"
            style={{
                background: 'linear-gradient(90deg, rgba(16,185,129,0.1) 0%, rgba(16,185,129,0.05) 100%)',
                border: '1px solid rgba(16,185,129,0.3)',
                borderRadius: 8,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
            }}
        >
            <Group gap={10}>
                <Radio size={16} color="rgb(16,185,129)" style={{ animation: 'pulse 1.8s ease-in-out infinite' }} />
                <Text size="sm" fw={600}>
                    Live: {session.sessionName || session.meetingLink}
                </Text>
            </Group>
            <Group gap={8}>
                <Button
                    size="xs"
                    variant="light"
                    color="green"
                    rightSection={<ArrowRight size={14} />}
                    onClick={onReturn}
                >
                    Return
                </Button>
                <Button
                    size="xs"
                    variant="subtle"
                    color="red"
                    leftSection={<StopCircle size={14} />}
                    onClick={() => {
                        if (confirm('Are you sure you want to end this session?')) {
                            onEnd();
                        }
                    }}
                >
                    End
                </Button>
            </Group>
        </Box>
    );
}
