'use client';

import { Box, Group, SegmentedControl } from '@mantine/core';
import { OmrClefMode } from '@/services/omr/omr.types';
import classes from './auto-annotate-top-bar.module.css';

interface AutoAnnotateTopBarProps {
	clefMode: OmrClefMode;
	onClefModeChange: (val: OmrClefMode) => void;
	placement: 'below-staff' | 'below-note';
	onPlacementChange: (val: 'below-staff' | 'below-note') => void;
}

function isOmrClefMode(val: string): val is OmrClefMode {
	return val === 'treble' || val === 'bass' || val === 'both';
}

function isOmrPlacement(val: string): val is 'below-staff' | 'below-note' {
	return val === 'below-staff' || val === 'below-note';
}

function BelowStaffIcon() {
	return (
		<svg
			width={16}
			height={16}
			viewBox="0 0 18 18"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<line x1="2" y1="4" x2="16" y2="4" />
			<line x1="2" y1="8" x2="16" y2="8" />
			<line x1="2" y1="13" x2="16" y2="13" strokeDasharray="2 2" strokeWidth="1.2" />
			<circle cx="5" cy="13" r="1.3" fill="currentColor" />
			<circle cx="9" cy="13" r="1.3" fill="currentColor" />
			<circle cx="13" cy="13" r="1.3" fill="currentColor" />
		</svg>
	);
}

function BelowNoteIcon() {
	return (
		<svg
			width={16}
			height={16}
			viewBox="0 0 18 18"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<ellipse
				cx="6.5"
				cy="9"
				rx="3.5"
				ry="2.5"
				fill="currentColor"
				transform="rotate(-20 6.5 9)"
			/>
			<line x1="9.5" y1="8" x2="9.5" y2="2" />
			<circle cx="6.5" cy="14.5" r="1.4" fill="currentColor" />
		</svg>
	);
}

export function AutoAnnotateTopBar({
	clefMode,
	onClefModeChange,
	placement,
	onPlacementChange,
}: AutoAnnotateTopBarProps) {
	return (
		<Group className={classes.root} gap={6} wrap="nowrap" justify="center">
			{/* Which staves to annotate; the clef of every staff is detected from the image */}
			<SegmentedControl
				size="xs"
				value={clefMode}
				onChange={(val) => {
					if (isOmrClefMode(val)) onClefModeChange(val);
				}}
				aria-label="Які стани підписувати"
				data={[
					{
						value: 'treble',
						label: (
							<Box className={classes.iconLabel} title="Лише стани зі скрипковим ключем">
								𝄞
							</Box>
						),
					},
					{
						value: 'bass',
						label: (
							<Box className={classes.iconLabel} title="Лише стани з басовим ключем">
								𝄢
							</Box>
						),
					},
					{
						value: 'both',
						label: (
							<Box className={classes.iconLabel} title="Усі стани">
								𝄞𝄢
							</Box>
						),
					},
				]}
				className={classes.segmented}
				classNames={{ label: classes.label }}
			/>

			{/* Placement selector (icons) */}
			<SegmentedControl
				size="xs"
				value={placement}
				onChange={(val) => {
					if (isOmrPlacement(val)) onPlacementChange(val);
				}}
				data={[
					{
						value: 'below-staff',
						label: (
							<Box className={classes.iconLabel} title="Під нотним станом (на лінійці)">
								<BelowStaffIcon />
							</Box>
						),
					},
					{
						value: 'below-note',
						label: (
							<Box className={classes.iconLabel} title="Під кожною нотою">
								<BelowNoteIcon />
							</Box>
						),
					},
				]}
				className={classes.segmented}
				classNames={{ label: classes.label }}
			/>
		</Group>
	);
}
