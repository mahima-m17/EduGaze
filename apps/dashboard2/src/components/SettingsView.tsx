import { 
    Stack, 
    Title, 
    Text, 
    Card, 
    Group, 
    Switch, 
    NumberInput, 
    TextInput, 
    Button, 
    Divider, 
    ThemeIcon,
    Box,
    rem,
    SegmentedControl,
    useMantineColorScheme
} from '@mantine/core';
import { Bell, LogOut, Globe, ShieldCheck, User, Sun, Moon, Monitor } from 'lucide-react';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';
import type { Teacher } from '../types';
interface SettingsViewProps {
    user: Teacher;
    settings: {
        distraction_threshold_ms: string;
        auto_nudge_enabled: string;
        default_nudge_message: string;
        server_url: string;
    };
    handleSettingsChange: (key: string, value: string) => void;
    onProfileUpdate: (name: string, username: string) => Promise<{ success: boolean; message?: string }>;
    onLogout: () => void;
}

export function SettingsView({ user, settings, handleSettingsChange, onProfileUpdate, onLogout }: SettingsViewProps) {
    const [name, setName] = useState(user?.name || '');
    const [username, setUsername] = useState(user?.username || '');
    const [isSaving, setIsSaving] = useState(false);
    const { colorScheme, setColorScheme } = useMantineColorScheme();

    const handleSaveProfile = async () => {
        setIsSaving(true);
        const res = await onProfileUpdate(name, username);
        setIsSaving(false);
        if (res.success) {
            notifications.show({
                title: 'Success',
                message: 'Profile updated successfully',
                color: 'green'
            });
        } else {
            notifications.show({
                title: 'Error',
                message: res.message || 'Failed to update profile',
                color: 'red'
            });
        }
    };

    return (
        <Stack gap="xl" className="fade-in-up" maw={800}>
            <Box>
                <Title order={1} style={{ fontSize: rem(32), letterSpacing: rem(-1) }}>System Settings</Title>
                <Text c="dimmed">Configure your distraction thresholds and account preferences.</Text>
            </Box>

            <Card radius="lg" withBorder p="xl">
                <Stack gap="xl">
                    <section>
                        <Group gap="md" mb="md">
                            <ThemeIcon variant="light" color="grape" size="lg" radius="md">
                                <User size={18} />
                            </ThemeIcon>
                            <Box>
                                <Title order={3}>Personal Profile</Title>
                                <Text size="sm" c="dimmed">Update your display information and account identity.</Text>
                            </Box>
                        </Group>

                        <Stack gap="lg" pl={rem(48)}>
                            <TextInput
                                label="Display Name"
                                placeholder="e.g. Dr. Paul"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                            />
                            <TextInput
                                label="Username"
                                placeholder="Your login username"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                            />
                            <Button 
                                variant="light" 
                                color="grape" 
                                radius="md" 
                                w="fit-content"
                                loading={isSaving}
                                onClick={handleSaveProfile}
                            >
                                Save Profile
                            </Button>
                        </Stack>
                    </section>

                    <Divider style={{ opacity: 0.1 }} />

                    <section>
                        <Group gap="md" mb="md">
                            <ThemeIcon variant="light" color="yellow" size="lg" radius="md">
                                <Sun size={18} />
                            </ThemeIcon>
                            <Box>
                                <Title order={3}>Appearance</Title>
                                <Text size="sm" c="dimmed">Choose your preferred color scheme.</Text>
                            </Box>
                        </Group>

                        <Box pl={rem(48)}>
                            <SegmentedControl
                                fullWidth
                                value={colorScheme}
                                onChange={(val) => setColorScheme(val as 'light' | 'dark' | 'auto')}
                                data={[
                                    { label: <Group gap={6}><Sun size={14} /> Light</Group>, value: 'light' },
                                    { label: <Group gap={6}><Moon size={14} /> Dark</Group>, value: 'dark' },
                                    { label: <Group gap={6}><Monitor size={14} /> System</Group>, value: 'auto' },
                                ]}
                            />
                        </Box>
                    </section>

                    <Divider style={{ opacity: 0.1 }} />

                    <section>
                        <Group gap="md" mb="md">
                            <ThemeIcon variant="light" color="blue" size="lg" radius="md">
                                <Bell size={18} />
                            </ThemeIcon>
                            <Box>
                                <Title order={3}>Attention Thresholds</Title>
                                <Text size="sm" c="dimmed">Configure how student focus is monitored and flagged.</Text>
                            </Box>
                        </Group>

                        <Stack gap="lg" pl={rem(48)}>
                            <Group justify="space-between">
                                <Box>
                                    <Text fw={600}>Distraction Tolerance</Text>
                                    <Text size="xs" c="dimmed">Seconds before a student is flagged as distracted.</Text>
                                </Box>
                                <NumberInput
                                    w={100}
                                    value={parseInt(settings.distraction_threshold_ms) / 1000}
                                    onChange={(val) => handleSettingsChange('distraction_threshold_ms', ((Number(val) || 0) * 1000).toString())}
                                    min={1}
                                    max={60}
                                />
                            </Group>

                            <Group justify="space-between">
                                <Box>
                                    <Text fw={600}>Auto-Nudge</Text>
                                    <Text size="xs" c="dimmed">Automatically send reminders to distracted students.</Text>
                                </Box>
                                <Switch 
                                    size="md"
                                    checked={settings.auto_nudge_enabled === '1'}
                                    onChange={(e) => handleSettingsChange('auto_nudge_enabled', e.currentTarget.checked ? '1' : '0')}
                                />
                            </Group>

                            <Stack gap={8}>
                                <Text fw={600} size="sm">Default Nudge Message</Text>
                                <TextInput
                                    placeholder="e.g. Please focus on the screen"
                                    value={settings.default_nudge_message}
                                    onChange={(e) => handleSettingsChange('default_nudge_message', e.target.value)}
                                />
                            </Stack>
                        </Stack>
                    </section>

                    <Divider style={{ opacity: 0.1 }} />

                    <section>
                        <Group gap="md" mb="md">
                            <ThemeIcon variant="light" color="cyan" size="lg" radius="md">
                                <Globe size={18} />
                            </ThemeIcon>
                            <Box>
                                <Title order={3}>Connectivity</Title>
                                <Text size="sm" c="dimmed">Infrastructure settings for remote resources.</Text>
                            </Box>
                        </Group>

                        <Stack gap="lg" pl={rem(48)}>
                            <Stack gap={8}>
                                <Text fw={600} size="sm">Server/Domain URL</Text>
                                <TextInput
                                    placeholder="http://localhost:3000"
                                    value={settings.server_url}
                                    onChange={(e) => handleSettingsChange('server_url', e.target.value)}
                                    description="Used for generating student invite and resource links."
                                />
                            </Stack>
                        </Stack>
                    </section>

                    <Divider style={{ opacity: 0.1 }} />

                    <section>
                        <Group gap="md" mb="md">
                            <ThemeIcon variant="light" color="red" size="lg" radius="md">
                                <ShieldCheck size={18} />
                            </ThemeIcon>
                            <Box>
                                <Title order={3}>Account & Privacy</Title>
                                <Text size="sm" c="dimmed">Manage your authentication and security.</Text>
                            </Box>
                        </Group>

                        <Group justify="space-between" pl={rem(48)} py="md" bg="rgba(239, 68, 68, 0.05)" style={{ borderRadius: 12 }}>
                            <Box>
                                <Text fw={600} c="red.4">Termination</Text>
                                <Text size="xs" c="red.4" opacity={0.7}>Logout of all sessions on this device.</Text>
                            </Box>
                            <Button 
                                variant="light" 
                                color="red" 
                                leftSection={<LogOut size={16} />}
                                onClick={onLogout}
                            >
                                Sign Out
                            </Button>
                        </Group>
                    </section>
                </Stack>
            </Card>
        </Stack>
    );
}
