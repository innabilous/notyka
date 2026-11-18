'use client';

import { useEffect } from 'react';
import { Button, Container, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface ErrorProps {
	error: Error & { digest?: string };
	reset: () => void;
}

export default function GlobalError({ error, reset }: ErrorProps) {
	useEffect(() => {
		// Log error for debugging
		console.error('Unhandled application error:', error);
	}, [error]);

	const handleReload = () => {
		window.location.reload();
	};

	return (
		<Container
			size="xs"
			py="xl"
			style={{
				minHeight: '100dvh',
				display: 'flex',
				alignItems: 'center',
				justifyContent: 'center',
			}}
		>
			<Paper p="xl" radius="lg" withBorder style={{ width: '100%', textAlign: 'center' }}>
				<Stack align="center" gap="md">
					<AlertTriangle size={48} color="var(--mantine-color-red-6)" />
					<Title order={2} size="h3">
						Сталася помилка
					</Title>
					<Text size="sm" c="dimmed">
						Не хвилюйтеся, ваші збережені проєкти та сесія надійно збережені в памʼяті
						пристрою.
					</Text>
					<Group justify="center" gap="sm" mt="sm">
						<Button
							variant="filled"
							color="blue"
							leftSection={<RotateCcw size={16} />}
							onClick={() => reset()}
						>
							Спробувати знову
						</Button>
						<Button
							variant="default"
							leftSection={<RefreshCw size={16} />}
							onClick={handleReload}
						>
							Перезавантажити
						</Button>
					</Group>
				</Stack>
			</Paper>
		</Container>
	);
}
