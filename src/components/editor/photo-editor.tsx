'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box } from '@mantine/core';
import clsx from 'clsx';
import { AppPreloader } from '@/components/common/app-preloader';
import { ColorPaletteModal } from '@/components/modals/color-palette-modal';
import { ConfirmModal } from '@/components/modals/confirm-modal';
import { CustomStampModal } from '@/components/modals/custom-stamp-modal';
import { ImageCropModal } from '@/components/modals/image-crop-modal';
import { ImageMenuModal } from '@/components/modals/image-menu-modal';
import { ProjectsHistoryModal } from '@/components/modals/projects-history-modal';
import { SettingsModal } from '@/components/modals/settings-modal';
import { BrushSettings } from '@/components/settings/brush-settings';
import { RulerSettings } from '@/components/settings/ruler-settings';
import { SelectCategoryBar } from '@/components/settings/select-category-bar';
import { SideSizeSlider } from '@/components/settings/side-size-slider';
import { StampCategory, StampSettings } from '@/components/settings/stamp-settings';
import { BottomToolbar } from '@/components/toolbar/bottom-toolbar';
import { ToolbarSkeleton } from '@/components/toolbar/toolbar-skeleton';
import { TopToolbar } from '@/components/toolbar/top-toolbar';
import {
	ACCIDENTALS,
	CHORD_ROOTS,
	COUNT_ITEMS,
	COUNT_PATTERN_STEP,
	DEFAULT_AUTO_COUNT_SEQUENCE,
	DEFAULT_COUNT_PATTERN,
	MAX_COUNT_PATTERN_LENGTH,
	MIN_COUNT_PATTERN_LENGTH,
	NOTES,
} from '@/constants/stamps.constants';
import {
	DEFAULT_VISIBLE_STAMP_CATEGORIES,
	DEFAULT_VISIBLE_TOOLS,
} from '@/constants/editor.constants';
import {
	AutoCountItem,
	STAMP_CATEGORY_IDS,
	SelectFilterCategory,
	SelectionMode,
	SelectionShape,
	ShapeType,
	StampItem,
	TOOL_MODES,
	ToolMode,
	isStampCategory,
} from '@/types/editor.types';
import { ProjectItem } from '@/types/storage.types';
import {
	buildChordFromParts,
	buildChordText,
	ChordParts,
	getNextChordRoot,
	parseChordText,
	toggleChordPart,
} from '@/helpers/chord.helpers';
import { findNextAutoCountStep } from '@/helpers/auto-count.helpers';
import { isKeyboardOwnedByTarget, resolveHotkey, stepToolSize } from '@/helpers/hotkeys.helpers';
import { getRememberedStampSize } from '@/helpers/stamp-size.helpers';
import { pickFallbackItem, toggleVisibility } from '@/helpers/visibility.helpers';
import { getStampCategory } from '@/helpers/stamp.helpers';
import {
	clearAllStorage,
	deleteProject,
	getProjectsList,
	loadCurrentSession,
	loadSettings,
	saveProjectAsCurrent,
	setCurrentProject,
	saveSettings,
} from '@/services/storage.service';
import { createIdleDebounce, IdleDebounce } from '@/helpers/idle-debounce.helpers';
import { CanvasStage, CanvasStageHandle } from './canvas-stage';
import classes from './photo-editor.module.css';

export { buildChordText };

// Wait after the last change, then up to this long for an idle moment before saving
const AUTOSAVE_DELAY_MS = 800;
const AUTOSAVE_IDLE_TIMEOUT_MS = 3000;

