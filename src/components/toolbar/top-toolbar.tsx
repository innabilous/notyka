'use client';

import React from 'react';
import { Box, UnstyledButton } from '@mantine/core';
import clsx from 'clsx';
import { Menu, Redo2, Trash2, Undo2 } from 'lucide-react';
import { ImageMenuModal } from '@/components/modals/image-menu-modal';
import { BrushSettings } from '@/components/settings/brush-settings';
import { RulerSettings } from '@/components/settings/ruler-settings';
import { SelectSettings } from '@/components/settings/select-settings';
import {
	SelectionMode,
	SelectionShape,
	ShapeType,
	StampCategory,
	ToolMode,
} from '@/types/editor.types';
import classes from './top-toolbar.module.css';

interface TopToolbarProps {
	canUndo: boolean;
	canRedo: boolean;
	currentMode: ToolMode;
	stampCategory?: StampCategory;
	brushSize: number;
	sizeLocked: boolean;
	mainColor: string;
	strokeColor: string;
	isSideSliderOpen?: boolean;
	compactRulers?: boolean;
	areaSelectEnabled?: boolean;
	selectionShape?: SelectionShape;
	selectionMode?: SelectionMode;
	selectedCount?: number;
	rulersVisible?: boolean;
	rulersSnap?: boolean;
	rulersSnapItems?: boolean;
	rulersAttachContent?: boolean;
	rulersShowDistance?: boolean;
	rulersLockEqualDistance?: boolean;
	rulersCount?: number;
	selectedShape?: ShapeType;
	stampBadgeMode?: boolean;
	isPaletteOpen?: boolean;
	onClosePalette?: () => void;
	onChangeMainColor?: (color: string) => void;
	onChangeStrokeColor?: (color: string) => void;
	onToggleBadgeMode?: (isBadge: boolean) => void;
	isMenuOpen?: boolean;
	onCloseMenu?: () => void;
	onUploadClick?: () => void;
	onNewBlank?: () => void;
	onOpenHistory?: () => void;
	onOpenSettings?: () => void;
	onClear?: () => void;
	onSavePng?: () => void;
	onSaveJpeg?: () => void;
	onPrint?: () => void;
	onShare?: () => void;
	onUndo: () => void;
	onRedo: () => void;
	onToggleMenu: (e: React.MouseEvent) => void;
	onChangeSize: (size: number) => void;
	onToggleLock: (e: React.MouseEvent) => void;
	onTogglePalette: (e: React.MouseEvent) => void;
	onToggleSideSlider?: () => void;
	onToggleAreaSelect?: () => void;
	onChangeSelectionShape?: (shape: SelectionShape) => void;
	onChangeSelectionMode?: (mode: SelectionMode) => void;
	onDeleteSelected?: () => void;
	onToggleRulersVisible?: () => void;
	onToggleRulersSnap?: () => void;
	onToggleRulersSnapItems?: () => void;
	onToggleRulersAttachContent?: () => void;
	onToggleRulersShowDistance?: () => void;
	onToggleRulersLockEqualDistance?: () => void;
	onClearRulers?: () => void;
	onSyncCategorySizes?: () => void;
}

