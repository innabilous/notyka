'use client';

import {
	ActionIcon,
	Box,
	ColorSwatch,
	Group,
	Popover,
	SegmentedControl,
	Stack,
	Text,
	Tooltip,
} from '@mantine/core';
import clsx from 'clsx';
import { Ban, Check, Pipette } from 'lucide-react';
import { PALETTE_COLORS } from '@/constants/editor.constants';
import { ShapeType, StampCategory, ToolMode } from '@/types/editor.types';
import { isLightColor } from '@/helpers/color.helpers';
import classes from './color-palette-popover.module.css';

export interface ColorPalettePopoverProps {
	opened: boolean;
	onClose?: () => void;
	currentMode: ToolMode;
	stampCategory?: StampCategory;
	selectedShape?: ShapeType;
	mainColor: string;
	strokeColor: string;
	stampBadgeMode?: boolean;
	onChangeMainColor: (color: string) => void;
	onChangeStrokeColor: (color: string) => void;
	onToggleBadgeMode?: (isBadge: boolean) => void;
	children?: React.ReactNode;
}

interface PaletteGridProps {
	selectedColor: string;
	onSelectColor: (color: string) => void;
	showTransparent?: boolean;
	isTransparentSelected?: boolean;
	isTransparentDisabled?: boolean;
	transparentTooltip?: string;
	onSelectTransparent?: () => void;
	ariaPrefix: string;
}

function PaletteGrid({
	selectedColor,
	onSelectColor,
	showTransparent = false,
	isTransparentSelected = false,
	isTransparentDisabled = false,
	transparentTooltip = 'Без кольору (прозоро)',
	onSelectTransparent,
	ariaPrefix,
}: PaletteGridProps) {
	const normSelected = selectedColor.toLowerCase();
	const isCustom =
		!PALETTE_COLORS.some((c) => c.toLowerCase() === normSelected) &&
		normSelected !== 'transparent' &&
		normSelected.startsWith('#');

	return (
		<Box className={classes.grid}>
			{PALETTE_COLORS.map((color) => {
				const isSelected = normSelected === color.toLowerCase();
				const isLight = isLightColor(color);

				return (
					<ColorSwatch
						key={`${ariaPrefix}-${color}`}
						component="button"
						type="button"
						color={color}
						size={28}
						radius="xl"
						className={clsx(classes.swatch, isSelected && classes.swatchSelected)}
						onClick={() => onSelectColor(color)}
						aria-label={`Обрати ${ariaPrefix} ${color}`}
					>
						{isSelected && (
							<Check
								size={15}
								strokeWidth={3}
								color={isLight ? '#000000' : '#ffffff'}
								className={classes.checkIcon}
							/>
						)}
					</ColorSwatch>
				);
			})}

			{isCustom && (
				<ColorSwatch
					key={`${ariaPrefix}-custom-${selectedColor}`}
					component="button"
					type="button"
					color={selectedColor}
					size={28}
					radius="xl"
					className={clsx(classes.swatch, classes.swatchSelected)}
					onClick={() => onSelectColor(selectedColor)}
					aria-label={`Обрати власний колір ${selectedColor}`}
				>
					<Check
						size={15}
						strokeWidth={3}
						color={isLightColor(selectedColor) ? '#000000' : '#ffffff'}
						className={classes.checkIcon}
					/>
				</ColorSwatch>
			)}

			{showTransparent ? (
				<Tooltip label={transparentTooltip}>
					<ActionIcon
						variant="subtle"
						size={28}
						radius="xl"
						className={clsx(
							classes.transparentBtn,
							isTransparentSelected && classes.transparentBtnSelected,
						)}
						disabled={isTransparentDisabled}
						onClick={onSelectTransparent}
						aria-label="Вимкнути колір"
					>
						<Ban size={15} color="#ef4444" strokeWidth={isTransparentSelected ? 2.5 : 2} />
					</ActionIcon>
				</Tooltip>
			) : (
				<Box w={28} h={28} />
			)}
		</Box>
	);
}

interface PipettePickerProps {
	value: string;
	onChange: (color: string) => void;
}

function PipettePicker({ value, onChange }: PipettePickerProps) {
	return (
		<Box component="label" className={classes.pipetteLabel} onClick={(e) => e.stopPropagation()}>
			<Pipette size={12} strokeWidth={2} />
			<Text size="xs" c="dimmed">
				Свій
			</Text>
			<input
				type="color"
				value={value.startsWith('#') ? value : '#ef4444'}
				onChange={(e) => onChange(e.target.value)}
				onClick={(e) => e.stopPropagation()}
				className={classes.pipetteInput}
			/>
		</Box>
	);
}