export function PhotoEditor() {
	const stageRef = useRef<CanvasStageHandle | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const isMountedRef = useRef<boolean>(false);

	const [isLoading, setIsLoading] = useState<boolean>(true);
	const [hasCanvas, setHasCanvas] = useState<boolean>(false);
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

	const [selectedNote, setSelectedNote] = useState<string>('До');
	const [selectedAccidental, setSelectedAccidental] = useState<string>('');
	const [selectedChordRoot, setSelectedChordRoot] = useState<string>('A');
	const [selectedChordAccidental, setSelectedChordAccidental] = useState<string>('');
	const [selectedChordModifier, setSelectedChordModifier] = useState<string>('');
	const [selectedChordSlash, setSelectedChordSlash] = useState<boolean>(false);
	const [selectedChordBassRoot, setSelectedChordBassRoot] = useState<string>('');
	const [selectedChordBassAccidental, setSelectedChordBassAccidental] = useState<string>('');
	const [stampBadgeMode, setStampBadgeMode] = useState<boolean>(false);
	const [activeStampText, setActiveStampText] = useState<string>('До');
	const [stampCategory, setStampCategory] = useState<StampCategory>('notes');
	const [customStamps, setCustomStamps] = useState<string[]>([]);
	const [selectedCount, setSelectedCount] = useState<string>('1');
	const [isAutoCountMode, setIsAutoCountMode] = useState<boolean>(false);
	const [countPattern, setCountPattern] =
		useState<readonly string[]>(DEFAULT_COUNT_PATTERN);
	const countPatternRef = useRef<readonly string[]>(countPattern);
	useEffect(() => {
		countPatternRef.current = countPattern;
	}, [countPattern]);
	const [selectedStepIndex, setSelectedStepIndex] = useState<number>(0);
	const [autoCountSequence, setAutoCountSequence] =
		useState<AutoCountItem[]>(DEFAULT_AUTO_COUNT_SEQUENCE);
	const [autoCountIndex, setAutoCountIndex] = useState<number>(0);
	const [selectedCustom, setSelectedCustom] = useState<string>('');
	const [customText, setCustomText] = useState<string>('Текст');
	const [customStampModalOpen, setCustomStampModalOpen] = useState<boolean>(false);
	const [drawDuplicateMode, setDrawDuplicateMode] = useState<boolean>(false);
	const [sizeLocked, setSizeLocked] = useState<boolean>(true);
	const [noteSizes, setNoteSizes] = useState<Record<string, number>>({});

	const [deleteBtnOn, setDeleteBtnOn] = useState<boolean>(true);
	const [resizeHandlesOn, setResizeHandlesOn] = useState<boolean>(true);
	const [isSideSliderOpen, setIsSideSliderOpen] = useState<boolean>(false);
	const [canvasScale, setCanvasScale] = useState<number>(1);
	const [rulersVisible, setRulersVisible] = useState<boolean>(true);
	const [rulersSnap, setRulersSnap] = useState<boolean>(true);
	const [rulersSnapItems, setRulersSnapItems] = useState<boolean>(true); // Default enabled: snap stamps to items on other rulers
	const [rulersAttachContent, setRulersAttachContent] = useState<boolean>(true); // Default enabled: move attached stamps with ruler
	const [rulersShowDistance, setRulersShowDistance] = useState<boolean>(false);
	const [rulersLockEqualDistance, setRulersLockEqualDistance] = useState<boolean>(false);
	const [areaSelectEnabled, setAreaSelectEnabled] = useState<boolean>(false);
	const [selectionShape, setSelectionShape] = useState<SelectionShape>('rect');
	const [selectionMode, setSelectionMode] = useState<SelectionMode>('inside');
	const [selectFilterCategory, setSelectFilterCategory] = useState<SelectFilterCategory>('all');
	const [availableStampCategories, setAvailableStampCategories] = useState<StampCategory[]>([]);
	const [selectedStampsCount, setSelectedStampsCount] = useState<number>(0);
	const [rulersCount, setRulersCount] = useState<number>(0);
	const [compactRulers, setCompactRulers] = useState<boolean>(false); // Compact ruler controls in top toolbar
	const [visibleTools, setVisibleTools] =
		useState<Record<ToolMode, boolean>>(DEFAULT_VISIBLE_TOOLS);
	const [visibleStampCategories, setVisibleStampCategories] =
		useState<Record<StampCategory, boolean>>(DEFAULT_VISIBLE_STAMP_CATEGORIES);
	const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
	const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);
	const [isPaletteOpen, setIsPaletteOpen] = useState<boolean>(false);
	const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);
	const [isClearConfirmOpen, setIsClearConfirmOpen] = useState<boolean>(false);
	const [projectsList, setProjectsList] = useState<ProjectItem[]>([]);

	// Image crop & edit modal state
	const [cropModalOpen, setCropModalOpen] = useState<boolean>(false);
	const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
	const [cropFileName, setCropFileName] = useState<string>('');

	// Custom toast state matching #toast from original code
	const [toastText, setToastText] = useState<string>('');
	const toastTimerRef = useRef<NodeJS.Timeout | null>(null);

	const showToast = useCallback((message: string) => {
		setToastText(message);
		if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
		toastTimerRef.current = setTimeout(() => {
			setToastText('');
		}, 1800);
	}, []);

	//! Єдина точка збереження проєкту: раніше було 3 копії без обробки помилок
	const saveFailedNotifiedRef = useRef<boolean>(false);
	const persistProject = useCallback(async (): Promise<boolean> => {
		const stage = stageRef.current;
		if (!stage) return false;
		try {
			const project = await stage.serializeProject();
			if (!project) return false;
			project.countPattern = [...countPatternRef.current];
			//! Проєкт і вказівник на поточну сесію пишуться однією транзакцією (раніше — двічі, двома копіями)
			await saveProjectAsCurrent(project);
			saveFailedNotifiedRef.current = false;
			return true;
		} catch (error) {
			console.warn('Failed to persist project:', error);
			//! Показуємо тост один раз, щоб не спамити при кожному автозбереженні
			if (!saveFailedNotifiedRef.current) {
				saveFailedNotifiedRef.current = true;
				showToast('Не вдалося зберегти проєкт. Експортуйте зображення вручну');
			}
			return false;
		}
	}, [showToast]);

	//! Автозбереження чекає паузу після останньої зміни, а потім простою браузера, щоб важке кодування й запис
	//! не потрапляли посеред малювання
	const autoSaveRef = useRef<IdleDebounce | null>(null);
	useEffect(() => {
		const autoSave = createIdleDebounce(
			() => {
				void persistProject();
			},
			AUTOSAVE_DELAY_MS,
			AUTOSAVE_IDLE_TIMEOUT_MS,
		);
		autoSaveRef.current = autoSave;
		return () => {
			autoSave.cancel();
			autoSaveRef.current = null;
		};
	}, [persistProject]);

	// Immediately run the pending debounced autosave (if any)
	const flushPendingSave = useCallback(() => {
		autoSaveRef.current?.flush();
	}, []);

	// Reset selection category filter to 'all' if the filtered category is no longer present on canvas
	useEffect(() => {
		if (
			selectFilterCategory !== 'all' &&
			!availableStampCategories.includes(selectFilterCategory)
		) {
			setSelectFilterCategory('all');
		}
	}, [availableStampCategories, selectFilterCategory]);

	// Outside click listener for popups
	useEffect(() => {
		const handleDocClick = (e: MouseEvent) => {
			const path = e.composedPath();
			const isInsideMenu = path.some(
				(el) =>
					el instanceof HTMLElement &&
					(el.id === 'image-menu' || el.id === 'btn-toggle-menu'),
			);
			if (!isInsideMenu) {
				setIsMenuOpen(false);
			}

			const isInsidePalette = path.some(
				(el) =>
					el instanceof HTMLElement &&
					(el.id === 'color-palette-popup' || el.id === 'btn-toggle-palette'),
			);
			if (!isInsidePalette) {
				setIsPaletteOpen(false);
			}
		};

		//! beforeunload не спрацьовує на мобільних браузерах (iOS) — використовуємо
		//! visibilitychange + pagehide, щоб скинути відкладене автозбереження
		const handleVisibilityChange = () => {
			if (document.visibilityState === 'hidden') flushPendingSave();
		};

		document.addEventListener('click', handleDocClick);
		document.addEventListener('visibilitychange', handleVisibilityChange);
		window.addEventListener('pagehide', flushPendingSave);
		return () => {
			document.removeEventListener('click', handleDocClick);
			document.removeEventListener('visibilitychange', handleVisibilityChange);
			window.removeEventListener('pagehide', flushPendingSave);
		};
	}, [flushPendingSave]);

	// Initial restore from localStorage & IndexedDB
	useEffect(() => {
		const savedSettings = loadSettings();
		if (savedSettings) {
			if (savedSettings.currentMode) setCurrentMode(savedSettings.currentMode);
			if (savedSettings.toolSizes)
				setToolSizes((prev) => ({ ...prev, ...savedSettings.toolSizes }));
			if (savedSettings.toolColors) setToolColors(savedSettings.toolColors);
			if (savedSettings.categoryColors)
				setCategoryColors((prev) => ({ ...prev, ...savedSettings.categoryColors }));
			if (savedSettings.selectedNote) setSelectedNote(savedSettings.selectedNote);
			if (savedSettings.selectedAccidental !== undefined)
				setSelectedAccidental(savedSettings.selectedAccidental);
			if (savedSettings.selectedChordRoot)
				setSelectedChordRoot(savedSettings.selectedChordRoot);
			if (savedSettings.selectedChordAccidental !== undefined)
				setSelectedChordAccidental(savedSettings.selectedChordAccidental);
			if (savedSettings.selectedChordModifier !== undefined)
				setSelectedChordModifier(savedSettings.selectedChordModifier);
			if (savedSettings.selectedChordSlash !== undefined)
				setSelectedChordSlash(savedSettings.selectedChordSlash);
			if (savedSettings.selectedChordBassRoot !== undefined)
				setSelectedChordBassRoot(savedSettings.selectedChordBassRoot);
			if (savedSettings.selectedChordBassAccidental !== undefined)
				setSelectedChordBassAccidental(savedSettings.selectedChordBassAccidental);
			if (savedSettings.stampBadgeMode !== undefined)
				setStampBadgeMode(savedSettings.stampBadgeMode);
			if (savedSettings.activeStampText) setActiveStampText(savedSettings.activeStampText);
			if (isStampCategory(savedSettings.stampCategory))
				setStampCategory(savedSettings.stampCategory);
			if (savedSettings.customStamps) setCustomStamps(savedSettings.customStamps);
			if (savedSettings.sizeLocked !== undefined) setSizeLocked(savedSettings.sizeLocked);
			if (savedSettings.noteSizes) setNoteSizes(savedSettings.noteSizes);
			if (savedSettings.deleteBtnOn !== undefined) setDeleteBtnOn(savedSettings.deleteBtnOn);
			if (savedSettings.resizeHandlesOn !== undefined)
				setResizeHandlesOn(savedSettings.resizeHandlesOn);
			if (savedSettings.visibleTools)
				setVisibleTools((prev) => ({ ...prev, ...savedSettings.visibleTools }));
			if (savedSettings.visibleStampCategories)
				setVisibleStampCategories((prev) => ({ ...prev, ...savedSettings.visibleStampCategories }));
			if (savedSettings.rulersVisible !== undefined)
				setRulersVisible(savedSettings.rulersVisible);
			if (savedSettings.rulersSnap !== undefined)
				setRulersSnap(savedSettings.rulersSnap);
			if (savedSettings.rulersSnapItems !== undefined)
				setRulersSnapItems(savedSettings.rulersSnapItems);
			if (savedSettings.rulersAttachContent !== undefined)
				setRulersAttachContent(savedSettings.rulersAttachContent);
			if (savedSettings.rulersShowDistance !== undefined)
				setRulersShowDistance(savedSettings.rulersShowDistance);
			if (savedSettings.rulersLockEqualDistance !== undefined)
				setRulersLockEqualDistance(savedSettings.rulersLockEqualDistance);
			if (savedSettings.compactRulers !== undefined)
				setCompactRulers(savedSettings.compactRulers);
			if (savedSettings.areaSelectEnabled !== undefined)
				setAreaSelectEnabled(savedSettings.areaSelectEnabled);
			if (savedSettings.selectionShape) setSelectionShape(savedSettings.selectionShape);
			if (savedSettings.selectionMode) setSelectionMode(savedSettings.selectionMode);
			if (savedSettings.customText) setCustomText(savedSettings.customText);
			setSelectedShape(savedSettings.selectedShape);
			setShapeSizes(savedSettings.shapeSizes);
			setShapeColors(savedSettings.shapeColors);
			setSelectedCount(savedSettings.selectedCount);
			setSelectedCustom(savedSettings.selectedCustom);
			setDrawDuplicateMode(savedSettings.drawDuplicateMode);
			if (savedSettings.isAutoCountMode !== undefined)
				setIsAutoCountMode(savedSettings.isAutoCountMode);
			if (savedSettings.countPattern && Array.isArray(savedSettings.countPattern)) {
				const pattern = [...savedSettings.countPattern];
				while (pattern.length < MIN_COUNT_PATTERN_LENGTH) pattern.push('');
				setCountPattern(pattern.slice(0, MAX_COUNT_PATTERN_LENGTH));
			} else if (savedSettings.autoCountSequence && Array.isArray(savedSettings.autoCountSequence)) {
				const pattern = savedSettings.autoCountSequence.map((it) => it.text);
				while (pattern.length < MIN_COUNT_PATTERN_LENGTH) pattern.push('');
				setCountPattern(pattern.slice(0, MAX_COUNT_PATTERN_LENGTH));
			}
		}

		loadCurrentSession()
			.then((session) => {
				if (session && stageRef.current) {
					stageRef.current.loadProject(session);
					if (
						session.countPattern &&
						Array.isArray(session.countPattern) &&
						session.countPattern.length >= MIN_COUNT_PATTERN_LENGTH
					) {
						setCountPattern(session.countPattern.slice(0, MAX_COUNT_PATTERN_LENGTH));
					}
					setHasCanvas(true);
				}
			})
			.catch((error: unknown) => {
				//! Помилка читання сесії не повинна ламати запуск: просто стартуємо з порожнього стану
				console.warn('Failed to restore the last session:', error);
				showToast('Не вдалося відновити попередню сесію');
			})
			.finally(() => {
				setTimeout(() => {
					setIsLoading(false);
				}, 250);
			});

		isMountedRef.current = true;
	}, [showToast]);

	// Persist settings changes to localStorage
	useEffect(() => {
		if (!isMountedRef.current) return;
		saveSettings({
			currentMode,
			toolSizes,
			toolColors,
			categoryColors,
			selectedNote,
			selectedAccidental,
			selectedChordRoot,
			selectedChordAccidental,
			selectedChordModifier,
			selectedChordSlash,
			selectedChordBassRoot,
			selectedChordBassAccidental,
			stampBadgeMode,
			activeStampText,
			stampCategory,
			customStamps,
			sizeLocked,
			noteSizes,
			deleteBtnOn,
			resizeHandlesOn,
			visibleTools,
			visibleStampCategories,
			rulersVisible,
			rulersSnap,
			rulersSnapItems,
			rulersAttachContent,
			rulersShowDistance,
			rulersLockEqualDistance,
			compactRulers,
			areaSelectEnabled,
			selectionShape,
			selectionMode,
			customText,
			selectedShape,
			shapeSizes,
			shapeColors,
			selectedCount,
			selectedCustom,
			drawDuplicateMode,
			isAutoCountMode,
			countPattern: [...countPattern],
			autoCountSequence,
		});
	}, [
		activeStampText,
		areaSelectEnabled,
		autoCountSequence,
		categoryColors,
		compactRulers,
		countPattern,
		currentMode,
		customStamps,
		customText,
		deleteBtnOn,
		drawDuplicateMode,
		isAutoCountMode,
		noteSizes,
		resizeHandlesOn,
		rulersAttachContent,
		rulersLockEqualDistance,
		rulersShowDistance,
		rulersSnap,
		rulersSnapItems,
		rulersVisible,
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
		selectionMode,
		selectionShape,
		shapeColors,
		shapeSizes,
		sizeLocked,
		stampBadgeMode,
		stampCategory,
		toolColors,
		toolSizes,
		visibleStampCategories,
		visibleTools,
	]);

	const currentSize = useMemo(() => {
		if ((currentMode === 'stamp' || currentMode === 'select') && stampCategory === 'shapes') {
			return shapeSizes[selectedShape] ?? 2;
		}
		if (currentMode === 'select') {
			return toolSizes.stamp ?? 24;
		}
		return toolSizes[currentMode] ?? 24;
	}, [currentMode, selectedShape, shapeSizes, stampCategory, toolSizes]);

	const currentMainColor = useMemo(() => {
		if (currentMode !== 'stamp' && currentMode !== 'select') return toolColors.pencil.main;
		if (stampCategory === 'shapes') {
			if (selectedShape === 'arrow') {
				const arrowColor =
					shapeColors.arrow.stroke && shapeColors.arrow.stroke !== 'transparent'
						? shapeColors.arrow.stroke
						: shapeColors.arrow.main && shapeColors.arrow.main !== 'transparent'
							? shapeColors.arrow.main
							: '#ef4444';
				return arrowColor;
			}
			return shapeColors[selectedShape]?.main ?? 'transparent';
		}
		return categoryColors[stampCategory]?.main ?? '#ef4444';
	}, [
		categoryColors,
		currentMode,
		selectedShape,
		shapeColors,
		stampCategory,
		toolColors.pencil.main,
	]);

	const currentStrokeColor = useMemo(() => {
		if (currentMode !== 'stamp' && currentMode !== 'select') return toolColors.pencil.stroke;
		if (stampCategory === 'shapes') {
			if (selectedShape === 'arrow') {
				const arrowColor =
					shapeColors.arrow.stroke && shapeColors.arrow.stroke !== 'transparent'
						? shapeColors.arrow.stroke
						: shapeColors.arrow.main && shapeColors.arrow.main !== 'transparent'
							? shapeColors.arrow.main
							: '#ef4444';
				return arrowColor;
			}
			return shapeColors[selectedShape]?.stroke ?? '#ef4444';
		}
		return categoryColors[stampCategory]?.stroke ?? 'transparent';
	}, [
		categoryColors,
		currentMode,
		selectedShape,
		shapeColors,
		stampCategory,
		toolColors.pencil.stroke,
	]);

	const getStampKey = useCallback(
		(note: string, acc: string, customText?: string) => customText || `${note}${acc}`,
		[],
	);

	const handleContentChange = useCallback(() => {
		autoSaveRef.current?.schedule();
	}, []);

	const handleSelectMode = useCallback(
		(mode: ToolMode) => {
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
			setSelectedNote(note);
			applyStampText(`${note}${selectedAccidental}`);
		},
		[applyStampText, selectedAccidental],
	);

	const handleSelectAccidental = useCallback(
		(acc: string) => {
			const nextAcc = toggleChordPart(selectedAccidental, acc);
			setSelectedAccidental(nextAcc);
			applyStampText(`${selectedNote}${nextAcc}`);
		},
		[applyStampText, selectedAccidental, selectedNote],
	);

	const handleSelectStampText = useCallback(
		(text: string) => {
			if (stampCategory === 'count') {
				setSelectedCount(text);
			} else if (stampCategory === 'custom') {
				setSelectedCustom(text);
			}
			applyStampText(text);
		},
		[applyStampText, stampCategory],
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
			setSelectedChordRoot(next.root);
			setSelectedChordAccidental(next.accidental);
			setSelectedChordModifier(next.modifier);
			setSelectedChordSlash(next.hasSlash);
			setSelectedChordBassRoot(next.bassRoot);
			setSelectedChordBassAccidental(next.bassAccidental);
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
			applyChordChange({ bassRoot: toggleChordPart(selectedChordBassRoot, root), hasSlash: true });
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

	//! Побічні ефекти (тост, вибір кроку) більше не викликаються всередині функції-апдейтера setState:
	//! апдейтер має бути чистим, інакше у StrictMode ефекти подвоюються
	const handleToggleAutoCount = useCallback(() => {
		const next = !isAutoCountMode;
		setIsAutoCountMode(next);

		if (!next) {
			const countItem = COUNT_ITEMS.includes(selectedCount) ? selectedCount : COUNT_ITEMS[0];
			setActiveStampText(countItem);
			showToast('Звичайний режим рахунку');
			return;
		}

		const found = findNextAutoCountStep(countPattern, autoCountIndex);
		if (found === -1) {
			showToast('Авторахунок увімкнено (патерн порожній)');
			return;
		}
		setAutoCountIndex(found);
		setSelectedStepIndex(found);
		setActiveStampText(countPattern[found]);
		showToast(`Авторахунок: крок ${found + 1} «${countPattern[found]}»`);
	}, [autoCountIndex, countPattern, isAutoCountMode, selectedCount, showToast]);

	const handleSelectStep = useCallback(
		(index: number) => {
			setSelectedStepIndex(index);
			setAutoCountIndex(index);
			if (countPattern[index] && countPattern[index].trim()) {
				setActiveStampText(countPattern[index]);
			}
		},
		[countPattern],
	);

	const handleAssignTokenToStep = useCallback(
		(token: string) => {
			setCountPattern((prev) => {
				const next = [...prev];
				next[selectedStepIndex] = token;
				return next;
			});
			if (selectedStepIndex === autoCountIndex) {
				setActiveStampText(token);
			}
			const nextIdx = (selectedStepIndex + 1) % countPattern.length;
			setSelectedStepIndex(nextIdx);
			setAutoCountIndex(nextIdx);
		},
		[autoCountIndex, countPattern.length, selectedStepIndex],
	);

	const handleClearCurrentStep = useCallback(() => {
		setCountPattern((prev) => {
			const next = [...prev];
			next[selectedStepIndex] = '';
			return next;
		});
		const nextIdx = (selectedStepIndex + 1) % countPattern.length;
		setSelectedStepIndex(nextIdx);
		setAutoCountIndex(nextIdx);
	}, [countPattern.length, selectedStepIndex]);

	const handleResetCountPattern = useCallback(() => {
		setCountPattern([...DEFAULT_COUNT_PATTERN]);
		setSelectedStepIndex(0);
		setAutoCountIndex(0);
		setActiveStampText(DEFAULT_COUNT_PATTERN[0]);
		showToast('Патерн скинуто до стандартного (16 кроків)');
	}, [showToast]);

	const handleAddSteps = useCallback(() => {
		setCountPattern((prev) => {
			if (prev.length >= MAX_COUNT_PATTERN_LENGTH) return prev;
			const next = [...prev, ...Array(COUNT_PATTERN_STEP).fill('')];
			return next;
		});
		showToast(`Патерн розширено (+16 кроків)`);
	}, [showToast]);

	const handleRemoveSteps = useCallback(() => {
		setCountPattern((prev) => {
			if (prev.length <= MIN_COUNT_PATTERN_LENGTH) return prev;
			const newLen = prev.length - COUNT_PATTERN_STEP;
			return prev.slice(0, newLen);
		});
		setSelectedStepIndex((prev) => {
			const maxIdx = Math.max(0, countPattern.length - COUNT_PATTERN_STEP - 1);
			return prev > maxIdx ? maxIdx : prev;
		});
		setAutoCountIndex((prev) => {
			const maxIdx = Math.max(0, countPattern.length - COUNT_PATTERN_STEP - 1);
			return prev > maxIdx ? 0 : prev;
		});
		showToast(`Патерн скорочено (-16 кроків)`);
	}, [countPattern.length, showToast]);

	const handleAdvanceAutoCount = useCallback(() => {
		const len = countPattern.length;
		if (len === 0) return;
		// The next filled step after the current one; the current step again when it is the only one
		const found = findNextAutoCountStep(countPattern, (autoCountIndex + 1) % len);
		const nextIdx = found === -1 ? autoCountIndex : found;
		const nextText = countPattern[nextIdx] || '';
		if (nextText) {
			setActiveStampText(nextText);
		}
		setSelectedStepIndex(autoCountIndex); // Mark the newly placed stamp step as current
		setAutoCountIndex(nextIdx);
	}, [autoCountIndex, countPattern]);

	// Switch active stamp category
	const handleChangeStampCategory = useCallback(
		(cat: StampCategory) => {
			stageRef.current?.commitActiveStamp();
			setStampCategory(cat);
			let nextText = '';
			if (cat === 'notes') {
				const note = NOTES.includes(selectedNote) ? selectedNote : NOTES[0];
				if (note !== selectedNote) {
					setSelectedNote(note);
				}
				nextText = `${note}${selectedAccidental}`;
			} else if (cat === 'chords') {
				const root = CHORD_ROOTS.includes(selectedChordRoot)
					? selectedChordRoot
					: CHORD_ROOTS[0];
				if (root !== selectedChordRoot) {
					setSelectedChordRoot(root);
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
					const currentText = countPattern[autoCountIndex];
					if (currentText && currentText.trim()) {
						nextText = currentText;
					} else {
						const len = countPattern.length;
						let found = -1;
						for (let i = 0; i < len; i++) {
							if (countPattern[i] && countPattern[i].trim()) {
								found = i;
								break;
							}
						}
						if (found !== -1) {
							nextText = countPattern[found];
							setAutoCountIndex(found);
							setSelectedStepIndex(found);
						} else {
							nextText = COUNT_ITEMS[0];
						}
					}
				} else {
					const countItem = COUNT_ITEMS.includes(selectedCount)
						? selectedCount
						: COUNT_ITEMS[0];
					if (countItem !== selectedCount) {
						setSelectedCount(countItem);
					}
					nextText = countItem;
				}
			} else if (cat === 'custom') {
				if (customStamps.length > 0) {
					const customItem = customStamps.includes(selectedCustom)
						? selectedCustom
						: customStamps[0];
					if (customItem !== selectedCustom) {
						setSelectedCustom(customItem);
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
			autoCountIndex,
			buildChordText,
			countPattern,
			customStamps,
			customText,
			isAutoCountMode,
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
			setCustomText(text);
			setActiveStampText(text);
			stageRef.current?.updateActiveStampProps(
				toolSizes.stamp,
				text,
				currentMainColor,
				currentStrokeColor,
				stampBadgeMode,
			);
		},
		[currentMainColor, currentStrokeColor, stampBadgeMode, toolSizes.stamp],
	);

	const handleAddCustomStamp = useCallback(
		(text: string) => {
			setCustomStamps((prev) => [text, ...prev.filter((item) => item !== text)].slice(0, 30));
			setSelectedCustom(text);
			handleSelectStampText(text);
			showToast(`Додано штамп «${text}»`);
		},
		[handleSelectStampText, showToast],
	);

	const handleDeleteCustomStamp = useCallback(
		(text: string) => {
			const next = customStamps.filter((item) => item !== text);
			setCustomStamps(next);
			if (activeStampText === text) {
				if (next.length > 0) {
					setSelectedCustom(next[0]);
					handleSelectStampText(next[0]);
				} else {
					setSelectedCustom('');
					setActiveStampText('');
				}
			}
			showToast(`Видалено штамп «${text}»`);
		},
		[activeStampText, customStamps, handleSelectStampText, showToast],
	);

	const handleChangeSize = useCallback(
		(sz: number) => {
			if ((currentMode === 'stamp' || currentMode === 'select') && stampCategory === 'shapes') {
				setShapeSizes((prev) => ({
					...prev,
					[selectedShape]: sz,
				}));
			}

			setToolSizes((prev) => ({
				...prev,
				[currentMode]: sz,
				...(currentMode === 'select' ? { stamp: sz } : {}),
			}));

			if (
				!sizeLocked &&
				(currentMode === 'stamp' || currentMode === 'select') &&
				stampCategory !== 'shapes'
			) {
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
			selectedShape,
			sizeLocked,
			stampCategory,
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
			showToast(next ? 'Розмір спільний для всіх нот' : 'Кожна нота має власний розмір');
		},
		[
			activeStampText,
			getStampKey,
			selectedAccidental,
			selectedNote,
			showToast,
			sizeLocked,
			toolSizes.stamp,
		],
	);

	const handleChangeMainColor = useCallback(
		(color: string) => {
			if (currentMode === 'stamp' || currentMode === 'select') {
				if (stampCategory === 'shapes') {
					if (selectedShape === 'arrow') {
						setShapeColors((prev) => ({
							...prev,
							arrow: { main: color, stroke: color },
						}));
						stageRef.current?.updateActiveStampProps(
							currentSize,
							activeStampText || selectedShape,
							color,
							color,
						);
						return;
					}
					setShapeColors((prev) => ({
						...prev,
						[selectedShape]: {
							...prev[selectedShape],
							main: color,
						},
					}));
					stageRef.current?.updateActiveStampProps(
						currentSize,
						activeStampText || selectedShape,
						color,
						currentStrokeColor,
					);
					return;
				}
				setCategoryColors((prev) => ({
					...prev,
					[stampCategory]: {
						...prev[stampCategory],
						main: color,
					},
				}));
				stageRef.current?.updateActiveStampProps(
					currentSize,
					activeStampText || `${selectedNote}${selectedAccidental}`,
					color,
					currentStrokeColor,
				);
			} else {
				setToolColors((prev) => ({
					...prev,
					pencil: {
						...prev.pencil,
						main: color,
					},
				}));
			}
		},
		[
			activeStampText,
			currentMode,
			currentSize,
			currentStrokeColor,
			selectedAccidental,
			selectedNote,
			selectedShape,
			stampCategory,
		],
	);

	const handleChangeStrokeColor = useCallback(
		(color: string) => {
			if (currentMode === 'stamp' || currentMode === 'select') {
				if (stampCategory === 'shapes') {
					if (selectedShape === 'arrow') {
						setShapeColors((prev) => ({
							...prev,
							arrow: { main: color, stroke: color },
						}));
						stageRef.current?.updateActiveStampProps(
							currentSize,
							activeStampText || selectedShape,
							color,
							color,
						);
						return;
					}
					setShapeColors((prev) => ({
						...prev,
						[selectedShape]: {
							...prev[selectedShape],
							stroke: color,
						},
					}));
					if (color === 'transparent') {
						showToast('Обводку вимкнено');
					}
					stageRef.current?.updateActiveStampProps(
						currentSize,
						activeStampText || selectedShape,
						currentMainColor,
						color,
						stampBadgeMode,
					);
					return;
				}
				setCategoryColors((prev) => ({
					...prev,
					[stampCategory]: {
						...prev[stampCategory],
						stroke: color,
					},
				}));

				if (color === 'transparent') {
					showToast('Обводку вимкнено');
				}

				stageRef.current?.updateActiveStampProps(
					currentSize,
					activeStampText || `${selectedNote}${selectedAccidental}`,
					currentMainColor,
					color,
					stampBadgeMode,
				);
			} else {
				setToolColors((prev) => ({
					...prev,
					pencil: {
						...prev.pencil,
						stroke: color,
					},
				}));
			}
		},
		[
			activeStampText,
			currentMainColor,
			currentMode,
			currentSize,
			selectedAccidental,
			selectedNote,
			selectedShape,
			showToast,
			stampBadgeMode,
			stampCategory,
		],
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

	const handleToggleRulersVisible = useCallback(() => {
		const next = !rulersVisible;
		setRulersVisible(next);
		showToast(next ? 'Лінійки відображено' : 'Лінійки приховано');
	}, [rulersVisible, showToast]);

	const handleToggleRulersSnap = useCallback(() => {
		const next = !rulersSnap;
		setRulersSnap(next);
		showToast(next ? "Прив'язку до лінійок увімкнено" : "Прив'язку до лінійок вимкнено");
	}, [rulersSnap, showToast]);

	const handleToggleRulersSnapItems = useCallback(() => {
		const next = !rulersSnapItems;
		setRulersSnapItems(next);
		showToast(next ? 'Снеп нот між лінійками увімкнено' : 'Снеп нот між лінійками вимкнено');
	}, [rulersSnapItems, showToast]);

	const handleToggleRulersAttachContent = useCallback(() => {
		const next = !rulersAttachContent;
		setRulersAttachContent(next);
		showToast(next ? 'Увімкнено спільний рух нот з лінійкою' : 'Вимкнено спільний рух (рухається тільки лінійка)');
	}, [rulersAttachContent, showToast]);

	const handleToggleRulersShowDistance = useCallback(() => {
		const next = !rulersShowDistance;
		setRulersShowDistance(next);
		showToast(next ? 'Відображення відстані між лінійками увімкнено' : 'Відображення відстаней приховано');
	}, [rulersShowDistance, showToast]);

	const handleToggleRulersLockEqualDistance = useCallback(() => {
		const next = !rulersLockEqualDistance;
		setRulersLockEqualDistance(next);
		showToast(next ? 'Рівновіддаленість лінійок зафіксовано' : 'Фіксацію рівної відстані вимкнено');
	}, [rulersLockEqualDistance, showToast]);

	const handleClearRulers = useCallback(() => {
		if (rulersCount > 0) {
			stageRef.current?.clearRulers();
			showToast('Усі лінійки очищено');
		} else {
			showToast('Немає лінійок для очищення');
		}
	}, [rulersCount, showToast]);

	const handleDeleteSelected = useCallback(() => {
		stageRef.current?.deleteSelectedStamps();
	}, []);

	//! Гарячі клавіші: підказки в тулбарі їх уже обіцяли, але обробника не було
	useEffect(() => {
		if (!hasCanvas) return;

		const onKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented) return;
			const action = resolveHotkey(event);
			if (!action) return;

			// Typing in a field, a slider with its own arrows, or an open dialog keeps the keys
			const target = event.target instanceof HTMLElement ? event.target : null;
			if (isKeyboardOwnedByTarget(target)) return;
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
					stage.clearSelection();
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
	}, [currentSize, handleChangeSize, hasCanvas]);

	const handleToggleCompactRulers = useCallback(() => {
		const next = !compactRulers;
		setCompactRulers(next);
		showToast(
			next
				? 'Увімкнено компактний вигляд лінійок у топбарі'
				: 'Увімкнено основний вигляд лінійок знизу',
		);
	}, [compactRulers, showToast]);

	// Synchronize sizes of all stamps in the active category
	const handleSyncCategorySizes = useCallback(() => {
		if (currentMode !== 'stamp' && currentMode !== 'select') return;
		stageRef.current?.syncCategorySizes(stampCategory, currentSize, selectedShape);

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
	}, [currentMode, currentSize, noteSizes, selectedShape, stampCategory]);

	const handleSelectStampFromCanvas = useCallback((stamp: StampItem) => {
		setToolSizes((prev) => ({
			...prev,
			stamp: stamp.size,
		}));
		setToolColors((prev) => ({
			...prev,
			stamp: { main: stamp.mainColor, stroke: stamp.strokeColor },
		}));
		const cat = getStampCategory(stamp);
		setStampCategory(cat);
		setCategoryColors((prev) => ({
			...prev,
			[cat]: { main: stamp.mainColor, stroke: stamp.strokeColor },
		}));

		setActiveStampText(stamp.text);

		if (cat === 'notes') {
			const acc = stamp.text.match(/[♭♯]$/);
			const accidental = acc ? acc[0] : '';
			const note = stamp.text.replace(/[♭♯]$/, '');
			if (NOTES.includes(note)) {
				setSelectedNote(note);
				setSelectedAccidental(accidental);
			}
		} else if (cat === 'count') {
			if (COUNT_ITEMS.includes(stamp.text)) {
				setSelectedCount(stamp.text);
			}
		} else if (cat === 'custom') {
			setSelectedCustom(stamp.text);
		} else if (cat === 'text') {
			setCustomText(stamp.text);
		} else if (cat === 'chords') {
			//! Відновлюємо всю панель акорду (знак, модифікатор, бас), а не лише корінь
			const chord = parseChordText(stamp.text);
			if (chord) {
				setSelectedChordRoot(chord.root);
				setSelectedChordAccidental(chord.accidental);
				setSelectedChordModifier(chord.modifier);
				setSelectedChordSlash(chord.hasSlash);
				setSelectedChordBassRoot(chord.bassRoot);
				setSelectedChordBassAccidental(chord.bassAccidental);
			}
		} else if (cat === 'shapes') {
			if (stamp.shapeType) {
				const shape = stamp.shapeType;
				setSelectedShape(shape);
				const shapeSz = stamp.strokeWidth || stamp.size || 2;
				setShapeSizes((prev) => ({
					...prev,
					[shape]: shapeSz,
				}));
				setShapeColors((prev) => ({
					...prev,
					[shape]: {
						main: stamp.mainColor || 'transparent',
						stroke: stamp.strokeColor || '#ef4444',
					},
				}));
			}
		}

		if (stamp.isAutoCount) {
			setStampCategory('count');
			setIsAutoCountMode(true);
			const len = countPattern.length;
			let nextIdx = stamp.autoCountIndex !== undefined ? stamp.autoCountIndex : 0;
			for (let i = 1; i <= len; i++) {
				const candidate = (nextIdx + i) % len;
				if (countPattern[candidate] && countPattern[candidate].trim()) {
					nextIdx = candidate;
					break;
				}
			}
			setAutoCountIndex(nextIdx);
			if (stamp.autoCountIndex !== undefined) {
				setSelectedStepIndex(stamp.autoCountIndex);
			}
			const nextText = countPattern[nextIdx];
			if (nextText) {
				setActiveStampText(nextText);
			}
		}
	}, [countPattern]);

	const handleToggleDeleteBtn = useCallback(() => {
		const next = !deleteBtnOn;
		setDeleteBtnOn(next);
		showToast(next ? 'Кошик на штампі увімкнено' : 'Кошик на штампі вимкнено');
	}, [deleteBtnOn, showToast]);

	const handleToggleResizeHandles = useCallback(() => {
		const next = !resizeHandlesOn;
		setResizeHandlesOn(next);
		showToast(next ? 'Хендли зміни розміру увімкнено' : 'Хендли зміни розміру вимкнено');
	}, [resizeHandlesOn, showToast]);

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

	// Reset only editor settings without deleting saved projects or clearing the active canvas
	const handleResetSettingsOnly = useCallback(() => {
		setVisibleTools({ ...DEFAULT_VISIBLE_TOOLS });
		setVisibleStampCategories({ ...DEFAULT_VISIBLE_STAMP_CATEGORIES });
		setDeleteBtnOn(true);
		setResizeHandlesOn(true);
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
		setSelectedNote('До');
		setSelectedAccidental('');
		setSelectedChordRoot('A');
		setSelectedChordAccidental('');
		setSelectedChordModifier('');
		setSelectedChordSlash(false);
		setSelectedChordBassRoot('');
		setSelectedChordBassAccidental('');
		setStampBadgeMode(false);
		setActiveStampText('До');
		setStampCategory('notes');
		setSelectedCount('1');
		setSelectedStepIndex(0);
		setAutoCountIndex(0);
		setSizeLocked(true);
		setNoteSizes({});
		setRulersVisible(true);
		setRulersSnap(true);
		setRulersSnapItems(true);
		setRulersAttachContent(true);
		setRulersShowDistance(false);
		setRulersLockEqualDistance(false);
		setAreaSelectEnabled(false);
		setSelectionShape('rect');
		setSelectionMode('inside');
		setSelectedStampsCount(0);
		setCompactRulers(false);
		setCustomText('Текст');
		setIsAutoCountMode(false);
		setCountPattern(DEFAULT_COUNT_PATTERN);
		setAutoCountSequence(DEFAULT_AUTO_COUNT_SEQUENCE);
		try {
			localStorage.removeItem('notyka_editor_settings');
		} catch {
			// Ignore
		}
		showToast('Налаштування скинуто до початкових');
		setIsSettingsOpen(false);
	}, [showToast]);

	// Clear all application data (projects database, active session, settings, and canvas)
	const handleClearAllData = useCallback(async () => {
		//! Скасовуємо відкладене автозбереження, щоб воно не відновило щойно видалену сесію
		autoSaveRef.current?.cancel();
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
	}, [handleResetSettingsOnly, showToast]);

	// Save / Share logic
	const downloadBlob = useCallback((blob: Blob) => {
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = 'photo-edited.png';
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		setTimeout(() => URL.revokeObjectURL(url), 15000);
	}, []);

	const shareBlob = useCallback(async (blob: Blob): Promise<boolean> => {
		const file = new File([blob], 'photo-edited.png', { type: 'image/png' });
		if (navigator.canShare && navigator.canShare({ files: [file] })) {
			try {
				await navigator.share({ files: [file] });
				return true;
			} catch (err: unknown) {
				if (err instanceof Error && err.name === 'AbortError') return true;
			}
		}
		return false;
	}, []);

	const handleSave = useCallback(async () => {
		setIsMenuOpen(false);
		if (!hasCanvas || !stageRef.current) {
			showToast('Немає зображення для збереження');
			return;
		}

		//! Зберігаємо проєкт через єдиний persistProject (раніше тут губився countPattern);
		//! помилка збереження не має блокувати експорт зображення
		await persistProject();

		const blob = await stageRef.current.getExportBlob();
		if (!blob) {
			showToast('Помилка створення файлу');
			return;
		}

		const isIOS =
			/iPad|iPhone|iPod/.test(navigator.userAgent) ||
			(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

		if (isIOS && (await shareBlob(blob))) return;

		downloadBlob(blob);
		showToast('Зображення збережено!');
	}, [downloadBlob, hasCanvas, persistProject, shareBlob, showToast]);

	const handleShare = useCallback(async () => {
		setIsMenuOpen(false);
		if (!hasCanvas || !stageRef.current) {
			showToast('Немає зображення');
			return;
		}

		const blob = await stageRef.current.getExportBlob();
		if (!blob) {
			showToast('Помилка створення файлу');
			return;
		}

		if (await shareBlob(blob)) return;

		if (!window.isSecureContext) {
			showToast('Поділитися працює лише через HTTPS — файл завантажено');
		} else {
			showToast('Поділитися недоступне — файл завантажено');
		}
		downloadBlob(blob);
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

	const handleToggleMenu = useCallback(
		(e: React.MouseEvent) => {
			e.stopPropagation();
			const next = !isMenuOpen;
			setIsMenuOpen(next);
			if (next) {
				setIsPaletteOpen(false);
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
			const list = await getProjectsList();
			setProjectsList(list);
			setIsHistoryOpen(true);
		} catch (error) {
			console.warn('Failed to load projects list:', error);
			showToast('Не вдалося відкрити історію проєктів');
		}
	}, [hasCanvas, persistProject, showToast]);

	const handleSelectProject = useCallback(
		async (project: ProjectItem) => {
			setIsHistoryOpen(false);
			if (stageRef.current) {
				await stageRef.current.loadProject(project);
				if (
					project.countPattern &&
					Array.isArray(project.countPattern) &&
					project.countPattern.length >= MIN_COUNT_PATTERN_LENGTH
				) {
					setCountPattern(project.countPattern.slice(0, MAX_COUNT_PATTERN_LENGTH));
				}
				setHasCanvas(true);
				try {
					await setCurrentProject(project.id);
				} catch (error) {
					console.warn('Failed to save current session:', error);
				}
				showToast('Проект відкрито');
			}
		},
		[showToast],
	);

	const handleDeleteProject = useCallback(
		async (id: string, e: React.MouseEvent) => {
			e.stopPropagation();
			try {
				await deleteProject(id);
			} catch (error) {
				console.warn('Failed to delete project:', error);
				showToast('Не вдалося видалити проєкт');
				return;
			}
			setProjectsList((prev) => prev.filter((p) => p.id !== id));
			showToast('Проект видалено');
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
				areaSelectEnabled={areaSelectEnabled}
				selectionShape={selectionShape}
				selectionMode={selectionMode}
				selectedCount={selectedStampsCount}
				onToggleAreaSelect={() => setAreaSelectEnabled((prev) => !prev)}
				onChangeSelectionShape={setSelectionShape}
				onChangeSelectionMode={setSelectionMode}
				onDeleteSelected={handleDeleteSelected}
				onUndo={() => stageRef.current?.undo()}
				onRedo={() => stageRef.current?.redo()}
				onToggleMenu={handleToggleMenu}
				onChangeSize={handleChangeSize}
				onToggleLock={handleToggleLock}
				onTogglePalette={handleTogglePalette}
				onToggleSideSlider={() => setIsSideSliderOpen((prev) => !prev)}
				onSyncCategorySizes={handleSyncCategorySizes}
				onToggleRulersVisible={handleToggleRulersVisible}
				onToggleRulersSnap={handleToggleRulersSnap}
				onToggleRulersSnapItems={handleToggleRulersSnapItems}
				onToggleRulersAttachContent={handleToggleRulersAttachContent}
				onToggleRulersShowDistance={handleToggleRulersShowDistance}
				onToggleRulersLockEqualDistance={handleToggleRulersLockEqualDistance}
				onClearRulers={handleClearRulers}
			/>

			<CanvasStage
				currentMode={currentMode}
				mainColor={currentMainColor}
				strokeColor={currentStrokeColor}
				currentSize={currentSize}
				selectedNote={selectedNote}
				selectedAccidental={selectedAccidental}
				selectedShape={selectedShape}
				activeStampText={activeStampText}
				stampBadgeMode={stampBadgeMode}
				stampCategory={stampCategory}
				drawDuplicateMode={drawDuplicateMode}
				isAutoCountMode={isAutoCountMode}
				currentAutoCountIndex={autoCountIndex}
				currentAutoCountSeqId={`step_${autoCountIndex}`}
				onAdvanceAutoCount={handleAdvanceAutoCount}
				deleteBtnOn={deleteBtnOn}
				resizeHandlesOn={resizeHandlesOn}
				rulersVisible={rulersVisible}
				rulersSnap={rulersSnap}
				rulersSnapItems={rulersSnapItems}
				rulersAttachContent={rulersAttachContent}
				rulersShowDistance={rulersShowDistance}
				rulersLockEqualDistance={rulersLockEqualDistance}
				areaSelectEnabled={areaSelectEnabled}
				selectionShape={selectionShape}
				selectionMode={selectionMode}
				selectFilterCategory={selectFilterCategory}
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
				onRulersCountChange={setRulersCount}
				onNotify={showToast}
				onInitBlank={() => setHasCanvas(true)}
				onContentChange={handleContentChange}
				stageRef={stageRef}
			/>

			<input
				ref={fileInputRef}
				type="file"
				id="image-loader"
				accept="image/*"
				className="hidden"
				onChange={handleFileChange}
			/>

			<ImageMenuModal
				opened={isMenuOpen}
				onClose={() => setIsMenuOpen(false)}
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
				onClear={() => {
					setIsMenuOpen(false);
					if (!hasCanvas) {
						showToast('Немає аркуша для очищення');
						return;
					}
					setIsClearConfirmOpen(true);
				}}
				onSave={handleSave}
				onShare={handleShare}
			/>

			<SettingsModal
				opened={isSettingsOpen}
				visibleTools={visibleTools}
				visibleStampCategories={visibleStampCategories}
				deleteBtnOn={deleteBtnOn}
				resizeHandlesOn={resizeHandlesOn}
				compactRulers={compactRulers}
				onToggleTool={handleToggleTool}
				onToggleStampCategory={handleToggleStampCategory}
				onToggleDeleteBtn={handleToggleDeleteBtn}
				onToggleResizeHandles={handleToggleResizeHandles}
				onToggleCompactRulers={handleToggleCompactRulers}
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
				onClose={() => setIsHistoryOpen(false)}
			/>

			<ColorPaletteModal
				opened={isPaletteOpen}
				currentMode={currentMode}
				stampCategory={stampCategory}
				selectedShape={selectedShape}
				mainColor={currentMainColor}
				strokeColor={currentStrokeColor}
				stampBadgeMode={stampBadgeMode}
				onChangeMainColor={handleChangeMainColor}
				onChangeStrokeColor={handleChangeStrokeColor}
				onToggleBadgeMode={handleToggleBadgeMode}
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

			<CustomStampModal
				opened={customStampModalOpen}
				onClose={() => setCustomStampModalOpen(false)}
				onAddStamp={handleAddCustomStamp}
			/>

			{isLoading ? (
				<ToolbarSkeleton />
			) : (
				<Box component="footer">
					{currentMode === 'stamp' && (
						<StampSettings
							selectedNote={selectedNote}
							selectedAccidental={selectedAccidental}
							selectedChordRoot={selectedChordRoot}
							selectedChordAccidental={selectedChordAccidental}
							selectedChordModifier={selectedChordModifier}
							selectedChordSlash={selectedChordSlash}
							selectedChordBassRoot={selectedChordBassRoot}
							selectedChordBassAccidental={selectedChordBassAccidental}
							activeStampText={activeStampText}
							category={stampCategory}
							visibleCategories={visibleStampCategories}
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

					{currentMode === 'select' && (
						<SelectCategoryBar
							category={selectFilterCategory}
							availableCategories={availableStampCategories}
							onChangeCategory={setSelectFilterCategory}
						/>
					)}

					{currentMode === 'ruler' && !compactRulers && (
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
						onSelectMode={handleSelectMode}
					/>
				</Box>
			)}

			<Box id="toast" className={clsx(toastText && 'show')}>
				{toastText}
			</Box>
		</Box>
	);
}