export function TopToolbar({
	canUndo,
	canRedo,
	currentMode,
	stampCategory,
	brushSize,
	sizeLocked,
	mainColor,
	strokeColor,
	isSideSliderOpen,
	compactRulers = false,
	areaSelectEnabled = false,
	selectionShape = 'rect',
	selectionMode = 'inside',
	selectedCount = 0,
	rulersVisible = true,
	rulersSnap = true,
	rulersSnapItems = true,
	rulersAttachContent = false,
	rulersShowDistance = false,
	rulersLockEqualDistance = false,
	rulersCount = 0,
	selectedShape,
	stampBadgeMode,
	isPaletteOpen,
	onClosePalette,
	onChangeMainColor,
	onChangeStrokeColor,
	onToggleBadgeMode,
	isMenuOpen,
	onCloseMenu,
	onUploadClick,
	onNewBlank,
	onOpenHistory,
	onOpenSettings,
	onClear,
	onSavePng,
	onSaveJpeg,
	onPrint,
	onShare,
	onUndo,
	onRedo,
	onToggleMenu,
	onChangeSize,
	onToggleLock,
	onTogglePalette,
	onToggleSideSlider,
	onToggleAreaSelect,
	onChangeSelectionShape,
	onChangeSelectionMode,
	onDeleteSelected,
	onSyncCategorySizes,
	onToggleRulersVisible,
	onToggleRulersSnap,
	onToggleRulersSnapItems,
	onToggleRulersAttachContent,
	onToggleRulersShowDistance,
	onToggleRulersLockEqualDistance,
	onClearRulers,
}: TopToolbarProps) {
	return (
		<Box component="header" id="top-bar" className={classes.root}>
			{/* Left actions: Undo / Redo */}
			<Box className={clsx('top-action-group', classes.actionGroup)}>
				<UnstyledButton
					id="btn-undo"
					className={clsx('top-btn', classes.topBtn)}
					disabled={!canUndo}
					aria-label="Скасувати дію"
					title="Скасувати (Ctrl+Z)"
					onClick={onUndo}
				>
					<Undo2 className="icon" />
				</UnstyledButton>
				<UnstyledButton
					id="btn-redo"
					className={clsx('top-btn', classes.topBtn)}
					disabled={!canRedo}
					aria-label="Повернути дію"
					title="Повернути (Ctrl+Y)"
					onClick={onRedo}
				>
					<Redo2 className="icon" />
				</UnstyledButton>
			</Box>

			{/* Center: Contextual tool settings */}
			<Box className={clsx('top-center-settings', classes.centerSettings)}>
				{currentMode === 'ruler' ? (
					compactRulers ? (
						<RulerSettings
							compact
							visible={rulersVisible}
							snap={rulersSnap}
							snapItems={rulersSnapItems}
							attachContent={rulersAttachContent}
							showDistance={rulersShowDistance}
							lockEqualDistance={rulersLockEqualDistance}
							rulersCount={rulersCount}
							onToggleVisible={() => onToggleRulersVisible?.()}
							onToggleSnap={() => onToggleRulersSnap?.()}
							onToggleSnapItems={() => onToggleRulersSnapItems?.()}
							onToggleAttachContent={() => onToggleRulersAttachContent?.()}
							onToggleShowDistance={() => onToggleRulersShowDistance?.()}
							onToggleLockEqualDistance={() => onToggleRulersLockEqualDistance?.()}
							onClearRulers={onClearRulers}
						/>
					) : (
						<Box id="ruler-top-bar-action" className={classes.rulerTopBarAction}>
							<UnstyledButton
								className={clsx('btn-clear-rulers', classes.btnClearRulers)}
								onClick={onClearRulers}
								disabled={!rulersCount || rulersCount === 0}
								title="Очистити всі лінійки"
								aria-label="Очистити всі лінійки"
							>
								<Trash2 className="icon" />
								<span>
									Очистити всі лінійки
									{rulersCount && rulersCount > 0 ? ` (${rulersCount})` : ''}
								</span>
							</UnstyledButton>
						</Box>
					)
				) : currentMode === 'select' ? (
					<SelectSettings
						areaSelectEnabled={areaSelectEnabled}
						selectionShape={selectionShape}
						selectionMode={selectionMode}
						selectedCount={selectedCount}
						onToggleAreaSelect={() => onToggleAreaSelect?.()}
						onChangeShape={(s) => onChangeSelectionShape?.(s)}
						onChangeMode={(m) => onChangeSelectionMode?.(m)}
						onDeleteSelected={() => onDeleteSelected?.()}
					/>
				) : (
					<BrushSettings
						currentMode={currentMode}
						stampCategory={stampCategory}
						selectedShape={selectedShape}
						brushSize={brushSize}
						sizeLocked={sizeLocked}
						mainColor={mainColor}
						strokeColor={strokeColor}
						stampBadgeMode={stampBadgeMode}
						isPaletteOpen={isPaletteOpen}
						onClosePalette={onClosePalette}
						onChangeMainColor={onChangeMainColor}
						onChangeStrokeColor={onChangeStrokeColor}
						onToggleBadgeMode={onToggleBadgeMode}
						isSideSliderOpen={isSideSliderOpen}
						onChangeSize={onChangeSize}
						onToggleLock={onToggleLock}
						onTogglePalette={onTogglePalette}
						onToggleSideSlider={onToggleSideSlider}
						onSyncCategorySizes={onSyncCategorySizes}
					/>
				)}
			</Box>

			{/* Right action: Menu toggle */}
			<Box className={clsx('top-action-group', classes.actionGroup)}>
				<ImageMenuModal
					opened={Boolean(isMenuOpen)}
					onClose={onCloseMenu}
					onUploadClick={onUploadClick ?? (() => undefined)}
					onNewBlank={onNewBlank ?? (() => undefined)}
					onOpenHistory={onOpenHistory ?? (() => undefined)}
					onOpenSettings={onOpenSettings ?? (() => undefined)}
					onClear={onClear ?? (() => undefined)}
					onSavePng={onSavePng ?? (() => undefined)}
					onSaveJpeg={onSaveJpeg ?? (() => undefined)}
					onPrint={onPrint ?? (() => undefined)}
					onShare={onShare ?? (() => undefined)}
				>
					<UnstyledButton
						id="btn-toggle-menu"
						className={clsx('top-btn menu-btn', classes.topBtn)}
						aria-label="Меню опцій та файлів"
						title="Меню"
						onClick={onToggleMenu}
					>
						<Menu className="icon" />
					</UnstyledButton>
				</ImageMenuModal>
			</Box>
		</Box>
	);
}
