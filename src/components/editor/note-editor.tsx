'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, UnstyledButton } from '@mantine/core';
import clsx from 'clsx';
import { Maximize2 } from 'lucide-react';
import { AppPreloader } from '@/components/common/app-preloader';
import { ConfirmModal } from '@/components/modals/confirm-modal';
import { CustomStampModal } from '@/components/modals/custom-stamp-modal';
import { ImageCropModal } from '@/components/modals/image-crop-modal';
import { ProjectsHistoryModal } from '@/components/modals/projects-history-modal';
import { SettingsModal } from '@/components/modals/settings-modal';
import { RulerSettings } from '@/components/settings/ruler-settings';
import { SelectCategoryBar } from '@/components/settings/select-category-bar';
import { EraserModeBar } from '@/components/settings/eraser-mode-bar';
import { hasToolPanel } from '@/helpers/tool-panel.helpers';
import { HelpModal } from '@/components/modals/help-modal';
import { OnboardingTour } from '@/components/editor/onboarding-tour';
import { SideSizeSlider } from '@/components/settings/side-size-slider';
import { StampSettings } from '@/components/settings/stamp-settings';
import { AutoAnnotateBottomBar } from '@/components/toolbar/auto-annotate-bottom-bar';
import { BottomToolbar } from '@/components/toolbar/bottom-toolbar';
import { ToolbarSkeleton } from '@/components/toolbar/toolbar-skeleton';
import { TopToolbar } from '@/components/toolbar/top-toolbar';
import { SETTINGS_VERSION } from '@/constants/app.constants';
import { ACCIDENTALS, CHORD_ROOTS, COUNT_ITEMS, NOTES } from '@/constants/stamps.constants';
import {
	detectInterfaceMode,
	InterfaceMode,
	InterfaceSet,
	switchInterfaceMode,
} from '@/helpers/interface-mode.helpers';
import {
	DEFAULT_VISIBLE_STAMP_CATEGORIES,
	DEFAULT_VISIBLE_TOOLS,
} from '@/constants/editor.constants';
import { DEFAULT_NOTE_NAMING_SYSTEM } from '@/constants/stamps.constants';
import { effectiveLineSpacing, isLowResolutionSheet } from '@/helpers/omr-resolution.helpers';
import { convertRecognizedNotesToStamps } from '@/helpers/omr-stamps.helpers';
import { getOmrRunner, OmrCancelledError } from '@/services/omr/omr-runner.service';
import { OmrClefMode, RecognizedSheetResult } from '@/services/omr/omr.types';
import {
	NoteNamingSystem,
	STAMP_CATEGORY_IDS,
	SelectFilterCategory,
	EraserMode,
	SelectionMode,
	SelectionShape,
	ShapeType,
	StampCategory,
	StampItem,
	TOOL_MODES,
	ToolMode,
	isNoteNamingSystem,
	isStampCategory,
} from '@/types/editor.types';
import { ProjectItem, ProjectMeta } from '@/types/storage.types';
import {
	buildChordFromParts,
	buildChordText,
	ChordParts,
	getNextChordRoot,
	toggleChordPart,
} from '@/helpers/chord.helpers';
import { isKeyboardOwnedByTarget, resolveHotkey, stepToolSize } from '@/helpers/hotkeys.helpers';
import { convertNoteToSystem } from '@/helpers/notation.helpers';
import { getRememberedStampSize } from '@/helpers/stamp-size.helpers';
import { SyncField, SyncScope, getSameScopeLabel } from '@/helpers/stamp-sync.helpers';
import { pickFallbackItem, toggleVisibility } from '@/helpers/visibility.helpers';
import {
	clearAllStorage,
	clearSettings,
	deleteProject,
	loadCurrentSession,
	loadProject,
	readProjectsList,
	readSettings,
	readTourSeen,
	saveTourSeen,
	renameProject,
	setCurrentProject,
	saveSettings,
} from '@/services/storage.service';
import { toSavedRulerSettings } from '@/helpers/ruler-settings.helpers';
import { buildExportFileName } from '@/helpers/export.helpers';
import {
	ColorKind,
	ToolStyleState,
	applyColorChange,
	applySizeChange,
	resolveMainColor,
	resolveStrokeColor,
	resolveToolSize,
} from '@/helpers/tool-style.helpers';
import { deriveSelectionFromStamp } from '@/helpers/stamp-selection.helpers';
import { toSavedStampPanel } from '@/helpers/stamp-panel.helpers';
import { useAutoCount } from '@/hooks/use-auto-count';
import { useProjectPersistence } from '@/hooks/use-project-persistence';
import { useRulerSettings } from '@/hooks/use-ruler-settings';
import { useStampPanel } from '@/hooks/use-stamp-panel';
import { useToast } from '@/hooks/use-toast';
import { CanvasStage, CanvasStageHandle } from './canvas-stage';
import classes from './note-editor.module.css';

