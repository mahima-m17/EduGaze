import { Box, Stack, Group, Text, UnstyledButton, Avatar, rem, ThemeIcon, ActionIcon, useMantineColorScheme } from '@mantine/core';
import { History, Settings, LogOut, User as UserIcon, Play, FileText, Eye, Sun, Moon, Search } from 'lucide-react';
import type { Teacher, ViewState, ActiveLiveSession } from '../../types';
import { COLOR_DANGER } from '../../colors';

interface SidebarProps {
    user: Teacher;
    viewState: ViewState;
    setViewState: (view: ViewState) => void;
    onLogout: () => void;
    activeLiveSession?: ActiveLiveSession | null;
}

export function Sidebar({ user, viewState, setViewState, onLogout, activeLiveSession }: SidebarProps) {
    const isTeacher = user.role === 'teacher';
    const { colorScheme, toggleColorScheme } = useMantineColorScheme();

    const mainLinks = [
        { 
            label: 'History', 
            icon: History, 
            active: ['HISTORY', 'SESSION_DETAIL', 'STUDENT_DETAIL'].includes(viewState.type),
            onClick: () => setViewState({ type: 'HISTORY' }),
            visible: isTeacher
        },
        { 
            label: 'Go Live', 
            icon: Play, 
            active: ['LIVE_PROMPT', 'LIVE_DASHBOARD'].includes(viewState.type),
            onClick: () => {
                if (activeLiveSession) {
                    setViewState({ 
                        type: 'LIVE_DASHBOARD', 
                        meetingLink: activeLiveSession.meetingLink,
                        wgtok: activeLiveSession.wgtok,
                        sessionName: activeLiveSession.sessionName
                    });
                } else {
                    setViewState({ type: 'LIVE_PROMPT' });
                }
            },
            visible: isTeacher
        },
        { 
            label: 'Students', 
            icon: Search, 
            active: viewState.type === 'STUDENT_SEARCH',
            onClick: () => setViewState({ type: 'STUDENT_SEARCH' }),
            visible: isTeacher
        },
        { 
            label: 'Notes', 
            icon: FileText, 
            active: viewState.type === 'NOTES',
            onClick: () => setViewState({ type: 'NOTES' }),
            visible: true
        },
        { 
            label: 'Settings', 
            icon: Settings, 
            active: viewState.type === 'SETTINGS',
            onClick: () => setViewState({ type: 'SETTINGS' }),
            visible: isTeacher
        }
    ];

    return (
        <Box
            component="aside"
            style={{
                width: 280,
                height: '100vh',
                position: 'fixed',
                left: 0,
                top: 0,
                backgroundColor: 'var(--wg-overlay)',
                backdropFilter: 'blur(10px)',
                borderRight: '1px solid var(--wg-border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                padding: rem(24)
            }}
        >
            <Group mb={40} gap={12} style={{ cursor: 'pointer' }} onClick={() => setViewState({ type: 'HISTORY' })}>
                <ThemeIcon variant="light" color="blue" size="lg" radius="md">
                    <Eye size={20} />
                </ThemeIcon>
                <Text fw={700} size="lg" style={{ letterSpacing: -0.5 }}>WebGazer</Text>
            </Group>

            <Stack flex={1} gap={8}>
                {mainLinks.filter(l => l.visible).map((link) => (
                    <UnstyledButton
                        key={link.label}
                        onClick={link.onClick}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            padding: '10px 16px',
                            borderRadius: rem(8),
                            backgroundColor: link.active ? 'var(--wg-hover)' : 'transparent',
                            color: link.active ? 'var(--wg-text)' : 'var(--wg-text-muted)',
                            transition: 'all 0.2s ease',
                        }}
                        onMouseEnter={(e) => {
                            if (!link.active) e.currentTarget.style.backgroundColor = 'var(--wg-hover)';
                        }}
                        onMouseLeave={(e) => {
                            if (!link.active) e.currentTarget.style.backgroundColor = 'transparent';
                        }}
                    >
                        <link.icon size={18} style={{ marginRight: 12 }} />
                        <Text size="sm" fw={link.active ? 600 : 500}>{link.label}</Text>
                    </UnstyledButton>
                ))}
            </Stack>

            <Box mt="auto" pt={20} style={{ borderTop: '1px solid var(--wg-border-subtle)' }}>
                <Group mb={15} gap={12} px={10} justify="space-between">
                    <Group gap={12}>
                        <Avatar radius="md" color="blue">
                            <UserIcon size={18} />
                        </Avatar>
                        <div style={{ overflow: 'hidden' }}>
                            <Text fw={600} size="xs" truncate>{user.name}</Text>
                            <Text size="10px" c="dimmed" style={{ textTransform: 'capitalize' }}>{user.role}</Text>
                        </div>
                    </Group>
                    <ActionIcon variant="subtle" onClick={toggleColorScheme} size="md" aria-label="Toggle color scheme">
                        {colorScheme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                    </ActionIcon>
                </Group>
                
                <UnstyledButton
                    onClick={onLogout}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        width: '100%',
                        padding: '10px 16px',
                        borderRadius: rem(8),
                        color: COLOR_DANGER,
                        transition: 'all 0.2s ease',
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.05)'}
                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                >
                    <LogOut size={18} style={{ marginRight: 12 }} />
                    <Text size="sm" fw={500}>Sign Out</Text>
                </UnstyledButton>
            </Box>
        </Box>
    );
}
