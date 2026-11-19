'use client';

import { Button, Group, Modal, Stack, Text } from '@mantine/core';
import { getConfirmModalLabels } from '@/helpers/confirm-modal.helpers';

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
	confirmLabel,
	cancelLabel,
	onConfirm,
	onCancel,
}: ConfirmModalProps) {
	const labels = getConfirmModalLabels(confirmLabel, cancelLabel);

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
						{labels.cancelLabel}
					</Button>
					<Button color="red" size="xs" onClick={onConfirm} data-autofocus>
						{labels.confirmLabel}
					</Button>
				</Group>
			</Stack>
		</Modal>
	);
}
