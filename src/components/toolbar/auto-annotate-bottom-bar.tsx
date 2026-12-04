'use client';

import { Box, Text, UnstyledButton } from '@mantine/core';
import { Check, TriangleAlert, X } from 'lucide-react';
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
	/** Pixels between the staff lines of a photo too small for a reliable recognition; null hides the warning */
	lowResolutionSpacing?: number | null;
}

export function AutoAnnotateBottomBar({
	sensitivity,
	onSensitivityChange,
	onCancel,
	onConfirm,
	isProcessing = false,
	noteCount = 0,
	staffCount = 0,
	lowResolutionSpacing = null,
}: AutoAnnotateBottomBarProps) {
	const percent = `${Math.round(sensitivity * 100)}%`;
	const spacingText =
		lowResolutionSpacing === null ? '' : `≈${Math.round(lowResolutionSpacing)} px`;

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
				{lowResolutionSpacing !== null && (
					<Text
						component="p"
						className={classes.warning}
						role="status"
						title={`Між лініями нотного стану на фото лише ${spacingText}: частину нот може бути розпізнано неточно. Сфотографуйте аркуш ближче або візьміть скан більшої роздільності`}
					>
						<TriangleAlert size={12} aria-hidden="true" className={classes.warningIcon} />
						<span className={classes.warningText}>
							Мала роздільність фото: {spacingText} між лініями
						</span>
					</Text>
				)}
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
