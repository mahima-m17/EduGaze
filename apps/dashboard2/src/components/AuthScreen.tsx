import { useState } from 'react';
import { 
    Paper,
    TextInput, 
    PasswordInput, 
    Button, 
    Title, 
    Text, 
    Container, 
    Alert,
    Stack,
    Box,
    rem,
    Group,
    Anchor
} from '@mantine/core';
import { AlertCircle, Lock, User, ShieldCheck, LogIn, UserPlus } from 'lucide-react';
import { COLOR_PRIMARY } from '../colors';

interface AuthScreenProps {
    handleAuth: (e: React.FormEvent, mode: 'login' | 'register') => void;
    usernameInput: string;
    setUsernameInput: (val: string) => void;
    passwordInput: string;
    setPasswordInput: (val: string) => void;
    nameInput: string;
    setNameInput: (val: string) => void;
    isAuthLoading: boolean;
    authError: string;
}

export function AuthScreen({
    handleAuth,
    usernameInput,
    setUsernameInput,
    passwordInput,
    setPasswordInput,
    nameInput,
    setNameInput,
    isAuthLoading,
    authError
}: AuthScreenProps) {
    const [mode, setMode] = useState<'login' | 'register'>('login');
    const isRegister = mode === 'register';

    return (
        <Box 
            style={{ 
                height: '100vh', 
                background: `radial-gradient(circle at top right, var(--wg-gradient-start), var(--wg-bg))`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
            }}
        >
            <Container size={420}>
                <Stack align="center" mb={40} gap={10}>
                    <Group gap={8} align="center">
                        <Text size={rem(48)}>👁️</Text>
                        <ShieldCheck size={32} color={COLOR_PRIMARY} style={{ filter: 'drop-shadow(0 0 10px rgba(59, 130, 246, 0.5))' }} />
                    </Group>
                    <Title order={1} style={{ letterSpacing: rem(-1) }}>
                        WebGazer
                    </Title>
                    <Text c="dimmed" size="sm" ta="center">
                        {isRegister ? 'Create a Teacher Account' : 'Secure Teacher Dashboard Login'}
                    </Text>
                </Stack>

                <Paper radius="md" p="xl" withBorder>
                    <form onSubmit={(e) => handleAuth(e, mode)}>
                        <Stack>
                            {authError && (
                                <Alert icon={<AlertCircle size={16} />} title={isRegister ? 'Registration Error' : 'Authentication Error'} color="red" variant="light">
                                    {authError}
                                </Alert>
                            )}

                            {isRegister && (
                                <TextInput
                                    label="Display Name"
                                    placeholder="Your full name"
                                    value={nameInput}
                                    onChange={(e) => setNameInput(e.currentTarget.value)}
                                    required
                                    leftSection={<User size={16} />}
                                />
                            )}

                            <TextInput
                                label="Username"
                                placeholder="Enter your username"
                                value={usernameInput}
                                onChange={(e) => setUsernameInput(e.currentTarget.value)}
                                required
                                leftSection={<User size={16} />}
                            />

                            <PasswordInput
                                label="Password"
                                placeholder={isRegister ? 'Choose a password' : 'Your password'}
                                value={passwordInput}
                                onChange={(e) => setPasswordInput(e.currentTarget.value)}
                                required
                                leftSection={<Lock size={16} />}
                            />

                            <Button 
                                type="submit" 
                                fullWidth 
                                mt="xl" 
                                size="md" 
                                loading={isAuthLoading}
                                variant="gradient"
                                gradient={{ from: 'blue', to: 'cyan' }}
                                leftSection={isRegister ? <UserPlus size={18} /> : <LogIn size={18} />}
                            >
                                {isRegister ? 'Create Account' : 'Sign In'}
                            </Button>
                        </Stack>
                    </form>
                </Paper>

                <Text ta="center" mt="md" size="sm" c="dimmed">
                    {isRegister ? 'Already have an account?' : "Don't have an account?"}{' '}
                    <Anchor component="button" type="button" size="sm" onClick={() => setMode(isRegister ? 'login' : 'register')}>
                        {isRegister ? 'Sign in' : 'Register'}
                    </Anchor>
                </Text>

                <Text ta="center" mt="xl" size="xs" c="dimmed">
                    &copy; 2026 EduGazer. Academic Integrity Redefined.
                </Text>
            </Container>
        </Box>
    );
}
