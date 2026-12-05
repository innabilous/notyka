'use client';

import { Box, SegmentedControl } from '@mantine/core';
import { EraserMode } from '@/types/editor.types';
import classes from './eraser-mode-bar.module.css';

const ERASER_MODES: { value: EraserMode; label: string }[] = [
	{ value: 'category', label: 'Розділ' },
	{ value: 'same', label: 'Такі самі' },
	{ value: 'all', label: 'Усе' },
];

function isEraserMode(val: string): val is EraserMode {
	return ERASER_MODES.some((mode) => mode.value === val);
}

interface EraserModeBarProps {
	mode: EraserMode;
	onChangeMode: (mode: EraserMode) => void;
}

/** What the eraser wipes: decided by the first item it touches, unless it is «Усе» */
export function EraserModeBar({ mode, onChangeMode }: EraserModeBarProps) {
	return (
		<Box id="eraser-settings" className={classes.root} aria-label="Що стирає гумка">
			<SegmentedControl
				fullWidth
				value={mode}
				data={ERASER_MODES}
				onChange={(val) => {
					if (isEraserMode(val)) onChangeMode(val);
				}}
				aria-label="Що стирає гумка"
			/>
		</Box>
	);
}
