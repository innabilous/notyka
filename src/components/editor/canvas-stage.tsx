'use client';

import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Box } from '@mantine/core';
import clsx from 'clsx';
import { FilePlus, ImagePlus } from 'lucide-react';
import { BrandLogo } from '@/components/common/brand-logo';
import {
	DEFAULT_BLANK_HEIGHT,
	DEFAULT_BLANK_WIDTH,
	DRAWING_STAMP_AUTO_COMMIT_DELAY_MS,
	MAX_HISTORY,
	MAX_SCALE,
	MIN_SCALE,
} from '@/constants/editor.constants';
import {
	HistoryItem,
	NoteNamingSystem,
	Point,
	RulerItem,
	SelectFilterCategory,
	SelectionMode,
	EraserMode,
	SelectionShape,
	ShapeType,
	SnapGuide,
	StampCategory,
	StampDrawingPath,
	StampItem,
	StrokeDraft,
	StrokeItem,
	ToolMode,
} from '@/types/editor.types';
import { ProjectItem } from '@/types/storage.types';
import { HistoryStack } from '@/services/history-stack.service';
import {
	RulerToolContext,
	onRulerDown,
	onRulerMove,
	onRulerUp,
} from '@/services/editor-tools/ruler-tool.service';
import {
	PencilToolContext,
	onPencilDown,
	onPencilMove,
	onPencilUp,
} from '@/services/editor-tools/pencil-tool.service';
import {
	EraserToolContext,
	onEraserDown,
	onEraserMove,
	onEraserUp,
} from '@/services/editor-tools/eraser-tool.service';
import { EraserTarget } from '@/helpers/eraser-target.helpers';
import {
	ShapeToolContext,
	onShapeCancel,
	onShapeDown,
	onShapeMove,
	onShapeUp,
} from '@/services/editor-tools/shape-tool.service';
import {
	GroupOp,
	SelectToolContext,
	onSelectCancel,
	onSelectEmptyDown,
	onSelectMove,
	onSelectUp,
	startGroupHandle,
} from '@/services/editor-tools/select-tool.service';
import {
	LONG_PRESS_MS,
	PendingPress,
	StampToolContext,
	activatePressedStamp,
	getHandleView,
	shouldShowItemHandles,
	onStampCancel,
	onStampDown,
	onStampMove,
	onStampUp,
} from '@/services/editor-tools/stamp-tool.service';
import { drawStroke, replayStrokes } from '@/services/stroke-renderer.service';
import { computeSafeExportScale } from '@/helpers/export-scale.helpers';
import { ShapePreset } from '@/helpers/geometry.helpers';
import {
	distributeRulersEvenly,
	getClosestRulerY,
	isStampAttachedToRuler,
} from '@/helpers/ruler.helpers';
import { summarizeAutoCountStamps } from '@/helpers/auto-count.helpers';
import { convertNoteToSystem } from '@/helpers/notation.helpers';
import { mergeAutoStamps } from '@/helpers/omr-stamps.helpers';
import { getStampCategory } from '@/helpers/stamp.helpers';
import {
	SyncField,
	SyncScope,
	SyncSource,
	applySync,
	isSyncTarget,
} from '@/helpers/stamp-sync.helpers';
import { getNextStrokeSeq, mergeStrokeSequence } from '@/helpers/stroke.helpers';
import {
	deserializeHistory,
	isSameHistoryState,
	serializeHistory,
} from '@/helpers/project-history.helpers';
import {
	buildProjectLayers,
	createStrokeLayerState,
	extractStampsFromLayers,
	LayerState,
	rebuildLayers,
	snapshotLayers,
	StrokeLayerState,
} from '@/helpers/stroke-layers.helpers';
import {
	computeUnitScale,
	getCanvasPixelsPerCssPixel,
	getUnitCssSize,
} from '@/helpers/unit-scale.helpers';
import {
	clampPan,
	computeFitCanvasCssSize,
	computeZoomAtPoint,
	getWheelAction,
	fitImageToCanvas,
	isDoubleTap,
	TapEventLike,
} from '@/helpers/viewport.helpers';
import { isKeyboardOwnedByTarget } from '@/helpers/hotkeys.helpers';
import { createId } from '@/helpers/id.helpers';
import {
	clampStampPosition,
	drawAreaSelectionOverlay,
	drawRulers,
	drawSmartGuide,
	drawStamp,
	invalidateCanvasThemeCache,
} from '@/services/canvas-renderer.service';
import {
	drawGroupFrame,
	drawItemFrame,
	drawItemHandles,
	getGroupHandles,
	getRotateOrbitPoint,
	getItemHandles,
	hitItemHandle,
	HandleView,
	ItemHandleKind,
} from '@/services/item-handles.service';
import {
	computePinchFocal,
	computePinchTransform,
	computeTwoPointerStats,
	isPanGesturePointer,
	PinchFocal,
	PointerCoord,
} from '@/helpers/gesture-controller.helpers';
import classes from './canvas-stage.module.css';

//! Модель шарів та її чисті функції — у stroke-layers.helpers.ts; тут вони прив'язані до DOM canvas
type StrokeLayer = StrokeLayerState<HTMLCanvasElement>;
type EditorLayer = LayerState<HTMLCanvasElement>;

// Pause after the last arrow-key nudge of a selection before it becomes one history step
const NUDGE_HISTORY_DELAY_MS = 600;

function createStrokeLayer(
	id: string,
	canvas: HTMLCanvasElement,
	strokes: readonly StrokeItem[] = [],
	erasers: readonly StrokeItem[] = [],
): StrokeLayer {
	return createStrokeLayerState(id, canvas, strokes, erasers);
}

function createLayerCanvas(width: number, height: number): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	return canvas;
}

interface CanvasStageProps {
	currentMode: ToolMode;
	mainColor: string;
	strokeColor: string;
	currentSize: number;
	selectedShape?: ShapeType;
	activeStampText?: string;
	stampBadgeMode?: boolean;
	stampCategory?: StampCategory;
	drawDuplicateMode?: boolean;
	isAutoCountMode?: boolean;
	currentAutoCountIndex?: number;
	currentAutoCountSeqId?: string;
	rulersVisible?: boolean;
	onEnableRulers?: () => void;
	rulersSnap?: boolean;
	rulersSnapItems?: boolean;
	rulersAttachContent?: boolean;
	rulersShowDistance?: boolean;
	rulersLockEqualDistance?: boolean;
	selectionShape?: SelectionShape;
	selectionMode?: SelectionMode;
	eraserMode?: EraserMode;
	selectFilterCategory?: SelectFilterCategory;
	noteNamingSystem?: NoteNamingSystem;
	onSelectedCountChange?: (count: number) => void;
	onAvailableStampCategoriesChange?: (categories: StampCategory[]) => void;
	hasCanvas: boolean;
	/** Only zoom and pan: a touch does not reach the tools (auto-annotate preview) */
	readOnly?: boolean;
	/** The sheet got or lost its photo: auto-annotate needs one (176) */
	onPhotoChange?: (hasPhoto: boolean) => void;
	/** Opens the photo picker from the empty start screen (201) */
	onOpenPhoto?: () => void;
	onSelectStamp: (stamp: StampItem) => void;
	onChangeSize?: (newSize: number) => void;
	onAdvanceAutoCount?: () => void;
	/** Undo/redo changed which auto-count stamps are on the sheet; `lastIndex` is the step of the last one */
	onAutoCountStampsRestored?: (lastIndex: number | undefined) => void;
	onHistoryChange: (canUndo: boolean, canRedo: boolean) => void;
	onScaleChange?: (scale: number) => void;
	onZoomRatioChange?: (zoomRatio: number) => void;
	onRulersCountChange?: (count: number) => void;
	onNotify: (message: string) => void;
	onInitBlank: () => void;
	onContentChange?: () => void;
	onDrawingPendingChange?: (isPending: boolean) => void;
	ref?: React.Ref<CanvasStageHandle>;
}

export interface CanvasStageHandle {
	createBlank: () => void;
	loadImage: (fileOrSrc: File | string, title?: string) => void;
	clear: () => void;
	reset: () => void;
	clearRulers: () => void;
	undo: () => void;
	redo: () => void;
	commitActiveStamp: (save?: boolean) => void;
	duplicateActiveStamp: () => void;
	finalizeDrawingStamp: () => void;
	fitToScreen: () => void;
	nudgeSelection: (dxCss: number, dyCss: number) => void;
	deleteSelectedStamps: () => void;
	clearSelection: () => void;
	syncStamps: (source: SyncSource, fields: readonly SyncField[], scope: SyncScope) => void;
	prepareExport: () => void;
	getExportBlob: (
		format?: 'image/png' | 'image/jpeg',
		quality?: number,
		scale?: number,
	) => Promise<Blob | null>;
	getProjectTitle: () => string;
	serializeProject: (title?: string) => Promise<ProjectItem | null>;
	loadProject: (project: ProjectItem) => Promise<void>;
	updateActiveStampProps: (
		size?: number,
		text?: string,
		mainColor?: string,
		strokeColor?: string,
		badgeMode?: boolean,
	) => void;
	convertNoteStampsSystem: (targetSystem: NoteNamingSystem) => void;
	getUnitScale: () => number;
	getBackgroundImageData: () => ImageData | null;
	/** Canvas size relative to the loaded photo: above 1 when a small photo was enlarged */
	getBackgroundSourceScale: () => number;
	/** Places auto-annotated stamps and returns how many were added */
	addStampsBatch: (stamps: StampItem[], rulers?: RulerItem[]) => number;
	/** Number of auto-annotated stamps nobody has edited */
	countUntouchedAutoStamps: () => number;
	/** Removes untouched auto stamps and auto rulers; returns how many stamps went */
	clearAutoStamps: () => number;
	setPreviewStamps: (stamps: StampItem[] | null, rulers?: RulerItem[] | null) => void;
}

