'use client';

import React from 'react';
import { Button, Group, Modal, Stack, Text } from '@mantine/core';

interface ConfirmModalProps {
	opened: boolean;
	title: string;
	message: string;
	confirmLabel?: string;
	cancelLabel?: string;
	onConfirm: () => void;
	onCancel: () => void;
}

export function ConfirmModal({
	opened,
	title,
	message,
	confirmLabel = 'Підтвердити',
	cancelLabel = 'Скасувати',
	onConfirm,
	onCancel,
}: ConfirmModalProps) {
	return (
		<Modal
			opened={opened}
			onClose={onCancel}
			title={
				<Text fw={600} size="md">
					{title}
				</Text>
			}
			size="xs"
			centered
		>
			<Stack gap="md">
				<Text size="sm" c="dimmed">
					{message}
				</Text>
				<Group justify="flex-end" gap="xs">
					<Button variant="default" size="xs" onClick={onCancel}>
						{cancelLabel}
					</Button>
					<Button color="red" size="xs" onClick={onConfirm} data-autofocus>
						{confirmLabel}
					</Button>
				</Group>
			</Stack>
		</Modal>
	);
}
