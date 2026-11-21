'use client';

import { Box, Text, UnstyledButton } from '@mantine/core';
import { Check, X } from 'lucide-react';
import { InlineSlider } from '@/components/common/inline-slider';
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
	const percent = `${Math.round(sensitivity * 100)}%`;

	return (
		<Box className={classes.root} id="auto-annotate-bottom-bar">
			<UnstyledButton
				className={classes.tool}
				onClick={onCancel}
				aria-label="Скасувати автопідпис"
				title="Скасувати (Esc)"
			>
				<X size={20} />
			</UnstyledButton>

			<Box className={classes.center}>
				<Box className={classes.info}>
					<Text component="span" className={classes.label}>
						Чутливість {percent}
					</Text>
					<Text component="span" className={classes.stats} aria-live="polite">
						{isProcessing
							? 'Пошук…'
							: `${noteCount} нот${staffCount > 0 ? ` · ${staffCount} стан.` : ''}`}
					</Text>
				</Box>
				<InlineSlider
					value={sensitivity}
					min={0.2}
					max={0.8}
					step={0.05}
					onChange={onSensitivityChange}
					label="Чутливість розпізнавання"
					valueText={percent}
				/>
			</Box>

			<UnstyledButton
				className={classes.confirm}
				onClick={onConfirm}
				disabled={noteCount === 0 || isProcessing}
				aria-label="Підтвердити автопідпис"
				title={noteCount > 0 ? 'Підтвердити (Enter)' : 'Нот не знайдено'}
			>
				<Check size={20} />
			</UnstyledButton>
		</Box>
	);
}