export function CanvasStage({
	currentMode,
	mainColor,
	strokeColor,
	currentSize,
	selectedShape = 'rect',
	activeStampText,
	stampBadgeMode = false,
	stampCategory = 'notes',
	drawDuplicateMode = false,
	isAutoCountMode = false,
	currentAutoCountIndex = 0,
	currentAutoCountSeqId,
	rulersVisible = true,
	onEnableRulers,
	rulersSnap = true,
	rulersSnapItems = true,
	rulersAttachContent = true,
	rulersShowDistance = false,
	rulersLockEqualDistance = false,
	selectionShape = 'lasso',
	selectionMode = 'inside',
	eraserMode = 'category',
	selectFilterCategory = 'all',
	noteNamingSystem,
	hasCanvas,
	readOnly = false,
	onPhotoChange,
	onOpenPhoto,
	onSelectStamp,
	onChangeSize,
	onAdvanceAutoCount,
	onAutoCountStampsRestored,
	onHistoryChange,
	onScaleChange,
	onZoomRatioChange,
	onRulersCountChange,
	onSelectedCountChange,
	onAvailableStampCategoriesChange,
	onNotify,
	onInitBlank,
	onContentChange,
	onDrawingPendingChange,
	ref,
}: CanvasStageProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);

	// Offscreen canvas layers
	const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
	const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
	const layersRef = useRef<EditorLayer[]>([]);
	// Erasers act on every stroke layer, so they live at the sheet level (immutable array)
	const erasersRef = useRef<readonly StrokeItem[]>([]);
	const eraserTargetRef = useRef<EraserTarget | null>(null);
	//! Поки відкрито автопідпис, полотно лише для перегляду: зум і рух працюють, інструменти — ні (175)
	const readOnlyRef = useRef(readOnly);
	useEffect(() => {
		readOnlyRef.current = readOnly;
	}, [readOnly]);
	const strokeSeqRef = useRef<number>(0);
	const strokeDraftRef = useRef<StrokeDraft | null>(null);
	const activeStrokeCanvasRef = useRef<HTMLCanvasElement | null>(null);

	// Editor state refs
	const currentImageRef = useRef<HTMLImageElement | null>(null);
	//! Наскільки полотно більше за завантажене фото: збільшене дрібне фото має більше пікселів, але не деталей —
	//! автопідпис попереджає про низьку роздільність саме фото (зберігається в проєкті)
	const sourceScaleRef = useRef<number>(1);
	//! Ручка повороту під час обертання ходить по колу навколо елемента за кутом пальця:
	//! точка пальця, радіус кола і різниця кутів ручки й пальця в момент захоплення
	const grabPointRef = useRef<Point | null>(null);
	const rotateOrbitRef = useRef<{ radius: number; angleOffset: number }>({
		radius: 0,
		angleOffset: 0,
	});
	//! Єдине джерело правди для штампів — layersRef (Task 089)
	const getStamps = () => extractStampsFromLayers(layersRef.current);
	const activeStampRef = useRef<StampItem | null>(null);
	const activeOrigRef = useRef<string>('');
	//! Ручки штампа — лише на запит: дотик по ньому або довге натискання (189)
	const handlesShownRef = useRef<boolean>(false);
	const pendingPressRef = useRef<PendingPress | null>(null);
	const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const rulersListRef = useRef<RulerItem[]>([]);
	const previewStampsRef = useRef<StampItem[] | null>(null);
	const previewRulersRef = useRef<RulerItem[] | null>(null);
	const activeRulerIdRef = useRef<string | null>(null);
	const isDraggingRulerRef = useRef<boolean>(false);
	const draggedStampIdsRef = useRef<string[]>([]);
	const cursorPosRef = useRef<Point | null>(null);

	const currentProjectIdRef = useRef<string>('');
	const currentProjectTitleRef = useRef<string>('');

	// Canvas dimensions & scale
	const uRef = useRef<number>(1);
	const scaleRef = useRef<number>(1);
	const panRef = useRef<Point>({ x: 0, y: 0 });

	// Interaction flags
	const isDrawingRef = useRef<boolean>(false);
	const lastCoordsRef = useRef<Point | null>(null);
	const smoothPosRef = useRef<Point | null>(null);
	const lastMidRef = useRef<Point | null>(null);

	const isDraggingStampRef = useRef<boolean>(false);
	const isDraggingHandleRef = useRef<boolean>(false);
	const isDraggingResizeRef = useRef<'left' | 'right' | null>(null);
	const resizeStartSizeRef = useRef<number>(24);
	const resizeStartDistRef = useRef<number>(0);
	const resizeStartWidthRef = useRef<number>(0);
	const resizeStartHeightRef = useRef<number>(0);
	const dragOffsetRef = useRef<Point>({ x: 0, y: 0 });
	const dragStartPtRef = useRef<Point | null>(null);
	//! Було true: перший pointerUp після завантаження створював зайвий крок історії
	const dragMovedRef = useRef<boolean>(false);
	const activeSnapGuideRef = useRef<SnapGuide | null>(null); // Active smart alignment guide for stamps

	// Shapes creation
	const isCreatingShapeRef = useRef<boolean>(false);
	const shapeStartPtRef = useRef<Point | null>(null);
	const isDraggingRotateRef = useRef<boolean>(false);
	const rotateStartAngleRef = useRef<number>(0);
	const rotateInitialAngleRef = useRef<number>(0);
	const isDraggingCornerRef = useRef<'tl' | 'tr' | 'br' | 'bl' | null>(null);
	const lastShapePresetsRef = useRef<Record<ShapeType, ShapePreset | null>>({
		rect: null,
		circle: null,
		arrow: null,
	});

	// Area and multi-selection refs
	const selectedStampIdsRef = useRef<Set<string>>(new Set());
	const isAreaSelectingRef = useRef<boolean>(false);
	const areaSelectPointsRef = useRef<Point[]>([]);
	const isDraggingMultiRef = useRef<boolean>(false);
	//! Масштаб або поворот виділеної групи її ручкою
	const groupOpRef = useRef<GroupOp | null>(null);
	const multiDragStartPtRef = useRef<Point | null>(null);
	const multiDragOffsetsRef = useRef<
		{
			id: string;
			x: number;
			y: number;
			endX?: number;
			endY?: number;
			minDx: number;
			maxDx: number;
			minDy: number;
			maxDy: number;
		}[]
	>([]);

	// Drawing mode within stamp
	const isDrawingStampRef = useRef<boolean>(false);
	const currentDrawingPathRef = useRef<Point[]>([]);
	const accumulatedDrawingPathsRef = useRef<Point[][]>([]);
	const lastTouchTapRef = useRef<TapEventLike | null>(null);
	const drawDebounceTimerRef = useRef<NodeJS.Timeout | null>(null);
	// Arrow-key nudges of a selection are saved as one history step after a short pause
	const nudgeHistoryTimerRef = useRef<NodeJS.Timeout | null>(null);

	// Multi-touch / Pan flags
	const activePointersRef = useRef<Map<number, PointerCoord>>(new Map());
	const isPanningRef = useRef<boolean>(false);
	const isSpacePressedRef = useRef<boolean>(false);
	const panStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number }>({
		clientX: 0,
		clientY: 0,
		panX: 0,
		panY: 0,
	});
	const initialPinchDistRef = useRef<number>(0);
	const startScaleRef = useRef<number>(1);
	const pinchFocalRef = useRef<PinchFocal | null>(null);

	//! Стан undo/redo винесено в HistoryStack (раніше два ref + ручна арифметика індексів)
	const [history] = useState(() => new HistoryStack<HistoryItem>(MAX_HISTORY));

	// PNG of the background photo, encoded once because the background never changes after loading
	const bgDataUrlRef = useRef<string | null>(null);

	// Export cache
	const exportBlobRef = useRef<Blob | null>(null);
	const exportTokenRef = useRef<number>(0);

	// RAF render scheduler
	const rafIdRef = useRef<number>(0);

	const applyTransform = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		//! Панорама обмежена, щоб аркуш неможливо було «загубити» за межами екрана
		const container = containerRef.current;
		if (container) {
			panRef.current = clampPan(
				panRef.current,
				scaleRef.current,
				{ width: canvas.offsetWidth, height: canvas.offsetHeight },
				{ width: container.clientWidth, height: container.clientHeight },
			);
		}
		canvas.style.transform = `translate(${panRef.current.x}px, ${panRef.current.y}px) scale(${scaleRef.current})`;
	}, []);

	// Canvas pixels per CSS pixel of the displayed canvas at zoom 1
	const getPixelsPerCssPixel = useCallback((): number => {
		const canvas = canvasRef.current;
		if (!canvas) return 1;
		return getCanvasPixelsPerCssPixel(
			canvas.width,
			parseFloat(canvas.style.width) || canvas.width,
		);
	}, []);

	//! U більше не дорівнює canvas.width / cssW, тому на екран передаємо «ефективний» масштаб:
	//! zoom * (CSS-розмір однієї одиниці штампа), щоб превʼю слайдера лишалося 1:1
	const reportScale = useCallback(() => {
		onScaleChange?.(scaleRef.current * getUnitCssSize(uRef.current, getPixelsPerCssPixel()));
		onZoomRatioChange?.(scaleRef.current);
	}, [getPixelsPerCssPixel, onScaleChange, onZoomRatioChange]);

	const resetTransform = useCallback(() => {
		scaleRef.current = 1;
		panRef.current = { x: 0, y: 0 };
		applyTransform();
		reportScale();
	}, [applyTransform, reportScale]);

	const prevAvailableCategoriesKeyRef = useRef<string>('');

	const updateAvailableStampCategories = useCallback(() => {
		const cats = new Set<StampCategory>();
		layersRef.current.forEach((l) => {
			if (l.type === 'stamp') {
				cats.add(getStampCategory(l.stamp));
			}
		});
		const sortedKey = Array.from(cats).sort().join(',');
		if (sortedKey !== prevAvailableCategoriesKeyRef.current) {
			prevAvailableCategoriesKeyRef.current = sortedKey;
			onAvailableStampCategoriesChange?.(Array.from(cats));
		}
	}, [onAvailableStampCategoriesChange]);

	const updateUndoRedo = useCallback(() => {
		onHistoryChange(history.canUndo, history.canRedo);
		updateAvailableStampCategories();
	}, [history, onHistoryChange, updateAvailableStampCategories]);

	useEffect(() => {
		updateAvailableStampCategories();
	}, [updateAvailableStampCategories]);

	const render = useCallback(() => {
		exportTokenRef.current++;
		exportBlobRef.current = null;

		const canvas = canvasRef.current;
		const baseCanvas = baseCanvasRef.current;
		const bgCanvas = bgCanvasRef.current;
		if (!canvas || !baseCanvas || !bgCanvas) return;

		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = 'high';

		ctx.fillStyle = '#ffffff';
		ctx.fillRect(0, 0, canvas.width, canvas.height);

		if (currentImageRef.current) {
			ctx.drawImage(bgCanvas, 0, 0);
		}

		// Draw all layers (strokes and stamps) in exact chronological order
		if (layersRef.current.length === 0 && baseCanvas) {
			ctx.drawImage(baseCanvas, 0, 0);
		} else {
			layersRef.current.forEach((layer) => {
				if (layer.type === 'stroke') {
					ctx.drawImage(layer.canvas, 0, 0);
				} else {
					drawStamp(layer.stamp, ctx, uRef.current);
				}
			});
		}

		// If the active stamp is not yet committed into layers, draw it on top
		if (
			activeStampRef.current &&
			!layersRef.current.some((l) => l.type === 'stamp' && l.id === activeStampRef.current?.id)
		) {
			drawStamp(activeStampRef.current, ctx, uRef.current);
		}

		// Draw in-progress freehand stamp strokes
		const inProgressPaths = [...accumulatedDrawingPathsRef.current];
		if (isDrawingStampRef.current && currentDrawingPathRef.current.length > 0) {
			inProgressPaths.push(currentDrawingPathRef.current);
		}
		if (inProgressPaths.length > 0) {
			ctx.save();
			ctx.lineCap = 'round';
			ctx.lineJoin = 'round';
			const sw = currentSize * uRef.current;
			if (strokeColor && strokeColor !== 'transparent') {
				ctx.strokeStyle = strokeColor;
				ctx.lineWidth = sw + 4 * uRef.current;
				inProgressPaths.forEach((path) => {
					if (path.length === 0) return;
					ctx.beginPath();
					if (path.length === 1) {
						ctx.arc(path[0].x, path[0].y, sw / 2, 0, Math.PI * 2);
						ctx.fillStyle = strokeColor;
						ctx.fill();
					} else {
						ctx.moveTo(path[0].x, path[0].y);
						for (let i = 1; i < path.length; i++) {
							ctx.lineTo(path[i].x, path[i].y);
						}
						ctx.stroke();
					}
				});
			}
			ctx.strokeStyle = mainColor;
			ctx.lineWidth = sw;
			inProgressPaths.forEach((path) => {
				if (path.length === 0) return;
				ctx.beginPath();
				if (path.length === 1) {
					ctx.arc(path[0].x, path[0].y, sw / 2, 0, Math.PI * 2);
					ctx.fillStyle = mainColor;
					ctx.fill();
				} else {
					ctx.moveTo(path[0].x, path[0].y);
					for (let i = 1; i < path.length; i++) {
						ctx.lineTo(path[i].x, path[i].y);
					}
					ctx.stroke();
				}
			});
			ctx.restore();
		}

		if (rulersVisible) {
			drawRulers(
				rulersListRef.current,
				activeRulerIdRef.current,
				currentMode === 'ruler',
				ctx,
				uRef.current,
				canvas.width,
				rulersShowDistance,
			);
		}

		// Draw preview rulers if in auto-annotate preview mode
		if (previewRulersRef.current && previewRulersRef.current.length > 0) {
			drawRulers(previewRulersRef.current, null, false, ctx, uRef.current, canvas.width, false);
		}

		// Draw preview stamps if in auto-annotate preview mode
		if (previewStampsRef.current && previewStampsRef.current.length > 0) {
			previewStampsRef.current.forEach((stamp) => {
				drawStamp(stamp, ctx, uRef.current);
			});
		}

		// Frame and handles of a selected group: the same as for one item (184)
		if (selectedStampIdsRef.current.size > 1) {
			const group = getStamps().filter((s) => selectedStampIdsRef.current.has(s.id));
			const view: HandleView = {
				canvasPxPerScreenPx: getPixelsPerCssPixel() / (scaleRef.current || 1),
				canvasWidth: canvas.width,
				canvasHeight: canvas.height,
			};
			const op = groupOpRef.current;
			const grabbedGroup: ItemHandleKind | null = isDraggingMultiRef.current
				? 'move'
				: op
					? op.kind
					: null;
			//! Поки групу тягнуть, рамка й інші ручки ховаються, як для одного елемента
			if (!grabbedGroup) drawGroupFrame(ctx, group, uRef.current, view);
			drawItemHandles(
				ctx,
				getGroupHandles(group, uRef.current, ctx, view),
				view,
				grabbedGroup,
				grabbedGroup === 'rotate' && op && grabPointRef.current
					? getRotateOrbitPoint(op.pivot, grabPointRef.current, rotateOrbitRef.current)
					: null,
			);
		}

		// Draw marquee rectangle or lasso selection path during drag
		if (isAreaSelectingRef.current && areaSelectPointsRef.current.length >= 2) {
			drawAreaSelectionOverlay(ctx, selectionShape, areaSelectPointsRef.current, uRef.current);
		}

		// Handles of the active item, on top of every layer and in screen-sized units
		const activeItem = activeStampRef.current;
		if (activeItem && selectedStampIdsRef.current.size <= 1) {
			const view: HandleView = {
				canvasPxPerScreenPx: getPixelsPerCssPixel() / (scaleRef.current || 1),
				canvasWidth: canvas.width,
				canvasHeight: canvas.height,
			};
			const grabbed: ItemHandleKind | null = isDraggingHandleRef.current
				? 'move'
				: isDraggingRotateRef.current
					? 'rotate'
					: isDraggingCornerRef.current
						? 'resize'
						: isDraggingResizeRef.current === 'left' && activeItem.shapeType === 'arrow'
							? 'arrow-start'
							: isDraggingResizeRef.current === 'right' && activeItem.shapeType === 'arrow'
								? 'arrow-end'
								: isDraggingResizeRef.current
									? 'resize'
									: null;
			//! Поки елемент тягнуть, рамка й інші ручки ховаються: видно, куди він стане
			const isDraggingBody = isDraggingStampRef.current && dragMovedRef.current;
			const showHandles = shouldShowItemHandles(activeItem, {
				currentMode,
				handlesShown: handlesShownRef.current,
			});
			if (!grabbed && !isDraggingBody) {
				drawItemFrame(ctx, activeItem, uRef.current, view, showHandles ? 'edited' : 'placed');
			}
			if (!isDraggingBody && (showHandles || grabbed)) {
				drawItemHandles(
					ctx,
					getItemHandles(activeItem, uRef.current, ctx, view),
					view,
					grabbed,
					grabbed === 'rotate' && grabPointRef.current
						? getRotateOrbitPoint(activeItem, grabPointRef.current, rotateOrbitRef.current)
						: null,
				);
			}
		}

		// Draw smart alignment guide between stamps on different rulers
		if (activeSnapGuideRef.current) {
			drawSmartGuide(ctx, activeSnapGuideRef.current, uRef.current);
		}

		if (cursorPosRef.current && currentMode === 'eraser') {
			const r = currentSize * 0.75 * uRef.current;
			const lw = (1.5 * getPixelsPerCssPixel()) / scaleRef.current;
			ctx.save();
			ctx.beginPath();
			ctx.arc(cursorPosRef.current.x, cursorPosRef.current.y, r, 0, Math.PI * 2);
			ctx.lineWidth = lw * 3;
			ctx.strokeStyle = 'rgba(255,255,255,.9)';
			ctx.stroke();
			ctx.lineWidth = lw;
			ctx.strokeStyle = '#111';
			ctx.stroke();
			ctx.restore();
		}
	}, [
		currentMode,
		currentSize,
		getPixelsPerCssPixel,
		mainColor,
		rulersShowDistance,
		rulersVisible,
		selectionShape,
		strokeColor,
	]);

	const scheduleRender = useCallback(() => {
		if (rafIdRef.current) return;
		rafIdRef.current = requestAnimationFrame(() => {
			rafIdRef.current = 0;
			render();
		});
	}, [render]);

	const saveHistory = useCallback(() => {
		const baseCanvas = baseCanvasRef.current;
		if (!baseCanvas) return;

		//! Штрихи — незмінні дані, тож знімок лише посилається на масив штрихів шару (без копіювання
		//! пікселів): крок історії коштує кілька десятків байтів замість мегабайтів
		history.push({
			rulers: structuredClone(rulersListRef.current),
			erasers: erasersRef.current,
			layers: snapshotLayers(layersRef.current),
		});
		updateUndoRedo();
		onContentChange?.();
	}, [history, onContentChange, updateUndoRedo]);

	//! Те саме, що saveHistory, але без кроку, ідентичного поточному: зміни властивостей штампа зберігаються з затримкою
	//! (слайдер), а потім ще раз при фіксації штампа — дубль не має створювати порожній крок undo
	const saveHistoryIfChanged = useCallback(() => {
		const current = history.items[history.step];
		const next: HistoryItem = {
			rulers: structuredClone(rulersListRef.current),
			erasers: erasersRef.current,
			layers: snapshotLayers(layersRef.current),
		};
		if (current && isSameHistoryState(current, next)) {
			onContentChange?.();
			return;
		}
		saveHistory();
	}, [history, onContentChange, saveHistory]);

	const getShapeToolContext = useCallback(
		(): ShapeToolContext => ({
			layers: layersRef.current,
			rulers: rulersListRef.current,
			rulersSnap,
			selectedShape: selectedShape || 'rect',
			currentSize,
			mainColor,
			strokeColor,
			U: uRef.current,
			canvasWidth: canvasRef.current?.width ?? 10000,
			canvasHeight: canvasRef.current?.height ?? 10000,
			measureCtx: canvasRef.current?.getContext('2d') ?? null,
			lastShapePresets: lastShapePresetsRef.current,
			activeStamp: activeStampRef.current,
			activeOrig: activeOrigRef.current,
			isCreatingShape: isCreatingShapeRef.current,
			shapeStartPt: shapeStartPtRef.current,
			dragMoved: dragMovedRef.current,
			saveHistory,
			scheduleRender,
			render,
			onSelectStamp,
		}),
		[
			currentSize,
			mainColor,
			onSelectStamp,
			render,
			rulersSnap,
			saveHistory,
			scheduleRender,
			selectedShape,
			strokeColor,
		],
	);

	const finalizeDrawingStamp = useCallback(() => {
		if (drawDebounceTimerRef.current) {
			clearTimeout(drawDebounceTimerRef.current);
			drawDebounceTimerRef.current = null;
		}
		onDrawingPendingChange?.(false);

		const paths = accumulatedDrawingPathsRef.current;
		if (paths.length === 0) return;

		let minX = Infinity;
		let maxX = -Infinity;
		let minY = Infinity;
		let maxY = -Infinity;

		paths.forEach((p) => {
			p.forEach((pt) => {
				if (pt.x < minX) minX = pt.x;
				if (pt.x > maxX) maxX = pt.x;
				if (pt.y < minY) minY = pt.y;
				if (pt.y > maxY) maxY = pt.y;
			});
		});

		if (minX === Infinity) {
			accumulatedDrawingPathsRef.current = [];
			return;
		}

		let width = maxX - minX;
		let height = maxY - minY;
		if (width <= 0) width = 16 * uRef.current;
		if (height <= 0) height = 16 * uRef.current;

		const centerX = (minX + maxX) / 2;
		const centerY = (minY + maxY) / 2;

		const snapY = rulersSnap
			? getClosestRulerY(centerY, rulersListRef.current, 16 * uRef.current)
			: null;
		const finalY = snapY !== null ? snapY : centerY;

		// Normalize paths relative to center (0, 0)
		const normalizedPaths: StampDrawingPath[] = paths.map((path) => ({
			points: path.map((pt) => ({
				x: pt.x - centerX,
				y: pt.y - centerY,
			})),
		}));

		const newStamp: StampItem = {
			id: createId('draw'),
			x: centerX,
			y: finalY,
			size: currentSize,
			initialSize: currentSize,
			category: 'draw',
			isDrawing: true,
			text: '',
			mainColor,
			strokeColor,
			strokeWidth: currentSize,
			rawBounds: { width, height },
			paths: normalizedPaths,
		};

		const canvas = canvasRef.current;
		const ctx = canvas?.getContext('2d');
		if (ctx) {
			const clamped = clampStampPosition(newStamp.x, newStamp.y, newStamp, uRef.current, ctx);
			newStamp.x = clamped.x;
			newStamp.y = clamped.y;
		}

		accumulatedDrawingPathsRef.current = [];
		activeStampRef.current = newStamp;
		activeOrigRef.current = JSON.stringify(newStamp);

		layersRef.current.push({
			type: 'stamp',
			id: newStamp.id,
			stamp: newStamp,
		});

		saveHistory();
		render();
		onSelectStamp(newStamp);
	}, [
		currentSize,
		mainColor,
		onDrawingPendingChange,
		onSelectStamp,
		render,
		rulersSnap,
		saveHistory,
		strokeColor,
	]);

	const commitActiveStamp = useCallback(
		(save: boolean = true) => {
			if (drawDebounceTimerRef.current) {
				clearTimeout(drawDebounceTimerRef.current);
				drawDebounceTimerRef.current = null;
				finalizeDrawingStamp();
			}

			const active = activeStampRef.current;
			if (!active) return;

			const changed = JSON.stringify(active) !== activeOrigRef.current;
			const existingIdx = layersRef.current.findIndex(
				(l) => l.type === 'stamp' && l.id === active.id,
			);
			if (existingIdx !== -1) {
				layersRef.current[existingIdx] = { type: 'stamp', id: active.id, stamp: active };
			} else {
				layersRef.current.push({ type: 'stamp', id: active.id, stamp: active });
			}

			activeStampRef.current = null;
			activeOrigRef.current = '';
			activeSnapGuideRef.current = null;
			render();

			if (changed && save) {
				saveHistoryIfChanged();
			}
		},
		[finalizeDrawingStamp, render, saveHistoryIfChanged],
	);

	const getSelectToolContext = useCallback(
		(): SelectToolContext => ({
			selectionShape,
			selectionMode,
			selectFilterCategory,
			u: uRef.current,
			measureCtx: canvasRef.current?.getContext('2d') ?? null,
			stamps: getStamps(),
			selectedStampIds: selectedStampIdsRef.current,
			isAreaSelecting: isAreaSelectingRef.current,
			areaSelectPoints: areaSelectPointsRef.current,
			dragStartPt: dragStartPtRef.current,
			dragMoved: dragMovedRef.current,
			isDraggingMulti: isDraggingMultiRef.current,
			multiDragStartPt: multiDragStartPtRef.current,
			multiDragOffsets: multiDragOffsetsRef.current,
			activeStamp: activeStampRef.current,
			activeOrig: activeOrigRef.current,
			groupOp: groupOpRef.current,
			canvasWidth: canvasRef.current?.width ?? 10000,
			canvasHeight: canvasRef.current?.height ?? 10000,
			onSelectedCountChange,
			onSelectStamp,
			commitActiveStamp,
			saveHistory,
			scheduleRender,
		}),
		[
			commitActiveStamp,
			onSelectStamp,
			onSelectedCountChange,
			saveHistory,
			scheduleRender,
			selectFilterCategory,
			selectionMode,
			selectionShape,
		],
	);

	//! Синхронізація: що (розмір, обводка, заливка) і які (усі в розділі чи лише такі самі) — 185
	const syncStamps = useCallback(
		(source: SyncSource, fields: readonly SyncField[], scope: SyncScope) => {
			const ctx = canvasRef.current?.getContext('2d');
			const targets: StampItem[] = [];
			layersRef.current.forEach((layer) => {
				if (layer.type === 'stamp') targets.push(layer.stamp);
			});
			const active = activeStampRef.current;
			if (active && !targets.includes(active)) targets.push(active);

			let updatedCount = 0;
			for (const stamp of targets) {
				if (!isSyncTarget(stamp, source, scope)) continue;
				if (!applySync(stamp, source, fields)) continue;
				if (ctx && fields.includes('size')) {
					const clamped = clampStampPosition(stamp.x, stamp.y, stamp, uRef.current, ctx);
					stamp.x = clamped.x;
					stamp.y = clamped.y;
				}
				updatedCount++;
			}

			if (updatedCount > 0) {
				saveHistory();
				render();
				onNotify(`Синхронізовано елементів: ${updatedCount}`);
			} else {
				onNotify('Немає елементів, які треба змінити');
			}
		},
		[onNotify, render, saveHistory],
	);

	const convertNoteStampsSystem = useCallback(
		(targetSystem: NoteNamingSystem) => {
			let hasChanges = false;
			layersRef.current.forEach((layer) => {
				if (layer.type === 'stamp' && getStampCategory(layer.stamp) === 'notes') {
					const converted = convertNoteToSystem(layer.stamp.text, targetSystem);
					if (converted !== layer.stamp.text) {
						layer.stamp.text = converted;
						hasChanges = true;
					}
				}
			});

			if (activeStampRef.current && getStampCategory(activeStampRef.current) === 'notes') {
				const converted = convertNoteToSystem(activeStampRef.current.text, targetSystem);
				if (converted !== activeStampRef.current.text) {
					activeStampRef.current.text = converted;
					hasChanges = true;
				}
			}

			history.items.forEach((item) => {
				item.layers.forEach((layer) => {
					if (layer.type === 'stamp' && getStampCategory(layer.stamp) === 'notes') {
						layer.stamp.text = convertNoteToSystem(layer.stamp.text, targetSystem);
					}
				});
			});

			if (hasChanges) {
				scheduleRender();
				onContentChange?.();
			}
		},
		[history.items, onContentChange, scheduleRender],
	);

	const addStampsBatch = useCallback(
		(stamps: StampItem[], rulers?: RulerItem[]) => {
			if (!stamps.length && !rulers?.length) return 0;
			commitActiveStamp(false);
			previewStampsRef.current = null;
			previewRulersRef.current = null;
			//! Повторний автопідпис замінює лише незмінені автоноти; виправлені й ручні лишаються (177)
			const existing: StampItem[] = [];
			for (const layer of layersRef.current) {
				if (layer.type === 'stamp') existing.push(layer.stamp);
			}
			const merge = mergeAutoStamps(existing, stamps, uRef.current);
			layersRef.current = layersRef.current.filter(
				(layer) => !(layer.type === 'stamp' && merge.removeIds.has(layer.stamp.id)),
			);
			//! Лінійки попереднього запуску прибираються завжди: інакше повторний запуск «під нотою» лишав старі лінійки
			const rulersBefore = rulersListRef.current.length;
			rulersListRef.current = rulersListRef.current.filter((r) => !r.id.startsWith('ruler_omr'));
			const rulersRemoved = rulersListRef.current.length !== rulersBefore;
			for (const stamp of merge.add) {
				layersRef.current.push({
					type: 'stamp',
					id: stamp.id,
					stamp,
				});
			}
			for (const ruler of rulers ?? []) {
				rulersListRef.current.push(ruler);
			}
			if (rulersRemoved || (rulers && rulers.length > 0)) {
				onRulersCountChange?.(rulersListRef.current.length);
			}
			saveHistory();
			render();
			onContentChange?.();
			return merge.add.length;
		},
		[commitActiveStamp, onContentChange, onRulersCountChange, render, saveHistory],
	);

	const getUntouchedAutoStampIds = useCallback((): Set<string> => {
		const stamps: StampItem[] = [];
		for (const layer of layersRef.current) {
			if (layer.type === 'stamp') stamps.push(layer.stamp);
		}
		return mergeAutoStamps(stamps, []).removeIds;
	}, []);

	//! «Прибрати автопідпис»: лише незмінені автоноти й лінійки автопідпису, одним кроком історії (200)
	const clearAutoStamps = useCallback(() => {
		commitActiveStamp(false);
		const ids = getUntouchedAutoStampIds();
		const rulersBefore = rulersListRef.current.length;
		rulersListRef.current = rulersListRef.current.filter((r) => !r.id.startsWith('ruler_omr'));
		const rulersRemoved = rulersListRef.current.length !== rulersBefore;
		if (ids.size === 0 && !rulersRemoved) return 0;
		layersRef.current = layersRef.current.filter(
			(layer) => !(layer.type === 'stamp' && ids.has(layer.stamp.id)),
		);
		ids.forEach((id) => selectedStampIdsRef.current.delete(id));
		onSelectedCountChange?.(selectedStampIdsRef.current.size);
		if (rulersRemoved) onRulersCountChange?.(rulersListRef.current.length);
		saveHistory();
		render();
		onContentChange?.();
		return ids.size;
	}, [
		commitActiveStamp,
		getUntouchedAutoStampIds,
		onContentChange,
		onRulersCountChange,
		onSelectedCountChange,
		render,
		saveHistory,
	]);

	const initCanvas = useCallback(
		(w: number, h: number, cssW: number, cssH: number, unitScale: number) => {
			//! Відкладений крок зсуву стосується старого аркуша й не має потрапити в новий
			if (nudgeHistoryTimerRef.current !== null) {
				clearTimeout(nudgeHistoryTimerRef.current);
				nudgeHistoryTimerRef.current = null;
			}
			if (!baseCanvasRef.current) baseCanvasRef.current = document.createElement('canvas');
			if (!bgCanvasRef.current) bgCanvasRef.current = document.createElement('canvas');

			const canvas = canvasRef.current;
			const base = baseCanvasRef.current;
			const bg = bgCanvasRef.current;
			if (!canvas || !base || !bg) return;

			canvas.width = base.width = bg.width = w;
			canvas.height = base.height = bg.height = h;
			canvas.style.width = `${cssW}px`;
			canvas.style.height = `${cssH}px`;
			//! Було w / cssW: розмір штампів залежав від екрана. Тепер одиницю задає полотно/проєкт
			uRef.current = unitScale;

			// Resizing a canvas clears it, so the sheet starts with an empty base stroke layer
			layersRef.current = [createStrokeLayer('base', base)];
			erasersRef.current = [];
			strokeSeqRef.current = 0;
			strokeDraftRef.current = null;
			bgDataUrlRef.current = null;
			activeStrokeCanvasRef.current = base;

			const bctx = base.getContext('2d');
			if (bctx) {
				bctx.imageSmoothingEnabled = true;
				bctx.imageSmoothingQuality = 'high';
			}
			const bgctx = bg.getContext('2d');
			if (bgctx) {
				bgctx.imageSmoothingEnabled = true;
				bgctx.imageSmoothingQuality = 'high';
			}
			reportScale();
		},
		[reportScale],
	);

	const createBlank = useCallback(() => {
		const container = containerRef.current;
		if (!container) return;

		currentProjectIdRef.current = createId('proj');
		currentProjectTitleRef.current = `Аркуш ${new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}`;

		currentImageRef.current = null;
		onPhotoChange?.(false);
		sourceScaleRef.current = 1;
		rulersListRef.current = [];
		activeStampRef.current = null;
		activeRulerIdRef.current = null;
		activeOrigRef.current = '';
		resetTransform();

		//! Обчислюємо розмір полотна в CSS через чистий хелпер вписування в контейнер
		const { width: cssW, height: cssH } = computeFitCanvasCssSize(
			{ width: DEFAULT_BLANK_WIDTH, height: DEFAULT_BLANK_HEIGHT },
			{ width: container.clientWidth, height: container.clientHeight },
		);

		// Standardized A4 buffer (1240 x 1754 px) for crisp rendering and balanced memory usage
		initCanvas(
			DEFAULT_BLANK_WIDTH,
			DEFAULT_BLANK_HEIGHT,
			cssW,
			cssH,
			computeUnitScale(DEFAULT_BLANK_WIDTH, DEFAULT_BLANK_HEIGHT),
		);
		onInitBlank();
		render();

		history.clear();
		saveHistory();
	}, [history, initCanvas, onInitBlank, onPhotoChange, render, resetTransform, saveHistory]);

	const loadImage = useCallback(
		(fileOrSrc: File | string, title?: string) => {
			const container = containerRef.current;
			if (!container) return;

			const handleImageSource = (src: string, defaultTitle: string) => {
				const img = new Image();
				img.onload = () => {
					currentProjectIdRef.current = createId('proj');
					currentProjectTitleRef.current =
						title ||
						defaultTitle ||
						`Фото ${new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}`;

					currentImageRef.current = img;
					onPhotoChange?.(true);
					rulersListRef.current = [];
					activeStampRef.current = null;
					activeRulerIdRef.current = null;
					activeOrigRef.current = '';
					resetTransform();

					const naturalW = img.naturalWidth || img.width;
					const naturalH = img.naturalHeight || img.height;

					//! Чистий розрахунок розміру буфера полотна для імпортованого зображення
					const { width: canvasW, height: canvasH } = fitImageToCanvas({
						width: naturalW,
						height: naturalH,
					});
					sourceScaleRef.current = naturalW > 0 ? canvasW / naturalW : 1;

					//! Вписування зображення в контейнер через чистий хелпер
					const { width: cssW, height: cssH } = computeFitCanvasCssSize(
						{ width: canvasW, height: canvasH },
						{ width: container.clientWidth, height: container.clientHeight },
					);

					initCanvas(canvasW, canvasH, cssW, cssH, computeUnitScale(canvasW, canvasH));

					const bg = bgCanvasRef.current;
					if (bg) {
						const bgctx = bg.getContext('2d');
						if (bgctx) {
							bgctx.imageSmoothingEnabled = true;
							bgctx.imageSmoothingQuality = 'high';
							bgctx.drawImage(img, 0, 0, bg.width, bg.height);
						}
					}

					onInitBlank();
					render();
					onRulersCountChange?.(rulersListRef.current.length);

					const base = baseCanvasRef.current;
					if (base) {
						layersRef.current = [createStrokeLayer('base', base)];
						erasersRef.current = [];
						activeStrokeCanvasRef.current = base;
					}
					activeStampRef.current = null;

					history.clear();
					saveHistory();
				};
				img.src = src;
			};

			if (typeof fileOrSrc === 'string') {
				handleImageSource(fileOrSrc, title || 'Фото');
			} else {
				const reader = new FileReader();
				const cleanName = fileOrSrc.name.replace(/\.[^/.]+$/, '').trim();
				reader.onload = (ev) => {
					const src = ev.target?.result;
					if (typeof src === 'string') {
						handleImageSource(src, cleanName);
					}
				};
				reader.readAsDataURL(fileOrSrc);
			}
		},
		[
			history,
			initCanvas,
			onInitBlank,
			onPhotoChange,
			onRulersCountChange,
			render,
			resetTransform,
			saveHistory,
		],
	);

	// Remove all strokes, stamps and rulers from the current sheet
	const wipeSheetContent = useCallback(() => {
		activeStampRef.current = null;
		activeOrigRef.current = '';
		rulersListRef.current = [];
		activeRulerIdRef.current = null;
		selectedStampIdsRef.current.clear();
		onSelectedCountChange?.(0);
		onRulersCountChange?.(0);

		const base = baseCanvasRef.current;
		if (base) {
			const bctx = base.getContext('2d');
			if (bctx) bctx.clearRect(0, 0, base.width, base.height);
			layersRef.current = [createStrokeLayer('base', base)];
			erasersRef.current = [];
			strokeDraftRef.current = null;
			activeStrokeCanvasRef.current = base;
		}
	}, [onRulersCountChange, onSelectedCountChange]);

	//! Було: на білому аркуші історія обнулялась і полотно ховалось (без undo), а з фото — ні.
	//! Тепер завжди лишаємо аркуш і додаємо крок історії, тож Ctrl+Z/Undo повертає вміст
	const clearCanvas = useCallback(() => {
		wipeSheetContent();
		render();
		saveHistory();
	}, [render, saveHistory, wipeSheetContent]);

	// Full reset to the empty state (placeholder screen) without creating history or autosave
	const resetCanvas = useCallback(() => {
		if (nudgeHistoryTimerRef.current !== null) {
			clearTimeout(nudgeHistoryTimerRef.current);
			nudgeHistoryTimerRef.current = null;
		}
		wipeSheetContent();
		currentImageRef.current = null;
		onPhotoChange?.(false);
		sourceScaleRef.current = 1;
		currentProjectIdRef.current = '';
		currentProjectTitleRef.current = '';
		resetTransform();
		history.clear();
		updateUndoRedo();
		render();
	}, [history, onPhotoChange, render, resetTransform, updateUndoRedo, wipeSheetContent]);

	/**
	 * Restores a history entry. A stroke layer canvas is only a cache of its strokes, so it is
	 * reused as is when its strokes and the sheet erasers did not change, and replayed from the
	 * stroke data otherwise (reusing the same canvas object to avoid allocating a new bitmap).
	 */
	const restoreHistory = useCallback(
		(item: HistoryItem) => {
			const base = baseCanvasRef.current;
			if (!base) return;

			const autoCountBefore = summarizeAutoCountStamps(getStamps());
			const restoredLayers = rebuildLayers({
				sourceLayers: item.layers,
				erasers: item.erasers,
				previousLayers: layersRef.current,
				createCanvas: () => createLayerCanvas(base.width, base.height),
				baseCanvas: base,
				replay: (c, strokes, erasers) => {
					const ctx = c.getContext('2d');
					if (ctx) replayStrokes(ctx, c.width, c.height, strokes, erasers);
				},
			});
			layersRef.current = restoredLayers;
			erasersRef.current = item.erasers;
			strokeDraftRef.current = null;

			const firstStroke = restoredLayers.find((l): l is StrokeLayer => l.type === 'stroke');
			if (firstStroke) {
				baseCanvasRef.current = firstStroke.canvas;
			}
			const lastLayer = restoredLayers[restoredLayers.length - 1];
			activeStrokeCanvasRef.current =
				lastLayer && lastLayer.type === 'stroke'
					? lastLayer.canvas
					: firstStroke
						? firstStroke.canvas
						: base;

			rulersListRef.current = structuredClone(item.rulers);
			activeStampRef.current = null;
			activeRulerIdRef.current = null;
			activeOrigRef.current = '';
			render();
			updateUndoRedo();
			onContentChange?.();
			onRulersCountChange?.(rulersListRef.current.length);

			//! Undo/redo штампа авторахунку має повернути й курсор рахунку, але не чіпати його при відкаті, скажімо, штриха
			const autoCountAfter = summarizeAutoCountStamps(extractStampsFromLayers(restoredLayers));
			if (autoCountAfter.key !== autoCountBefore.key) {
				onAutoCountStampsRestored?.(autoCountAfter.lastIndex);
			}
		},
		[onAutoCountStampsRestored, onContentChange, onRulersCountChange, render, updateUndoRedo],
	);

	//! Зсув стрілками групується в один крок історії; перед undo/redo відкладений крок треба зберегти,
	//! інакше undo відкотить стан, якого ще немає в історії
	const flushPendingNudge = useCallback(() => {
		if (nudgeHistoryTimerRef.current === null) return;
		clearTimeout(nudgeHistoryTimerRef.current);
		nudgeHistoryTimerRef.current = null;
		saveHistoryIfChanged();
	}, [saveHistoryIfChanged]);

	const handleUndo = useCallback(() => {
		flushPendingNudge();
		if (drawDebounceTimerRef.current) {
			clearTimeout(drawDebounceTimerRef.current);
			drawDebounceTimerRef.current = null;
			accumulatedDrawingPathsRef.current = [];
			onDrawingPendingChange?.(false);
		}
		activeStampRef.current = null;
		activeOrigRef.current = '';
		const item = history.undo();
		if (!item) return;
		restoreHistory(item);
	}, [flushPendingNudge, history, onDrawingPendingChange, restoreHistory]);

	const handleRedo = useCallback(() => {
		flushPendingNudge();
		if (drawDebounceTimerRef.current) {
			clearTimeout(drawDebounceTimerRef.current);
			drawDebounceTimerRef.current = null;
			accumulatedDrawingPathsRef.current = [];
			onDrawingPendingChange?.(false);
		}
		activeStampRef.current = null;
		activeOrigRef.current = '';
		const item = history.redo();
		if (!item) return;
		restoreHistory(item);
	}, [flushPendingNudge, history, onDrawingPendingChange, restoreHistory]);

	const getCanvasCoords = useCallback((cx: number, cy: number): Point => {
		const canvas = canvasRef.current;
		if (!canvas) return { x: 0, y: 0 };
		const r = canvas.getBoundingClientRect();
		return {
			x: (cx - r.left) * (canvas.width / r.width),
			y: (cy - r.top) * (canvas.height / r.height),
		};
	}, []);

	const deleteSelectedStamps = useCallback(() => {
		const ids = new Set<string>();
		if (activeStampRef.current) {
			ids.add(activeStampRef.current.id);
		}
		selectedStampIdsRef.current.forEach((id) => ids.add(id));
		if (ids.size === 0) return;

		layersRef.current = layersRef.current.filter((l) => !(l.type === 'stamp' && ids.has(l.id)));
		selectedStampIdsRef.current.clear();
		activeStampRef.current = null;
		activeOrigRef.current = '';
		isDraggingStampRef.current = false;
		isDraggingHandleRef.current = false;
		isDraggingResizeRef.current = null;
		isDraggingRotateRef.current = false;
		isDraggingCornerRef.current = null;
		isDraggingMultiRef.current = false;
		groupOpRef.current = null;
		onSelectedCountChange?.(0);
		render();
		saveHistory();
		if (ids.size > 1) onNotify(`Видалено ${ids.size} виділених об'єктів`);
	}, [onNotify, onSelectedCountChange, render, saveHistory]);

	const clearSelection = useCallback(() => {
		selectedStampIdsRef.current.clear();
		commitActiveStamp(false);
		onSelectedCountChange?.(0);
		render();
	}, [commitActiveStamp, onSelectedCountChange, render]);

	const deleteActiveStamp = useCallback(() => {
		deleteSelectedStamps();
	}, [deleteSelectedStamps]);

	const duplicateActiveStamp = useCallback(() => {
		const active = activeStampRef.current;
		if (!active) return;

		const canvas = canvasRef.current;
		const ctx = canvas?.getContext('2d');
		const offset = 24 * uRef.current;

		const clonedPaths = active.paths
			? active.paths.map((p) => ({
					points: p.points.map((pt) => ({ ...pt })),
				}))
			: undefined;

		const cloned: StampItem = {
			...active,
			id: createId(active.isDrawing ? 'draw' : 'stamp'),
			x: active.x + offset,
			y: active.y + offset,
			endX: active.endX !== undefined ? active.endX + offset : undefined,
			endY: active.endY !== undefined ? active.endY + offset : undefined,
			paths: clonedPaths,
			rawBounds: active.rawBounds ? { ...active.rawBounds } : undefined,
		};

		if (ctx) {
			const clamped = clampStampPosition(cloned.x, cloned.y, cloned, uRef.current, ctx);
			cloned.x = clamped.x;
			cloned.y = clamped.y;
		}

		layersRef.current.push({
			type: 'stamp',
			id: cloned.id,
			stamp: cloned,
		});

		activeStampRef.current = cloned;
		activeOrigRef.current = JSON.stringify(cloned);

		saveHistory();
		render();
		onSelectStamp(cloned);
	}, [onSelectStamp, render, saveHistory]);

	// Moves the active stamp, or the selected group, by a few CSS pixels (arrow keys)
	const nudgeSelection = useCallback(
		(dxCss: number, dyCss: number) => {
			const canvas = canvasRef.current;
			const ctx = canvas?.getContext('2d');
			if (!canvas || !ctx) return;

			const active = activeStampRef.current;
			const selectedIds = selectedStampIdsRef.current;
			const targets = active
				? [active]
				: getStamps().filter((stamp) => selectedIds.has(stamp.id));
			if (targets.length === 0) return;

			const cssWidth = parseFloat(canvas.style.width) || canvas.width;
			const pixelsPerCss = canvas.width / cssWidth;
			const dx = dxCss * pixelsPerCss;
			const dy = dyCss * pixelsPerCss;

			for (const stamp of targets) {
				stamp.x += dx;
				stamp.y += dy;
				if (stamp.endX !== undefined) stamp.endX += dx;
				if (stamp.endY !== undefined) stamp.endY += dy;
				// A two-point shape would stretch if only its start were clamped
				if (stamp.endX === undefined && stamp.endY === undefined) {
					const clamped = clampStampPosition(stamp.x, stamp.y, stamp, uRef.current, ctx);
					stamp.x = clamped.x;
					stamp.y = clamped.y;
				}
			}
			render();

			// The active stamp is saved to history when it is committed; a group is saved here
			if (!active) {
				if (nudgeHistoryTimerRef.current !== null) clearTimeout(nudgeHistoryTimerRef.current);
				nudgeHistoryTimerRef.current = setTimeout(() => {
					nudgeHistoryTimerRef.current = null;
					saveHistoryIfChanged();
				}, NUDGE_HISTORY_DELAY_MS);
			}
		},
		[render, saveHistoryIfChanged],
	);

	const getStampToolContext = useCallback(
		(): StampToolContext => ({
			currentMode,
			stampCategory,
			selectedShape,
			selectFilterCategory,
			rulersSnap,
			rulersSnapItems,
			drawDuplicateMode,
			activeStampText,
			stampBadgeMode,
			isAutoCountMode,
			currentAutoCountIndex,
			currentAutoCountSeqId,
			currentSize,
			mainColor,
			strokeColor,
			u: uRef.current,
			scale: scaleRef.current,
			pixelsPerCssPixel: getPixelsPerCssPixel(),
			canvasWidth: canvasRef.current?.width ?? 10000,
			canvasHeight: canvasRef.current?.height ?? 10000,
			measureCtx: canvasRef.current?.getContext('2d') ?? null,
			layers: layersRef.current,
			rulers: rulersListRef.current,
			activeStamp: activeStampRef.current,
			activeOrig: activeOrigRef.current,
			handlesShown: handlesShownRef.current,
			pendingPress: pendingPressRef.current,
			dragStartPt: dragStartPtRef.current,
			dragOffset: dragOffsetRef.current,
			dragMoved: dragMovedRef.current,
			isDraggingStamp: isDraggingStampRef.current,
			isDraggingHandle: isDraggingHandleRef.current,
			isDraggingResize: isDraggingResizeRef.current,
			isDraggingRotate: isDraggingRotateRef.current,
			isDraggingCorner: isDraggingCornerRef.current,
			rotateStartAngle: rotateStartAngleRef.current,
			rotateInitialAngle: rotateInitialAngleRef.current,
			resizeStartSize: resizeStartSizeRef.current,
			resizeStartDist: resizeStartDistRef.current,
			resizeStartWidth: resizeStartWidthRef.current,
			resizeStartHeight: resizeStartHeightRef.current,
			activeSnapGuide: activeSnapGuideRef.current,
			isDrawingStamp: isDrawingStampRef.current,
			currentDrawingPath: currentDrawingPathRef.current,
			accumulatedDrawingPaths: accumulatedDrawingPathsRef.current,
			selectedStampIds: selectedStampIdsRef.current,
			lastShapePresets: lastShapePresetsRef.current,
			commitActiveStamp,
			deleteActiveStamp,
			onSelectStamp,
			onSelectedCountChange,
			onAdvanceAutoCount,
			onChangeSize,
			onDrawingPendingChange,
			saveHistory,
			render,
			scheduleRender,
		}),
		[
			activeStampText,
			commitActiveStamp,
			currentAutoCountIndex,
			currentAutoCountSeqId,
			currentMode,
			currentSize,
			deleteActiveStamp,
			drawDuplicateMode,
			getPixelsPerCssPixel,
			isAutoCountMode,
			mainColor,
			onAdvanceAutoCount,
			onChangeSize,
			onDrawingPendingChange,
			onSelectStamp,
			onSelectedCountChange,
			render,
			rulersSnap,
			rulersSnapItems,
			saveHistory,
			scheduleRender,
			selectFilterCategory,
			selectedShape,
			stampBadgeMode,
			stampCategory,
			strokeColor,
		],
	);

	const cancelLongPress = useCallback(() => {
		if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
		longPressTimerRef.current = null;
	}, []);

	// Long press on a placed stamp picks it for editing, with handles, without leaving the stamp tool
	const startLongPress = useCallback(() => {
		cancelLongPress();
		longPressTimerRef.current = setTimeout(() => {
			longPressTimerRef.current = null;
			if (!pendingPressRef.current) return;
			const ctx = getStampToolContext();
			if (activatePressedStamp(ctx)) {
				activeStampRef.current = ctx.activeStamp;
				activeOrigRef.current = ctx.activeOrig;
				handlesShownRef.current = ctx.handlesShown;
				if ('vibrate' in navigator) navigator.vibrate(15);
			}
			pendingPressRef.current = ctx.pendingPress;
			scheduleRender();
		}, LONG_PRESS_MS);
	}, [cancelLongPress, getStampToolContext, scheduleRender]);

	useEffect(() => cancelLongPress, [cancelLongPress]);

	const placeStamp = useCallback(
		(pt: Point) => {
			dragStartPtRef.current = pt;
			dragMovedRef.current = false;

			// 1. Handles of a selected group; the group is not dragged by its body (184)
			if (selectedStampIdsRef.current.size > 1) {
				const sCtx = getSelectToolContext();
				const measure = sCtx.measureCtx;
				const group = sCtx.stamps.filter((s) => sCtx.selectedStampIds.has(s.id));
				const handle = measure
					? hitItemHandle(
							pt,
							getGroupHandles(
								group,
								uRef.current,
								measure,
								getHandleView(getStampToolContext()),
							),
						)
					: null;
				if (handle?.kind === 'delete') {
					deleteSelectedStamps();
					return;
				}
				if (
					(handle?.kind === 'move' ||
						handle?.kind === 'resize' ||
						handle?.kind === 'rotate') &&
					startGroupHandle(handle.kind, pt, sCtx)
				) {
					isDraggingMultiRef.current = sCtx.isDraggingMulti;
					multiDragStartPtRef.current = sCtx.multiDragStartPt;
					multiDragOffsetsRef.current = sCtx.multiDragOffsets;
					groupOpRef.current = sCtx.groupOp;
					dragMovedRef.current = sCtx.dragMoved;
					const op = sCtx.groupOp;
					grabPointRef.current = op?.kind === 'rotate' ? pt : null;
					if (op?.kind === 'rotate') {
						rotateOrbitRef.current = {
							radius: Math.hypot(handle.x - op.pivot.x, handle.y - op.pivot.y),
							angleOffset:
								Math.atan2(handle.y - op.pivot.y, handle.x - op.pivot.x) -
								Math.atan2(pt.y - op.pivot.y, pt.x - op.pivot.x),
						};
					}
					return;
				}
			}

			// 2. Shape tool creation, unless the touch hits a handle of the active shape
			//! Раніше будь-який дотик у «Фігурах» малював нову фігуру — ручки активної не працювали
			const stCtxForHandles = getStampToolContext();
			const activeItem = activeStampRef.current;
			const hitHandle =
				activeItem !== null &&
				stCtxForHandles.measureCtx !== null &&
				shouldShowItemHandles(activeItem, stCtxForHandles)
					? hitItemHandle(
							pt,
							getItemHandles(
								activeItem,
								uRef.current,
								stCtxForHandles.measureCtx,
								getHandleView(stCtxForHandles),
							),
						)
					: null;
			const hitsActiveHandle = hitHandle !== null;
			const isRotateGrab = activeItem !== null && hitHandle?.kind === 'rotate';
			grabPointRef.current = isRotateGrab ? pt : null;
			if (isRotateGrab) {
				rotateOrbitRef.current = {
					radius: Math.hypot(hitHandle.x - activeItem.x, hitHandle.y - activeItem.y),
					angleOffset:
						Math.atan2(hitHandle.y - activeItem.y, hitHandle.x - activeItem.x) -
						Math.atan2(pt.y - activeItem.y, pt.x - activeItem.x),
				};
			}
			if (stampCategory === 'shapes' && currentMode === 'stamp' && !hitsActiveHandle) {
				commitActiveStamp(false);
				const sCtx = getShapeToolContext();
				onShapeDown(pt, sCtx);
				isCreatingShapeRef.current = sCtx.isCreatingShape;
				shapeStartPtRef.current = sCtx.shapeStartPt;
				activeStampRef.current = sCtx.activeStamp;
				activeOrigRef.current = sCtx.activeOrig;
				return;
			}

			// 3. Stamp tool operations
			const stCtx = getStampToolContext();
			if (onStampDown(pt, stCtx)) {
				activeStampRef.current = stCtx.activeStamp;
				activeOrigRef.current = stCtx.activeOrig;
				dragStartPtRef.current = stCtx.dragStartPt;
				dragOffsetRef.current = stCtx.dragOffset;
				dragMovedRef.current = stCtx.dragMoved;
				isDraggingStampRef.current = stCtx.isDraggingStamp;
				isDraggingHandleRef.current = stCtx.isDraggingHandle;
				isDraggingResizeRef.current = stCtx.isDraggingResize;
				isDraggingRotateRef.current = stCtx.isDraggingRotate;
				isDraggingCornerRef.current = stCtx.isDraggingCorner;
				rotateStartAngleRef.current = stCtx.rotateStartAngle;
				rotateInitialAngleRef.current = stCtx.rotateInitialAngle;
				resizeStartSizeRef.current = stCtx.resizeStartSize;
				resizeStartDistRef.current = stCtx.resizeStartDist;
				resizeStartWidthRef.current = stCtx.resizeStartWidth;
				resizeStartHeightRef.current = stCtx.resizeStartHeight;
				activeSnapGuideRef.current = stCtx.activeSnapGuide;
				isDrawingStampRef.current = stCtx.isDrawingStamp;
				currentDrawingPathRef.current = stCtx.currentDrawingPath;
				selectedStampIdsRef.current = stCtx.selectedStampIds;
				handlesShownRef.current = stCtx.handlesShown;
				pendingPressRef.current = stCtx.pendingPress;
				if (stCtx.pendingPress) startLongPress();
				//! onStampDown малює ще зі старими refs: без цього щойно поставлений штамп
				//! лишався без рамки й ручок до наступного перемальовування
				scheduleRender();
				return;
			}

			// 4. Empty space in select mode
			if (currentMode === 'select') {
				const sCtx = getSelectToolContext();
				onSelectEmptyDown(pt, sCtx);
				isAreaSelectingRef.current = sCtx.isAreaSelecting;
				areaSelectPointsRef.current = sCtx.areaSelectPoints;
				dragStartPtRef.current = sCtx.dragStartPt;
				dragMovedRef.current = sCtx.dragMoved;
				return;
			}
		},
		[
			commitActiveStamp,
			startLongPress,
			currentMode,
			deleteSelectedStamps,
			getSelectToolContext,
			getShapeToolContext,
			getStampToolContext,
			scheduleRender,
			stampCategory,
		],
	);

	const moveActive = useCallback(
		(pt: Point) => {
			if (grabPointRef.current) grabPointRef.current = pt;
			const ctx = getStampToolContext();
			const wasPending = pendingPressRef.current !== null;
			if (onStampMove(pt, ctx)) {
				if (wasPending) {
					// Finger slid off a placed stamp: a new stamp was placed and is dragged now
					pendingPressRef.current = ctx.pendingPress;
					activeStampRef.current = ctx.activeStamp;
					activeOrigRef.current = ctx.activeOrig;
					handlesShownRef.current = ctx.handlesShown;
					dragStartPtRef.current = ctx.dragStartPt;
					isDraggingStampRef.current = ctx.isDraggingStamp;
				}
				dragMovedRef.current = ctx.dragMoved;
				dragOffsetRef.current = ctx.dragOffset;
				activeSnapGuideRef.current = ctx.activeSnapGuide;
			}
		},
		[getStampToolContext],
	);

	const getRulerToolContext = useCallback(
		(): RulerToolContext => ({
			rulers: rulersListRef.current,
			activeRulerId: activeRulerIdRef.current,
			isDragging: isDraggingRulerRef.current,
			dragMoved: dragMovedRef.current,
			dragOffset: dragOffsetRef.current,
			draggedStampIds: draggedStampIdsRef.current,
			rulersVisible,
			rulersLockEqualDistance,
			rulersAttachContent,
			layers: layersRef.current,
			activeStamp: activeStampRef.current,
			canvasHeight: canvasRef.current?.height ?? 1000,
			U: uRef.current,
			ctx: canvasRef.current?.getContext('2d') ?? null,
			getStamps,
			saveHistory,
			scheduleRender,
			onEnableRulers,
			onNotify,
			onRulersCountChange,
		}),
		[
			onEnableRulers,
			onNotify,
			onRulersCountChange,
			rulersAttachContent,
			rulersLockEqualDistance,
			rulersVisible,
			saveHistory,
			scheduleRender,
		],
	);

	const getPencilToolContext = useCallback(
		(): PencilToolContext => ({
			layers: layersRef.current,
			activeStrokeCanvas: activeStrokeCanvasRef.current,
			baseCanvas: baseCanvasRef.current,
			canvas: canvasRef.current,
			erasers: erasersRef.current,
			rulers: rulersListRef.current,
			rulersSnap,
			color: mainColor,
			size: currentSize,
			U: uRef.current,
			strokeSeq: strokeSeqRef.current,
			strokeDraft: strokeDraftRef.current,
			lastCoords: lastCoordsRef.current,
			smoothPos: smoothPosRef.current,
			lastMid: lastMidRef.current,
			isDrawing: isDrawingRef.current,
			saveHistory,
			scheduleRender,
			createLayerCanvas,
		}),
		[currentSize, mainColor, rulersSnap, saveHistory, scheduleRender],
	);

	const getEraserToolContext = useCallback(
		(): EraserToolContext => ({
			layers: layersRef.current,
			erasers: erasersRef.current,
			rulers: rulersListRef.current,
			rulersSnap,
			size: currentSize,
			U: uRef.current,
			strokeSeq: strokeSeqRef.current,
			strokeDraft: strokeDraftRef.current,
			lastCoords: lastCoordsRef.current,
			cursorPos: cursorPosRef.current,
			isDrawing: isDrawingRef.current,
			measureCtx: canvasRef.current?.getContext('2d') ?? null,
			mode: eraserMode,
			target: eraserTargetRef.current,
			saveHistory,
			scheduleRender,
		}),
		[currentSize, eraserMode, rulersSnap, saveHistory, scheduleRender],
	);

	const pointerDown = useCallback(
		(pt: Point) => {
			if (currentMode === 'ruler') {
				const ctx = getRulerToolContext();
				onRulerDown(pt, ctx);
				rulersListRef.current = ctx.rulers;
				activeRulerIdRef.current = ctx.activeRulerId;
				isDraggingRulerRef.current = ctx.isDragging;
				dragMovedRef.current = ctx.dragMoved;
				dragOffsetRef.current = ctx.dragOffset;
				draggedStampIdsRef.current = ctx.draggedStampIds;
				return;
			}

			if (currentMode === 'stamp' || currentMode === 'select') {
				placeStamp(pt);
				return;
			}

			if (currentMode === 'pencil') {
				commitActiveStamp();
				const ctx = getPencilToolContext();
				onPencilDown(pt, ctx);
				activeStrokeCanvasRef.current = ctx.activeStrokeCanvas;
				strokeSeqRef.current = ctx.strokeSeq;
				strokeDraftRef.current = ctx.strokeDraft;
				lastCoordsRef.current = ctx.lastCoords;
				smoothPosRef.current = ctx.smoothPos;
				lastMidRef.current = ctx.lastMid;
				isDrawingRef.current = ctx.isDrawing;
				return;
			}

			if (currentMode === 'eraser') {
				commitActiveStamp();
				const ctx = getEraserToolContext();
				onEraserDown(pt, ctx);
				layersRef.current = ctx.layers;
				eraserTargetRef.current = ctx.target;
				strokeSeqRef.current = ctx.strokeSeq;
				strokeDraftRef.current = ctx.strokeDraft;
				lastCoordsRef.current = ctx.lastCoords;
				cursorPosRef.current = ctx.cursorPos;
				isDrawingRef.current = ctx.isDrawing;
				return;
			}
		},
		[
			commitActiveStamp,
			currentMode,
			getEraserToolContext,
			getPencilToolContext,
			getRulerToolContext,
			placeStamp,
		],
	);

	const pointerMove = useCallback(
		(pt: Point) => {
			if (currentMode === 'ruler') {
				const ctx = getRulerToolContext();
				onRulerMove(pt, ctx);
				dragMovedRef.current = ctx.dragMoved;
				return;
			}

			if (currentMode === 'pencil') {
				if (isDrawingRef.current) {
					const ctx = getPencilToolContext();
					onPencilMove(pt, ctx);
					lastCoordsRef.current = ctx.lastCoords;
					smoothPosRef.current = ctx.smoothPos;
					lastMidRef.current = ctx.lastMid;
				}
				return;
			}

			if (currentMode === 'eraser') {
				const ctx = getEraserToolContext();
				onEraserMove(pt, ctx);
				layersRef.current = ctx.layers;
				eraserTargetRef.current = ctx.target;
				lastCoordsRef.current = ctx.lastCoords;
				cursorPosRef.current = ctx.cursorPos;
				return;
			}

			if (currentMode === 'stamp' || currentMode === 'select') {
				const sCtx = getSelectToolContext();
				if (onSelectMove(pt, sCtx)) {
					dragMovedRef.current = sCtx.dragMoved;
					if (grabPointRef.current) grabPointRef.current = pt;
					//! Рамка щоразу створює новий масив [початок, палець]: без копіювання назад на
					//! відпусканні лишалася одна точка і рамка нічого не виділяла (ласо дописує в той
					//! самий масив, тому працювало)
					areaSelectPointsRef.current = sCtx.areaSelectPoints;
					return;
				}

				if (isCreatingShapeRef.current) {
					const ctx = getShapeToolContext();
					onShapeMove(pt, ctx);
					dragMovedRef.current = ctx.dragMoved;
				} else if (isDrawingStampRef.current) {
					currentDrawingPathRef.current.push(pt);
					scheduleRender();
				} else {
					moveActive(pt);
				}
			}
		},
		[
			currentMode,
			getEraserToolContext,
			getPencilToolContext,
			getRulerToolContext,
			getSelectToolContext,
			getShapeToolContext,
			moveActive,
			scheduleRender,
		],
	);

	//! Скидання залиплих взаємодій при жестах або перериванні (A-4 / P1-2)
	const cancelInteraction = useCallback(() => {
		if (isDrawingRef.current) {
			isDrawingRef.current = false;
			strokeDraftRef.current = null;
			lastCoordsRef.current = null;
			smoothPosRef.current = null;
			lastMidRef.current = null;
		}
		if (isDrawingStampRef.current) {
			isDrawingStampRef.current = false;
			currentDrawingPathRef.current = [];
		}
		if (isCreatingShapeRef.current) {
			const ctx = getShapeToolContext();
			onShapeCancel(ctx);
			isCreatingShapeRef.current = ctx.isCreatingShape;
			shapeStartPtRef.current = ctx.shapeStartPt;
			activeStampRef.current = ctx.activeStamp;
		}
		const sCtx = getSelectToolContext();
		onSelectCancel(sCtx);
		isAreaSelectingRef.current = sCtx.isAreaSelecting;
		areaSelectPointsRef.current = sCtx.areaSelectPoints;
		isDraggingMultiRef.current = sCtx.isDraggingMulti;
		multiDragStartPtRef.current = sCtx.multiDragStartPt;
		multiDragOffsetsRef.current = sCtx.multiDragOffsets;
		groupOpRef.current = sCtx.groupOp;
		if (isDraggingRulerRef.current) {
			isDraggingRulerRef.current = false;
			draggedStampIdsRef.current = [];
			if (dragMovedRef.current) {
				saveHistory();
			}
		}
		cancelLongPress();
		const stCtx = getStampToolContext();
		onStampCancel(stCtx);
		pendingPressRef.current = stCtx.pendingPress;
		isDrawingStampRef.current = stCtx.isDrawingStamp;
		currentDrawingPathRef.current = stCtx.currentDrawingPath;
		isDraggingStampRef.current = stCtx.isDraggingStamp;
		isDraggingHandleRef.current = stCtx.isDraggingHandle;
		isDraggingResizeRef.current = stCtx.isDraggingResize;
		isDraggingRotateRef.current = stCtx.isDraggingRotate;
		isDraggingCornerRef.current = stCtx.isDraggingCorner;
		activeSnapGuideRef.current = stCtx.activeSnapGuide;
		dragMovedRef.current = false;
		scheduleRender();
	}, [
		cancelLongPress,
		getSelectToolContext,
		getShapeToolContext,
		getStampToolContext,
		saveHistory,
		scheduleRender,
	]);

	const pointerUp = useCallback(() => {
		if (isDraggingRulerRef.current) {
			const ctx = getRulerToolContext();
			onRulerUp(ctx);
			isDraggingRulerRef.current = ctx.isDragging;
			draggedStampIdsRef.current = ctx.draggedStampIds;
			return;
		}

		const sCtx = getSelectToolContext();
		if (onSelectUp(sCtx)) {
			isAreaSelectingRef.current = sCtx.isAreaSelecting;
			areaSelectPointsRef.current = sCtx.areaSelectPoints;
			isDraggingMultiRef.current = sCtx.isDraggingMulti;
			multiDragStartPtRef.current = sCtx.multiDragStartPt;
			multiDragOffsetsRef.current = sCtx.multiDragOffsets;
			groupOpRef.current = sCtx.groupOp;
			dragMovedRef.current = sCtx.dragMoved;
			selectedStampIdsRef.current = sCtx.selectedStampIds;
			activeStampRef.current = sCtx.activeStamp;
			activeOrigRef.current = sCtx.activeOrig;
			return;
		}

		if (isCreatingShapeRef.current) {
			const ctx = getShapeToolContext();
			onShapeUp(ctx);
			isCreatingShapeRef.current = ctx.isCreatingShape;
			shapeStartPtRef.current = ctx.shapeStartPt;
			activeStampRef.current = ctx.activeStamp;
			activeOrigRef.current = ctx.activeOrig;
			return;
		}

		if (isDrawingStampRef.current) {
			isDrawingStampRef.current = false;
			if (currentDrawingPathRef.current.length > 0) {
				accumulatedDrawingPathsRef.current.push([...currentDrawingPathRef.current]);
				currentDrawingPathRef.current = [];
			}
			scheduleRender();
			if (drawDebounceTimerRef.current) {
				clearTimeout(drawDebounceTimerRef.current);
			}
			onDrawingPendingChange?.(true);
			drawDebounceTimerRef.current = setTimeout(() => {
				finalizeDrawingStamp();
			}, DRAWING_STAMP_AUTO_COMMIT_DELAY_MS);
			return;
		}

		if (isDrawingRef.current && currentMode === 'pencil') {
			const ctx = getPencilToolContext();
			onPencilUp(ctx);
			isDrawingRef.current = ctx.isDrawing;
			lastCoordsRef.current = ctx.lastCoords;
			smoothPosRef.current = ctx.smoothPos;
			lastMidRef.current = ctx.lastMid;
			strokeDraftRef.current = ctx.strokeDraft;
			dragMovedRef.current = false;
			return;
		}

		if (isDrawingRef.current && currentMode === 'eraser') {
			const ctx = getEraserToolContext();
			onEraserUp(ctx);
			erasersRef.current = ctx.erasers;
			eraserTargetRef.current = ctx.target;
			isDrawingRef.current = ctx.isDrawing;
			lastCoordsRef.current = ctx.lastCoords;
			strokeDraftRef.current = ctx.strokeDraft;
			dragMovedRef.current = false;
			return;
		}

		cancelLongPress();
		const stCtx = getStampToolContext();
		onStampUp(stCtx);
		pendingPressRef.current = stCtx.pendingPress;
		activeStampRef.current = stCtx.activeStamp;
		activeOrigRef.current = stCtx.activeOrig;
		handlesShownRef.current = stCtx.handlesShown;
		isDraggingStampRef.current = stCtx.isDraggingStamp;
		isDraggingHandleRef.current = stCtx.isDraggingHandle;
		isDraggingResizeRef.current = stCtx.isDraggingResize;
		isDraggingRotateRef.current = stCtx.isDraggingRotate;
		isDraggingCornerRef.current = stCtx.isDraggingCorner;
		activeSnapGuideRef.current = stCtx.activeSnapGuide;
		dragMovedRef.current = false;
		// Frame and handles hide while dragging; bring them back once the finger is up
		scheduleRender();
	}, [
		cancelLongPress,
		currentMode,
		finalizeDrawingStamp,
		getEraserToolContext,
		getPencilToolContext,
		getRulerToolContext,
		getSelectToolContext,
		getShapeToolContext,
		getStampToolContext,
		onDrawingPendingChange,
		scheduleRender,
	]);

	const buildExportCanvas = useCallback((customScale?: number): HTMLCanvasElement | null => {
		const base = baseCanvasRef.current;
		const bg = bgCanvasRef.current;
		if (!base || !bg) return null;

		const scale =
			customScale && customScale > 1
				? computeSafeExportScale(base.width, base.height, customScale)
				: 1;

		const exportCanvas = document.createElement('canvas');
		exportCanvas.width = Math.round(base.width * scale);
		exportCanvas.height = Math.round(base.height * scale);
		const expCtx = exportCanvas.getContext('2d');
		if (!expCtx) return null;

		expCtx.imageSmoothingEnabled = true;
		expCtx.imageSmoothingQuality = 'high';
		expCtx.fillStyle = '#ffffff';
		expCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

		if (scale > 1) {
			expCtx.save();
			expCtx.scale(scale, scale);
		}

		if (currentImageRef.current) {
			expCtx.drawImage(bg, 0, 0, base.width, base.height);
		}

		if (layersRef.current.length === 0) {
			expCtx.drawImage(base, 0, 0);
		} else {
			layersRef.current.forEach((layer) => {
				if (layer.type === 'stroke') {
					if (scale > 1) {
						// Replay vector strokes directly onto scaled export context for vector sharpness
						for (const stroke of mergeStrokeSequence(layer.strokes, erasersRef.current)) {
							drawStroke(expCtx, stroke);
						}
					} else {
						expCtx.drawImage(layer.canvas, 0, 0);
					}
				} else {
					drawStamp(layer.stamp, expCtx, uRef.current);
				}
			});
		}

		if (
			activeStampRef.current &&
			!layersRef.current.some((l) => l.type === 'stamp' && l.id === activeStampRef.current?.id)
		) {
			drawStamp(activeStampRef.current, expCtx, uRef.current);
		}

		if (scale > 1) {
			expCtx.restore();
		}

		return exportCanvas;
	}, []);

	const prepareExport = useCallback(() => {
		if (!hasCanvas) return;
		const token = ++exportTokenRef.current;
		exportBlobRef.current = null;
		const exp = buildExportCanvas();
		if (!exp) return;
		exp.toBlob((b) => {
			if (token === exportTokenRef.current) {
				exportBlobRef.current = b;
			}
		}, 'image/png');
	}, [buildExportCanvas, hasCanvas]);

	const serializeProject = useCallback(
		async (title?: string): Promise<ProjectItem | null> => {
			const canvas = canvasRef.current;
			const base = baseCanvasRef.current;
			const bg = bgCanvasRef.current;
			if (!canvas || !base || !bg || !hasCanvas) return null;

			//! Шари зберігаємо в порядку z-order: штрихи як дані, штампи як обʼєкти (без растра штрихів)
			const layers = buildProjectLayers(layersRef.current, activeStampRef.current);

			let thumbnail = '';
			const expCanvas = buildExportCanvas();
			if (expCanvas) {
				const thumbCanvas = document.createElement('canvas');
				const maxDim = 180;
				const scale = Math.min(maxDim / expCanvas.width, maxDim / expCanvas.height, 1);
				thumbCanvas.width = Math.max(1, Math.round(expCanvas.width * scale));
				thumbCanvas.height = Math.max(1, Math.round(expCanvas.height * scale));
				const tctx = thumbCanvas.getContext('2d');
				if (tctx) {
					tctx.drawImage(expCanvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
					thumbnail = thumbCanvas.toDataURL('image/jpeg', 0.85);
				}
			}

			//! Фон не змінюється після завантаження, тож кодуємо його один раз, а не на кожне автозбереження
			if (currentImageRef.current && !bgDataUrlRef.current) {
				bgDataUrlRef.current = bg.toDataURL('image/png');
			}
			const bgDataUrl = currentImageRef.current ? bgDataUrlRef.current : null;

			const project: ProjectItem = {
				id: currentProjectIdRef.current || createId('proj'),
				title:
					title ||
					currentProjectTitleRef.current ||
					`Малюнок ${new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}`,
				updatedAt: Date.now(),
				thumbnail,
				hasImage: !!currentImageRef.current,
				bgDataUrl,
				layers,
				erasers: [...erasersRef.current],
				history: serializeHistory(history.items, history.step),
				rulers: structuredClone(rulersListRef.current),
				width: canvas.width,
				height: canvas.height,
				cssW: parseFloat(canvas.style.width) || canvas.width,
				cssH: parseFloat(canvas.style.height) || canvas.height,
				unitScale: uRef.current,
				sourceScale: sourceScaleRef.current,
			};

			currentProjectIdRef.current = project.id;
			currentProjectTitleRef.current = project.title;
			return project;
		},
		[buildExportCanvas, hasCanvas, history],
	);

	const loadProject = useCallback(
		async (project: ProjectItem) => {
			const container = containerRef.current;
			if (!container) return;

			currentProjectIdRef.current = project.id;
			currentProjectTitleRef.current = project.title;

			//! Fit CSS canvas dimensions to current container to prevent mobile clipping
			const { width: targetCssW, height: targetCssH } = computeFitCanvasCssSize(
				{ width: project.cssW, height: project.cssH },
				{ width: container.clientWidth, height: container.clientHeight },
			);

			//! CSS-розмір підлаштовуємо під екран, а одиницю штампів беремо з проєкту — розмітка не «їде»
			initCanvas(project.width, project.height, targetCssW, targetCssH, project.unitScale);
			sourceScaleRef.current = project.sourceScale;
			const canvas = canvasRef.current;
			const base = baseCanvasRef.current;
			const bg = bgCanvasRef.current;
			if (!canvas || !base || !bg) return;

			const bgctx = bg.getContext('2d');
			if (!bgctx) return;

			bgctx.clearRect(0, 0, bg.width, bg.height);

			const loadDataUrlImage = (src: string): Promise<HTMLImageElement | null> =>
				new Promise((resolve) => {
					const img = new Image();
					img.onload = () => resolve(img);
					img.onerror = () => resolve(null);
					img.src = src;
				});

			if (project.hasImage && project.bgDataUrl) {
				const bgImg = await loadDataUrlImage(project.bgDataUrl);
				if (bgImg) {
					currentImageRef.current = bgImg;
					onPhotoChange?.(true);
					bgctx.drawImage(bgImg, 0, 0);
					// Already encoded: no need to encode the background again on the next autosave
					bgDataUrlRef.current = project.bgDataUrl;
				}
			} else {
				currentImageRef.current = null;
				onPhotoChange?.(false);
			}

			//! Історію відновлюємо з проєкту. Якщо її поточний крок збігається зі збереженим станом, живий стан беремо
			//! з нього, щоб шари ділили масиви штрихів з історією і undo не перемальовував їх зайвий раз
			const savedState: HistoryItem = {
				rulers: project.rulers,
				erasers: project.erasers,
				layers: project.layers,
			};
			const savedHistory = deserializeHistory(project.history);
			const savedStep = savedHistory ? savedHistory.items[savedHistory.step] : null;
			const isHistoryCurrent = !!savedStep && isSameHistoryState(savedStep, savedState);
			const source: HistoryItem = isHistoryCurrent && savedStep ? savedStep : savedState;

			//! Растр штрихів відновлюємо через чистий хелпер rebuildLayers (Task 103)
			const restoredLayers = rebuildLayers({
				sourceLayers: source.layers,
				erasers: source.erasers,
				previousLayers: [],
				createCanvas: () => createLayerCanvas(base.width, base.height),
				baseCanvas: base,
				replay: (c, strokes, erasers) => {
					const ctx = c.getContext('2d');
					if (ctx) replayStrokes(ctx, c.width, c.height, strokes, erasers);
				},
			});
			layersRef.current = restoredLayers;
			erasersRef.current = source.erasers;
			strokeSeqRef.current = getNextStrokeSeq(
				source.erasers,
				...restoredLayers.flatMap((l) => (l.type === 'stroke' ? [l.strokes] : [])),
			);

			activeStrokeCanvasRef.current = base;
			rulersListRef.current = structuredClone(source.rulers);
			activeStampRef.current = null;
			activeRulerIdRef.current = null;
			activeOrigRef.current = '';

			resetTransform();
			onInitBlank();
			render();
			onRulersCountChange?.(rulersListRef.current.length);

			if (savedHistory) {
				history.restore(savedHistory.items, savedHistory.step);
				// Autosave caught a change that was not a history step yet (e.g. a stamp being placed)
				if (!isHistoryCurrent) saveHistory();
				else updateUndoRedo();
			} else {
				history.clear();
				saveHistory();
			}
		},
		[
			history,
			initCanvas,
			onPhotoChange,
			onInitBlank,
			onRulersCountChange,
			render,
			resetTransform,
			saveHistory,
			updateUndoRedo,
		],
	);

	const distributeRulers = useCallback(
		(notify: boolean = true) => {
			const result = distributeRulersEvenly(rulersListRef.current, {
				rulersAttachContent,
				stamps: getStamps(),
				u: uRef.current,
			});

			if (!result.didDistribute) {
				if (notify && rulersListRef.current.length < 3) {
					onNotify('Потрібно щонайменше 3 лінійки для вирівнювання');
				}
				return;
			}

			rulersListRef.current = result.rulers;
			if (activeStampRef.current && rulersAttachContent) {
				const active = activeStampRef.current;
				const sorted = result.rulers;
				for (const r of sorted) {
					if (isStampAttachedToRuler(active, r, sorted, uRef.current)) {
						active.y = r.y;
						break;
					}
				}
			}

			saveHistory();
			render();
			scheduleRender();
			onContentChange?.();
			onRulersCountChange?.(rulersListRef.current.length);
		},
		[
			onContentChange,
			onNotify,
			onRulersCountChange,
			render,
			rulersAttachContent,
			saveHistory,
			scheduleRender,
		],
	);

	const clearRulers = useCallback(() => {
		if (rulersListRef.current.length === 0) return;
		rulersListRef.current = [];
		activeRulerIdRef.current = null;
		isDraggingRulerRef.current = false;
		draggedStampIdsRef.current = [];
		saveHistory();
		render();
		scheduleRender();
		onContentChange?.();
		onRulersCountChange?.(0);
	}, [onContentChange, onRulersCountChange, render, saveHistory, scheduleRender]);

	useEffect(() => {
		if (rulersLockEqualDistance && rulersListRef.current.length >= 3) {
			distributeRulers(false);
		}
	}, [distributeRulers, rulersLockEqualDistance]);

	//! Attach imperative handle via useImperativeHandle (A-5)
	useImperativeHandle(
		ref,
		() => ({
			createBlank,
			loadImage,
			clear: clearCanvas,
			reset: resetCanvas,
			clearRulers,
			undo: handleUndo,
			redo: handleRedo,
			commitActiveStamp,
			duplicateActiveStamp,
			finalizeDrawingStamp,
			fitToScreen: resetTransform,
			nudgeSelection,
			deleteSelectedStamps,
			clearSelection,
			syncStamps,
			prepareExport,
			getExportBlob: async (format = 'image/png', quality = 0.92, scale = 2) => {
				if (scale === 1 && format === 'image/png' && exportBlobRef.current)
					return exportBlobRef.current;
				const exp = buildExportCanvas(scale);
				if (!exp) return null;
				return new Promise<Blob | null>((res) => exp.toBlob(res, format, quality));
			},
			getProjectTitle: () => currentProjectTitleRef.current || '',
			serializeProject,
			loadProject,
			updateActiveStampProps: (sz, txt, mClr, sClr, bMode) => {
				const active = activeStampRef.current;
				if (!active) return;
				//! Поки в штампа лише рамка, вибір у панелі — для наступного штампа, а не переписує
				//! щойно поставлений (190). Змінювати його — після дотику, що відкриває ручки
				if (
					!shouldShowItemHandles(active, {
						currentMode,
						handlesShown: handlesShownRef.current,
					})
				)
					return;
				const before = JSON.stringify(active);
				if (sz !== undefined) {
					active.size = sz;
					if (active.shapeType) {
						active.strokeWidth = sz;
					}
				}
				// Do not overwrite auto-count stamp text with the next pattern token
				if (txt !== undefined && !active.isAutoCount) {
					active.text = txt;
				}
				if (mClr !== undefined) {
					active.mainColor = mClr;
				}
				if (sClr !== undefined) {
					active.strokeColor = sClr;
				}
				if (bMode !== undefined) {
					active.badgeMode = bMode;
				}
				const l = layersRef.current.find(
					(layer) => layer.type === 'stamp' && layer.id === active.id,
				);
				if (l && l.type === 'stamp') {
					l.stamp = active;
				}
				render();

				//! Зміна властивостей (розмір, колір, текст) раніше лише перемальовувала: її не бачили ні автозбереження, ні undo.
				//! Крок історії відкладений на паузу (слайдер дає десятки викликів), undo/redo скидає його вручну
				if (JSON.stringify(active) !== before) {
					onContentChange?.();
					if (nudgeHistoryTimerRef.current !== null)
						clearTimeout(nudgeHistoryTimerRef.current);
					nudgeHistoryTimerRef.current = setTimeout(() => {
						nudgeHistoryTimerRef.current = null;
						saveHistoryIfChanged();
					}, NUDGE_HISTORY_DELAY_MS);
				}
			},
			convertNoteStampsSystem,
			getUnitScale: () => uRef.current,
			getBackgroundImageData: () => {
				const bg = bgCanvasRef.current;
				if (!bg || bg.width === 0 || bg.height === 0) return null;
				const ctx = bg.getContext('2d');
				if (!ctx) return null;
				return ctx.getImageData(0, 0, bg.width, bg.height);
			},
			getBackgroundSourceScale: () => sourceScaleRef.current,
			addStampsBatch,
			countUntouchedAutoStamps: () => getUntouchedAutoStampIds().size,
			clearAutoStamps,
			setPreviewStamps: (stamps: StampItem[] | null, rulers?: RulerItem[] | null) => {
				previewStampsRef.current = stamps;
				previewRulersRef.current = rulers ?? null;
				render();
			},
		}),
		[
			addStampsBatch,
			clearAutoStamps,
			getUntouchedAutoStampIds,
			buildExportCanvas,
			clearCanvas,
			currentMode,
			resetCanvas,
			clearRulers,
			clearSelection,
			commitActiveStamp,
			convertNoteStampsSystem,
			createBlank,
			deleteSelectedStamps,
			duplicateActiveStamp,
			finalizeDrawingStamp,
			handleRedo,
			handleUndo,
			loadImage,
			nudgeSelection,
			loadProject,
			onContentChange,
			prepareExport,
			render,
			resetTransform,
			saveHistoryIfChanged,
			serializeProject,
			syncStamps,
		],
	);

	// Re-render when size/mode/colors change
	useEffect(() => {
		render();
	}, [render]);

	useEffect(() => {
		if (currentMode === 'ruler') {
			onRulersCountChange?.(rulersListRef.current.length);
		} else if (activeRulerIdRef.current) {
			activeRulerIdRef.current = null;
			scheduleRender();
		}
	}, [currentMode, onRulersCountChange, scheduleRender]);

	// Deselect active stamp if its category does not match the active category in 'stamp' mode
	useEffect(() => {
		if (currentMode === 'stamp' && activeStampRef.current) {
			if (getStampCategory(activeStampRef.current) !== stampCategory) {
				commitActiveStamp(false);
			}
		}
	}, [commitActiveStamp, currentMode, stampCategory]);

	const prevNoteNamingSystemRef = useRef<NoteNamingSystem | undefined>(noteNamingSystem);
	useEffect(() => {
		if (
			noteNamingSystem &&
			prevNoteNamingSystemRef.current &&
			prevNoteNamingSystemRef.current !== noteNamingSystem
		) {
			convertNoteStampsSystem(noteNamingSystem);
		}
		prevNoteNamingSystemRef.current = noteNamingSystem;
	}, [convertNoteStampsSystem, noteNamingSystem]);

	// Filter out non-matching selections when category filter changes in 'select' mode
	useEffect(() => {
		if (currentMode === 'select' && selectFilterCategory !== 'all') {
			if (
				activeStampRef.current &&
				getStampCategory(activeStampRef.current) !== selectFilterCategory
			) {
				commitActiveStamp(false);
			}
			if (selectedStampIdsRef.current.size > 0) {
				const filtered = new Set(
					Array.from(selectedStampIdsRef.current).filter((id) => {
						const s = getStamps().find((item) => item.id === id);
						return s && getStampCategory(s) === selectFilterCategory;
					}),
				);
				if (filtered.size !== selectedStampIdsRef.current.size) {
					selectedStampIdsRef.current = filtered;
					onSelectedCountChange?.(filtered.size);
					scheduleRender();
				}
			}
		}
	}, [
		commitActiveStamp,
		currentMode,
		onSelectedCountChange,
		scheduleRender,
		selectFilterCategory,
	]);

	// Native gesture & pointer listeners on container (A-4 Pointer Events + gesture controller)
	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;

		const onPointerDown = (e: PointerEvent) => {
			activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

			const isPan = isPanGesturePointer({
				button: e.button,
				buttons: e.buttons,
				isSpacePressed: isSpacePressedRef.current,
			});

			if (isPan) {
				e.preventDefault();
				e.stopPropagation();
				isPanningRef.current = true;
				panStartRef.current = {
					clientX: e.clientX,
					clientY: e.clientY,
					panX: panRef.current.x,
					panY: panRef.current.y,
				};
				container.style.cursor = 'grabbing';
				try {
					container.setPointerCapture(e.pointerId);
				} catch {
					// Ignore if capture not available
				}
				return;
			}

			// Only primary button initiates tool interactions
			if (e.button !== 0) return;

			if (activePointersRef.current.size === 1) {
				if (e.target instanceof Element && e.target.closest('#placeholder button')) return;
				if (!hasCanvas) createBlank();

				const now = Date.now();
				if (
					isDoubleTap(lastTouchTapRef.current, {
						time: now,
						x: e.clientX,
						y: e.clientY,
					})
				) {
					if (scaleRef.current !== 1 || panRef.current.x !== 0 || panRef.current.y !== 0) {
						resetTransform();
						lastTouchTapRef.current = null;
						return;
					}
				}
				lastTouchTapRef.current = { time: now, x: e.clientX, y: e.clientY };

				try {
					container.setPointerCapture(e.pointerId);
				} catch {
					// Ignore
				}

				if (!readOnlyRef.current) pointerDown(getCanvasCoords(e.clientX, e.clientY));
			} else if (activePointersRef.current.size === 2) {
				// Second pointer triggers multi-touch pinch/pan: cancel single-pointer interaction (UX-P1-2)
				cancelInteraction();

				const [p1, p2] = Array.from(activePointersRef.current.values());
				if (p1 && p2) {
					const stats = computeTwoPointerStats(p1, p2);
					initialPinchDistRef.current = stats.dist;
					startScaleRef.current = scaleRef.current;

					const canvas = canvasRef.current;
					if (canvas) {
						const cr = canvas.getBoundingClientRect();
						pinchFocalRef.current = computePinchFocal(
							stats.center,
							cr,
							scaleRef.current,
							panRef.current,
						);
					}
				}
			} else {
				// 3+ fingers: cancel interaction
				cancelInteraction();
			}
		};

		const onPointerMove = (e: PointerEvent) => {
			if (activePointersRef.current.has(e.pointerId)) {
				activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
			}

			if (isPanningRef.current) {
				panRef.current = {
					x: panStartRef.current.panX + (e.clientX - panStartRef.current.clientX),
					y: panStartRef.current.panY + (e.clientY - panStartRef.current.clientY),
				};
				applyTransform();
				return;
			}

			if (
				activePointersRef.current.size >= 2 &&
				initialPinchDistRef.current > 0 &&
				pinchFocalRef.current
			) {
				const [p1, p2] = Array.from(activePointersRef.current.values());
				if (p1 && p2) {
					const stats = computeTwoPointerStats(p1, p2);
					const result = computePinchTransform({
						initialDist: initialPinchDistRef.current,
						currentDist: stats.dist,
						startScale: startScaleRef.current,
						center: stats.center,
						focal: pinchFocalRef.current,
						minScale: MIN_SCALE,
						maxScale: MAX_SCALE,
					});

					scaleRef.current = result.scale;
					panRef.current = result.pan;
					applyTransform();
					reportScale();
				}
				return;
			}

			if (activePointersRef.current.size <= 1) {
				const pt = getCanvasCoords(e.clientX, e.clientY);
				if (
					isDrawingRef.current ||
					isDrawingStampRef.current ||
					isDraggingStampRef.current ||
					isDraggingHandleRef.current ||
					isDraggingResizeRef.current ||
					isDraggingRotateRef.current ||
					isDraggingCornerRef.current ||
					isCreatingShapeRef.current ||
					isAreaSelectingRef.current ||
					isDraggingMultiRef.current ||
					groupOpRef.current !== null ||
					isDraggingRulerRef.current
				) {
					pointerMove(pt);
				} else if (
					currentMode === 'eraser' &&
					e.target instanceof Node &&
					container.contains(e.target)
				) {
					cursorPosRef.current = pt;
					render();
				}
			}
		};

		const onPointerUp = (e: PointerEvent) => {
			if (isPanningRef.current) {
				isPanningRef.current = false;
				container.style.cursor = isSpacePressedRef.current ? 'grab' : '';
			}

			activePointersRef.current.delete(e.pointerId);
			try {
				container.releasePointerCapture(e.pointerId);
			} catch {
				// Ignore
			}

			if (activePointersRef.current.size < 2) {
				initialPinchDistRef.current = 0;
				pinchFocalRef.current = null;
			}

			if (activePointersRef.current.size === 0) {
				if (!readOnlyRef.current) pointerUp();
				if (cursorPosRef.current) {
					cursorPosRef.current = null;
					render();
				}
			}
		};

		const onPointerCancel = (e: PointerEvent) => {
			if (isPanningRef.current) {
				isPanningRef.current = false;
				container.style.cursor = '';
			}

			activePointersRef.current.delete(e.pointerId);
			try {
				container.releasePointerCapture(e.pointerId);
			} catch {
				// Ignore
			}

			if (activePointersRef.current.size < 2) {
				initialPinchDistRef.current = 0;
				pinchFocalRef.current = null;
			}

			cancelInteraction();
		};

		const onPointerUpGlobal = (e: PointerEvent) => {
			if (isPanningRef.current) {
				isPanningRef.current = false;
				container.style.cursor = isSpacePressedRef.current ? 'grab' : '';
			}
			activePointersRef.current.delete(e.pointerId);
		};

		const onWindowBlur = () => {
			isSpacePressedRef.current = false;
			if (isPanningRef.current) {
				isPanningRef.current = false;
			}
			activePointersRef.current.clear();
			cancelInteraction();
			container.style.cursor = '';
		};

		const onKeyDown = (e: KeyboardEvent) => {
			if (e.code === 'Space') {
				const target = e.target instanceof HTMLElement ? e.target : null;
				if (isKeyboardOwnedByTarget(target)) return;
				e.preventDefault();
				if (!isSpacePressedRef.current) {
					isSpacePressedRef.current = true;
					if (!isPanningRef.current) {
						container.style.cursor = 'grab';
					}
				}
			}
		};

		const onKeyUp = (e: KeyboardEvent) => {
			if (e.code === 'Space') {
				isSpacePressedRef.current = false;
				if (!isPanningRef.current) {
					container.style.cursor = '';
				}
			}
		};

		const onMouseLeave = () => {
			if (cursorPosRef.current && !isDrawingRef.current) {
				cursorPosRef.current = null;
				render();
			}
		};

		const onWheel = (e: WheelEvent) => {
			e.preventDefault();
			const canvas = canvasRef.current;
			if (!canvas || !hasCanvas) return;

			const legacyDelta: unknown = Reflect.get(e, 'wheelDeltaY');
			const sample = {
				deltaX: e.deltaX,
				deltaY: e.deltaY,
				deltaMode: e.deltaMode,
				wheelDeltaY: typeof legacyDelta === 'number' ? legacyDelta : undefined,
			};
			//! Коліщатко миші й Ctrl масштабують; Shift — рух уліво-вправо, Alt — угору-вниз; тачпад рухає (199)
			const action = getWheelAction({
				...sample,
				ctrlKey: e.ctrlKey,
				shiftKey: e.shiftKey,
				altKey: e.altKey,
			});
			if (action.kind === 'zoom') {
				const zoom = computeZoomAtPoint({
					currentScale: scaleRef.current,
					currentPan: panRef.current,
					cursorClient: { x: e.clientX, y: e.clientY },
					canvasBoundingRect: canvas.getBoundingClientRect(),
					deltaY: action.deltaY,
					minScale: MIN_SCALE,
					maxScale: MAX_SCALE,
				});

				if (zoom.scale !== scaleRef.current) {
					scaleRef.current = zoom.scale;
					panRef.current = zoom.pan;
					applyTransform();
					reportScale();
				}
			} else {
				panRef.current = {
					x: panRef.current.x - action.dx,
					y: panRef.current.y - action.dy,
				};
				applyTransform();
			}

			if (currentMode === 'eraser' && !isDrawingRef.current) {
				cursorPosRef.current = getCanvasCoords(e.clientX, e.clientY);
				render();
			}
		};

		const onAuxClick = (e: MouseEvent) => {
			e.preventDefault();
		};

		container.addEventListener('pointerdown', onPointerDown);
		container.addEventListener('pointermove', onPointerMove);
		container.addEventListener('pointerup', onPointerUp);
		container.addEventListener('pointercancel', onPointerCancel);
		container.addEventListener('mouseleave', onMouseLeave);
		container.addEventListener('wheel', onWheel, { passive: false });
		container.addEventListener('auxclick', onAuxClick);

		window.addEventListener('pointerup', onPointerUpGlobal);
		window.addEventListener('blur', onWindowBlur);
		window.addEventListener('keydown', onKeyDown);
		window.addEventListener('keyup', onKeyUp);

		//! Реакція на зміну розміру контейнера / поворот екрана: коригуємо панораму під нові межі вʼюпорту
		let resizeObserver: ResizeObserver | null = null;
		if (typeof ResizeObserver !== 'undefined') {
			resizeObserver = new ResizeObserver(() => {
				applyTransform();
			});
			resizeObserver.observe(container);
		}

		const onWindowResize = () => {
			applyTransform();
		};
		window.addEventListener('resize', onWindowResize);
		window.addEventListener('orientationchange', onWindowResize);

		return () => {
			if (resizeObserver) {
				resizeObserver.disconnect();
			}
			window.removeEventListener('resize', onWindowResize);
			window.removeEventListener('orientationchange', onWindowResize);
			window.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('keyup', onKeyUp);
			window.removeEventListener('pointerup', onPointerUpGlobal);
			window.removeEventListener('blur', onWindowBlur);

			container.removeEventListener('pointerdown', onPointerDown);
			container.removeEventListener('pointermove', onPointerMove);
			container.removeEventListener('pointerup', onPointerUp);
			container.removeEventListener('pointercancel', onPointerCancel);
			container.removeEventListener('mouseleave', onMouseLeave);
			container.removeEventListener('wheel', onWheel);
			container.removeEventListener('auxclick', onAuxClick);
		};
	}, [
		applyTransform,
		cancelInteraction,
		createBlank,
		currentMode,
		getCanvasCoords,
		hasCanvas,
		pointerDown,
		pointerMove,
		pointerUp,
		render,
		reportScale,
		resetTransform,
	]);

	//! A-9: Скидаємо кеш кольорів теми й перемальовуємо полотно при зміні теми або акценту
	useEffect(() => {
		if (typeof window === 'undefined' || typeof MutationObserver === 'undefined') return;
		const observer = new MutationObserver(() => {
			invalidateCanvasThemeCache();
			scheduleRender();
		});
		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['style', 'class', 'data-theme', 'data-mantine-color-scheme'],
		});
		return () => observer.disconnect();
	}, [scheduleRender]);

	return (
		<Box component="main" id="canvas-container" ref={containerRef}>
			<Box id="placeholder" className={clsx(hasCanvas && 'hidden')}>
				<Box className={classes.logoBox}>
					<BrandLogo size="xl" showBadge={true} showText={true} />
				</Box>
				<h2>Нотний редактор</h2>
				<p>Відкрийте фото чи скан партитури, щоб підписати ноти, або почніть з білого аркуша</p>
				{/*! Головний сценарій — фото, тому воно головна кнопка; білий аркуш — другорядна (201) */}
				<Box className={classes.startActions}>
					{onOpenPhoto && (
						<button
							id="btn-open-photo"
							type="button"
							className="btn-primary"
							onClick={onOpenPhoto}
						>
							<ImagePlus className="icon" />
							<span>Відкрити фото</span>
						</button>
					)}
					<button
						id="btn-create-blank"
						type="button"
						className={onOpenPhoto ? 'btn-secondary' : 'btn-primary'}
						onClick={createBlank}
					>
						<FilePlus className="icon" />
						<span>Білий аркуш</span>
					</button>
				</Box>
			</Box>

			<canvas
				id="editor-canvas"
				ref={canvasRef}
				role="img"
				aria-label="Робоче полотно редактора нот"
				className={clsx(!hasCanvas && 'hidden')}
			/>
		</Box>
	);
}
