import { useState, useEffect, useRef } from 'react';
import { 
    Stack, 
    Title, 
    Text, 
    Group, 
    Card, 
    Button, 
    TextInput, 
    Select, 
    Textarea, 
    ThemeIcon, 
    Box, 
    rem, 
    Grid, 
    Badge, 
    UnstyledButton,
    ActionIcon
} from '@mantine/core';
import { 
    FileText, 
    Download, 
    Trash2, 
    Upload, 
    File as FileIcon, 
    Image as ImageIcon, 
    FileCode, 
    CheckCircle2, 
    Tags, 
    Calendar,
    Plus,
    X,
    FolderOpen,
    BookOpen
} from 'lucide-react';
import type { Teacher, Note } from '../types';

interface NotesViewProps {
    user: Teacher;
}

export function NotesView({ user }: NotesViewProps) {
    const [notes, setNotes] = useState<Note[]>([]);
    const [isUploading, setIsUploading] = useState(false);
    const [uploadError, setUploadError] = useState('');
    const [uploadSuccess, setUploadSuccess] = useState(false);
    
    // Form state
    const [file, setFile] = useState<File | null>(null);
    const [displayName, setDisplayName] = useState('');
    const [category, setCategory] = useState('General Syllabus');
    const [description, setDescription] = useState('');
    
    // Drag & Drop state
    const [isDragging, setIsDragging] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        fetchNotes();
    }, []);

    const fetchNotes = async () => {
        try {
            const res = await fetch('/api/notes');
            const data = await res.json();
            setNotes(data);
        } catch (err) {
            console.error('Failed to fetch notes', err);
        }
    };

    const handleUpload = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!file) {
            setUploadError('Please select a file first.');
            return;
        }

        setIsUploading(true);
        setUploadError('');
        setUploadSuccess(false);

        const formData = new FormData();
        formData.append('file', file);
        formData.append('displayName', displayName || file.name);
        formData.append('uploaderId', user.id);
        formData.append('category', category);
        formData.append('description', description);

        try {
            const res = await fetch('/api/notes/upload', {
                method: 'POST',
                body: formData
            });
            const data = await res.json();
            if (data.success) {
                setFile(null);
                setDisplayName('');
                setCategory('General Syllabus');
                setDescription('');
                setUploadSuccess(true);
                setTimeout(() => setUploadSuccess(false), 3000);
                fetchNotes();
            } else {
                setUploadError(data.error || 'Upload failed');
            }
        } catch {
            setUploadError('Connection error during upload');
        } finally {
            setIsUploading(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm('Are you sure you want to delete this resource?')) return;
        try {
            await fetch(`/api/notes/${id}`, { method: 'DELETE' });
            fetchNotes();
        } catch (err) {
            console.error('Failed to delete note', err);
        }
    };

    const getFileIcon = (filename: string) => {
        if (filename.match(/\.(jpg|jpeg|png|gif|svg)$/i)) return <ImageIcon size={20} />;
        if (filename.match(/\.(js|jsx|ts|tsx|html|css|json)$/i)) return <FileCode size={20} />;
        return <FileText size={20} />;
    };

    const getIconColor = (filename: string) => {
        if (filename.match(/\.(jpg|jpeg|png|gif|svg)$/i)) return 'violet';
        if (filename.match(/\.(js|jsx|ts|tsx|html|css|json)$/i)) return 'teal';
        return 'blue';
    };

    const groupedNotes = notes.reduce((acc, note) => {
        const cat = note.category || (note.session_id ? 'Session Specific' : 'Uncategorized');
        if (!acc[cat]) acc[cat] = [];
        acc[cat].push(note);
        return acc;
    }, {} as Record<string, Note[]>);

    return (
        <Stack gap="xl" className="fade-in-up">
            <Group justify="space-between" align="flex-end">
                <Box>
                    <Group gap="md" mb={4}>
                        <ThemeIcon color="blue" variant="light" size="xl" radius="md">
                            <BookOpen size={24} />
                        </ThemeIcon>
                        <Title order={1} style={{ fontSize: rem(32), letterSpacing: rem(-1) }}>Knowledge Base</Title>
                    </Group>
                    <Text c="dimmed">Manage class resources, syllabus materials, and shared notes.</Text>
                </Box>
                <Card withBorder radius="md" p="sm" bg="rgba(59, 130, 246, 0.05)">
                    <Group gap="sm">
                        <ThemeIcon color="blue" variant="light"><FolderOpen size={16} /></ThemeIcon>
                        <Box>
                            <Text size="xs" fw={700} tt="uppercase" c="dimmed">Total Resources</Text>
                            <Text fw={800} size="xl">{notes.length}</Text>
                        </Box>
                    </Group>
                </Card>
            </Group>

            {user.role === 'teacher' && (
                <Card radius="lg" withBorder p="xl" >
                    <Group gap="md" mb="xl">
                        <ThemeIcon variant="light" color="blue" size="lg" radius="md">
                            <Upload size={20} />
                        </ThemeIcon>
                        <Title order={3}>Add New Resource</Title>
                    </Group>

                    <Grid gutter="xl">
                        <Grid.Col span={{ base: 12, md: 5 }}>
                            <UnstyledButton
                                onClick={() => fileInputRef.current?.click()}
                                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                                onDragLeave={() => setIsDragging(false)}
                                onDrop={(e) => {
                                    e.preventDefault();
                                    setIsDragging(false);
                                    if (e.dataTransfer.files?.[0]) {
                                        setFile(e.dataTransfer.files[0]);
                                        if (!displayName) setDisplayName(e.dataTransfer.files[0].name);
                                    }
                                }}
                                style={{
                                    width: '100%',
                                    height: '100%',
                                    minHeight: rem(200),
                                    border: `2px dashed ${isDragging ? 'var(--mantine-color-blue-filled)' : 'var(--wg-border)'}`,
                                    borderRadius: 16,
                                    backgroundColor: isDragging ? 'rgba(59, 130, 246, 0.08)' : 'var(--wg-hover)',
                                    transform: isDragging ? 'scale(1.01)' : 'scale(1)',
                                    transition: 'all 0.2s ease',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    padding: rem(40)
                                }}
                            >
                                <input 
                                    type="file" 
                                    ref={fileInputRef} 
                                    style={{ display: 'none' }} 
                                    onChange={(e) => {
                                        if (e.target.files?.[0]) {
                                            setFile(e.target.files[0]);
                                            if (!displayName) setDisplayName(e.target.files[0].name);
                                        }
                                    }}
                                />
                                
                                {file ? (
                                    <Stack align="center" gap="sm">
                                        <ThemeIcon size={64} radius="xl" variant="gradient" gradient={{ from: 'blue', to: 'cyan' }}>
                                            {getFileIcon(file.name)}
                                        </ThemeIcon>
                                        <Text fw={700} ta="center">{file.name}</Text>
                                        <Text size="xs" c="dimmed">{(file.size / 1024 / 1024).toFixed(2)} MB</Text>
                                        <Button variant="subtle" color="red" size="xs" leftSection={<X size={14} />} onClick={(e) => { e.stopPropagation(); setFile(null); }}>Remove</Button>
                                    </Stack>
                                ) : (
                                    <Stack align="center" gap="md">
                                        <ThemeIcon size={48} radius="xl" variant="light" color="gray">
                                            <Upload size={24} />
                                        </ThemeIcon>
                                        <Box ta="center">
                                            <Text fw={700}>Click or drag to upload</Text>
                                            <Text size="xs" c="dimmed">Max 10 MB · PDF, DOCX, PPTX, images, code, and more</Text>
                                        </Box>
                                    </Stack>
                                )}
                            </UnstyledButton>
                        </Grid.Col>

                        <Grid.Col span={{ base: 12, md: 7 }}>
                            <Stack gap="md">
                                <TextInput 
                                    label="Display Name"
                                    placeholder="e.g. Midterm Study Guide"
                                    value={displayName}
                                    onChange={(e) => setDisplayName(e.target.value)}
                                    leftSection={<FileIcon size={14} />}
                                />
                                <Select 
                                    label="Category"
                                    data={['General Syllabus', 'Lecture Slides', 'Assignments', 'Reading Material', 'Review Materials']}
                                    value={category}
                                    onChange={(val) => setCategory(val || 'General Syllabus')}
                                    leftSection={<Tags size={14} />}
                                />
                                <Textarea 
                                    label="Description (Optional)"
                                    placeholder="Add context for students..."
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    minRows={3}
                                />
                                
                                <Group justify="space-between" align="center" mt="md">
                                    <Box>
                                        {uploadError && <Text c="red" size="sm">{uploadError}</Text>}
                                        {uploadSuccess && (
                                            <Group gap={6} c="green">
                                                <CheckCircle2 size={16} />
                                                <Text size="sm">Upload successful!</Text>
                                            </Group>
                                        )}
                                    </Box>
                                    <Button 
                                        onClick={handleUpload} 
                                        loading={isUploading} 
                                        disabled={!file}
                                        leftSection={<Plus size={16} />}
                                    >
                                        {isUploading ? 'Uploading...' : 'Upload Resource'}
                                    </Button>
                                </Group>
                            </Stack>
                        </Grid.Col>
                    </Grid>
                </Card>
            )}

            {notes.length === 0 ? (
                <Card py={80} radius="lg" withBorder  style={{ borderStyle: 'dashed', textAlign: 'center' }}>
                    <ThemeIcon size={80} radius="xl" variant="light" color="gray" mx="auto" mb="xl">
                        <FileIcon size={40} opacity={0.3} />
                    </ThemeIcon>
                    <Title order={3} mb={8}>Resource Library Empty</Title>
                    <Text c="dimmed">No study materials or notes have been uploaded yet.</Text>
                </Card>
            ) : (
                <Stack gap={rem(64)}>
                    {Object.entries(groupedNotes).map(([catName, catNotes]) => (
                        <Box key={catName}>
                            <Group justify="space-between" mb="xl" style={{ borderBottom: '1px solid var(--wg-border-subtle)', pb: rem(16) }}>
                                <Group gap="md">
                                    <ThemeIcon variant="light" color="blue"><Tags size={18} /></ThemeIcon>
                                    <Title order={2} style={{ fontSize: rem(20) }}>{catName}</Title>
                                </Group>
                                <Badge variant="light" color="gray">{catNotes.length} Items</Badge>
                            </Group>

                            <Grid gutter="xl">
                                {catNotes.map(note => (
                                    <Grid.Col key={note.id} span={{ base: 12, sm: 6, lg: 4 }}>
                                        <Card radius="lg" withBorder p="xl"  h="100%" style={{ display: 'flex', flexDirection: 'column' }}>
                                            <Group mb="md" justify="space-between">
                                                <Group gap="md">
                                                    <ThemeIcon variant="light" color={getIconColor(note.filename)} size="lg" radius="md">
                                                        {getFileIcon(note.filename)}
                                                    </ThemeIcon>
                                                    <Box style={{ flex: 1, minWidth: 0 }}>
                                                        <Text fw={700} truncate>{note.display_name}</Text>
                                                        <Group gap={6} c="dimmed">
                                                            <Calendar size={12} />
                                                            <Text size="xs">{new Date(note.timestamp).toLocaleDateString()}</Text>
                                                        </Group>
                                                    </Box>
                                                </Group>
                                            </Group>

                                            <Text size="sm" c="dimmed" mb="xl" style={{ flex: 1 }}>
                                                {note.description || 'No description provided.'}
                                            </Text>

                                            <Group mt="auto" pt="md" style={{ borderTop: '1px solid var(--wg-border-subtle)' }}>
                                                <Button 
                                                    component="a"
                                                    href={`/api/notes/download/${note.id}`}
                                                    variant="light" 
                                                    fullWidth 
                                                    leftSection={<Download size={16} />}
                                                >
                                                    Download
                                                </Button>
                                                {user.role === 'teacher' && (
                                                    <ActionIcon 
                                                        variant="light" 
                                                        color="red" 
                                                        size="lg"
                                                        onClick={() => handleDelete(note.id)}
                                                    >
                                                        <Trash2 size={18} />
                                                    </ActionIcon>
                                                )}
                                            </Group>
                                        </Card>
                                    </Grid.Col>
                                ))}
                            </Grid>
                        </Box>
                    ))}
                </Stack>
            )}
        </Stack>
    );
}