//! PhotoEditor перейменовано на NoteEditor (Task 121)
export function NoteEditor() {
	const stageRef = useRef<CanvasStageHandle | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const isMountedRef = useRef<boolean>(false);

	const [isLoading, setIsLoading] = useState<boolean>(true);
	const [hasCanvas, setHasCanvas] = useState<boolean>(false);
	//! Автопідпис має сенс лише з фото на аркуші (176)
	const [hasPhoto, setHasPhoto] = useState<boolean>(false);
	const [currentMode, setCurrentMode] = useState<ToolMode>('pencil');
	const [canUndo, setCanUndo] = useState<boolean>(false);
	const [canRedo, setCanRedo] = useState<boolean>(false);

	// Tool colors memory
	const [toolColors, setToolColors] = useState<
		Record<'pencil' | 'stamp', { main: string; stroke: string }>
	>({
		pencil: { main: '#ef4444', stroke: '#000000' },
		stamp: { main: '#ef4444', stroke: 'transparent' },
	});

	// Independent color memory per stamp category
	const [categoryColors, setCategoryColors] = useState<
		Record<StampCategory, { main: string; stroke: string }>
	>({
		notes: { main: '#ef4444', stroke: 'transparent' },
		chords: { main: '#ef4444', stroke: 'transparent' },
		count: { main: '#ef4444', stroke: 'transparent' },
		clefs: { main: '#ef4444', stroke: 'transparent' },
		rests: { main: '#ef4444', stroke: 'transparent' },
		meter: { main: '#ef4444', stroke: 'transparent' },
		barmarks: { main: '#ef4444', stroke: 'transparent' },
		custom: { main: '#ef4444', stroke: 'transparent' },
		text: { main: '#ef4444', stroke: 'transparent' },
		draw: { main: '#ef4444', stroke: 'transparent' },
		shapes: { main: 'transparent', stroke: '#ef4444' },
	});

	// Selected shape type and independent sizes and colors for shapes
	const [selectedShape, setSelectedShape] = useState<ShapeType>('rect');
	const [shapeSizes, setShapeSizes] = useState<Record<ShapeType, number>>({
		rect: 2,
		circle: 2,
		arrow: 2,
	});
	const [shapeColors, setShapeColors] = useState<
		Record<ShapeType, { main: string; stroke: string }>
	>({
		rect: { main: 'transparent', stroke: '#ef4444' },
		circle: { main: 'transparent', stroke: '#ef4444' },
		arrow: { main: '#ef4444', stroke: '#ef4444' },
	});

	// Independent tool sizes
	const [toolSizes, setToolSizes] = useState<Record<ToolMode, number>>({
		select: 8,
		pencil: 2,
		stamp: 8,
		eraser: 24,
		ruler: 24,
	});

	//! Стан панелей штампів (ноти, акорди, рахунок, текст) в одному хуку
	const stampPanel = useStampPanel();
	const {
		selectedNote,
		selectedAccidental,
		selectedChordRoot,
		selectedChordAccidental,
		selectedChordModifier,
		selectedChordSlash,
		selectedChordBassRoot,
		selectedChordBassAccidental,
		selectedCount,
		selectedCustom,
		customText,
	} = stampPanel.values;

	const [stampBadgeMode, setStampBadgeMode] = useState<boolean>(false);
	const [activeStampText, setActiveStampText] = useState<string>('До');
	const [stampCategory, setStampCategory] = useState<StampCategory>('notes');
	const [customStamps, setCustomStamps] = useState<string[]>([]);
	const [isDrawingPending, setIsDrawingPending] = useState<boolean>(false);
	//! Авторахунок: патерн, два курсори й режим — один хук, переходи між станами — чисті функції
	const {
		isAutoCountMode,
		setIsAutoCountMode,
		pattern: countPattern,
		index: autoCountIndex,
		selectedStep: selectedStepIndex,
		patternRef: countPatternRef,
		selectStepAt: selectAutoCountStep,
		assignToken: assignAutoCountToken,
		clearStep: clearAutoCountStep,
		resetToDefault: resetCountPattern,
		addPatternSteps,
		removePatternSteps,
		advance: advanceAutoCount,
		start: startAutoCount,
		resolveStep: resolveAutoCountStep,
		syncToStamp: syncAutoCountToStamp,
		resyncAfterUndo: resyncAutoCountAfterUndo,
		restorePattern: restoreCountPattern,
		resetAll: resetAutoCount,
	} = useAutoCount();
	const [customStampModalOpen, setCustomStampModalOpen] = useState<boolean>(false);
	const [drawDuplicateMode, setDrawDuplicateMode] = useState<boolean>(false);
	const [sizeLocked, setSizeLocked] = useState<boolean>(true);
	const [noteSizes, setNoteSizes] = useState<Record<string, number>>({});
	const [noteNamingSystem, setNoteNamingSystem] = useState<NoteNamingSystem>(
		DEFAULT_NOTE_NAMING_SYSTEM,
	);

	const [isSideSliderOpen, setIsSideSliderOpen] = useState<boolean>(false);
	const [canvasScale, setCanvasScale] = useState<number>(1);
	const [zoomRatio, setZoomRatio] = useState<number>(1);
	//! Перемикачі лінійок — один стан у хуку: значення, стабільні тогли, відновлення зі збережених і скидання
	const rulerSettings = useRulerSettings();
	const {
		visible: rulersVisible,
		snap: rulersSnap,
		snapItems: rulersSnapItems,
		attachContent: rulersAttachContent,
		showDistance: rulersShowDistance,
		lockEqualDistance: rulersLockEqualDistance,
		compact: compactRulers,
	} = rulerSettings.values;
	const {
		visible: handleToggleRulersVisible,
		snap: handleToggleRulersSnap,
		snapItems: handleToggleRulersSnapItems,
		attachContent: handleToggleRulersAttachContent,
		showDistance: handleToggleRulersShowDistance,
		lockEqualDistance: handleToggleRulersLockEqualDistance,
		compact: handleToggleCompactRulers,
	} = rulerSettings.toggles;
	const { restore: restoreRulerSettings, reset: resetRulerSettings } = rulerSettings;
	//! Ласо — типова форма обведення: пальцем природніше обвести, ніж тягнути рамку
	const [selectionShape, setSelectionShape] = useState<SelectionShape>('lasso');
	const [selectionMode, setSelectionMode] = useState<SelectionMode>('inside');
	//! Рамка й «Перетин» вмикаються в налаштуваннях; без них — завжди ласо і «Повністю» (194)
	const [selectRectEnabled, setSelectRectEnabled] = useState(false);
	const [selectIntersectEnabled, setSelectIntersectEnabled] = useState(false);
	//! Типово гумка стирає лише розділ першого зачепленого елемента (195)
	const [eraserMode, setEraserMode] = useState<EraserMode>('category');
	//! Повторний дотик по інструменту ховає його нижню панель, щоб звільнити полотно (198)
	const [isToolPanelHidden, setIsToolPanelHidden] = useState(false);
	const effectiveSelectionShape: SelectionShape = selectRectEnabled ? selectionShape : 'lasso';
	const effectiveSelectionMode: SelectionMode = selectIntersectEnabled ? selectionMode : 'inside';
	const [selectFilterCategory, setSelectFilterCategory] = useState<SelectFilterCategory>('all');
	const [availableStampCategories, setAvailableStampCategories] = useState<StampCategory[]>([]);
	const [selectedStampsCount, setSelectedStampsCount] = useState<number>(0);
	const [rulersCount, setRulersCount] = useState<number>(0);
	const [visibleTools, setVisibleTools] =
		useState<Record<ToolMode, boolean>>(DEFAULT_VISIBLE_TOOLS);
	const [visibleStampCategories, setVisibleStampCategories] = useState<
		Record<StampCategory, boolean>
	>(DEFAULT_VISIBLE_STAMP_CATEGORIES);
	const [customInterface, setCustomInterface] = useState<InterfaceSet | null>(null);
	const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
	const [isHelpOpen, setIsHelpOpen] = useState<boolean>(false);
	const [isTourActive, setIsTourActive] = useState<boolean>(false);
	const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);
	const [autoStampsCount, setAutoStampsCount] = useState<number>(0);
	const [isPaletteOpen, setIsPaletteOpen] = useState<boolean>(false);
	const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);
	// Auto-annotate inline workspace mode state
	const [isAutoAnnotateMode, setIsAutoAnnotateMode] = useState<boolean>(false);
	const [omrSensitivity, setOmrSensitivity] = useState<number>(0.5);
	const [omrClefMode, setOmrClefMode] = useState<OmrClefMode>('both');
	const [omrPlacement, setOmrPlacement] = useState<'below-staff' | 'below-note'>('below-staff');
	const [omrResult, setOmrResult] = useState<RecognizedSheetResult | null>(null);
	// Pixels of real detail between the staff lines of the recognized photo
	const [omrLineSpacing, setOmrLineSpacing] = useState<number | null>(null);
	const [isOmrProcessing, setIsOmrProcessing] = useState<boolean>(false);
	const [isClearConfirmOpen, setIsClearConfirmOpen] = useState<boolean>(false);
	const [projectToDelete, setProjectToDelete] = useState<ProjectMeta | null>(null);
	const [projectsList, setProjectsList] = useState<ProjectMeta[]>([]);

	// Image crop & edit modal state
	const [cropModalOpen, setCropModalOpen] = useState<boolean>(false);
	const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
	const [cropFileName, setCropFileName] = useState<string>('');

	// Custom toast state matching #toast from original code
	const { toastText, showToast } = useToast();
	const { persistProject, scheduleAutoSave, cancelAutoSave, flushPendingSave } =
		useProjectPersistence({
			stageRef,
			countPatternRef,
			showToast,
		});

	// Derive active selection category filter: back to 'all' once the category left the canvas
	// or was hidden in the settings
	//! Прихована в налаштуваннях категорія зникає і з фільтра «Вибору» (171)
	const activeSelectFilterCategory: SelectFilterCategory =
		selectFilterCategory !== 'all' &&
		(!availableStampCategories.includes(selectFilterCategory) ||
			visibleStampCategories[selectFilterCategory] === false)
			? 'all'
			: selectFilterCategory;

	const { restore: restoreStampPanel } = stampPanel;

	// Initial restore from localStorage & IndexedDB
	useEffect(() => {
		queueMicrotask(() => {
			const settingsLoad = readSettings();
			//! Пошкоджені налаштування скидаються до типових — раніше це відбувалось мовчки. Запис прибираємо,
			//! щоб тост не зʼявлявся при кожному запуску
			if (settingsLoad.status === 'invalid') {
				showToast('Збережені налаштування пошкоджено й скинуто до типових');
				clearSettings();
			}
			if (settingsLoad.status === 'outdated') {
				showToast('Налаштування оновлено до нової версії');
				clearSettings();
			}
			const savedSettings = settingsLoad.status === 'loaded' ? settingsLoad.settings : null;
			if (savedSettings) {
				if (savedSettings.currentMode) setCurrentMode(savedSettings.currentMode);
				if (savedSettings.toolSizes)
					setToolSizes((prev) => ({ ...prev, ...savedSettings.toolSizes }));
				if (savedSettings.toolColors) setToolColors(savedSettings.toolColors);
				if (savedSettings.categoryColors)
					setCategoryColors((prev) => ({ ...prev, ...savedSettings.categoryColors }));
				restoreStampPanel(savedSettings);
				if (savedSettings.stampBadgeMode !== undefined)
					setStampBadgeMode(savedSettings.stampBadgeMode);
				if (savedSettings.activeStampText) setActiveStampText(savedSettings.activeStampText);
				if (isStampCategory(savedSettings.stampCategory))
					setStampCategory(savedSettings.stampCategory);
				if (savedSettings.customStamps) setCustomStamps(savedSettings.customStamps);
				if (savedSettings.sizeLocked !== undefined) setSizeLocked(savedSettings.sizeLocked);
				if (savedSettings.noteSizes) setNoteSizes(savedSettings.noteSizes);
				if (isNoteNamingSystem(savedSettings.noteNamingSystem))
					setNoteNamingSystem(savedSettings.noteNamingSystem);
				if (savedSettings.visibleTools)
					setVisibleTools((prev) => ({ ...prev, ...savedSettings.visibleTools }));
				if (savedSettings.visibleStampCategories)
					setVisibleStampCategories((prev) => ({
						...prev,
						...savedSettings.visibleStampCategories,
					}));
				setCustomInterface(savedSettings.customInterface);
				restoreRulerSettings(savedSettings);
				if (savedSettings.selectionShape) setSelectionShape(savedSettings.selectionShape);
				if (savedSettings.selectionMode) setSelectionMode(savedSettings.selectionMode);
				setSelectRectEnabled(savedSettings.selectRectEnabled);
				setSelectIntersectEnabled(savedSettings.selectIntersectEnabled);
				setEraserMode(savedSettings.eraserMode);
				setSelectedShape(savedSettings.selectedShape);
				setShapeSizes(savedSettings.shapeSizes);
				setShapeColors(savedSettings.shapeColors);
				setDrawDuplicateMode(savedSettings.drawDuplicateMode);
				if (savedSettings.isAutoCountMode !== undefined)
					setIsAutoCountMode(savedSettings.isAutoCountMode);
				if (savedSettings.countPattern) restoreCountPattern(savedSettings.countPattern);
			}
			//! Зберігати можна лише після читання: раніше прапорець вмикався одразу, і збереження
			//! встигало записати типові налаштування поверх збережених ще до цього читання
			if (!cancelled) isMountedRef.current = true;
		});

		let cancelled = false;
		loadCurrentSession()
			.then((session) => {
				if (cancelled) return;
				if (session && stageRef.current) {
					stageRef.current.loadProject(session);
					if (session.countPattern) restoreCountPattern(session.countPattern);
					setHasCanvas(true);
				}
			})
			.catch((error: unknown) => {
				if (cancelled) return;
				//! Помилка читання сесії не повинна ламати запуск: просто стартуємо з порожнього стану
				console.warn('Failed to restore the last session:', error);
				showToast('Не вдалося відновити попередню сесію');
			})
			.finally(() => {
				if (!cancelled) {
					setIsLoading(false);
				}
			});

		return () => {
			cancelled = true;
			isMountedRef.current = false;
		};
	}, [
		restoreCountPattern,
		restoreRulerSettings,
		restoreStampPanel,
		setIsAutoCountMode,
		showToast,
	]);

	// Persist settings changes to localStorage
	useEffect(() => {
		if (!isMountedRef.current) return;
		saveSettings({
			settingsVersion: SETTINGS_VERSION,
			currentMode,
			toolSizes,
			toolColors,
			categoryColors,
			...toSavedStampPanel(stampPanel.values),
			stampBadgeMode,
			activeStampText,
			stampCategory,
			customStamps,
			sizeLocked,
			noteSizes,
			noteNamingSystem,
			visibleTools,
			visibleStampCategories,
			customInterface,
			...toSavedRulerSettings(rulerSettings.values),
			selectionShape,
			selectionMode,
			selectRectEnabled,
			selectIntersectEnabled,
			eraserMode,
			selectedShape,
			shapeSizes,
			shapeColors,
			drawDuplicateMode,
			isAutoCountMode,
			countPattern: [...countPattern],
		});
	}, [
		activeStampText,
		rulerSettings.values,
		categoryColors,
		countPattern,
		currentMode,
		customInterface,
		customStamps,
		drawDuplicateMode,
		isAutoCountMode,
		noteNamingSystem,
		noteSizes,
		selectedShape,
		eraserMode,
		selectIntersectEnabled,
		selectRectEnabled,
		selectionMode,
		selectionShape,
		shapeColors,
		shapeSizes,
		sizeLocked,
		stampBadgeMode,
		stampCategory,
		stampPanel.values,
		toolColors,
		toolSizes,
		visibleStampCategories,
		visibleTools,
	]);

	//! Розмір і кольори поточного інструмента — чисті функції від стану (tool-style.helpers.ts), а не три копії логіки
	const toolStyle = useMemo<ToolStyleState>(
		() => ({
			currentMode,
			stampCategory,
			selectedShape,
			toolSizes,
			toolColors,
			categoryColors,
			shapeSizes,
			shapeColors,
		}),
		[
			categoryColors,
			currentMode,
			selectedShape,
			shapeColors,
			shapeSizes,
			stampCategory,
			toolColors,
			toolSizes,
		],
	);
	const currentSize = resolveToolSize(toolStyle);
	const currentMainColor = resolveMainColor(toolStyle);
	const currentStrokeColor = resolveStrokeColor(toolStyle);

	const getStampKey = useCallback(
		(note: string, acc: string, customText?: string) => customText || `${note}${acc}`,
		[],
	);

	const handleSelectMode = useCallback(
		(mode: ToolMode) => {
			if (mode === currentMode) {
				if (hasToolPanel(mode, compactRulers)) setIsToolPanelHidden((hidden) => !hidden);
				return;
			}
			setIsToolPanelHidden(false);

			if (mode !== 'stamp' && mode !== 'select') {
				stageRef.current?.commitActiveStamp();
			}

			flushPendingSave();

			if (!sizeLocked && currentMode === 'stamp') {
				setNoteSizes((prev) => ({
					...prev,
					[getStampKey(selectedNote, selectedAccidental, activeStampText)]: toolSizes.stamp,
				}));
			}

			if (currentMode === 'select' && mode !== 'select') {
				stageRef.current?.clearSelection();
				setSelectedStampsCount(0);
			}

			setCurrentMode(mode);
			setIsPaletteOpen(false);

			if (!sizeLocked && mode === 'stamp') {
				const key = getStampKey(selectedNote, selectedAccidental, activeStampText);
				if (noteSizes[key] != null) {
					setToolSizes((prev) => ({
						...prev,
						stamp: noteSizes[key],
					}));
				}
			}
		},
		[
			activeStampText,
			compactRulers,
			currentMode,
			flushPendingSave,
			getStampKey,
			noteSizes,
			selectedAccidental,
			selectedNote,
			sizeLocked,
			toolSizes.stamp,
		],
	);

	//! Єдина точка зміни тексту штампа: раніше ті самі ~25 рядків були скопійовані в дев'яти обробниках.
	//! Запамʼятовує розмір поточного штампа, виставляє новий текст і підхоплює збережений розмір цього тексту
	const applyStampText = useCallback(
		(text: string) => {
			if (!sizeLocked && currentMode === 'stamp') {
				setNoteSizes((prev) => ({
					...prev,
					[getStampKey(selectedNote, selectedAccidental, activeStampText)]: toolSizes.stamp,
				}));
			}

			setActiveStampText(text);

			const remembered = getRememberedStampSize(noteSizes, text, sizeLocked);
			const newSize = remembered ?? toolSizes.stamp;
			if (remembered !== null) {
				setToolSizes((prev) => ({ ...prev, stamp: newSize }));
			}

			stageRef.current?.updateActiveStampProps(
				newSize,
				text,
				currentMainColor,
				currentStrokeColor,
			);
		},
		[
			activeStampText,
			currentMainColor,
			currentMode,
			currentStrokeColor,
			getStampKey,
			noteSizes,
			selectedAccidental,
			selectedNote,
			sizeLocked,
			toolSizes.stamp,
		],
	);

	const handleSelectNote = useCallback(
		(note: string) => {
			stampPanel.selectNote(note);
			applyStampText(`${note}${selectedAccidental}`);
		},
		[applyStampText, selectedAccidental, stampPanel],
	);

	const handleSelectAccidental = useCallback(
		(acc: string) => {
			const nextAcc = toggleChordPart(selectedAccidental, acc);
			stampPanel.selectAccidental(nextAcc);
			applyStampText(`${selectedNote}${nextAcc}`);
		},
		[applyStampText, selectedAccidental, selectedNote, stampPanel],
	);

	const handleSelectStampText = useCallback(
		(text: string) => {
			if (stampCategory === 'count') {
				stampPanel.selectCount(text);
			} else if (stampCategory === 'custom') {
				stampPanel.selectCustom(text);
			}
			applyStampText(text);
		},
		[applyStampText, stampCategory, stampPanel],
	);

	// Applies a change to any part of the chord and rebuilds the stamp text
	const applyChordChange = useCallback(
		(changes: Partial<ChordParts>) => {
			const next: ChordParts = {
				root: selectedChordRoot,
				accidental: selectedChordAccidental,
				modifier: selectedChordModifier,
				hasSlash: selectedChordSlash,
				bassRoot: selectedChordBassRoot,
				bassAccidental: selectedChordBassAccidental,
				...changes,
			};
			stampPanel.updateChord(next);
			applyStampText(buildChordFromParts(next));
		},
		[
			applyStampText,
			selectedChordAccidental,
			selectedChordBassAccidental,
			selectedChordBassRoot,
			selectedChordModifier,
			selectedChordRoot,
			selectedChordSlash,
			stampPanel,
		],
	);

	// Select chord root note (A B C D E F G)
	const handleSelectChordRoot = useCallback(
		(root: string) => {
			applyChordChange({
				root: getNextChordRoot(selectedChordRoot, root, selectedChordModifier),
			});
		},
		[applyChordChange, selectedChordModifier, selectedChordRoot],
	);

	// Select chord accidental (#, b)
	const handleSelectChordAccidental = useCallback(
		(acc: string) => {
			applyChordChange({ accidental: toggleChordPart(selectedChordAccidental, acc) });
		},
		[applyChordChange, selectedChordAccidental],
	);

	// Select chord quality/extension modifier (m, 7, maj7, sus4, etc.)
	const handleSelectChordModifier = useCallback(
		(modifier: string) => {
			applyChordChange({ modifier: toggleChordPart(selectedChordModifier, modifier) });
		},
		[applyChordChange, selectedChordModifier],
	);

	// Toggle slash chord mode (bass note)
	const handleToggleChordSlash = useCallback(() => {
		applyChordChange({ hasSlash: !selectedChordSlash });
	}, [applyChordChange, selectedChordSlash]);

	// Select slash chord bass root (/B, /F, etc.); choosing a bass note implies slash mode
	const handleSelectChordBassRoot = useCallback(
		(root: string) => {
			applyChordChange({
				bassRoot: toggleChordPart(selectedChordBassRoot, root),
				hasSlash: true,
			});
		},
		[applyChordChange, selectedChordBassRoot],
	);

	// Select slash chord bass accidental (#, b)
	const handleSelectChordBassAccidental = useCallback(
		(acc: string) => {
			applyChordChange({
				bassAccidental: toggleChordPart(selectedChordBassAccidental, acc),
				hasSlash: true,
			});
		},
		[applyChordChange, selectedChordBassAccidental],
	);

	//! Побічні ефекти (тост, вибір кроку) не викликаються всередині функції-апдейтера setState
	const handleToggleAutoCount = useCallback(() => {
		const next = !isAutoCountMode;
		setIsAutoCountMode(next);

		if (!next) {
			const countItem = COUNT_ITEMS.includes(selectedCount) ? selectedCount : COUNT_ITEMS[0];
			setActiveStampText(countItem);
			showToast('Звичайний режим рахунку');
			return;
		}

		const started = startAutoCount();
		if (!started || started.text === null) {
			showToast('Авторахунок увімкнено (патерн порожній)');
			return;
		}
		setActiveStampText(started.text);
		showToast(`Авторахунок: крок ${started.state.index + 1} «${started.text}»`);
	}, [isAutoCountMode, selectedCount, setIsAutoCountMode, showToast, startAutoCount]);

	const handleSelectStep = useCallback(
		(index: number) => {
			const text = selectAutoCountStep(index);
			if (text !== null) setActiveStampText(text);
		},
		[selectAutoCountStep],
	);

	const handleAssignTokenToStep = useCallback(
		(token: string) => {
			const text = assignAutoCountToken(token);
			if (text !== null) setActiveStampText(text);
		},
		[assignAutoCountToken],
	);

	const handleClearCurrentStep = useCallback(() => {
		clearAutoCountStep();
	}, [clearAutoCountStep]);

	const handleResetCountPattern = useCallback(() => {
		const text = resetCountPattern();
		if (text !== null) setActiveStampText(text);
		showToast('Патерн скинуто до стандартного (16 кроків)');
	}, [resetCountPattern, showToast]);

	const handleAddSteps = useCallback(() => {
		addPatternSteps();
		showToast(`Патерн розширено (+16 кроків)`);
	}, [addPatternSteps, showToast]);

	const handleRemoveSteps = useCallback(() => {
		removePatternSteps();
		showToast(`Патерн скорочено (-16 кроків)`);
	}, [removePatternSteps, showToast]);

	//! Після undo/redo штампа авторахунку курсор рахунку повертається разом із ним
	const handleAutoCountStampsRestored = useCallback(
		(lastIndex: number | undefined) => {
			const text = resyncAutoCountAfterUndo(lastIndex);
			if (isAutoCountMode && stampCategory === 'count' && text !== null)
				setActiveStampText(text);
		},
		[isAutoCountMode, resyncAutoCountAfterUndo, stampCategory],
	);

	const handleAdvanceAutoCount = useCallback(() => {
		const text = advanceAutoCount();
		if (text !== null) setActiveStampText(text);
	}, [advanceAutoCount]);

	// Switch active stamp category
	const handleChangeStampCategory = useCallback(
		(cat: StampCategory) => {
			stageRef.current?.commitActiveStamp();
			setStampCategory(cat);
			let nextText = '';
			if (cat === 'notes') {
				const note = NOTES.includes(selectedNote) ? selectedNote : NOTES[0];
				if (note !== selectedNote) {
					stampPanel.selectNote(note);
				}
				nextText = `${note}${selectedAccidental}`;
			} else if (cat === 'chords') {
				const root = CHORD_ROOTS.includes(selectedChordRoot)
					? selectedChordRoot
					: CHORD_ROOTS[0];
				if (root !== selectedChordRoot) {
					stampPanel.updateChord({ root });
				}
				nextText = buildChordText(
					root,
					selectedChordAccidental,
					selectedChordModifier,
					selectedChordSlash,
					selectedChordBassRoot,
					selectedChordBassAccidental,
				);
			} else if (cat === 'count') {
				if (isAutoCountMode) {
					nextText = resolveAutoCountStep() ?? COUNT_ITEMS[0];
				} else {
					const countItem = COUNT_ITEMS.includes(selectedCount)
						? selectedCount
						: COUNT_ITEMS[0];
					if (countItem !== selectedCount) {
						stampPanel.selectCount(countItem);
					}
					nextText = countItem;
				}
			} else if (cat === 'custom') {
				if (customStamps.length > 0) {
					const customItem = customStamps.includes(selectedCustom)
						? selectedCustom
						: customStamps[0];
					if (customItem !== selectedCustom) {
						stampPanel.selectCustom(customItem);
					}
					nextText = customItem;
				} else {
					nextText = '';
				}
			} else if (cat === 'text') {
				nextText = customText;
			} else if (cat === 'draw') {
				nextText = '';
			} else if (cat === 'shapes') {
				nextText = selectedShape;
				const sz = shapeSizes[selectedShape] ?? 2;
				setToolSizes((prev) => ({
					...prev,
					stamp: sz,
				}));
			}
			setActiveStampText(nextText);
		},
		[
			customStamps,
			customText,
			isAutoCountMode,
			resolveAutoCountStep,
			selectedAccidental,
			selectedChordAccidental,
			selectedChordBassAccidental,
			selectedChordBassRoot,
			selectedChordModifier,
			selectedChordRoot,
			selectedChordSlash,
			selectedCount,
			selectedCustom,
			selectedNote,
			selectedShape,
			shapeSizes,
			stampPanel,
		],
	);

	// Select geometric shape type
	const handleSelectShape = useCallback(
		(shape: ShapeType) => {
			stageRef.current?.commitActiveStamp();
			setSelectedShape(shape);
			setActiveStampText(shape);
			const sz = shapeSizes[shape] ?? 2;
			setToolSizes((prev) => ({
				...prev,
				stamp: sz,
			}));
		},
		[shapeSizes],
	);

	// Update custom multiline text stamp value
	const handleChangeCustomText = useCallback(
		(text: string) => {
			stampPanel.setCustomText(text);
			setActiveStampText(text);
			stageRef.current?.updateActiveStampProps(
				toolSizes.stamp,
				text,
				currentMainColor,
				currentStrokeColor,
				stampBadgeMode,
			);
		},
		[currentMainColor, currentStrokeColor, stampBadgeMode, stampPanel, toolSizes.stamp],
	);

	const handleAddCustomStamp = useCallback(
		(text: string) => {
			setCustomStamps((prev) => [text, ...prev.filter((item) => item !== text)].slice(0, 30));
			stampPanel.selectCustom(text);
			handleSelectStampText(text);
			showToast(`Додано штамп «${text}»`);
		},
		[handleSelectStampText, showToast, stampPanel],
	);

	const handleDeleteCustomStamp = useCallback(
		(text: string) => {
			const next = customStamps.filter((item) => item !== text);
			setCustomStamps(next);
			if (activeStampText === text) {
				if (next.length > 0) {
					stampPanel.selectCustom(next[0]);
					handleSelectStampText(next[0]);
				} else {
					stampPanel.selectCustom('');
					setActiveStampText('');
				}
			}
			showToast(`Видалено штамп «${text}»`);
		},
		[activeStampText, customStamps, handleSelectStampText, showToast, stampPanel],
	);

	//! Що саме змінюється при зміні розміру (інструмент, фігура, штамп) вирішує чиста applySizeChange
	const handleChangeSize = useCallback(
		(sz: number) => {
			const change = applySizeChange(toolStyle, sz);
			setToolSizes(change.toolSizes);
			setShapeSizes(change.shapeSizes);

			if (!sizeLocked && change.isRememberable) {
				setNoteSizes((prev) => ({
					...prev,
					[getStampKey(selectedNote, selectedAccidental, activeStampText)]: sz,
				}));
			}

			if (currentMode === 'stamp' || currentMode === 'select') {
				stageRef.current?.updateActiveStampProps(
					sz,
					undefined,
					currentMainColor,
					currentStrokeColor,
				);
			}
		},
		[
			activeStampText,
			currentMainColor,
			currentMode,
			currentStrokeColor,
			getStampKey,
			selectedAccidental,
			selectedNote,
			sizeLocked,
			toolStyle,
		],
	);

	const handleToggleLock = useCallback(
		(e: React.MouseEvent) => {
			e.stopPropagation();
			const next = !sizeLocked;
			setSizeLocked(next);
			if (!next) {
				setNoteSizes((prev) => ({
					...prev,
					[getStampKey(selectedNote, selectedAccidental, activeStampText)]: toolSizes.stamp,
				}));
			}
		},
		[activeStampText, getStampKey, selectedAccidental, selectedNote, sizeLocked, toolSizes.stamp],
	);

	//! Заливка й обводка змінюються за одним правилом (applyColorChange): раніше це були два дзеркальні обробники по ~70 рядків
	const handleChangeColor = useCallback(
		(kind: ColorKind, color: string) => {
			const change = applyColorChange(toolStyle, kind, color);
			setToolColors(change.toolColors);
			setCategoryColors(change.categoryColors);
			setShapeColors(change.shapeColors);
			if (!change.stamp) return;

			if (change.outlineDisabled) showToast('Обводку вимкнено');

			const fallbackText =
				stampCategory === 'shapes' ? selectedShape : `${selectedNote}${selectedAccidental}`;
			// Only an outline change of a non-arrow stamp also tells the stage about the badge mode
			const badgeMode = kind === 'stroke' && !change.isArrow ? stampBadgeMode : undefined;
			stageRef.current?.updateActiveStampProps(
				currentSize,
				activeStampText || fallbackText,
				change.stamp.main,
				change.stamp.stroke,
				badgeMode,
			);
		},
		[
			activeStampText,
			currentSize,
			selectedAccidental,
			selectedNote,
			selectedShape,
			showToast,
			stampBadgeMode,
			stampCategory,
			toolStyle,
		],
	);

	const handleChangeMainColor = useCallback(
		(color: string) => handleChangeColor('main', color),
		[handleChangeColor],
	);

	const handleChangeStrokeColor = useCallback(
		(color: string) => handleChangeColor('stroke', color),
		[handleChangeColor],
	);

	// Toggle stamp outline vs solid badge mode
	const handleToggleBadgeMode = useCallback(
		(isBadge: boolean) => {
			setStampBadgeMode(isBadge);
			stageRef.current?.updateActiveStampProps(
				currentSize,
				activeStampText || `${selectedNote}${selectedAccidental}`,
				currentMainColor,
				currentStrokeColor,
				isBadge,
			);
			showToast(isBadge ? 'Увімкнено суцільну плашку' : 'Увімкнено контурну обводку');
		},
		[
			activeStampText,
			currentMainColor,
			currentSize,
			currentStrokeColor,
			selectedAccidental,
			selectedNote,
			showToast,
		],
	);

	const handleClearRulers = useCallback(() => {
		if (rulersCount > 0) {
			stageRef.current?.clearRulers();
		} else {
			showToast('Немає лінійок для очищення');
		}
	}, [rulersCount, showToast]);

	const handleCancelAutoAnnotate = useCallback(() => {
		stageRef.current?.setPreviewStamps(null);
		setIsAutoAnnotateMode(false);
		setOmrResult(null);
		setOmrLineSpacing(null);
	}, []);

	const handleConfirmAutoAnnotate = useCallback(() => {
		if (!omrResult || omrResult.notes.length === 0) {
			showToast('Ноти не розпізнано');
			setIsAutoAnnotateMode(false);
			stageRef.current?.setPreviewStamps(null);
			return;
		}

		const stamps = convertRecognizedNotesToStamps(omrResult.notes, {
			categoryColors,
			badgeMode: stampBadgeMode,
			unitScale: stageRef.current?.getUnitScale(),
		});

		const added = stageRef.current?.addStampsBatch(stamps, omrResult.rulers) ?? 0;
		stageRef.current?.setPreviewStamps(null);
		setIsAutoAnnotateMode(false);
		const kept = omrResult.notes.length - added;
		showToast(
			kept > 0 ? `Підписано ${added} нот, ваші правки збережено` : `Підписано ${added} нот`,
		);
	}, [omrResult, categoryColors, stampBadgeMode, showToast]);

	// Live canvas preview when in auto-annotate mode
	useEffect(() => {
		if (!isAutoAnnotateMode) {
			return;
		}

		let active = true;

		const timer = setTimeout(() => {
			if (!active) return;
			const imgData = stageRef.current?.getBackgroundImageData();
			if (!imgData) {
				setIsOmrProcessing(false);
				return;
			}
			setIsOmrProcessing(true);

			//! Розпізнавання у Web Worker: повзунок не гальмує, новий запуск зупиняє попередній (174)
			getOmrRunner()
				.recognize(imgData, {
					sensitivity: omrSensitivity,
					clefMode: omrClefMode,
					placement: omrPlacement,
					notationSystem: noteNamingSystem,
				})
				.then((res) => {
					if (!active) return;
					setOmrResult(res);
					//! Роздільність рахуємо від фото, а не від полотна: дрібне фото збільшене для полотна, але деталей не додалось
					setOmrLineSpacing(
						effectiveLineSpacing(
							res.staves,
							stageRef.current?.getBackgroundSourceScale() ?? 1,
						),
					);

					const previewStamps = convertRecognizedNotesToStamps(res.notes, {
						categoryColors,
						badgeMode: stampBadgeMode,
						unitScale: stageRef.current?.getUnitScale(),
					});
					stageRef.current?.setPreviewStamps(previewStamps, res.rulers);
					setIsOmrProcessing(false);
				})
				.catch((err: unknown) => {
					// A newer run replaced this one: it reports its own result
					if (err instanceof OmrCancelledError) return;
					console.error('OMR recognition failed:', err);
					if (active) setIsOmrProcessing(false);
				});
		}, 120);

		return () => {
			active = false;
			clearTimeout(timer);
			//! «Пошук…» не гасимо: наступний запуск уже чекає на паузу після руху повзунка
			getOmrRunner().cancel();
		};
	}, [
		isAutoAnnotateMode,
		omrSensitivity,
		omrClefMode,
		omrPlacement,
		noteNamingSystem,
		categoryColors,
		stampBadgeMode,
	]);

	//! Гарячі клавіші: підказки в тулбарі їх уже обіцяли, але обробника не було
	useEffect(() => {
		if (!hasCanvas) return;

		const onKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented) return;

			const target = event.target instanceof HTMLElement ? event.target : null;

			//! Enter на сфокусованій кнопці (✕, перемикач ключа) має натиснути саму кнопку, а не підтвердити автопідпис;
			//! поки йде пошук або нот немає, Enter нічого не робить (раніше закривав режим з тостом)
			if (event.key === 'Enter' && isAutoAnnotateMode) {
				if (isKeyboardOwnedByTarget(target) || target?.closest('button, [role="button"], a'))
					return;
				event.preventDefault();
				if (!isOmrProcessing && (omrResult?.notes.length ?? 0) > 0) handleConfirmAutoAnnotate();
				return;
			}

			const action = resolveHotkey(event);
			if (!action) return;

			// Typing in a field, a slider with its own arrows, or an open dialog keeps the keys
			if (isKeyboardOwnedByTarget(target)) return;
			//! Під час перегляду автопідпису кнопки undo/redo/меню вимкнені — гарячі клавіші теж, крім Esc
			if (isAutoAnnotateMode && action.type !== 'escape') return;
			if (document.querySelector('[role="dialog"]')) return;

			const stage = stageRef.current;
			if (!stage) return;

			switch (action.type) {
				case 'undo':
					stage.undo();
					break;
				case 'redo':
					stage.redo();
					break;
				case 'delete':
					stage.deleteSelectedStamps();
					break;
				case 'escape':
					if (isAutoAnnotateMode) {
						handleCancelAutoAnnotate();
					} else {
						stage.clearSelection();
					}
					break;
				case 'duplicate':
					// A held key would stack copies on top of each other
					if (event.repeat) return;
					stage.duplicateActiveStamp();
					break;
				case 'fit':
					stage.fitToScreen();
					break;
				case 'size':
					handleChangeSize(stepToolSize(currentSize, action.delta));
					break;
				case 'nudge':
					stage.nudgeSelection(action.dx, action.dy);
					break;
			}
			// Backspace would navigate back and Ctrl+D would bookmark the page
			event.preventDefault();
		};

		window.addEventListener('keydown', onKeyDown);
		return () => window.removeEventListener('keydown', onKeyDown);
	}, [
		currentSize,
		handleCancelAutoAnnotate,
		handleConfirmAutoAnnotate,
		handleChangeSize,
		hasCanvas,
		isAutoAnnotateMode,
		isOmrProcessing,
		omrResult,
	]);

	// Copy size and colours of the current stamp to others in its section
	const handleSyncStamps = useCallback(
		(fields: readonly SyncField[], scope: SyncScope) => {
			if (currentMode !== 'stamp' && currentMode !== 'select') return;
			stageRef.current?.syncStamps(
				{
					category: stampCategory,
					text: activeStampText,
					shapeType: selectedShape,
					size: currentSize,
					mainColor: currentMainColor,
					strokeColor: currentStrokeColor,
				},
				fields,
				scope,
			);

			//! Пам'ять розмірів оновлюємо лише коли синхронізують розмір усього розділу
			if (!fields.includes('size') || scope !== 'category') return;
			if (stampCategory === 'notes') {
				const updated: Record<string, number> = { ...noteSizes };
				NOTES.forEach((note) => {
					ACCIDENTALS.forEach((acc) => {
						updated[`${note}${acc}`] = currentSize;
					});
					updated[note] = currentSize;
				});
				setNoteSizes(updated);
			} else if (stampCategory === 'shapes') {
				setShapeSizes((prev) => ({
					...prev,
					[selectedShape]: currentSize,
				}));
			}
		},
		[
			activeStampText,
			currentMainColor,
			currentMode,
			currentSize,
			currentStrokeColor,
			noteSizes,
			selectedShape,
			stampCategory,
		],
	);

	//! Що показати в панелях для штампа з полотна вирішує чиста deriveSelectionFromStamp; тут лише застосування
	const handleSelectStampFromCanvas = useCallback(
		(stamp: StampItem) => {
			const patch = deriveSelectionFromStamp(stamp, noteNamingSystem);
			const colors = { main: patch.main, stroke: patch.stroke };

			setToolSizes((prev) => ({ ...prev, stamp: patch.size }));
			setToolColors((prev) => ({ ...prev, stamp: colors }));
			setStampCategory(patch.stampCategory);
			setCategoryColors((prev) => ({ ...prev, [patch.colorCategory]: colors }));
			if (patch.stampCategory === 'notes' && patch.note) {
				setActiveStampText(patch.note.note + patch.note.accidental);
			} else {
				setActiveStampText(patch.text);
			}

			stampPanel.applyPatch(patch);
			if (patch.shape) {
				const { type, size, main, stroke } = patch.shape;
				setSelectedShape(type);
				setShapeSizes((prev) => ({ ...prev, [type]: size }));
				setShapeColors((prev) => ({ ...prev, [type]: { main, stroke } }));
			}
			if (patch.autoCount) {
				setIsAutoCountMode(true);
				const text = syncAutoCountToStamp(patch.autoCount.index);
				if (text !== null) setActiveStampText(text);
			}
		},
		[noteNamingSystem, setIsAutoCountMode, stampPanel, syncAutoCountToStamp],
	);

	const handleToggleTool = useCallback(
		(tool: ToolMode) => {
			const result = toggleVisibility(visibleTools, tool);
			if (result.blocked) {
				showToast('Щонайменше один інструмент має бути активним');
				return;
			}
			setVisibleTools(result.next);
			const fallback = pickFallbackItem(TOOL_MODES, result.next, currentMode);
			if (fallback) handleSelectMode(fallback);
		},
		[currentMode, handleSelectMode, showToast, visibleTools],
	);

	const handleToggleStampCategory = useCallback(
		(category: StampCategory) => {
			const result = toggleVisibility(visibleStampCategories, category);
			if (result.blocked) {
				showToast('Щонайменше один розділ має бути активним');
				return;
			}
			setVisibleStampCategories(result.next);
			const fallback = pickFallbackItem(STAMP_CATEGORY_IDS, result.next, stampCategory);
			if (fallback) handleChangeStampCategory(fallback);
		},
		[handleChangeStampCategory, showToast, stampCategory, visibleStampCategories],
	);
	const interfaceMode = detectInterfaceMode({ visibleTools, visibleStampCategories });

	//! «Вибір» з одним елементом: нижня панель редагує саме його, як у штампі, але лише
	//! в його розділі (перемкнути розділ тут не можна — це змінило б інший елемент)
	const isEditingSelectedItem = currentMode === 'select' && selectedStampsCount === 1;
	const selectedItemCategories = useMemo(() => {
		const only = { ...visibleStampCategories };
		for (const id of STAMP_CATEGORY_IDS) only[id] = id === stampCategory;
		return only;
	}, [stampCategory, visibleStampCategories]);

	const handleChangeInterfaceMode = useCallback(
		(mode: InterfaceMode) => {
			const result = switchInterfaceMode(
				mode,
				{ visibleTools, visibleStampCategories },
				customInterface,
			);
			setCustomInterface(result.savedCustom);
			setVisibleTools(result.next.visibleTools);
			setVisibleStampCategories(result.next.visibleStampCategories);
			const toolFallback = pickFallbackItem(TOOL_MODES, result.next.visibleTools, currentMode);
			if (toolFallback) handleSelectMode(toolFallback);
			const categoryFallback = pickFallbackItem(
				STAMP_CATEGORY_IDS,
				result.next.visibleStampCategories,
				stampCategory,
			);
			if (categoryFallback) handleChangeStampCategory(categoryFallback);
		},
		[
			currentMode,
			customInterface,
			handleChangeStampCategory,
			handleSelectMode,
			stampCategory,
			visibleStampCategories,
			visibleTools,
		],
	);

	// Reset only editor settings without deleting saved projects or clearing the active canvas
	const handleResetSettingsOnly = useCallback(() => {
		setVisibleTools({ ...DEFAULT_VISIBLE_TOOLS });
		setVisibleStampCategories({ ...DEFAULT_VISIBLE_STAMP_CATEGORIES });
		setCustomInterface(null);
		setIsSideSliderOpen(false);
		setCurrentMode('pencil');
		setToolSizes({
			select: 8,
			pencil: 2,
			stamp: 8,
			eraser: 24,
			ruler: 24,
		});
		setToolColors({
			pencil: { main: '#ef4444', stroke: '#000000' },
			stamp: { main: '#ef4444', stroke: 'transparent' },
		});
		setCategoryColors({
			notes: { main: '#ef4444', stroke: 'transparent' },
			chords: { main: '#ef4444', stroke: 'transparent' },
			count: { main: '#ef4444', stroke: 'transparent' },
			clefs: { main: '#ef4444', stroke: 'transparent' },
			rests: { main: '#ef4444', stroke: 'transparent' },
			meter: { main: '#ef4444', stroke: 'transparent' },
			barmarks: { main: '#ef4444', stroke: 'transparent' },
			custom: { main: '#ef4444', stroke: 'transparent' },
			text: { main: '#ef4444', stroke: 'transparent' },
			draw: { main: '#ef4444', stroke: 'transparent' },
			shapes: { main: 'transparent', stroke: '#ef4444' },
		});
		setSelectedShape('rect');
		setShapeSizes({ rect: 2, circle: 2, arrow: 2 });
		setShapeColors({
			rect: { main: 'transparent', stroke: '#ef4444' },
			circle: { main: 'transparent', stroke: '#ef4444' },
			arrow: { main: '#ef4444', stroke: '#ef4444' },
		});
		stampPanel.reset();
		setStampBadgeMode(false);
		setActiveStampText('До');
		setStampCategory('notes');
		setSizeLocked(true);
		setNoteSizes({});
		setNoteNamingSystem(DEFAULT_NOTE_NAMING_SYSTEM);
		resetRulerSettings();
		setSelectionShape('lasso');
		setSelectionMode('inside');
		setSelectRectEnabled(false);
		setSelectIntersectEnabled(false);
		setEraserMode('category');
		setSelectedStampsCount(0);
		//! Раніше не скидалися власні штампи, вибраний власний штамп і режим дублювання
		setCustomStamps([]);
		setDrawDuplicateMode(false);
		resetAutoCount();
		clearSettings();
		showToast('Налаштування скинуто до початкових');
		setIsSettingsOpen(false);
	}, [resetAutoCount, resetRulerSettings, showToast, stampPanel]);

	const handleChangeNoteNamingSystem = useCallback(
		(newSystem: NoteNamingSystem) => {
			setNoteNamingSystem(newSystem);
			// Convert currently selected note to the new system
			const currentSelected = stampPanel.values.selectedNote;
			const convertedNote = convertNoteToSystem(currentSelected, newSystem);
			stampPanel.selectNote(convertedNote);

			// If stamp category is notes, update activeStampText as well
			if (stampCategory === 'notes') {
				setActiveStampText(convertedNote + stampPanel.values.selectedAccidental);
			}

			// Migrate remembered note sizes to the converted note keys
			setNoteSizes((prev) => {
				const updated: Record<string, number> = {};
				for (const [key, size] of Object.entries(prev)) {
					const convertedKey = convertNoteToSystem(key, newSystem);
					updated[convertedKey] = size;
				}
				return updated;
			});

			// Convert all drawn note stamps on canvas and in history
			stageRef.current?.convertNoteStampsSystem(newSystem);
		},
		[stampCategory, stampPanel],
	);

	// Clear all application data (projects database, active session, settings, and canvas)
	// First-run tour: once the editor shows a canvas for the first time
	useEffect(() => {
		if (isLoading || !hasCanvas || readTourSeen()) return;
		//! Тур показується один раз — при першому відкритті полотна; повтор — з довідки (193)
		queueMicrotask(() => setIsTourActive(true));
	}, [hasCanvas, isLoading]);

	const handleCloseTour = useCallback(() => {
		setIsTourActive(false);
		saveTourSeen();
	}, []);

	const handleClearAllData = useCallback(async () => {
		//! Скасовуємо відкладене автозбереження, щоб воно не відновило щойно видалену сесію
		cancelAutoSave();
		try {
			await clearAllStorage();
		} catch (error) {
			console.warn('Failed to clear storage:', error);
			showToast('Не вдалося очистити сховище');
			return;
		}
		setProjectsList([]);
		handleResetSettingsOnly();
		stageRef.current?.reset();
		setHasCanvas(false);
		showToast('Всі дані додатку очищено');
		setIsSettingsOpen(false);
	}, [cancelAutoSave, handleResetSettingsOnly, showToast]);

	// Save / Share logic
	const downloadBlob = useCallback((blob: Blob, fileName: string) => {
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = fileName;
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		setTimeout(() => URL.revokeObjectURL(url), 15000);
	}, []);

	const shareBlob = useCallback(async (blob: Blob, fileName: string): Promise<boolean> => {
		const file = new File([blob], fileName, { type: blob.type });
		if (navigator.canShare && navigator.canShare({ files: [file] })) {
			try {
				await navigator.share({ files: [file], title: fileName });
				return true;
			} catch (err: unknown) {
				if (err instanceof Error && err.name === 'AbortError') return true;
			}
		}
		return false;
	}, []);

	const handleExport = useCallback(
		async (mimeType: 'image/png' | 'image/jpeg', ext: 'png' | 'jpg') => {
			setIsMenuOpen(false);
			if (!hasCanvas || !stageRef.current) {
				showToast('Немає зображення для збереження');
				return;
			}

			//! Зберігаємо проєкт через єдиний persistProject;
			//! помилка збереження не має блокувати експорт зображення
			await persistProject();

			const blob = await stageRef.current.getExportBlob(mimeType, 0.92, 2);
			if (!blob) {
				showToast('Помилка створення файлу');
				return;
			}

			const title = stageRef.current.getProjectTitle();
			const fileName = buildExportFileName(title, ext);

			const isIOS =
				/iPad|iPhone|iPod/.test(navigator.userAgent) ||
				(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

			if (isIOS && (await shareBlob(blob, fileName))) return;

			downloadBlob(blob, fileName);
			showToast(`Зображення збережено (${ext.toUpperCase()})!`);
		},
		[downloadBlob, hasCanvas, persistProject, shareBlob, showToast],
	);

	const handleSavePng = useCallback(async () => {
		await handleExport('image/png', 'png');
	}, [handleExport]);

	const handleSaveJpeg = useCallback(async () => {
		await handleExport('image/jpeg', 'jpg');
	}, [handleExport]);

	const handlePrint = useCallback(async () => {
		setIsMenuOpen(false);
		if (!hasCanvas || !stageRef.current) {
			showToast('Немає зображення для друку');
			return;
		}

		const blob = await stageRef.current.getExportBlob('image/png', 0.92, 2);
		if (!blob) {
			showToast('Помилка підготовки до друку');
			return;
		}

		const title = stageRef.current.getProjectTitle();
		const fileName = buildExportFileName(title, 'png');
		const url = URL.createObjectURL(blob);
		const win = window.open('', '_blank');

		if (!win) {
			downloadBlob(blob, fileName);
			showToast('Дозвольте спливаючі вікна для друку — файл завантажено');
			return;
		}

		win.document.write(`
			<!DOCTYPE html>
			<html>
				<head>
					<meta charset="utf-8">
					<title>${title || 'Notyka'}</title>
					<style>
						@page { size: auto; margin: 0; }
						body { margin: 0; display: flex; justify-content: center; align-items: center; min-height: 100vh; background: #fff; }
						img { max-width: 100%; max-height: 100vh; object-fit: contain; }
					</style>
				</head>
				<body>
					<img src="${url}" onload="window.print(); setTimeout(() => { window.close(); URL.revokeObjectURL('${url}'); }, 1000);" />
				</body>
			</html>
		`);
		win.document.close();
	}, [downloadBlob, hasCanvas, showToast]);

	const handleShare = useCallback(async () => {
		setIsMenuOpen(false);
		if (!hasCanvas || !stageRef.current) {
			showToast('Немає зображення');
			return;
		}

		const blob = await stageRef.current.getExportBlob('image/png', 0.92, 2);
		if (!blob) {
			showToast('Помилка створення файлу');
			return;
		}

		const title = stageRef.current.getProjectTitle();
		const fileName = buildExportFileName(title, 'png');

		if (await shareBlob(blob, fileName)) return;

		if (!window.isSecureContext) {
			showToast('Поділитися працює лише через HTTPS — файл завантажено');
		} else {
			showToast('Поділитися недоступне — файл завантажено');
		}
		downloadBlob(blob, fileName);
	}, [downloadBlob, hasCanvas, shareBlob, showToast]);

	const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		if (file) {
			const cleanName = file.name.replace(/\.[^/.]+$/, '').trim();
			setCropFileName(cleanName);
			const reader = new FileReader();
			reader.onload = (ev) => {
				const src = ev.target?.result;
				if (typeof src !== 'string') return;
				setCropImageSrc(src);
				setCropModalOpen(true);
			};
			reader.readAsDataURL(file);
			e.target.value = '';
		}
	}, []);

	const handleApplyCrop = useCallback(
		(processedDataUrl: string, title?: string) => {
			setCropModalOpen(false);
			setCropImageSrc(null);
			stageRef.current?.loadImage(processedDataUrl, title || cropFileName);
			setHasCanvas(true);
		},
		[cropFileName],
	);

	const handleCancelCrop = useCallback(() => {
		setCropModalOpen(false);
		setCropImageSrc(null);
	}, []);

	const handleClearAutoAnnotate = useCallback(() => {
		setIsMenuOpen(false);
		const removed = stageRef.current?.clearAutoStamps() ?? 0;
		showToast(removed > 0 ? `Прибрано ${removed} нот` : 'Автопідпис прибрано');
	}, [showToast]);

	const handleToggleMenu = useCallback(
		(e: React.MouseEvent) => {
			e.stopPropagation();
			const next = !isMenuOpen;
			setIsMenuOpen(next);
			if (next) {
				setIsPaletteOpen(false);
				setAutoStampsCount(stageRef.current?.countUntouchedAutoStamps() ?? 0);
				stageRef.current?.prepareExport();
			}
		},
		[isMenuOpen],
	);

	const handleTogglePalette = useCallback(
		(e: React.MouseEvent) => {
			e.stopPropagation();
			const next = !isPaletteOpen;
			setIsPaletteOpen(next);
			if (next) {
				setIsMenuOpen(false);
			}
		},
		[isPaletteOpen],
	);

	const handleOpenHistory = useCallback(async () => {
		setIsMenuOpen(false);
		if (hasCanvas) {
			await persistProject();
		}
		try {
			const { projects, skipped } = await readProjectsList();
			setProjectsList(projects);
			setIsHistoryOpen(true);
			if (skipped > 0) showToast(`Пошкоджених проєктів пропущено: ${skipped}`);
		} catch (error) {
			console.warn('Failed to load projects list:', error);
			showToast('Не вдалося відкрити історію проєктів');
		}
	}, [hasCanvas, persistProject, showToast]);

	const handleSelectProject = useCallback(
		async (meta: ProjectMeta) => {
			setIsHistoryOpen(false);
			//! Список має лише легкі записи; повний проєкт (штрихи, історія, фон) читається тут, лише при відкритті
			let project: ProjectItem | null;
			try {
				project = await loadProject(meta.id);
			} catch (error) {
				console.warn('Failed to load project:', error);
				showToast('Не вдалося відкрити проєкт');
				return;
			}
			if (!project) {
				showToast('Проєкт пошкоджено або не знайдено');
				return;
			}
			if (stageRef.current) {
				await stageRef.current.loadProject(project);
				if (project.countPattern) restoreCountPattern(project.countPattern);
				setHasCanvas(true);
				try {
					await setCurrentProject(project.id);
				} catch (error) {
					console.warn('Failed to save current session:', error);
				}
			}
		},
		[restoreCountPattern, showToast],
	);

	const handleDeleteProject = useCallback(
		(id: string) => {
			const target = projectsList.find((p) => p.id === id);
			if (target) {
				setProjectToDelete(target);
			}
		},
		[projectsList],
	);

	const handleConfirmDeleteProject = useCallback(async () => {
		if (!projectToDelete) return;
		const id = projectToDelete.id;
		try {
			await deleteProject(id);
		} catch (error) {
			console.warn('Failed to delete project:', error);
			showToast('Не вдалося видалити проєкт');
			setProjectToDelete(null);
			return;
		}
		setProjectsList((prev) => prev.filter((p) => p.id !== id));
		setProjectToDelete(null);
		showToast('Проєкт видалено');
	}, [projectToDelete, showToast]);

	const handleRenameProject = useCallback(
		async (id: string, newTitle: string) => {
			const trimmed = newTitle.trim();
			if (!trimmed) return;
			try {
				await renameProject(id, trimmed);
				setProjectsList((prev) =>
					prev.map((p) => (p.id === id ? { ...p, title: trimmed } : p)),
				);
				showToast('Назву проєкту оновлено');
			} catch (error) {
				console.warn('Failed to rename project:', error);
				showToast('Не вдалося перейменувати проєкт');
			}
		},
		[showToast],
	);

	return (
		<Box className={classes.root}>
			<AppPreloader isLoading={isLoading} />

			<TopToolbar
				canUndo={canUndo}
				canRedo={canRedo}
				currentMode={currentMode}
				stampCategory={stampCategory}
				brushSize={currentSize}
				sizeLocked={sizeLocked}
				mainColor={currentMainColor}
				strokeColor={currentStrokeColor}
				isSideSliderOpen={isSideSliderOpen}
				compactRulers={compactRulers}
				rulersVisible={rulersVisible}
				rulersSnap={rulersSnap}
				rulersSnapItems={rulersSnapItems}
				rulersAttachContent={rulersAttachContent}
				rulersShowDistance={rulersShowDistance}
				rulersLockEqualDistance={rulersLockEqualDistance}
				rulersCount={rulersCount}
				selectionShape={effectiveSelectionShape}
				selectionMode={effectiveSelectionMode}
				selectRectEnabled={selectRectEnabled}
				selectIntersectEnabled={selectIntersectEnabled}
				selectedCount={selectedStampsCount}
				selectedShape={selectedShape}
				stampBadgeMode={stampBadgeMode}
				isPaletteOpen={isPaletteOpen}
				onClosePalette={() => setIsPaletteOpen(false)}
				onChangeMainColor={handleChangeMainColor}
				onChangeStrokeColor={handleChangeStrokeColor}
				onToggleBadgeMode={handleToggleBadgeMode}
				isMenuOpen={isMenuOpen}
				onCloseMenu={() => setIsMenuOpen(false)}
				onUploadClick={() => {
					setIsMenuOpen(false);
					fileInputRef.current?.click();
				}}
				onNewBlank={() => {
					setIsMenuOpen(false);
					stageRef.current?.createBlank();
					setHasCanvas(true);
				}}
				onOpenHistory={handleOpenHistory}
				onOpenSettings={() => {
					setIsMenuOpen(false);
					setIsSettingsOpen(true);
				}}
				onOpenHelp={() => {
					setIsMenuOpen(false);
					setIsHelpOpen(true);
				}}
				onClear={() => {
					setIsMenuOpen(false);
					if (!hasCanvas) {
						showToast('Немає аркуша для очищення');
						return;
					}
					setIsClearConfirmOpen(true);
				}}
				onSavePng={handleSavePng}
				onSaveJpeg={handleSaveJpeg}
				onPrint={handlePrint}
				onShare={handleShare}
				onAutoAnnotate={() => {
					setIsMenuOpen(false);
					if (!hasCanvas) {
						showToast('Немає аркуша для розпізнавання');
						return;
					}
					setIsAutoAnnotateMode(true);
				}}
				autoAnnotateDisabled={!hasPhoto}
				onClearAutoAnnotate={autoStampsCount > 0 ? handleClearAutoAnnotate : undefined}
				isAutoAnnotateMode={isAutoAnnotateMode}
				omrClefMode={omrClefMode}
				onOmrClefModeChange={setOmrClefMode}
				omrPlacement={omrPlacement}
				onOmrPlacementChange={setOmrPlacement}
				onChangeSelectionShape={setSelectionShape}
				onChangeSelectionMode={setSelectionMode}
				onUndo={() => stageRef.current?.undo()}
				onRedo={() => stageRef.current?.redo()}
				onToggleMenu={handleToggleMenu}
				onChangeSize={handleChangeSize}
				onToggleLock={handleToggleLock}
				onTogglePalette={handleTogglePalette}
				onToggleSideSlider={() => setIsSideSliderOpen((prev) => !prev)}
				onSyncStamps={handleSyncStamps}
				syncSameLabel={getSameScopeLabel({
					category: stampCategory,
					text: activeStampText,
					shapeType: selectedShape,
				})}
				onToggleRulersVisible={handleToggleRulersVisible}
				onToggleRulersSnap={handleToggleRulersSnap}
				onToggleRulersSnapItems={handleToggleRulersSnapItems}
				onToggleRulersAttachContent={handleToggleRulersAttachContent}
				onToggleRulersShowDistance={handleToggleRulersShowDistance}
				onToggleRulersLockEqualDistance={handleToggleRulersLockEqualDistance}
				onClearRulers={handleClearRulers}
			/>

			<CanvasStage
				readOnly={isAutoAnnotateMode}
				onPhotoChange={setHasPhoto}
				onOpenPhoto={() => fileInputRef.current?.click()}
				currentMode={currentMode}
				mainColor={currentMainColor}
				strokeColor={currentStrokeColor}
				currentSize={currentSize}
				selectedShape={selectedShape}
				activeStampText={activeStampText}
				stampBadgeMode={stampBadgeMode}
				stampCategory={stampCategory}
				drawDuplicateMode={drawDuplicateMode}
				isAutoCountMode={isAutoCountMode}
				currentAutoCountIndex={autoCountIndex}
				currentAutoCountSeqId={`step_${autoCountIndex}`}
				onAdvanceAutoCount={handleAdvanceAutoCount}
				onAutoCountStampsRestored={handleAutoCountStampsRestored}
				rulersVisible={rulersVisible}
				onEnableRulers={handleToggleRulersVisible}
				rulersSnap={rulersSnap}
				rulersSnapItems={rulersSnapItems}
				rulersAttachContent={rulersAttachContent}
				rulersShowDistance={rulersShowDistance}
				rulersLockEqualDistance={rulersLockEqualDistance}
				selectionShape={effectiveSelectionShape}
				selectionMode={effectiveSelectionMode}
				eraserMode={eraserMode}
				selectFilterCategory={activeSelectFilterCategory}
				noteNamingSystem={noteNamingSystem}
				onSelectedCountChange={setSelectedStampsCount}
				onAvailableStampCategoriesChange={setAvailableStampCategories}
				hasCanvas={hasCanvas}
				onSelectStamp={handleSelectStampFromCanvas}
				onChangeSize={handleChangeSize}
				onHistoryChange={(undo, redo) => {
					setCanUndo(undo);
					setCanRedo(redo);
				}}
				onScaleChange={setCanvasScale}
				onZoomRatioChange={setZoomRatio}
				onRulersCountChange={setRulersCount}
				onNotify={showToast}
				onInitBlank={() => setHasCanvas(true)}
				onContentChange={scheduleAutoSave}
				onDrawingPendingChange={setIsDrawingPending}
				ref={stageRef}
			/>

			{Math.abs(zoomRatio - 1) > 0.05 && (
				<UnstyledButton
					className={classes.zoomResetPill}
					onClick={() => stageRef.current?.fitToScreen()}
					aria-label="Скинути масштаб до 100%"
					title="Скинути масштаб (Ctrl+0)"
				>
					<Maximize2 size={13} />
					<span>{Math.round(zoomRatio * 100)}%</span>
				</UnstyledButton>
			)}

			<input
				ref={fileInputRef}
				type="file"
				id="image-loader"
				accept="image/*"
				className="hidden"
				onChange={handleFileChange}
			/>

			<HelpModal
				opened={isHelpOpen}
				onClose={() => setIsHelpOpen(false)}
				onShowTour={() => {
					setIsHelpOpen(false);
					setIsTourActive(true);
				}}
			/>

			<OnboardingTour
				active={isTourActive}
				visibleTools={visibleTools}
				onClose={handleCloseTour}
				onShowStamp={() => {
					//! Тур показує панель штампа: повторний вибір інструмента сховав би її
					if (currentMode !== 'stamp') handleSelectMode('stamp');
					setIsToolPanelHidden(false);
				}}
			/>

			<SettingsModal
				opened={isSettingsOpen}
				visibleTools={visibleTools}
				visibleStampCategories={visibleStampCategories}
				compactRulers={compactRulers}
				noteNamingSystem={noteNamingSystem}
				onToggleTool={handleToggleTool}
				onToggleStampCategory={handleToggleStampCategory}
				interfaceMode={interfaceMode}
				hasCustomInterface={interfaceMode === 'custom' || customInterface !== null}
				onChangeInterfaceMode={handleChangeInterfaceMode}
				onToggleCompactRulers={handleToggleCompactRulers}
				selectRectEnabled={selectRectEnabled}
				selectIntersectEnabled={selectIntersectEnabled}
				onToggleSelectRect={() => setSelectRectEnabled((v) => !v)}
				onToggleSelectIntersect={() => setSelectIntersectEnabled((v) => !v)}
				onChangeNoteNamingSystem={handleChangeNoteNamingSystem}
				onResetSettings={handleResetSettingsOnly}
				onClearAllData={handleClearAllData}
				onClose={() => setIsSettingsOpen(false)}
			/>

			<SideSizeSlider
				value={currentSize}
				onChange={handleChangeSize}
				opened={isSideSliderOpen}
				onClose={() => setIsSideSliderOpen(false)}
				currentMode={currentMode}
				stampCategory={stampCategory}
				canvasScale={canvasScale}
				mainColor={currentMainColor}
				strokeColor={currentStrokeColor}
			/>

			<ImageCropModal
				opened={cropModalOpen}
				imageSrc={cropImageSrc}
				fileName={cropFileName}
				onApply={handleApplyCrop}
				onCancel={handleCancelCrop}
			/>

			<ProjectsHistoryModal
				opened={isHistoryOpen}
				projects={projectsList}
				onSelectProject={handleSelectProject}
				onDeleteProject={handleDeleteProject}
				onRenameProject={handleRenameProject}
				onClose={() => setIsHistoryOpen(false)}
			/>

			<ConfirmModal
				opened={isClearConfirmOpen}
				title="Очистити аркуш?"
				message="Усі штрихи, штампи та лінійки буде видалено. Цю дію можна скасувати кнопкою «Скасувати дію»."
				confirmLabel="Очистити"
				onConfirm={() => {
					setIsClearConfirmOpen(false);
					stageRef.current?.clear();
				}}
				onCancel={() => setIsClearConfirmOpen(false)}
			/>

			<ConfirmModal
				opened={projectToDelete !== null}
				title="Видалити проєкт?"
				message={`Проєкт «${projectToDelete?.title ?? ''}» буде назавжди видалено зі сховища. Цю дію неможливо скасувати.`}
				confirmLabel="Видалити"
				onConfirm={handleConfirmDeleteProject}
				onCancel={() => setProjectToDelete(null)}
			/>

			<CustomStampModal
				opened={customStampModalOpen}
				onClose={() => setCustomStampModalOpen(false)}
				onAddStamp={handleAddCustomStamp}
			/>

			{isLoading ? (
				<ToolbarSkeleton />
			) : isAutoAnnotateMode ? (
				<Box component="footer">
					<AutoAnnotateBottomBar
						sensitivity={omrSensitivity}
						onSensitivityChange={setOmrSensitivity}
						onCancel={handleCancelAutoAnnotate}
						onConfirm={handleConfirmAutoAnnotate}
						isProcessing={isOmrProcessing}
						noteCount={omrResult?.notes.length ?? 0}
						staffCount={omrResult?.staves.length ?? 0}
						lowResolutionSpacing={
							isLowResolutionSheet(omrLineSpacing) ? omrLineSpacing : null
						}
					/>
				</Box>
			) : (
				<Box component="footer">
					{!isToolPanelHidden && (currentMode === 'stamp' || isEditingSelectedItem) && (
						<StampSettings
							selectedNote={selectedNote}
							selectedAccidental={selectedAccidental}
							noteNamingSystem={noteNamingSystem}
							selectedChordRoot={selectedChordRoot}
							selectedChordAccidental={selectedChordAccidental}
							selectedChordModifier={selectedChordModifier}
							selectedChordSlash={selectedChordSlash}
							selectedChordBassRoot={selectedChordBassRoot}
							selectedChordBassAccidental={selectedChordBassAccidental}
							activeStampText={activeStampText}
							category={stampCategory}
							visibleCategories={
								isEditingSelectedItem ? selectedItemCategories : visibleStampCategories
							}
							customStamps={customStamps}
							customText={customText}
							onChangeCategory={handleChangeStampCategory}
							onSelectNote={handleSelectNote}
							onSelectAccidental={handleSelectAccidental}
							onSelectChordRoot={handleSelectChordRoot}
							onSelectChordAccidental={handleSelectChordAccidental}
							onSelectChordModifier={handleSelectChordModifier}
							onToggleChordSlash={handleToggleChordSlash}
							onSelectChordBassRoot={handleSelectChordBassRoot}
							onSelectChordBassAccidental={handleSelectChordBassAccidental}
							onSelectStampText={handleSelectStampText}
							onOpenAddCustomModal={() => setCustomStampModalOpen(true)}
							onDeleteCustomStamp={handleDeleteCustomStamp}
							onChangeCustomText={handleChangeCustomText}
							isDrawingPending={isDrawingPending}
							onFinalizeDrawingStamp={() => stageRef.current?.finalizeDrawingStamp()}
							isDrawDuplicateMode={drawDuplicateMode}
							onToggleDrawDuplicateMode={() => setDrawDuplicateMode((prev) => !prev)}
							selectedShape={selectedShape}
							onSelectShape={handleSelectShape}
							isAutoCountMode={isAutoCountMode}
							countPattern={countPattern}
							currentAutoCountIndex={autoCountIndex}
							selectedStepIndex={selectedStepIndex}
							onSelectStep={handleSelectStep}
							onAssignTokenToStep={handleAssignTokenToStep}
							onClearCurrentStep={handleClearCurrentStep}
							onResetCountPattern={handleResetCountPattern}
							onAddSteps={handleAddSteps}
							onRemoveSteps={handleRemoveSteps}
							onToggleAutoCount={handleToggleAutoCount}
						/>
					)}

					{!isToolPanelHidden && currentMode === 'select' && !isEditingSelectedItem && (
						<SelectCategoryBar
							category={activeSelectFilterCategory}
							availableCategories={availableStampCategories}
							visibleCategories={visibleStampCategories}
							onChangeCategory={setSelectFilterCategory}
						/>
					)}

					{!isToolPanelHidden && currentMode === 'eraser' && (
						<EraserModeBar mode={eraserMode} onChangeMode={setEraserMode} />
					)}

					{!isToolPanelHidden && currentMode === 'ruler' && !compactRulers && (
						<RulerSettings
							visible={rulersVisible}
							snap={rulersSnap}
							snapItems={rulersSnapItems}
							attachContent={rulersAttachContent}
							showDistance={rulersShowDistance}
							lockEqualDistance={rulersLockEqualDistance}
							rulersCount={rulersCount}
							onToggleVisible={handleToggleRulersVisible}
							onToggleSnap={handleToggleRulersSnap}
							onToggleSnapItems={handleToggleRulersSnapItems}
							onToggleAttachContent={handleToggleRulersAttachContent}
							onToggleShowDistance={handleToggleRulersShowDistance}
							onToggleLockEqualDistance={handleToggleRulersLockEqualDistance}
						/>
					)}

					<BottomToolbar
						currentMode={currentMode}
						visibleTools={visibleTools}
						panelHidden={isToolPanelHidden}
						onSelectMode={handleSelectMode}
					/>
				</Box>
			)}

			<Box
				id="toast"
				className={clsx(toastText && 'show')}
				role="status"
				aria-live="polite"
				aria-atomic="true"
			>
				{toastText}
			</Box>
		</Box>
	);
}