//! Заміна на Mantine Popover (фокус-трап, Esc, без глобального handleDocClick) (Task 120, 121)
export function ColorPalettePopover({
	opened,
	onClose,
	children,
	currentMode,
	stampCategory,
	selectedShape = 'rect',
	mainColor,
	strokeColor,
	stampBadgeMode = false,
	onChangeMainColor,
	onChangeStrokeColor,
	onToggleBadgeMode,
}: ColorPalettePopoverProps) {
	const isStamp = currentMode === 'stamp' || currentMode === 'select';
	const isShapes = isStamp && stampCategory === 'shapes';

	function renderContent() {
		// Arrow shape uses a single color without fill/stroke split
		if (isShapes && selectedShape === 'arrow') {
			const arrowColor =
				strokeColor && strokeColor !== 'transparent'
					? strokeColor
					: mainColor && mainColor !== 'transparent'
						? mainColor
						: '#ef4444';

			const handleSetArrowColor = (color: string) => {
				onChangeMainColor(color);
				onChangeStrokeColor(color);
			};

			return (
				<Stack gap={6}>
					<Group justify="space-between" align="center">
						<Text size="xs" fw={600} c="dimmed">
							Колір стрілки:
						</Text>
						<PipettePicker value={arrowColor} onChange={handleSetArrowColor} />
					</Group>

					<PaletteGrid
						selectedColor={arrowColor}
						onSelectColor={handleSetArrowColor}
						showTransparent={false}
						ariaPrefix="колір стрілки"
					/>
				</Stack>
			);
		}

		// Rectangle and circle/oval allow independent fill and stroke, but at least one must remain visible
		if (isShapes && (selectedShape === 'rect' || selectedShape === 'circle')) {
			const isFillTransparent = mainColor === 'transparent';
			const isStrokeTransparent = strokeColor === 'transparent';

			return (
				<Stack gap="xs">
					{/* 1. Shape fill color */}
					<Stack gap={6}>
						<Group justify="space-between" align="center">
							<Text size="xs" fw={600} c="dimmed">
								Заливка фігури:
							</Text>
							<PipettePicker value={mainColor} onChange={onChangeMainColor} />
						</Group>

						<PaletteGrid
							selectedColor={mainColor}
							onSelectColor={onChangeMainColor}
							showTransparent={true}
							isTransparentSelected={isFillTransparent}
							isTransparentDisabled={isStrokeTransparent}
							transparentTooltip={
								isStrokeTransparent
									? 'Фігура має мати обводку або заливку'
									: 'Без заливки (прозоро)'
							}
							onSelectTransparent={() =>
								!isStrokeTransparent && onChangeMainColor('transparent')
							}
							ariaPrefix="заливка"
						/>
					</Stack>

					{/* 2. Shape stroke color */}
					<Stack gap={6}>
						<Group justify="space-between" align="center">
							<Text size="xs" fw={600} c="dimmed">
								Обводка фігури:
							</Text>
							<PipettePicker value={strokeColor} onChange={onChangeStrokeColor} />
						</Group>

						<PaletteGrid
							selectedColor={strokeColor}
							onSelectColor={onChangeStrokeColor}
							showTransparent={true}
							isTransparentSelected={isStrokeTransparent}
							isTransparentDisabled={isFillTransparent}
							transparentTooltip={
								isFillTransparent
									? 'Фігура має мати обводку або заливку'
									: 'Без обводки (прозоро)'
							}
							onSelectTransparent={() =>
								!isFillTransparent && onChangeStrokeColor('transparent')
							}
							ariaPrefix="обводка"
						/>
					</Stack>
				</Stack>
			);
		}

		return (
			<Stack gap="xs">
				<Stack gap={6}>
					<Group justify="space-between" align="center">
						<Text size="xs" fw={600} c="dimmed">
							{isStamp ? 'Колір штампа:' : 'Колір олівця:'}
						</Text>
						<PipettePicker value={mainColor} onChange={onChangeMainColor} />
					</Group>

					<PaletteGrid
						selectedColor={mainColor}
						onSelectColor={onChangeMainColor}
						showTransparent={false}
						ariaPrefix={isStamp ? 'колір штампа' : 'колір олівця'}
					/>
				</Stack>

				{isStamp && (
					<Stack gap={6}>
						<Group justify="space-between" align="center">
							<Text size="xs" fw={600} c="dimmed">
								{stampBadgeMode ? 'Колір плашки:' : 'Колір обводки:'}
							</Text>
							<PipettePicker value={strokeColor} onChange={onChangeStrokeColor} />
						</Group>

						{/* Style switcher: outline stroke or solid badge */}
						<SegmentedControl
							fullWidth
							size="xs"
							withItemsBorders={false}
							value={stampBadgeMode ? 'badge' : 'stroke'}
							onChange={(val) => onToggleBadgeMode?.(val === 'badge')}
							data={[
								{ label: 'Обводка', value: 'stroke' },
								{ label: 'Плашка', value: 'badge' },
							]}
						/>

						<PaletteGrid
							selectedColor={strokeColor}
							onSelectColor={onChangeStrokeColor}
							showTransparent={true}
							isTransparentSelected={strokeColor === 'transparent'}
							transparentTooltip="Вимкнути обводку"
							onSelectTransparent={() => onChangeStrokeColor('transparent')}
							ariaPrefix="обводка штампа"
						/>
					</Stack>
				)}
			</Stack>
		);
	}

	return (
		<Popover
			opened={opened}
			onChange={(isOpen) => {
				if (!isOpen) onClose?.();
			}}
			position="bottom"
			shadow="xl"
			radius="lg"
			withinPortal
			trapFocus
		>
			{children ? <Popover.Target>{children}</Popover.Target> : null}
			<Popover.Dropdown
				id="color-palette-popup"
				className={clsx('popup', classes.paletteDropdown)}
			>
				{renderContent()}
			</Popover.Dropdown>
		</Popover>
	);
}
