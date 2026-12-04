'use client';

import React, { useLayoutEffect, useRef, useState } from 'react';
import {
	Box,
	Button,
	Chip,
	Group,
	Popover,
	SegmentedControl,
	Stack,
	Text,
	UnstyledButton,
} from '@mantine/core';
import clsx from 'clsx';
import { ArrowUpDown, Lock, Minus, Plus, Unlock } from 'lucide-react';
import { ColorPalettePopover } from '@/components/modals/color-palette-popover';
import { ShapeType, StampCategory, ToolMode } from '@/types/editor.types';
import { SYNC_FIELDS, SyncField, SyncScope } from '@/helpers/stamp-sync.helpers';
import classes from './brush-settings.module.css';

interface BrushSettingsProps {
	currentMode: ToolMode;
	stampCategory?: StampCategory;
	selectedShape?: ShapeType;
	brushSize: number;
	sizeLocked: boolean;
	mainColor: string;
	strokeColor: string;
	stampBadgeMode?: boolean;
	isPaletteOpen?: boolean;
	onClosePalette?: () => void;
	onChangeMainColor?: (color: string) => void;
	onChangeStrokeColor?: (color: string) => void;
	onToggleBadgeMode?: (isBadge: boolean) => void;
	isSideSliderOpen?: boolean;
	onChangeSize: (size: number) => void;
	onToggleLock: (e: React.MouseEvent) => void;
	onTogglePalette: (e: React.MouseEvent) => void;
	onToggleSideSlider?: () => void;
	onSyncStamps?: (fields: readonly SyncField[], scope: SyncScope) => void;
	/** Label of the «same kind» scope, e.g. `Лише «A/4»` */
	syncSameLabel?: string;
}

const SYNC_FIELD_LABELS: Record<SyncField, string> = {
	size: 'Розмір',
	stroke: 'Обводка',
	fill: 'Заливка',
};

function isSyncField(value: string): value is SyncField {
	return value === 'size' || value === 'stroke' || value === 'fill';
}

function isSyncScope(value: string): value is SyncScope {
	return value === 'category' || value === 'same';
}

