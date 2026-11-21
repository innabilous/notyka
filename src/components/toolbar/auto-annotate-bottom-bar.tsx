'use client';

import { Box, Group, Loader, Slider, Text, UnstyledButton } from '@mantine/core';
import { Check, X } from 'lucide-react';
import classes from './auto-annotate-bottom-bar.module.css';

interface AutoAnnotateBottomBarProps {
	sensitivity: number;
	onSensitivityChange: (val: number) => void;
	onCancel: () => void;
	onConfirm: () => void;
	isProcessing?: boolean;
	noteCount?: number;
	staffCount?: number;
}

export function AutoAnnotateBottomBar({
	sensitivity,
	onSensitivityChange,
	onCancel,
	onConfirm,
	isProcessing = false,
	noteCount = 0,
	staffCount = 0,
}: AutoAnnotateBottomBarProps) {
	return (
		<Box className={classes.root} id="auto-annotate-bottom-bar">
			{/* Left: Cancel button (✕) */}
			<UnstyledButton
				className={classes.actionBtnCancel}
				onClick={onCancel}
				aria-label="Скасувати автопідпис"
				title="Скасувати (Esc)"
			>
				<X size={20} />
			</UnstyledButton>

			{/* Center: Sensitivity slider and stats */}
			<Box className={classes.sliderContainer}>
				<Group justify="space-between" align="center" gap="xs" px={2}>
					<Text className={classes.label}>Чутливість: {Math.round(sensitivity * 100)}%</Text>
					{isProcessing ? (
						<Group gap={4}>
							<Loader size={10} color="var(--accent)" />
							<Text className={classes.stats}>Пошук...</Text>
						</Group>
					) : (
						<Text className={classes.stats}>
							{noteCount} нот{staffCount > 0 ? ` · ${staffCount} стан.` : ''}
						</Text>
					)}
				</Group>

				<Slider
					value={sensitivity}
					onChange={onSensitivityChange}
					min={0.2}
					max={0.8}
					step={0.05}
					size="sm"
					classNames={{
						track: classes.sliderTrack,
						bar: classes.sliderBar,
						thumb: classes.sliderThumb,
					}}
				/>
			</Box>

			{/* Right: Confirm button (✓) */}
			<UnstyledButton
				className={classes.actionBtnConfirm}
				onClick={onConfirm}
				disabled={noteCount === 0 || isProcessing}
				aria-label="Підтвердити автопідпис"
				title={noteCount > 0 ? 'Підтвердити (Enter)' : 'Не знайдено нот для підтвердження'}
			>
				<Check size={20} />
			</UnstyledButton>
		</Box>
	);
}
