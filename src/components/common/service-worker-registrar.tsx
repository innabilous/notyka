'use client';

import { useEffect, useState } from 'react';
import { ActionIcon, Button, Group, Paper, Text } from '@mantine/core';
import { RefreshCw, X } from 'lucide-react';
import classes from './service-worker-registrar.module.css';

/**
 * Registers the offline service worker once the page has loaded.
 * Listens for new service worker updates and prompts user to reload when available.
 */
export function ServiceWorkerRegistrar() {
	const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
	const [dismissed, setDismissed] = useState<boolean>(false);

	useEffect(() => {
		if (process.env.NODE_ENV !== 'production') return;
		if (!('serviceWorker' in navigator)) return;

		let refreshing = false;
		navigator.serviceWorker.addEventListener('controllerchange', () => {
			if (!refreshing) {
				refreshing = true;
				window.location.reload();
			}
		});

		const register = () => {
			navigator.serviceWorker
				.register('/sw.js', { scope: '/', updateViaCache: 'none' })
				.then((reg) => {
					if (reg.waiting) {
						setWaitingWorker(reg.waiting);
					}

					reg.addEventListener('updatefound', () => {
						const newWorker = reg.installing;
						if (!newWorker) return;

						newWorker.addEventListener('statechange', () => {
							if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
								setWaitingWorker(newWorker);
							}
						});
					});
				})
				.catch((error: unknown) => {
					console.warn('Service worker registration failed:', error);
				});
		};

		// Registering after load keeps the worker's precaching from competing with the first paint
		if (document.readyState === 'complete') {
			register();
			return;
		}
		window.addEventListener('load', register, { once: true });
		return () => window.removeEventListener('load', register);
	}, []);

	const handleUpdate = () => {
		if (waitingWorker) {
			waitingWorker.postMessage({ type: 'SKIP_WAITING' });
		}
	};

	if (!waitingWorker || dismissed) return null;

	return (
		<Paper p="sm" radius="md" className={classes.updateBanner} role="alert" aria-live="polite">
			<Group justify="space-between" align="center" gap="xs" wrap="nowrap">
				<Text size="sm" fw={500} style={{ flex: 1 }}>
					Доступна нова версія Notyka
				</Text>
				<Group gap={6} wrap="nowrap">
					<Button
						size="xs"
						variant="filled"
						color="blue"
						leftSection={<RefreshCw size={13} />}
						onClick={handleUpdate}
					>
						Оновити
					</Button>
					<ActionIcon
						size="sm"
						variant="subtle"
						color="gray"
						onClick={() => setDismissed(true)}
						aria-label="Закрити сповіщення про оновлення"
					>
						<X size={14} />
					</ActionIcon>
				</Group>
			</Group>
		</Paper>
	);
}