export function BrushSettings({
	currentMode,
	stampCategory,
	selectedShape,
	brushSize,
	sizeLocked,
	mainColor,
	strokeColor,
	stampBadgeMode,
	isPaletteOpen,
	onClosePalette,
	onChangeMainColor,
	onChangeStrokeColor,
	onToggleBadgeMode,
	isSideSliderOpen,
	onChangeSize,
	onToggleLock,
	onTogglePalette,
	onToggleSideSlider,
	onSyncStamps,
	syncSameLabel = 'Лише такі самі',
}: BrushSettingsProps) {
	const previewRef = useRef<HTMLDivElement>(null);
	const [isSyncOpen, setIsSyncOpen] = useState(false);
	const [syncFields, setSyncFields] = useState<SyncField[]>(['size']);
	const [syncScope, setSyncScope] = useState<SyncScope>('category');

	const isStamp = currentMode === 'stamp' || currentMode === 'select';
	const isEraser = currentMode === 'eraser';
	const isShapes = isStamp && stampCategory === 'shapes';
	const isFillTransparent = isStamp && mainColor === 'transparent';
	const isStrokeTransparent = isStamp && strokeColor === 'transparent';

	// For shapes with transparent fill and colored stroke, display stroke color as preview fill
	const previewBgColor =
		isShapes && isFillTransparent && !isStrokeTransparent
			? strokeColor
			: isFillTransparent
				? 'transparent'
				: mainColor;

	// Preview border color: use visible stamp stroke color when present, otherwise neutral border
	const previewBorderColor = isStamp && !isStrokeTransparent ? strokeColor : 'var(--line-strong)';

	useLayoutEffect(() => {
		const el = previewRef.current;
		if (!el) return;
		el.style.setProperty('--preview-bg', previewBgColor);
		el.style.setProperty('--preview-border', previewBorderColor);
	}, [previewBgColor, previewBorderColor]);

	if (currentMode === 'ruler') {
		return null;
	}

	function handleDecrease() {
		onChangeSize(Math.max(1, brushSize - 1));
	}

	function handleIncrease() {
		onChangeSize(Math.min(100, brushSize + 1));
	}

	return (
		<Box id="brush-settings" className={classes.root}>
			<UnstyledButton
				id="btn-size-lock"
				className={clsx(
					'btn-size-lock',
					classes.sizeLock,
					sizeLocked && clsx('locked', classes.sizeLockLocked),
					!isStamp && 'hidden',
				)}
				aria-label={
					sizeLocked ? 'Спільний розмір для всіх нот' : 'Кожна нота має власний розмір'
				}
				aria-pressed={sizeLocked}
				onClick={onToggleLock}
			>
				{sizeLocked ? <Lock className="icon" /> : <Unlock className="icon" />}
			</UnstyledButton>

			{isStamp && onSyncStamps && (
				<Popover
					opened={isSyncOpen}
					onChange={setIsSyncOpen}
					position="bottom-start"
					width={260}
					trapFocus={false}
				>
					<Popover.Target>
						<UnstyledButton
							id="btn-size-sync-category"
							className={clsx('btn-size-step', isSyncOpen && 'active')}
							aria-label="Синхронізувати інші елементи з поточним"
							title="Синхронізувати інші елементи з поточним"
							aria-expanded={isSyncOpen}
							onClick={() => setIsSyncOpen((o) => !o)}
						>
							<ArrowUpDown className="icon" />
						</UnstyledButton>
					</Popover.Target>
					{/* Sync menu: what to copy and to which stamps (185) */}
					<Popover.Dropdown>
						<Stack gap="sm">
							<Text size="xs" fw={700} c="dimmed" tt="uppercase" lts="0.04em">
								Як у поточного
							</Text>
							<Chip.Group
								multiple
								value={syncFields}
								onChange={(values) => setSyncFields(values.filter(isSyncField))}
							>
								<Group gap={6}>
									{SYNC_FIELDS.map((field) => (
										<Chip key={field} value={field} size="sm">
											{SYNC_FIELD_LABELS[field]}
										</Chip>
									))}
								</Group>
							</Chip.Group>
							<SegmentedControl
								fullWidth
								size="xs"
								value={syncScope}
								onChange={(value) => {
									if (isSyncScope(value)) setSyncScope(value);
								}}
								data={[
									{ value: 'category', label: 'Усі в розділі' },
									{ value: 'same', label: syncSameLabel },
								]}
							/>
							<Button
								size="xs"
								disabled={syncFields.length === 0}
								onClick={() => {
									onSyncStamps(syncFields, syncScope);
									setIsSyncOpen(false);
								}}
							>
								Застосувати
							</Button>
						</Stack>
					</Popover.Dropdown>
				</Popover>
			)}

			<Box className="size-stepper-wrap">
				<UnstyledButton
					className="btn-size-step"
					aria-label="Зменшити розмір"
					title="Зменшити (-1)"
					onClick={handleDecrease}
				>
					<Minus className="icon" />
				</UnstyledButton>

				<UnstyledButton
					className={clsx('btn-size-value', isSideSliderOpen && 'active')}
					aria-label={`Розмір: ${brushSize}. Натисніть для повзунка`}
					aria-pressed={Boolean(isSideSliderOpen)}
					title="Змінити розмір повзунком"
					onClick={onToggleSideSlider}
				>
					<span>{brushSize}</span>
				</UnstyledButton>

				<UnstyledButton
					className="btn-size-step"
					aria-label="Збільшити розмір"
					title="Збільшити (+1)"
					onClick={handleIncrease}
				>
					<Plus className="icon" />
				</UnstyledButton>
			</Box>

			<ColorPalettePopover
				opened={Boolean(isPaletteOpen)}
				onClose={onClosePalette}
				currentMode={currentMode}
				stampCategory={stampCategory}
				selectedShape={selectedShape}
				mainColor={mainColor}
				strokeColor={strokeColor}
				stampBadgeMode={stampBadgeMode}
				onChangeMainColor={onChangeMainColor ?? (() => undefined)}
				onChangeStrokeColor={onChangeStrokeColor ?? (() => undefined)}
				onToggleBadgeMode={onToggleBadgeMode}
			>
				<UnstyledButton
					id="btn-toggle-palette"
					className={clsx('btn-toggle-palette', classes.paletteTrigger, isEraser && 'hidden')}
					aria-label="Кольори"
					onClick={onTogglePalette}
				>
					<Box id="color-preview" ref={previewRef} className={classes.colorPreview}>
						<span
							id="stroke-transparent-icon"
							className={clsx(
								classes.transparentIcon,
								(isShapes || !(isStrokeTransparent && !isFillTransparent)) && 'hidden',
							)}
						>
							✕
						</span>
					</Box>
				</UnstyledButton>
			</ColorPalettePopover>
		</Box>
	);
}
