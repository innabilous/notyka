'use client';

import React from 'react';
import { Box, UnstyledButton } from '@mantine/core';
import clsx from 'clsx';
import { SyncField, SyncScope } from '@/helpers/stamp-sync.helpers';
import { Menu, Redo2, Trash2, Undo2 } from 'lucide-react';
import { ImageMenu } from '@/components/modals/image-menu';
import { BrushSettings } from '@/components/settings/brush-settings';
import { RulerSettings } from '@/components/settings/ruler-settings';
import { SelectSettings } from '@/components/settings/select-settings';
import { AutoAnnotateTopBar } from '@/components/toolbar/auto-annotate-top-bar';
import { OmrClefMode } from '@/services/omr/omr.types';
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
	selectionShape?: SelectionShape;
	selectionMode?: SelectionMode;
	selectRectEnabled?: boolean;
	selectIntersectEnabled?: boolean;
	/** Selected items in select mode; exactly one shows its colors and size here */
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
	onAutoAnnotate?: () => void;
	autoAnnotateDisabled?: boolean;
	onClearAutoAnnotate?: () => void;
	onOpenHistory?: () => void;
	onOpenSettings?: () => void;
	onOpenHelp?: () => void;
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
	onChangeSelectionShape?: (shape: SelectionShape) => void;
	onChangeSelectionMode?: (mode: SelectionMode) => void;
	onToggleRulersVisible?: () => void;
	onToggleRulersSnap?: () => void;
	onToggleRulersSnapItems?: () => void;
	onToggleRulersAttachContent?: () => void;
	onToggleRulersShowDistance?: () => void;
	onToggleRulersLockEqualDistance?: () => void;
	onClearRulers?: () => void;
	onSyncStamps?: (fields: readonly SyncField[], scope: SyncScope) => void;
	syncSameLabel?: string;
	isAutoAnnotateMode?: boolean;
	omrClefMode?: OmrClefMode;
	onOmrClefModeChange?: (val: OmrClefMode) => void;
	omrPlacement?: 'below-staff' | 'below-note';
	onOmrPlacementChange?: (val: 'below-staff' | 'below-note') => void;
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
	selectionShape = 'rect',
	selectionMode = 'inside',
	selectRectEnabled = false,
	selectIntersectEnabled = false,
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
	onAutoAnnotate,
	autoAnnotateDisabled = false,
	onClearAutoAnnotate,
	onOpenHistory,
	onOpenSettings,
	onOpenHelp,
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
	onChangeSelectionShape,
	onChangeSelectionMode,
	onSyncStamps,
	syncSameLabel,
	onToggleRulersVisible,
	onToggleRulersSnap,
	onToggleRulersSnapItems,
	onToggleRulersAttachContent,
	onToggleRulersShowDistance,
	onToggleRulersLockEqualDistance,
	onClearRulers,
	isAutoAnnotateMode = false,
	omrClefMode = 'both',
	onOmrClefModeChange,
	omrPlacement = 'below-staff',
	onOmrPlacementChange,
}: TopToolbarProps) {
	return (
		<Box component="header" id="top-bar" className={classes.root}>
			{/* Left actions: Undo / Redo */}
			<Box className={clsx('top-action-group', classes.actionGroup)}>
				<UnstyledButton
					id="btn-undo"
					className={clsx('top-btn', classes.topBtn)}
					disabled={!canUndo || isAutoAnnotateMode}
					aria-label="Скасувати дію"
					title="Скасувати (Ctrl+Z)"
					onClick={onUndo}
				>
					<Undo2 className="icon" />
				</UnstyledButton>
				<UnstyledButton
					id="btn-redo"
					className={clsx('top-btn', classes.topBtn)}
					disabled={!canRedo || isAutoAnnotateMode}
					aria-label="Повернути дію"
					title="Повернути (Ctrl+Shift+Z або Ctrl+Y)"
					onClick={onRedo}
				>
					<Redo2 className="icon" />
				</UnstyledButton>
			</Box>

			{/* Center: Contextual tool settings */}
			<Box className={clsx('top-center-settings', classes.centerSettings)}>
				{isAutoAnnotateMode ? (
					<AutoAnnotateTopBar
						clefMode={omrClefMode ?? 'both'}
						onClefModeChange={onOmrClefModeChange ?? (() => undefined)}
						placement={omrPlacement ?? 'below-staff'}
						onPlacementChange={onOmrPlacementChange ?? (() => undefined)}
					/>
				) : currentMode === 'ruler' ? (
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
				) : currentMode === 'select' && selectedCount !== 1 ? (
					//! Видалення — лише кошиком на рамці; тут тільки інструменти виділення
					<SelectSettings
						selectionShape={selectionShape}
						selectionMode={selectionMode}
						showShape={selectRectEnabled}
						showMode={selectIntersectEnabled}
						onChangeShape={(s) => onChangeSelectionShape?.(s)}
						onChangeMode={(m) => onChangeSelectionMode?.(m)}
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
						//! Один вибраний елемент теж може поділитись розміром і кольорами з такими самими
						onSyncStamps={onSyncStamps}
						syncSameLabel={syncSameLabel}
					/>
				)}
			</Box>

			{/* Right action: Menu toggle */}
			<Box className={clsx('top-action-group', classes.actionGroup)}>
				<ImageMenu
					opened={Boolean(isMenuOpen)}
					onClose={onCloseMenu}
					onUploadClick={onUploadClick ?? (() => undefined)}
					onNewBlank={onNewBlank ?? (() => undefined)}
					onAutoAnnotate={onAutoAnnotate}
					autoAnnotateDisabled={autoAnnotateDisabled}
					onClearAutoAnnotate={onClearAutoAnnotate}
					onOpenHistory={onOpenHistory ?? (() => undefined)}
					onOpenSettings={onOpenSettings ?? (() => undefined)}
					onOpenHelp={onOpenHelp ?? (() => undefined)}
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
						disabled={isAutoAnnotateMode}
						onClick={onToggleMenu}
					>
						<Menu className="icon" />
					</UnstyledButton>
				</ImageMenu>
			</Box>
		</Box>
	);
}
