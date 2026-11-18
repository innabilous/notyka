'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Box } from '@mantine/core';
import clsx from 'clsx';
import { FilePlus } from 'lucide-react';
import { BrandLogo } from '@/components/common/brand-logo';
import {
	DEFAULT_BLANK_HEIGHT,
	DEFAULT_BLANK_WIDTH,
	DRAG_SLOP,
	MAX_HISTORY,
	MAX_PIXELS,
	MAX_SCALE,
	MAX_SIDE,
	MIN_CANVAS_SIDE,
	MIN_SCALE,
	SMOOTH,
} from '@/constants/editor.constants';
import {
	HistoryItem,
	Point,
	RulerItem,
	SelectFilterCategory,
	SelectionMode,
	SelectionShape,
	ShapeType,
	SnapGuide,
	StampCategory,
	StampDrawingPath,
	StampItem,
	StrokeItem,
	StrokeKind,
	ToolMode,
} from '@/types/editor.types';
import { ProjectItem } from '@/types/storage.types';
import { HistoryStack } from '@/services/history-stack.service';
import { drawStroke, replayStrokes } from '@/services/stroke-renderer.service';
import { computeSafeExportScale } from '@/helpers/export-scale.helpers';
import {
	buildShapePreset,
	clampArrowHead,
	clampGroupDelta,
	isPointInCornerResizeHandle,
	ShapePreset,
} from '@/helpers/geometry.helpers';
import {
	distributeRulersEvenly,
	findRulerNearPoint,
	getClosestRulerY,
	isPointInRulerDelete,
	isStampAttachedToRuler,
} from '@/helpers/ruler.helpers';
import { summarizeAutoCountStamps } from '@/helpers/auto-count.helpers';
import { getStampCategory } from '@/helpers/stamp.helpers';
import {
	getNextStrokeSeq,
	mergeStrokeSequence,
	roundPoints,
	lerpPoint,
	midPoint,
} from '@/helpers/stroke.helpers';
import {
	deserializeHistory,
	isSameHistoryState,
	serializeHistory,
} from '@/helpers/project-history.helpers';
import {
	buildProjectLayers,
	commitEraserStroke,
	commitPencilStroke,
	createStrokeLayerState,
	isLayerRendered,
	LayerState,
	snapshotLayers,
	StampLayerState,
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
	fitImageToCanvas,
	isDoubleTap,
	TapEventLike,
} from '@/helpers/viewport.helpers';
import { isKeyboardOwnedByTarget } from '@/helpers/hotkeys.helpers';
import {
	calculateStampBox,
	clampStampPosition,
	drawAreaSelectionOverlay,
	drawMultiSelectionBox,
	drawRulers,
	drawSmartGuide,
	drawStamp,
	getDeleteCoords,
	getHandleCoords,
	getMultiSelectionBounds,
	getResizeHandleCoords,
	getStampItemHorizontalSnap,
	isPointInDelete,
	isPointInHandle,
	isPointInResizeHandle,
	isPointInRotateHandle,
	isPointInStamp,
	isPointInStampBounds,
	isPointInStampCenter,
	isStampInSelection,
} from '@/services/canvas-renderer.service';
import classes from './canvas-stage.module.css';

//! Модель шарів та її чисті функції — у stroke-layers.helpers.ts; тут вони прив'язані до DOM canvas
type StrokeLayer = StrokeLayerState<HTMLCanvasElement>;
type StampLayer = StampLayerState;
type EditorLayer = LayerState<HTMLCanvasElement>;

// Pause after the last arrow-key nudge of a selection before it becomes one history step
const NUDGE_HISTORY_DELAY_MS = 600;

// A stroke that is being drawn right now; becomes a StrokeItem on pointer up
interface StrokeDraft {
	id: string;
	kind: StrokeKind;
	color: string;
	width: number;
	seq: number;
	points: number[];
}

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
	selectedNote: string;
	selectedAccidental: string;
	selectedShape?: ShapeType;
	activeStampText?: string;
	stampBadgeMode?: boolean;
	stampCategory?: StampCategory;
	drawDuplicateMode?: boolean;
	isAutoCountMode?: boolean;
	currentAutoCountIndex?: number;
	currentAutoCountSeqId?: string;
	deleteBtnOn: boolean;
	resizeHandlesOn?: boolean;
	rulersVisible?: boolean;
	onEnableRulers?: () => void;
	rulersSnap?: boolean;
	rulersSnapItems?: boolean;
	rulersAttachContent?: boolean;
	rulersShowDistance?: boolean;
	rulersLockEqualDistance?: boolean;
	areaSelectEnabled?: boolean;
	selectionShape?: SelectionShape;
	selectionMode?: SelectionMode;
	selectFilterCategory?: SelectFilterCategory;
	onSelectedCountChange?: (count: number) => void;
	onAvailableStampCategoriesChange?: (categories: StampCategory[]) => void;
	hasCanvas: boolean;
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
	stageRef: React.MutableRefObject<CanvasStageHandle | null>;
}

export interface CanvasStageHandle {
	createBlank: () => void;
	loadImage: (fileOrSrc: File | string, title?: string) => void;
	clear: () => void;
	reset: () => void;
	clearRulers: () => void;
	undo: () => void;
	redo: () => void;
	distributeRulers: () => void;
	getRulersCount: () => number;
	commitActiveStamp: (save?: boolean) => void;
	duplicateActiveStamp: () => void;
	finalizeDrawingStamp: () => void;
	fitToScreen: () => void;
	nudgeSelection: (dxCss: number, dyCss: number) => void;
	deleteSelectedStamps: () => void;
	clearSelection: () => void;
	syncCategorySizes: (category: StampCategory, size: number, shapeType?: ShapeType) => void;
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
}

export function CanvasStage({
	currentMode,
	mainColor,
	strokeColor,
	currentSize,
	selectedNote,
	selectedAccidental,
	selectedShape = 'rect',
	activeStampText,
	stampBadgeMode = false,
	stampCategory = 'notes',
	drawDuplicateMode = false,
	isAutoCountMode = false,
	currentAutoCountIndex = 0,
	currentAutoCountSeqId,
	deleteBtnOn,
	resizeHandlesOn = true,
	rulersVisible = true,
	onEnableRulers,
	rulersSnap = true,
	rulersSnapItems = true,
	rulersAttachContent = true,
	rulersShowDistance = false,
	rulersLockEqualDistance = false,
	areaSelectEnabled = false,
	selectionShape = 'rect',
	selectionMode = 'inside',
	selectFilterCategory = 'all',
	hasCanvas,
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
	stageRef,
}: CanvasStageProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);

	// Offscreen canvas layers
	const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
	const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
	const layersRef = useRef<EditorLayer[]>([]);
	// Erasers act on every stroke layer, so they live at the sheet level (immutable array)
	const erasersRef = useRef<readonly StrokeItem[]>([]);
	const strokeSeqRef = useRef<number>(0);
	const strokeDraftRef = useRef<StrokeDraft | null>(null);
	const activeStrokeCanvasRef = useRef<HTMLCanvasElement | null>(null);

	// Editor state refs
	const currentImageRef = useRef<HTMLImageElement | null>(null);
	const stampsListRef = useRef<StampItem[]>([]);
	const activeStampRef = useRef<StampItem | null>(null);
	const activeOrigRef = useRef<string>('');
	const rulersListRef = useRef<RulerItem[]>([]);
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
	const selectedStampIdsRef = useRef<string[]>([]);
	const isAreaSelectingRef = useRef<boolean>(false);
	const areaSelectPointsRef = useRef<Point[]>([]);
	const isDraggingMultiRef = useRef<boolean>(false);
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
	const isMultiTouchRef = useRef<boolean>(false);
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
	const pinchFocalRef = useRef<{ x: number; y: number; baseLeft: number; baseTop: number } | null>(
		null,
	);
	const ignoreMouseDownRef = useRef<boolean>(false);

	const pendingStartRef = useRef<Point | null>(null);
	const pendingClientRef = useRef<Point | null>(null);
	const pendingTimerRef = useRef<NodeJS.Timeout | null>(null);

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
		stampsListRef.current.forEach((st) => {
			cats.add(getStampCategory(st));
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
					const isCurrentActive = activeStampRef.current?.id === layer.stamp.id;
					drawStamp(
						layer.stamp,
						isCurrentActive,
						ctx,
						uRef.current,
						deleteBtnOn,
						resizeHandlesOn,
					);
				}
			});
		}

		// If the active stamp is not yet committed into layers, draw it on top
		if (
			activeStampRef.current &&
			!layersRef.current.some((l) => l.type === 'stamp' && l.id === activeStampRef.current?.id)
		) {
			drawStamp(activeStampRef.current, true, ctx, uRef.current, deleteBtnOn, resizeHandlesOn);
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

		// Draw bounding box for multi-selected stamps
		if (selectedStampIdsRef.current.length > 1) {
			const multiStamps = stampsListRef.current.filter((s) =>
				selectedStampIdsRef.current.includes(s.id),
			);
			drawMultiSelectionBox(ctx, multiStamps, uRef.current);
		}

		// Draw marquee rectangle or lasso selection path during drag
		if (isAreaSelectingRef.current && areaSelectPointsRef.current.length >= 2) {
			drawAreaSelectionOverlay(ctx, selectionShape, areaSelectPointsRef.current, uRef.current);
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
		deleteBtnOn,
		getPixelsPerCssPixel,
		mainColor,
		resizeHandlesOn,
		rulersLockEqualDistance,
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
			rulers: JSON.parse(JSON.stringify(rulersListRef.current)),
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
			rulers: JSON.parse(JSON.stringify(rulersListRef.current)),
			erasers: erasersRef.current,
			layers: snapshotLayers(layersRef.current),
		};
		if (current && isSameHistoryState(current, next)) {
			onContentChange?.();
			return;
		}
		saveHistory();
	}, [history, onContentChange, saveHistory]);

	// Turns the stroke that was just drawn into data. The canvas already shows it (drawn live),
	// so the layer's `rendered` marker is moved forward and a later restore can skip the replay
	const commitStrokeDraft = useCallback(() => {
		const draft = strokeDraftRef.current;
		strokeDraftRef.current = null;
		if (!draft) return;

		const stroke: StrokeItem = { ...draft, points: roundPoints(draft.points) };

		if (stroke.kind === 'eraser') {
			erasersRef.current = commitEraserStroke(layersRef.current, erasersRef.current, stroke);
			return;
		}

		commitPencilStroke(
			layersRef.current,
			activeStrokeCanvasRef.current,
			erasersRef.current,
			stroke,
		);
	}, []);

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
			id: `draw_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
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
		stampsListRef.current.push(newStamp);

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

			stampsListRef.current = layersRef.current
				.filter((l): l is { type: 'stamp'; id: string; stamp: StampItem } => l.type === 'stamp')
				.map((l) => l.stamp);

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

	const syncCategorySizes = useCallback(
		(category: StampCategory, size: number, shapeType?: ShapeType) => {
			let updatedCount = 0;
			layersRef.current.forEach((layer) => {
				if (layer.type === 'stamp' && getStampCategory(layer.stamp) === category) {
					// When syncing shapes with a specific shapeType, only update matching shapes
					if (
						category === 'shapes' &&
						shapeType &&
						(layer.stamp.shapeType || 'rect') !== shapeType
					) {
						return;
					}
					layer.stamp.size = size;
					if (layer.stamp.category === 'shapes' || layer.stamp.shapeType) {
						layer.stamp.strokeWidth = size;
					}
					const canvas = canvasRef.current;
					const ctx = canvas?.getContext('2d');
					if (ctx) {
						const clamped = clampStampPosition(
							layer.stamp.x,
							layer.stamp.y,
							layer.stamp,
							uRef.current,
							ctx,
						);
						layer.stamp.x = clamped.x;
						layer.stamp.y = clamped.y;
					}
					updatedCount++;
				}
			});

			stampsListRef.current.forEach((st) => {
				if (getStampCategory(st) === category) {
					if (category === 'shapes' && shapeType && (st.shapeType || 'rect') !== shapeType) {
						return;
					}
					st.size = size;
					if (st.category === 'shapes' || st.shapeType) {
						st.strokeWidth = size;
					}
				}
			});

			if (activeStampRef.current && getStampCategory(activeStampRef.current) === category) {
				if (
					category !== 'shapes' ||
					!shapeType ||
					(activeStampRef.current.shapeType || 'rect') === shapeType
				) {
					activeStampRef.current.size = size;
					if (
						activeStampRef.current.category === 'shapes' ||
						activeStampRef.current.shapeType
					) {
						activeStampRef.current.strokeWidth = size;
					}
				}
			}

			const shapeLabel =
				shapeType === 'arrow' ? 'стрілок' : shapeType === 'circle' ? 'кіл' : 'прямокутників';

			if (updatedCount > 0) {
				saveHistory();
				render();
				onNotify(
					category === 'shapes'
						? `Товщину ліній ${updatedCount} ${shapeLabel} синхронізовано`
						: `Синхронізовано ${updatedCount} елементів розділу`,
				);
			} else {
				onNotify(
					category === 'shapes'
						? `Товщину ліній ${shapeLabel} синхронізовано`
						: 'Немає елементів цього розділу на полотні',
				);
			}
		},
		[clampStampPosition, onNotify, render, saveHistory],
	);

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

		currentProjectIdRef.current = `proj_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
		currentProjectTitleRef.current = `Аркуш ${new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}`;

		currentImageRef.current = null;
		stampsListRef.current = [];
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
	}, [history, initCanvas, onInitBlank, render, resetTransform, saveHistory]);

	const loadImage = useCallback(
		(fileOrSrc: File | string, title?: string) => {
			const container = containerRef.current;
			if (!container) return;

			const handleImageSource = (src: string, defaultTitle: string) => {
				const img = new Image();
				img.onload = () => {
					currentProjectIdRef.current = `proj_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
					currentProjectTitleRef.current =
						title ||
						defaultTitle ||
						`Фото ${new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}`;

					currentImageRef.current = img;
					stampsListRef.current = [];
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
					stampsListRef.current = [];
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
		[history, initCanvas, onInitBlank, onRulersCountChange, render, resetTransform, saveHistory],
	);

	// Remove all strokes, stamps and rulers from the current sheet
	const wipeSheetContent = useCallback(() => {
		activeStampRef.current = null;
		activeOrigRef.current = '';
		stampsListRef.current = [];
		rulersListRef.current = [];
		activeRulerIdRef.current = null;
		selectedStampIdsRef.current = [];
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
		currentProjectIdRef.current = '';
		currentProjectTitleRef.current = '';
		resetTransform();
		history.clear();
		updateUndoRedo();
		render();
	}, [history, render, resetTransform, updateUndoRedo, wipeSheetContent]);

	/**
	 * Restores a history entry. A stroke layer canvas is only a cache of its strokes, so it is
	 * reused as is when its strokes and the sheet erasers did not change, and replayed from the
	 * stroke data otherwise (reusing the same canvas object to avoid allocating a new bitmap).
	 */
	const restoreHistory = useCallback(
		(item: HistoryItem) => {
			const base = baseCanvasRef.current;
			if (!base) return;

			const autoCountBefore = summarizeAutoCountStamps(stampsListRef.current);
			const previousStrokeLayers = new Map<string, StrokeLayer>();
			layersRef.current.forEach((layer) => {
				if (layer.type === 'stroke') previousStrokeLayers.set(layer.id, layer);
			});

			const restoredLayers: EditorLayer[] = [];
			for (const l of item.layers) {
				if (l.type === 'stamp') {
					restoredLayers.push({
						type: 'stamp',
						id: l.id,
						stamp: JSON.parse(JSON.stringify(l.stamp)),
					});
					continue;
				}

				const previous = previousStrokeLayers.get(l.id);
				const canvas = previous?.canvas ?? createLayerCanvas(base.width, base.height);
				if (!isLayerRendered(previous?.rendered, l.strokes, item.erasers)) {
					const ctx = canvas.getContext('2d');
					if (ctx) replayStrokes(ctx, canvas.width, canvas.height, l.strokes, item.erasers);
				}
				restoredLayers.push(createStrokeLayer(l.id, canvas, l.strokes, item.erasers));
			}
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

			stampsListRef.current = restoredLayers
				.filter((l): l is StampLayer => l.type === 'stamp')
				.map((l) => l.stamp);

			rulersListRef.current = JSON.parse(JSON.stringify(item.rulers));
			activeStampRef.current = null;
			activeRulerIdRef.current = null;
			activeOrigRef.current = '';
			render();
			updateUndoRedo();
			onContentChange?.();
			onRulersCountChange?.(rulersListRef.current.length);

			//! Undo/redo штампа авторахунку має повернути й курсор рахунку, але не чіпати його при відкаті, скажімо, штриха
			const autoCountAfter = summarizeAutoCountStamps(stampsListRef.current);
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
		stampsListRef.current = stampsListRef.current.filter((s) => !ids.has(s.id));
		selectedStampIdsRef.current = [];
		activeStampRef.current = null;
		activeOrigRef.current = '';
		isDraggingStampRef.current = false;
		isDraggingHandleRef.current = false;
		isDraggingResizeRef.current = null;
		isDraggingRotateRef.current = false;
		isDraggingCornerRef.current = null;
		isDraggingMultiRef.current = false;
		onSelectedCountChange?.(0);
		render();
		saveHistory();
		if (ids.size > 1) onNotify(`Видалено ${ids.size} виділених об'єктів`);
	}, [onNotify, onSelectedCountChange, render, saveHistory]);

	const clearSelection = useCallback(() => {
		selectedStampIdsRef.current = [];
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
			id: `${active.isDrawing ? 'draw' : 'stamp'}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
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
		stampsListRef.current.push(cloned);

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
				: stampsListRef.current.filter((stamp) => selectedIds.includes(stamp.id));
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

	const placeStamp = useCallback(
		(pt: Point) => {
			dragStartPtRef.current = pt;
			dragMovedRef.current = false;

			const canvas = canvasRef.current;
			if (!canvas) return;
			const ctx = canvas.getContext('2d');
			if (!ctx) return;

			// Deselect active stamp in 'stamp' mode if it belongs to a different category
			if (currentMode === 'stamp' && activeStampRef.current) {
				if (getStampCategory(activeStampRef.current) !== stampCategory) {
					commitActiveStamp(false);
				}
			}

			// Commit active stamp in 'stamp' mode if it does not match current category or shape type
			if (
				currentMode === 'stamp' &&
				activeStampRef.current &&
				(getStampCategory(activeStampRef.current) !== stampCategory ||
					(stampCategory === 'shapes' &&
						(activeStampRef.current.shapeType || 'rect') !== selectedShape))
			) {
				commitActiveStamp(false);
			}

			// Deselect active stamp in 'select' mode if it does not match the active category filter
			if (
				currentMode === 'select' &&
				selectFilterCategory !== 'all' &&
				activeStampRef.current &&
				getStampCategory(activeStampRef.current) !== selectFilterCategory
			) {
				commitActiveStamp(false);
			}

			const active = activeStampRef.current;

			// 0. Trash button click on active stamp
			if (active && deleteBtnOn && isPointInDelete(pt, active, uRef.current, ctx)) {
				deleteActiveStamp();
				return;
			}

			// 0.05. Rotate handle click on active shape
			if (active && isPointInRotateHandle(pt, active, uRef.current, ctx)) {
				isDraggingRotateRef.current = true;
				rotateStartAngleRef.current = Math.atan2(pt.y - active.y, pt.x - active.x);
				rotateInitialAngleRef.current = active.rotation || 0;
				return;
			}

			// 0.08. Corner resize handle click on active shape (rect / circle)
			if (
				active &&
				resizeHandlesOn &&
				(active.category === 'shapes' || active.shapeType) &&
				active.shapeType !== 'arrow'
			) {
				const corner = isPointInCornerResizeHandle(pt, active, uRef.current);
				if (corner) {
					isDraggingCornerRef.current = corner;
					dragStartPtRef.current = pt;
					return;
				}
			}

			// 0.1. Resize handle click on active stamp (left or right)
			if (active && resizeHandlesOn) {
				const resizeSide = isPointInResizeHandle(pt, active, uRef.current, ctx);
				if (resizeSide) {
					isDraggingResizeRef.current = resizeSide;
					resizeStartSizeRef.current = active.size;
					resizeStartDistRef.current = Math.max(10 * uRef.current, Math.abs(pt.x - active.x));
					resizeStartWidthRef.current = active.width || active.size * 2;
					resizeStartHeightRef.current = active.height || active.size * 1.5;
					return;
				}
			}

			// 1. Handle drag on active stamp
			if (active && isPointInHandle(pt, active, uRef.current, ctx)) {
				isDraggingHandleRef.current = true;
				const h = getHandleCoords(active, uRef.current, ctx);
				dragOffsetRef.current = { x: pt.x - h.x, y: pt.y - h.y };
				return;
			}

			// 2. Drag multi-selected group of stamps by any point inside its bounding box
			if (selectedStampIdsRef.current.length > 1) {
				const selectedStamps = stampsListRef.current.filter((s) =>
					selectedStampIdsRef.current.includes(s.id),
				);
				const bounds = getMultiSelectionBounds(selectedStamps, uRef.current, ctx);
				const isInMultiBox =
					bounds &&
					pt.x >= bounds.minX &&
					pt.x <= bounds.maxX &&
					pt.y >= bounds.minY &&
					pt.y <= bounds.maxY;

				if (isInMultiBox) {
					isDraggingMultiRef.current = true;
					multiDragStartPtRef.current = pt;
					multiDragOffsetsRef.current = selectedStamps.map((s) => {
						const posMin = clampStampPosition(-1e9, -1e9, s, uRef.current, ctx);
						const posMax = clampStampPosition(1e9, 1e9, s, uRef.current, ctx);
						return {
							id: s.id,
							x: s.x,
							y: s.y,
							endX: s.endX,
							endY: s.endY,
							minDx: posMin.x - s.x,
							maxDx: posMax.x - s.x,
							minDy: posMin.y - s.y,
							maxDy: posMax.y - s.y,
						};
					});
					dragMovedRef.current = false;
					return;
				}
			}

			// 2.5. Drag active stamp by its body or full bounding box
			if (
				active &&
				(isPointInStamp(pt, active, uRef.current, ctx) ||
					isPointInStampBounds(pt, active, uRef.current, ctx))
			) {
				isDraggingStampRef.current = true;
				dragOffsetRef.current = { x: pt.x - active.x, y: pt.y - active.y };
				return;
			}

			// 3. Selection of existing stamps from top to bottom
			for (let i = layersRef.current.length - 1; i >= 0; i--) {
				const l = layersRef.current[i];
				if (l.type === 'stamp') {
					if (isPointInStamp(pt, l.stamp, uRef.current, ctx)) {
						// In 'select' mode with a category filter, skip non-matching categories
						if (
							currentMode === 'select' &&
							selectFilterCategory !== 'all' &&
							getStampCategory(l.stamp) !== selectFilterCategory
						) {
							continue;
						}

						commitActiveStamp(false);
						const selected = l.stamp;
						selectedStampIdsRef.current = [selected.id];
						onSelectedCountChange?.(1);

						if (selected.category === 'shapes' || selected.shapeType) {
							const shapeT = selected.shapeType || 'rect';
							lastShapePresetsRef.current[shapeT] = buildShapePreset(selected, currentSize);
						}
						activeStampRef.current = selected;
						activeOrigRef.current = JSON.stringify(selected);

						//! Якщо в режимі штампа користувач клікає на штамп іншої категорії / форми,
						//! перемикаємо панель на нього (UX-8), замість непомітного створення дубля поверх
						onSelectStamp(selected);

						isDraggingStampRef.current = true;
						dragOffsetRef.current = { x: pt.x - selected.x, y: pt.y - selected.y };
						render();
						return;
					}
				}
			}

			// 3.5. Clicking empty space in 'select' mode starts area selection or clears active selection
			if (currentMode === 'select') {
				if (areaSelectEnabled) {
					isAreaSelectingRef.current = true;
					areaSelectPointsRef.current = [pt];
					dragStartPtRef.current = pt;
					dragMovedRef.current = false;
					return;
				}
				// Area selection disabled: clear active selection when clicking empty canvas
				selectedStampIdsRef.current = [];
				onSelectedCountChange?.(0);
				commitActiveStamp(false);
				return;
			}

			// 4. Freehand drawing stamp category
			if (stampCategory === 'draw') {
				if (drawDuplicateMode && active && active.isDrawing) {
					commitActiveStamp(false);
					const snapY = rulersSnap
						? getClosestRulerY(pt.y, rulersListRef.current, 16 * uRef.current)
						: null;
					const finalY = snapY !== null ? snapY : pt.y;

					const clonedPaths = active.paths
						? active.paths.map((p) => ({
								points: p.points.map((pth) => ({ ...pth })),
							}))
						: undefined;

					let finalX = pt.x;
					if (rulersSnapItems) {
						const tempDrawStamp: StampItem = {
							...active,
							id: 'temp_draw_snap',
							x: pt.x,
							y: finalY,
						};
						const { snappedX, guide } = getStampItemHorizontalSnap(
							pt.x,
							finalY,
							tempDrawStamp,
							stampsListRef.current,
							rulersListRef.current,
							uRef.current,
							ctx,
						);
						finalX = snappedX;
						activeSnapGuideRef.current = guide;
					} else {
						activeSnapGuideRef.current = null;
					}

					const cloned: StampItem = {
						...active,
						id: `draw_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
						x: finalX,
						y: finalY,
						paths: clonedPaths,
						rawBounds: active.rawBounds ? { ...active.rawBounds } : undefined,
					};

					const clamped = clampStampPosition(cloned.x, cloned.y, cloned, uRef.current, ctx);
					cloned.x = clamped.x;
					cloned.y = clamped.y;

					layersRef.current.push({
						type: 'stamp',
						id: cloned.id,
						stamp: cloned,
					});
					stampsListRef.current.push(cloned);

					activeStampRef.current = cloned;
					activeOrigRef.current = JSON.stringify(cloned);
					isDraggingStampRef.current = true;
					dragOffsetRef.current = { x: 0, y: 0 };

					saveHistory();
					render();
					onSelectStamp(cloned);
					return;
				}

				// Cancel active debounce timer without finalizing so consecutive strokes merge into one stamp
				if (drawDebounceTimerRef.current) {
					clearTimeout(drawDebounceTimerRef.current);
					drawDebounceTimerRef.current = null;
					onDrawingPendingChange?.(false);
				} else {
					commitActiveStamp(false);
				}
				isDrawingStampRef.current = true;
				currentDrawingPathRef.current = [pt];
				scheduleRender();
				return;
			}

			// 4.1. Geometric shapes stamp category
			if (stampCategory === 'shapes') {
				if (active && (active.category === 'shapes' || active.shapeType)) {
					const shapeT = active.shapeType || 'rect';
					lastShapePresetsRef.current[shapeT] = buildShapePreset(active, currentSize);
				}
				commitActiveStamp(false);
				isCreatingShapeRef.current = true;

				const canvas = canvasRef.current;
				const canvasW = canvas?.width ?? 10000;
				const canvasH = canvas?.height ?? 10000;
				const U = uRef.current;
				const shape = selectedShape || 'rect';
				const preset = lastShapePresetsRef.current[shape];
				const initialLw = Math.max(1 * U, (preset?.strokeWidth ?? currentSize) * U);
				const halfLw = initialLw / 2;

				const snapY = rulersSnap ? getClosestRulerY(pt.y, rulersListRef.current, 16 * U) : null;
				const rawStartY = snapY !== null ? snapY : pt.y;
				const clampedStartX = Math.max(halfLw, Math.min(canvasW - halfLw, pt.x));
				const clampedStartY = Math.max(halfLw, Math.min(canvasH - halfLw, rawStartY));
				shapeStartPtRef.current = { x: clampedStartX, y: clampedStartY };

				const newShapeStamp: StampItem = {
					id: `shape_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
					x: clampedStartX,
					y: clampedStartY,
					size: preset?.strokeWidth ?? currentSize,
					category: 'shapes',
					shapeType: shape,
					text: shape,
					mainColor: preset?.mainColor ?? mainColor,
					strokeColor: preset?.strokeColor ?? strokeColor,
					strokeWidth: preset?.strokeWidth ?? currentSize,
					rotation: 0,
					width: shape === 'arrow' ? undefined : 0,
					height: shape === 'arrow' ? undefined : 0,
					endX: shape === 'arrow' ? clampedStartX : undefined,
					endY: shape === 'arrow' ? clampedStartY : undefined,
				};

				layersRef.current.push({
					type: 'stamp',
					id: newShapeStamp.id,
					stamp: newShapeStamp,
				});
				stampsListRef.current.push(newShapeStamp);
				activeStampRef.current = newShapeStamp;
				activeOrigRef.current = JSON.stringify(newShapeStamp);
				scheduleRender();
				return;
			}

			// 5. Create new stamp at clicked position
			commitActiveStamp(false);
			const stampText = activeStampText ?? '';
			if (!stampText.trim()) {
				return;
			}
			const snapY = rulersSnap
				? getClosestRulerY(pt.y, rulersListRef.current, 16 * uRef.current)
				: null;
			const finalY = snapY !== null ? snapY : pt.y;

			let finalX = pt.x;
			if (rulersSnapItems) {
				const tempNewStamp: StampItem = {
					id: 'temp_new_snap',
					x: pt.x,
					y: finalY,
					size: currentSize,
					category: stampCategory || 'custom',
					text: stampText,
					mainColor,
					strokeColor,
					badgeMode: stampBadgeMode,
				};
				const { snappedX, guide } = getStampItemHorizontalSnap(
					pt.x,
					finalY,
					tempNewStamp,
					stampsListRef.current,
					rulersListRef.current,
					uRef.current,
					ctx,
				);
				finalX = snappedX;
				activeSnapGuideRef.current = guide;
			} else {
				activeSnapGuideRef.current = null;
			}

			const isAuto = Boolean(isAutoCountMode && stampCategory === 'count');

			const newStamp: StampItem = {
				id: `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
				x: finalX,
				y: finalY,
				size: currentSize,
				category: stampCategory || 'custom',
				text: stampText,
				mainColor,
				strokeColor,
				badgeMode: stampBadgeMode,
				isAutoCount: isAuto,
				autoCountIndex: isAuto ? currentAutoCountIndex : undefined,
				autoCountSeqId: isAuto ? currentAutoCountSeqId : undefined,
			};
			// Ensure newly created stamp stays within canvas boundaries
			const clamped = clampStampPosition(newStamp.x, newStamp.y, newStamp, uRef.current, ctx);
			newStamp.x = clamped.x;
			newStamp.y = clamped.y;
			activeStampRef.current = newStamp;
			activeOrigRef.current = JSON.stringify(newStamp);
			layersRef.current.push({
				type: 'stamp',
				id: newStamp.id,
				stamp: newStamp,
			});
			stampsListRef.current.push(newStamp);
			isDraggingStampRef.current = true;
			dragMovedRef.current = false;
			dragOffsetRef.current = { x: 0, y: 0 };
			if (isAuto) {
				onAdvanceAutoCount?.();
			}
			saveHistory();
			render();
		},
		[
			activeStampText,
			areaSelectEnabled,
			commitActiveStamp,
			currentSize,
			currentAutoCountIndex,
			currentAutoCountSeqId,
			deleteActiveStamp,
			deleteBtnOn,
			drawDuplicateMode,
			duplicateActiveStamp,
			isAutoCountMode,
			mainColor,
			onAdvanceAutoCount,
			onNotify,
			onSelectStamp,
			render,
			resizeHandlesOn,
			rulersSnap,
			rulersSnapItems,
			saveHistory,
			scheduleRender,
			selectedAccidental,
			selectedNote,
			selectedShape,
			selectFilterCategory,
			stampBadgeMode,
			stampCategory,
			strokeColor,
		],
	);

	const drawPencilStroke = useCallback(
		(fx: number, fy: number, tx: number, ty: number) => {
			const targetCanvas = activeStrokeCanvasRef.current || baseCanvasRef.current;
			if (!targetCanvas) return;
			const bctx = targetCanvas.getContext('2d');
			if (!bctx) return;

			bctx.save();
			bctx.lineCap = 'round';
			bctx.lineJoin = 'round';

			const isDot = fx === tx && fy === ty;
			const isEraser = currentMode === 'eraser';
			const w = (isEraser ? currentSize * 1.5 : currentSize) * uRef.current;

			if (isEraser) {
				layersRef.current.forEach((layer) => {
					if (layer.type === 'stroke') {
						const lctx = layer.canvas.getContext('2d');
						if (lctx) {
							lctx.save();
							lctx.lineCap = 'round';
							lctx.lineJoin = 'round';
							lctx.globalCompositeOperation = 'destination-out';
							lctx.beginPath();
							if (isDot) {
								lctx.arc(tx, ty, w / 2, 0, Math.PI * 2);
								lctx.fill();
							} else {
								lctx.lineWidth = w;
								lctx.moveTo(fx, fy);
								lctx.lineTo(tx, ty);
								lctx.stroke();
							}
							lctx.restore();
						}
					}
				});

				const canvas = canvasRef.current;
				const ctx = canvas?.getContext('2d');
				if (ctx) {
					for (let i = stampsListRef.current.length - 1; i >= 0; i--) {
						const st = stampsListRef.current[i];
						//! Стираємо штамп гумкою лише за прямим попаданням у центральне ядро (UX-7),
						//! щоб випадковий дотик поруч не стирав штамп цілком
						if (isPointInStampCenter({ x: tx, y: ty }, st, uRef.current, ctx)) {
							stampsListRef.current.splice(i, 1);
							layersRef.current = layersRef.current.filter(
								(l) => !(l.type === 'stamp' && l.id === st.id),
							);
						}
					}
				}
				scheduleRender();
				return;
			}

			bctx.beginPath();
			if (isDot) {
				bctx.fillStyle = mainColor;
				bctx.arc(tx, ty, w / 2, 0, Math.PI * 2);
				bctx.fill();
			} else {
				bctx.strokeStyle = mainColor;
				bctx.lineWidth = w;
				bctx.moveTo(fx, fy);
				bctx.lineTo(tx, ty);
				bctx.stroke();
			}
			bctx.restore();
			scheduleRender();
		},
		[currentMode, currentSize, mainColor, scheduleRender],
	);

	const quadSegment = useCallback(
		(a: Point, ctrl: Point, b: Point) => {
			const targetCanvas = activeStrokeCanvasRef.current || baseCanvasRef.current;
			if (!targetCanvas) return;
			const bctx = targetCanvas.getContext('2d');
			if (!bctx) return;

			bctx.save();
			bctx.lineCap = 'round';
			bctx.lineJoin = 'round';
			bctx.strokeStyle = mainColor;
			bctx.lineWidth = currentSize * uRef.current;
			bctx.beginPath();
			bctx.moveTo(a.x, a.y);
			bctx.quadraticCurveTo(ctrl.x, ctrl.y, b.x, b.y);
			bctx.stroke();
			bctx.restore();
			scheduleRender();
		},
		[currentSize, mainColor, scheduleRender],
	);

	const strokeSmooth = useCallback(
		(c: Point) => {
			const prev = smoothPosRef.current;
			if (!prev || !lastMidRef.current) return;

			//! Та сама формула, що в getStrokeShape: збережені точки відтворюють цей штрих без відмінностей
			const newSmooth = lerpPoint(prev, c, SMOOTH);
			smoothPosRef.current = newSmooth;
			strokeDraftRef.current?.points.push(newSmooth.x, newSmooth.y);

			const mid = midPoint(prev, newSmooth);
			quadSegment(lastMidRef.current, prev, mid);
			lastMidRef.current = mid;
		},
		[quadSegment],
	);

	const moveActive = useCallback(
		(pt: Point) => {
			const active = activeStampRef.current;
			if (!active) return;

			// 0. Rotate shape around its center
			if (isDraggingRotateRef.current) {
				dragMovedRef.current = true;
				const currentAngle = Math.atan2(pt.y - active.y, pt.x - active.x);
				const delta = currentAngle - rotateStartAngleRef.current;
				let angle = rotateInitialAngleRef.current + delta;
				// Magnetic snap to 0, 90, 180, 270 degrees
				const snapAngles = [0, Math.PI / 2, Math.PI, -Math.PI / 2, -Math.PI, Math.PI * 2];
				for (const sa of snapAngles) {
					if (Math.abs(angle - sa) < (5 * Math.PI) / 180) {
						angle = sa;
						break;
					}
				}
				active.rotation = angle;
				const canvas = canvasRef.current;
				const ctx = canvas?.getContext('2d');
				if (ctx) {
					const clamped = clampStampPosition(active.x, active.y, active, uRef.current, ctx);
					active.x = clamped.x;
					active.y = clamped.y;
				}
				const layer = layersRef.current.find((l) => l.type === 'stamp' && l.id === active.id);
				if (layer && layer.type === 'stamp') {
					layer.stamp = active;
				}
				render();
				return;
			}

			// 0.1. Resize shape via corner handles without altering stroke width
			if (isDraggingCornerRef.current) {
				dragMovedRef.current = true;
				const rot = active.rotation || 0;
				const cos = Math.cos(-rot);
				const sin = Math.sin(-rot);
				const dx = pt.x - active.x;
				const dy = pt.y - active.y;
				const lx = dx * cos - dy * sin;
				const ly = dx * sin + dy * cos;

				const U = uRef.current;
				const canvas = canvasRef.current;
				const canvasW = canvas?.width ?? 10000;
				const canvasH = canvas?.height ?? 10000;
				const lw = Math.max(1 * U, (active.strokeWidth || active.size || 2) * U);
				const halfLw = lw / 2;

				let propW = Math.max(10 * U, Math.abs(lx) * 2);
				let propH = Math.max(10 * U, Math.abs(ly) * 2);

				const maxProjW = Math.max(1, Math.min(active.x, canvasW - active.x) - halfLw);
				const maxProjH = Math.max(1, Math.min(active.y, canvasH - active.y) - halfLw);

				let curProjW: number;
				let curProjH: number;

				if (active.shapeType === 'circle') {
					const rx = propW / 2;
					const ry = propH / 2;
					const rCos = Math.cos(rot);
					const rSin = Math.sin(rot);
					curProjW = Math.sqrt((rx * rCos) ** 2 + (ry * rSin) ** 2);
					curProjH = Math.sqrt((rx * rSin) ** 2 + (ry * rCos) ** 2);
				} else {
					const absCos = Math.abs(Math.cos(rot));
					const absSin = Math.abs(Math.sin(rot));
					curProjW = (propW / 2) * absCos + (propH / 2) * absSin;
					curProjH = (propW / 2) * absSin + (propH / 2) * absCos;
				}

				const scaleFactor = Math.min(
					1,
					maxProjW / Math.max(1, curProjW),
					maxProjH / Math.max(1, curProjH),
				);
				propW *= scaleFactor;
				propH *= scaleFactor;

				active.width = Math.max(6, Math.round(propW / U));
				active.height = Math.max(6, Math.round(propH / U));

				const layer = layersRef.current.find((l) => l.type === 'stamp' && l.id === active.id);
				if (layer && layer.type === 'stamp') {
					layer.stamp = active;
				}
				render();
				return;
			}

			if (isDraggingResizeRef.current) {
				// For arrows, move tail (left) or head (right) directly without changing stroke width
				if (active.shapeType === 'arrow') {
					dragMovedRef.current = true;
					const canvas = canvasRef.current;
					const canvasW = canvas?.width ?? 10000;
					const canvasH = canvas?.height ?? 10000;
					const U = uRef.current;
					const lw = Math.max(1 * U, (active.strokeWidth || active.size || 2) * U);
					const halfLw = lw / 2;

					if (isDraggingResizeRef.current === 'left') {
						const head = { x: active.endX ?? active.x, y: active.endY ?? active.y };
						const clampedTailX = Math.max(halfLw, Math.min(canvasW - halfLw, pt.x));
						const clampedTailY = Math.max(halfLw, Math.min(canvasH - halfLw, pt.y));
						active.x = clampedTailX;
						active.y = clampedTailY;
						const clampedHead = clampArrowHead(
							{ x: clampedTailX, y: clampedTailY },
							head,
							lw,
							canvasW,
							canvasH,
						);
						active.endX = clampedHead.x;
						active.endY = clampedHead.y;
					} else {
						const clampedHead = clampArrowHead(
							{ x: active.x, y: active.y },
							pt,
							lw,
							canvasW,
							canvasH,
						);
						active.endX = clampedHead.x;
						active.endY = clampedHead.y;
					}
					const layer = layersRef.current.find(
						(l) => l.type === 'stamp' && l.id === active.id,
					);
					if (layer && layer.type === 'stamp') {
						layer.stamp = active;
					}
					render();
					return;
				}

				const currentDist = Math.abs(pt.x - active.x);
				const startDist = resizeStartDistRef.current;
				const ratio = currentDist / startDist;
				const newCalculatedSize = Math.max(
					1,
					Math.min(100, Math.round(resizeStartSizeRef.current * ratio)),
				);

				const canvas = canvasRef.current;
				const ctx = canvas?.getContext('2d');
				let finalSize = newCalculatedSize;

				if (ctx && canvas) {
					const canvasW = canvas.width;
					const canvasH = canvas.height;

					// Check whether stamp/drawing bounding box fits within canvas bounds
					const doesFit = (s: number) => {
						const testStamp: StampItem = { ...active, size: s };
						const box = calculateStampBox(testStamp, uRef.current, ctx);
						return (
							box.x >= 0 &&
							box.x + box.w <= canvasW &&
							box.y >= 0 &&
							box.y + box.h <= canvasH
						);
					};

					if (finalSize > active.size && !doesFit(finalSize)) {
						let low = active.size;
						let high = finalSize;
						let best = active.size;
						while (low <= high) {
							const mid = Math.floor((low + high) / 2);
							if (doesFit(mid)) {
								best = mid;
								low = mid + 1;
							} else {
								high = mid - 1;
							}
						}
						finalSize = best;
					}
				}

				if (finalSize !== active.size) {
					dragMovedRef.current = true;
					// Bring resized stamp to top of layer stack
					const idx = layersRef.current.findIndex(
						(l) => l.type === 'stamp' && l.id === active.id,
					);
					if (idx !== -1 && idx !== layersRef.current.length - 1) {
						const [layer] = layersRef.current.splice(idx, 1);
						layersRef.current.push(layer);
					}
					const sIdx = stampsListRef.current.findIndex((s) => s.id === active.id);
					if (sIdx !== -1 && sIdx !== stampsListRef.current.length - 1) {
						const [st] = stampsListRef.current.splice(sIdx, 1);
						stampsListRef.current.push(st);
					}

					active.size = newCalculatedSize;
					if (active.shapeType === 'rect') {
						active.width = Math.max(4, Math.round(resizeStartWidthRef.current * ratio));
						active.height = Math.max(4, Math.round(resizeStartHeightRef.current * ratio));
					} else if (active.shapeType === 'circle') {
						const s = Math.max(4, Math.round(resizeStartWidthRef.current * ratio));
						active.width = s;
						active.height = s;
					}
					const canvas = canvasRef.current;
					const ctx = canvas?.getContext('2d');
					if (ctx) {
						const clamped = clampStampPosition(active.x, active.y, active, uRef.current, ctx);
						active.x = clamped.x;
						active.y = clamped.y;
					}
					const layer = layersRef.current.find(
						(l) => l.type === 'stamp' && l.id === active.id,
					);
					if (layer && layer.type === 'stamp') {
						layer.stamp = active;
					}
					onChangeSize?.(newCalculatedSize);
					render();
				}
				return;
			}

			if ((isDraggingHandleRef.current || isDraggingStampRef.current) && !dragMovedRef.current) {
				const start = dragStartPtRef.current;
				if (
					start &&
					//! Поріг у екранних px: canvas px ділимо на canvas px per CSS px (а не на U)
					(Math.hypot(pt.x - start.x, pt.y - start.y) * scaleRef.current) /
						getPixelsPerCssPixel() <
						DRAG_SLOP
				) {
					return;
				}
				dragMovedRef.current = true;
				// Bring dragged stamp to top of layer stack
				const idx = layersRef.current.findIndex(
					(l) => l.type === 'stamp' && l.id === active.id,
				);
				if (idx !== -1 && idx !== layersRef.current.length - 1) {
					const [layer] = layersRef.current.splice(idx, 1);
					layersRef.current.push(layer);
				}
				const sIdx = stampsListRef.current.findIndex((s) => s.id === active.id);
				if (sIdx !== -1 && sIdx !== stampsListRef.current.length - 1) {
					const [st] = stampsListRef.current.splice(sIdx, 1);
					stampsListRef.current.push(st);
				}

				const canvas = canvasRef.current;
				const ctx = canvas?.getContext('2d');
				if (isDraggingHandleRef.current && ctx) {
					const h = getHandleCoords(active, uRef.current, ctx);
					dragOffsetRef.current = { x: pt.x - h.x, y: pt.y - h.y };
				} else {
					dragOffsetRef.current = { x: pt.x - active.x, y: pt.y - active.y };
				}
			}

			if (isDraggingHandleRef.current) {
				const canvas = canvasRef.current;
				const ctx = canvas?.getContext('2d');
				if (ctx) {
					// Shift stamp by handle drag delta and clamp within canvas boundaries
					const h = getHandleCoords(active, uRef.current, ctx);
					const dx = pt.x - dragOffsetRef.current.x - h.x;
					const dy = pt.y - dragOffsetRef.current.y - h.y;
					let targetX = active.x + dx;
					let targetY = active.y + dy;
					const snapY = rulersSnap
						? getClosestRulerY(targetY, rulersListRef.current, 16 * uRef.current)
						: null;
					if (snapY !== null) {
						targetY = snapY;
					}
					if (rulersSnapItems) {
						const { snappedX, guide } = getStampItemHorizontalSnap(
							targetX,
							targetY,
							active,
							stampsListRef.current,
							rulersListRef.current,
							uRef.current,
							ctx,
						);
						targetX = snappedX;
						activeSnapGuideRef.current = guide;
					} else {
						activeSnapGuideRef.current = null;
					}
					const clamped = clampStampPosition(targetX, targetY, active, uRef.current, ctx);
					const shiftX = clamped.x - active.x;
					const shiftY = clamped.y - active.y;
					active.x = clamped.x;
					active.y = clamped.y;
					if (
						active.shapeType === 'arrow' &&
						active.endX !== undefined &&
						active.endY !== undefined
					) {
						active.endX += shiftX;
						active.endY += shiftY;
					}
					const layer = layersRef.current.find(
						(l) => l.type === 'stamp' && l.id === active.id,
					);
					if (layer && layer.type === 'stamp') {
						layer.stamp = active;
					}
					render();
				}
			} else if (isDraggingStampRef.current) {
				const canvas = canvasRef.current;
				const ctx = canvas?.getContext('2d');
				if (ctx) {
					let targetX = pt.x - dragOffsetRef.current.x;
					let targetY = pt.y - dragOffsetRef.current.y;
					const snapY = rulersSnap
						? getClosestRulerY(targetY, rulersListRef.current, 16 * uRef.current)
						: null;
					if (snapY !== null) {
						targetY = snapY;
					}
					if (rulersSnapItems) {
						const { snappedX, guide } = getStampItemHorizontalSnap(
							targetX,
							targetY,
							active,
							stampsListRef.current,
							rulersListRef.current,
							uRef.current,
							ctx,
						);
						targetX = snappedX;
						activeSnapGuideRef.current = guide;
					} else {
						activeSnapGuideRef.current = null;
					}
					const clamped = clampStampPosition(targetX, targetY, active, uRef.current, ctx);
					const shiftX = clamped.x - active.x;
					const shiftY = clamped.y - active.y;
					active.x = clamped.x;
					active.y = clamped.y;
					if (
						active.shapeType === 'arrow' &&
						active.endX !== undefined &&
						active.endY !== undefined
					) {
						active.endX += shiftX;
						active.endY += shiftY;
					}
					const layer = layersRef.current.find(
						(l) => l.type === 'stamp' && l.id === active.id,
					);
					if (layer && layer.type === 'stamp') {
						layer.stamp = active;
					}
					render();
				}
			}
		},
		[getPixelsPerCssPixel, onChangeSize, render, rulersSnap, rulersSnapItems],
	);

	const pointerDown = useCallback(
		(pt: Point) => {
			if (currentMode === 'ruler') {
				// Auto-enable rulers if editing in ruler mode while hidden (UX-8)
				if (!rulersVisible) {
					onEnableRulers?.();
					onNotify('Відображення лінійок увімкнено');
				}

				// 0. Trash button click on active ruler
				if (activeRulerIdRef.current) {
					const activeRuler = rulersListRef.current.find(
						(r) => r.id === activeRulerIdRef.current,
					);
					if (activeRuler && isPointInRulerDelete(pt, activeRuler, uRef.current)) {
						rulersListRef.current = rulersListRef.current.filter(
							(r) => r.id !== activeRuler.id,
						);
						activeRulerIdRef.current = null;
						isDraggingRulerRef.current = false;
						saveHistory();
						scheduleRender();
						onRulersCountChange?.(rulersListRef.current.length);
						return;
					}
				}

				// 1. Click near existing ruler to activate and drag it
				const nearRuler = findRulerNearPoint(pt, rulersListRef.current, uRef.current);
				if (nearRuler) {
					activeRulerIdRef.current = nearRuler.id;
					isDraggingRulerRef.current = true;
					dragMovedRef.current = false;
					dragOffsetRef.current = { x: 0, y: pt.y - nearRuler.y };
					if (rulersAttachContent) {
						if (rulersLockEqualDistance) {
							draggedStampIdsRef.current = stampsListRef.current
								.filter((s) =>
									rulersListRef.current.some((r) =>
										isStampAttachedToRuler(s, r, rulersListRef.current, uRef.current),
									),
								)
								.map((s) => s.id);
						} else {
							draggedStampIdsRef.current = stampsListRef.current
								.filter((s) =>
									isStampAttachedToRuler(
										s,
										nearRuler,
										rulersListRef.current,
										uRef.current,
									),
								)
								.map((s) => s.id);
						}
					} else {
						draggedStampIdsRef.current = [];
					}
					scheduleRender();
					return;
				}

				// 2. Click empty canvas -> create new ruler
				const newRuler: RulerItem = {
					id: `ruler_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
					y: pt.y,
				};
				rulersListRef.current.push(newRuler);
				activeRulerIdRef.current = newRuler.id;
				isDraggingRulerRef.current = true;
				dragMovedRef.current = false;
				dragOffsetRef.current = { x: 0, y: 0 };
				draggedStampIdsRef.current = [];

				if (rulersLockEqualDistance && rulersListRef.current.length >= 3) {
					// Automatically redistribute rulers evenly when equal-distance lock is enabled
					const sorted = [...rulersListRef.current].sort((a, b) => a.y - b.y);
					const top = sorted[0].y;
					const bottom = sorted[sorted.length - 1].y;
					const totalDist = bottom - top;
					if (totalDist > 0) {
						const step = totalDist / (sorted.length - 1);
						sorted.forEach((r, idx) => {
							r.y = Math.round(top + idx * step);
						});
					}
				}

				onRulersCountChange?.(rulersListRef.current.length);
				saveHistory();
				scheduleRender();
				return;
			}

			if (currentMode === 'stamp' || currentMode === 'select') {
				placeStamp(pt);
				return;
			}

			commitActiveStamp();
			isDrawingRef.current = true;
			lastCoordsRef.current = pt;

			// A pencil stroke needs a stroke layer above any previously placed stamps.
			// The eraser works on all layers, so it never creates an (empty) one
			if (currentMode === 'pencil') {
				const lastLayer = layersRef.current[layersRef.current.length - 1];
				if (lastLayer && lastLayer.type === 'stroke') {
					activeStrokeCanvasRef.current = lastLayer.canvas;
				} else {
					const canvas = canvasRef.current;
					const newCanvas = createLayerCanvas(canvas?.width ?? 0, canvas?.height ?? 0);
					layersRef.current.push(
						createStrokeLayer(
							`stroke_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
							newCanvas,
							[],
							erasersRef.current,
						),
					);
					activeStrokeCanvasRef.current = newCanvas;
				}
			}

			const snapY = rulersSnap
				? getClosestRulerY(pt.y, rulersListRef.current, 14 * uRef.current)
				: null;
			const finalPt = snapY !== null ? { x: pt.x, y: snapY } : pt;

			const isEraser = currentMode === 'eraser';
			if (isEraser) {
				cursorPosRef.current = finalPt;
			} else {
				smoothPosRef.current = { ...finalPt };
				lastMidRef.current = { ...finalPt };
			}

			// Start recording the stroke as data; the canvas keeps being drawn incrementally for speed
			strokeDraftRef.current = {
				id: `stroke_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
				kind: isEraser ? 'eraser' : 'pencil',
				color: mainColor,
				width: (isEraser ? currentSize * 1.5 : currentSize) * uRef.current,
				seq: strokeSeqRef.current++,
				points: [finalPt.x, finalPt.y],
			};

			drawPencilStroke(finalPt.x, finalPt.y, finalPt.x, finalPt.y);
		},
		[
			commitActiveStamp,
			currentMode,
			currentSize,
			drawPencilStroke,
			mainColor,
			onNotify,
			placeStamp,
			rulersAttachContent,
			rulersLockEqualDistance,
			rulersSnap,
			rulersVisible,
			saveHistory,
			scheduleRender,
		],
	);

	const pointerMove = useCallback(
		(pt: Point) => {
			if (currentMode === 'ruler') {
				if (isDraggingRulerRef.current && activeRulerIdRef.current) {
					const canvas = canvasRef.current;
					if (!canvas) return;
					const ruler = rulersListRef.current.find((r) => r.id === activeRulerIdRef.current);
					if (ruler) {
						const prevY = ruler.y;
						const newY = Math.max(0, Math.min(canvas.height, pt.y - dragOffsetRef.current.y));
						const dy = newY - prevY;
						if (dy !== 0) {
							dragMovedRef.current = true;

							if (rulersLockEqualDistance && rulersListRef.current.length >= 3) {
								const sorted = [...rulersListRef.current].sort((a, b) => a.y - b.y);
								const isTop = ruler.id === sorted[0].id;
								const isBottom = ruler.id === sorted[sorted.length - 1].id;

								if (isTop || isBottom) {
									// Dragging an outer ruler: intermediate rulers adjust automatically to maintain equal spacing
									ruler.y = newY;
									const currentSorted = [...rulersListRef.current].sort(
										(a, b) => a.y - b.y,
									);
									const topY = currentSorted[0].y;
									const bottomY = currentSorted[currentSorted.length - 1].y;
									const totalDist = bottomY - topY;
									const step = totalDist / (currentSorted.length - 1);

									currentSorted.forEach((r, idx) => {
										if (idx === 0 || idx === currentSorted.length - 1) return;
										const targetY = Math.round(topY + idx * step);
										const deltaY = targetY - r.y;
										if (rulersAttachContent && deltaY !== 0) {
											stampsListRef.current.forEach((st) => {
												if (
													isStampAttachedToRuler(st, r, currentSorted, uRef.current)
												) {
													st.y += deltaY;
												}
											});
											if (
												activeStampRef.current &&
												isStampAttachedToRuler(
													activeStampRef.current,
													r,
													currentSorted,
													uRef.current,
												)
											) {
												activeStampRef.current.y += deltaY;
											}
										}
										r.y = targetY;
									});
								} else {
									// Dragging an inner ruler: all rulers translate together with locked spacing
									rulersListRef.current.forEach((r) => {
										if (r.id === ruler.id) {
											r.y = newY;
										} else {
											r.y = Math.max(0, Math.min(canvas.height, r.y + dy));
										}
									});
									if (rulersAttachContent && draggedStampIdsRef.current.length > 0) {
										const ctx = canvas.getContext('2d');
										for (const st of stampsListRef.current) {
											if (draggedStampIdsRef.current.includes(st.id)) {
												st.y += dy;
												if (ctx) {
													const clamped = clampStampPosition(
														st.x,
														st.y,
														st,
														uRef.current,
														ctx,
													);
													st.x = clamped.x;
													st.y = clamped.y;
												}
											}
										}
										if (
											activeStampRef.current &&
											draggedStampIdsRef.current.includes(activeStampRef.current.id)
										) {
											activeStampRef.current.y += dy;
											if (ctx) {
												const clamped = clampStampPosition(
													activeStampRef.current.x,
													activeStampRef.current.y,
													activeStampRef.current,
													uRef.current,
													ctx,
												);
												activeStampRef.current.x = clamped.x;
												activeStampRef.current.y = clamped.y;
											}
										}
									}
								}
							} else {
								// Standard free movement of a single ruler
								ruler.y = newY;
								if (rulersAttachContent && draggedStampIdsRef.current.length > 0) {
									const ctx = canvas.getContext('2d');
									for (const st of stampsListRef.current) {
										if (draggedStampIdsRef.current.includes(st.id)) {
											st.y += dy;
											if (ctx) {
												const clamped = clampStampPosition(
													st.x,
													st.y,
													st,
													uRef.current,
													ctx,
												);
												st.x = clamped.x;
												st.y = clamped.y;
											}
										}
									}
									if (
										activeStampRef.current &&
										draggedStampIdsRef.current.includes(activeStampRef.current.id)
									) {
										activeStampRef.current.y += dy;
										if (ctx) {
											const clamped = clampStampPosition(
												activeStampRef.current.x,
												activeStampRef.current.y,
												activeStampRef.current,
												uRef.current,
												ctx,
											);
											activeStampRef.current.x = clamped.x;
											activeStampRef.current.y = clamped.y;
										}
									}
								}
							}
							scheduleRender();
						}
					}
				}
				return;
			}

			if (isDrawingRef.current) {
				const snapY = rulersSnap
					? getClosestRulerY(pt.y, rulersListRef.current, 14 * uRef.current)
					: null;
				const finalPt = snapY !== null ? { x: pt.x, y: snapY } : pt;

				if (currentMode === 'eraser') {
					cursorPosRef.current = finalPt;
				}
				if (currentMode === 'pencil' && smoothPosRef.current) {
					strokeSmooth(finalPt);
				} else if (lastCoordsRef.current) {
					drawPencilStroke(
						lastCoordsRef.current.x,
						lastCoordsRef.current.y,
						finalPt.x,
						finalPt.y,
					);
					strokeDraftRef.current?.points.push(finalPt.x, finalPt.y);
				}
				lastCoordsRef.current = finalPt;
			} else if (currentMode === 'stamp' || currentMode === 'select') {
				// 0. Area selection (marquee rectangle or lasso)
				if (isAreaSelectingRef.current) {
					dragMovedRef.current = true;
					const shape = selectionShape || 'rect';
					if (shape === 'lasso') {
						areaSelectPointsRef.current.push(pt);
					} else {
						const start = areaSelectPointsRef.current[0] || pt;
						areaSelectPointsRef.current = [start, pt];
					}
					scheduleRender();
					return;
				}

				// 0.1. Move multi-selected stamps together as a rigid block
				if (isDraggingMultiRef.current) {
					dragMovedRef.current = true;
					const start = multiDragStartPtRef.current;
					if (start) {
						const rawDx = pt.x - start.x;
						const rawDy = pt.y - start.y;

						const { dx: clampedDx, dy: clampedDy } = clampGroupDelta(
							rawDx,
							rawDy,
							multiDragOffsetsRef.current,
						);

						multiDragOffsetsRef.current.forEach(({ id, x, y, endX, endY }) => {
							const st = stampsListRef.current.find((s) => s.id === id);
							if (!st) return;
							st.x = x + clampedDx;
							st.y = y + clampedDy;
							if (st.shapeType === 'arrow' && endX !== undefined && endY !== undefined) {
								st.endX = endX + clampedDx;
								st.endY = endY + clampedDy;
							}
						});
						scheduleRender();
					}
					return;
				}

				if (isCreatingShapeRef.current && activeStampRef.current && shapeStartPtRef.current) {
					const active = activeStampRef.current;
					const p1 = shapeStartPtRef.current;
					const shape = active.shapeType || 'rect';
					dragMovedRef.current = true;

					const canvas = canvasRef.current;
					const canvasW = canvas?.width ?? 10000;
					const canvasH = canvas?.height ?? 10000;
					const U = uRef.current;
					const lw = Math.max(1 * U, (active.strokeWidth || active.size || currentSize) * U);
					const halfLw = lw / 2;

					if (shape === 'arrow') {
						const clampedHead = clampArrowHead(p1, pt, lw, canvasW, canvasH);
						active.endX = clampedHead.x;
						active.endY = clampedHead.y;
					} else if (shape === 'rect' || shape === 'circle') {
						const clampedPtX = Math.max(halfLw, Math.min(canvasW - halfLw, pt.x));
						const clampedPtY = Math.max(halfLw, Math.min(canvasH - halfLw, pt.y));
						active.x = (p1.x + clampedPtX) / 2;
						active.y = (p1.y + clampedPtY) / 2;
						active.width = Math.max(4, Math.abs(clampedPtX - p1.x) / U);
						active.height = Math.max(4, Math.abs(clampedPtY - p1.y) / U);
					}
					scheduleRender();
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
			currentSize,
			drawPencilStroke,
			moveActive,
			rulersAttachContent,
			rulersLockEqualDistance,
			rulersSnap,
			scheduleRender,
			selectionShape,
			strokeSmooth,
		],
	);

	const pointerUp = useCallback(() => {
		if (isDraggingRulerRef.current) {
			isDraggingRulerRef.current = false;
			draggedStampIdsRef.current = [];
			if (dragMovedRef.current) {
				saveHistory();
			}
			return;
		}

		// Finish area selection (marquee rectangle or lasso)
		if (isAreaSelectingRef.current) {
			isAreaSelectingRef.current = false;
			const pts = [...areaSelectPointsRef.current];
			areaSelectPointsRef.current = [];

			const shape = selectionShape || 'rect';
			const mode = selectionMode || 'inside';
			let isDrag = false;
			if (pts.length >= 2) {
				const start = pts[0];
				const end = pts[pts.length - 1];
				if (
					Math.hypot(end.x - start.x, end.y - start.y) >= 6 * uRef.current ||
					(shape === 'lasso' && pts.length > 5)
				) {
					isDrag = true;
				}
			}

			if (isDrag) {
				const canvas = canvasRef.current;
				const ctx = canvas?.getContext('2d');
				if (ctx) {
					const matchedIds: string[] = [];
					stampsListRef.current.forEach((st) => {
						// Respect active category filter in selection mode
						if (
							selectFilterCategory !== 'all' &&
							getStampCategory(st) !== selectFilterCategory
						) {
							return;
						}
						if (isStampInSelection(st, shape, mode, pts, uRef.current, ctx)) {
							matchedIds.push(st.id);
						}
					});

					selectedStampIdsRef.current = matchedIds;
					onSelectedCountChange?.(matchedIds.length);

					if (matchedIds.length === 1) {
						const single = stampsListRef.current.find((s) => s.id === matchedIds[0]);
						if (single) {
							commitActiveStamp(false);
							activeStampRef.current = single;
							activeOrigRef.current = JSON.stringify(single);
							onSelectStamp(single);
						}
					} else {
						commitActiveStamp(false);
					}
				}
			} else {
				// Simple click without drag clears any active selection
				selectedStampIdsRef.current = [];
				onSelectedCountChange?.(0);
				commitActiveStamp(false);
			}

			dragMovedRef.current = false;
			scheduleRender();
			return;
		}

		// Finish multi-selection group drag
		if (isDraggingMultiRef.current) {
			isDraggingMultiRef.current = false;
			multiDragStartPtRef.current = null;
			multiDragOffsetsRef.current = [];
			if (dragMovedRef.current) {
				dragMovedRef.current = false;
				saveHistory();
			}
			scheduleRender();
			return;
		}

		if (isCreatingShapeRef.current) {
			isCreatingShapeRef.current = false;
			const active = activeStampRef.current;
			if (active && shapeStartPtRef.current) {
				const p1 = shapeStartPtRef.current;
				const U = uRef.current;
				const shape = active.shapeType || 'rect';

				const isArrow = shape === 'arrow';
				const arrowDist = isArrow
					? Math.hypot((active.endX ?? p1.x) - p1.x, (active.endY ?? p1.y) - p1.y)
					: 0;
				const shapeW = (active.width || 0) * U;
				const shapeH = (active.height || 0) * U;
				const isTiny = isArrow ? arrowDist < 8 * U : Math.max(shapeW, shapeH) < 8 * U;

				// If user clicked without dragging, clone previous shape preset or apply default dimensions
				if (isTiny) {
					const preset = lastShapePresetsRef.current[shape];
					if (shape === 'arrow') {
						const dx = preset?.dx ?? 80 * U;
						const dy = preset?.dy ?? 0;
						active.x = p1.x;
						active.y = p1.y;
						active.endX = p1.x + dx;
						active.endY = p1.y + dy;
					} else if (shape === 'rect') {
						active.x = p1.x;
						active.y = p1.y;
						active.width = preset?.width ?? 80;
						active.height = preset?.height ?? 50;
						active.rotation = preset?.rotation ?? 0;
					} else if (shape === 'circle') {
						active.x = p1.x;
						active.y = p1.y;
						active.width = preset?.width ?? 60;
						active.height = preset?.height ?? 60;
						active.rotation = preset?.rotation ?? 0;
					}
					if (preset) {
						active.strokeWidth = preset.strokeWidth;
						active.size = preset.strokeWidth;
						active.mainColor = preset.mainColor;
						active.strokeColor = preset.strokeColor;
					} else {
						active.size = currentSize;
						active.strokeWidth = currentSize;
					}
				} else {
					active.size = currentSize;
					active.strokeWidth = currentSize;
				}

				// Update preset for subsequent shape creation/cloning
				lastShapePresetsRef.current[shape] = buildShapePreset(active, currentSize);

				const canvas = canvasRef.current;
				const ctx = canvas?.getContext('2d');
				if (ctx) {
					const clamped = clampStampPosition(active.x, active.y, active, U, ctx);
					const shiftX = clamped.x - active.x;
					const shiftY = clamped.y - active.y;
					active.x = clamped.x;
					active.y = clamped.y;
					if (
						active.shapeType === 'arrow' &&
						active.endX !== undefined &&
						active.endY !== undefined
					) {
						active.endX += shiftX;
						active.endY += shiftY;
					}
				}

				activeOrigRef.current = JSON.stringify(active);
				saveHistory();
				render();
				onSelectStamp(active);
			}
			shapeStartPtRef.current = null;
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
			}, 1000);
			return;
		}

		if (isDrawingRef.current) {
			if (
				currentMode === 'pencil' &&
				smoothPosRef.current &&
				lastCoordsRef.current &&
				lastMidRef.current
			) {
				quadSegment(lastMidRef.current, smoothPosRef.current, lastCoordsRef.current);
				// The last raw pointer position closes the curve, as in `getStrokeShape`
				strokeDraftRef.current?.points.push(lastCoordsRef.current.x, lastCoordsRef.current.y);
			}
			isDrawingRef.current = false;
			lastCoordsRef.current = null;
			smoothPosRef.current = null;
			lastMidRef.current = null;
			dragMovedRef.current = false;
			commitStrokeDraft();
			saveHistory();
		} else if (dragMovedRef.current) {
			dragMovedRef.current = false;
			saveHistory();
		}
		isDraggingStampRef.current = false;
		isDraggingHandleRef.current = false;
		isDraggingResizeRef.current = null;
		isDraggingRotateRef.current = false;
		isDraggingCornerRef.current = null;
		if (activeSnapGuideRef.current) {
			activeSnapGuideRef.current = null;
			render();
		}
	}, [
		commitActiveStamp,
		commitStrokeDraft,
		currentMode,
		currentSize,
		finalizeDrawingStamp,
		onNotify,
		onSelectStamp,
		onSelectedCountChange,
		quadSegment,
		render,
		saveHistory,
		scheduleRender,
		selectionMode,
		selectionShape,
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
					drawStamp(layer.stamp, false, expCtx, uRef.current, false, false);
				}
			});
		}

		if (
			activeStampRef.current &&
			!layersRef.current.some((l) => l.type === 'stamp' && l.id === activeStampRef.current?.id)
		) {
			drawStamp(activeStampRef.current, false, expCtx, uRef.current, false, false);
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
				id:
					currentProjectIdRef.current ||
					`proj_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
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
				rulers: JSON.parse(JSON.stringify(rulersListRef.current)),
				width: canvas.width,
				height: canvas.height,
				cssW: parseFloat(canvas.style.width) || canvas.width,
				cssH: parseFloat(canvas.style.height) || canvas.height,
				unitScale: uRef.current,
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
					bgctx.drawImage(bgImg, 0, 0);
					// Already encoded: no need to encode the background again on the next autosave
					bgDataUrlRef.current = project.bgDataUrl;
				}
			} else {
				currentImageRef.current = null;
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

			//! Растр штрихів відновлюємо з даних: кожен шар перемальовується один раз при відкритті
			const restoredLayers: EditorLayer[] = [];
			if (!source.layers.some((l) => l.type === 'stroke' && l.id === 'base')) {
				restoredLayers.push(createStrokeLayer('base', base, [], source.erasers));
			}
			for (const l of source.layers) {
				if (l.type === 'stamp') {
					restoredLayers.push({
						type: 'stamp',
						id: l.id,
						stamp: JSON.parse(JSON.stringify(l.stamp)),
					});
					continue;
				}
				const layerCanvas = l.id === 'base' ? base : createLayerCanvas(base.width, base.height);
				const layerCtx = layerCanvas.getContext('2d');
				if (layerCtx) {
					replayStrokes(
						layerCtx,
						layerCanvas.width,
						layerCanvas.height,
						l.strokes,
						source.erasers,
					);
				}
				restoredLayers.push(createStrokeLayer(l.id, layerCanvas, l.strokes, source.erasers));
			}
			layersRef.current = restoredLayers;
			erasersRef.current = source.erasers;
			strokeSeqRef.current = getNextStrokeSeq(
				source.erasers,
				...restoredLayers.flatMap((l) => (l.type === 'stroke' ? [l.strokes] : [])),
			);
			stampsListRef.current = restoredLayers
				.filter((l): l is StampLayer => l.type === 'stamp')
				.map((l) => l.stamp);

			activeStrokeCanvasRef.current = base;
			rulersListRef.current = JSON.parse(JSON.stringify(source.rulers));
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
				stamps: stampsListRef.current,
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

	// Attach stageRef imperative handle
	useEffect(() => {
		stageRef.current = {
			createBlank,
			loadImage,
			clear: clearCanvas,
			reset: resetCanvas,
			clearRulers,
			undo: handleUndo,
			redo: handleRedo,
			distributeRulers: () => distributeRulers(true),
			getRulersCount: () => rulersListRef.current.length,
			commitActiveStamp,
			duplicateActiveStamp,
			finalizeDrawingStamp,
			fitToScreen: resetTransform,
			nudgeSelection,
			deleteSelectedStamps,
			clearSelection,
			syncCategorySizes,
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
		};
	}, [
		buildExportCanvas,
		clearCanvas,
		resetCanvas,
		clearRulers,
		clearSelection,
		commitActiveStamp,
		createBlank,
		deleteSelectedStamps,
		distributeRulers,
		duplicateActiveStamp,
		finalizeDrawingStamp,
		handleRedo,
		handleUndo,
		loadImage,
		nudgeSelection,
		loadProject,
		onContentChange,
		onNotify,
		prepareExport,
		render,
		resetTransform,
		rulersAttachContent,
		saveHistory,
		saveHistoryIfChanged,
		serializeProject,
		stageRef,
		syncCategorySizes,
	]);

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

	// Filter out non-matching selections when category filter changes in 'select' mode
	useEffect(() => {
		if (currentMode === 'select' && selectFilterCategory !== 'all') {
			if (
				activeStampRef.current &&
				getStampCategory(activeStampRef.current) !== selectFilterCategory
			) {
				commitActiveStamp(false);
			}
			if (selectedStampIdsRef.current.length > 0) {
				const filtered = selectedStampIdsRef.current.filter((id) => {
					const s = stampsListRef.current.find((item) => item.id === id);
					return s && getStampCategory(s) === selectFilterCategory;
				});
				if (filtered.length !== selectedStampIdsRef.current.length) {
					selectedStampIdsRef.current = filtered;
					onSelectedCountChange?.(filtered.length);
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

	// Native gesture listeners on container
	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;

		const flushPending = () => {
			if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
			if (pendingStartRef.current) {
				const c = pendingStartRef.current;
				pendingStartRef.current = null;
				pointerDown(c);
			}
		};

		const cancelPending = () => {
			if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
			pendingStartRef.current = null;
		};

		const getTouchStats = (a: Touch, b: Touch) => {
			return {
				dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
				center: { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 },
			};
		};

		const onTouchStart = (e: TouchEvent) => {
			ignoreMouseDownRef.current = true;
			if (e.touches.length === 2) {
				cancelPending();
				if (isDrawingRef.current) pointerUp();
				isMultiTouchRef.current = true;
				isDrawingRef.current = false;
				isDraggingStampRef.current = false;
				isDraggingHandleRef.current = false;
				isDraggingResizeRef.current = null;
				isDraggingRotateRef.current = false;
				isDraggingCornerRef.current = null;
				isDraggingRulerRef.current = false;

				const a = e.touches[0];
				const b = e.touches[1];
				const s = getTouchStats(a, b);
				initialPinchDistRef.current = s.dist;
				startScaleRef.current = scaleRef.current;

				const canvas = canvasRef.current;
				if (canvas) {
					const cr = canvas.getBoundingClientRect();
					pinchFocalRef.current = {
						x: (s.center.x - cr.left) / scaleRef.current,
						y: (s.center.y - cr.top) / scaleRef.current,
						baseLeft: cr.left - panRef.current.x,
						baseTop: cr.top - panRef.current.y,
					};
				}
			} else if (e.touches.length === 1 && !isMultiTouchRef.current) {
				if (e.target instanceof Element && e.target.closest('#placeholder button')) return;
				if (!hasCanvas) createBlank();
				const t = e.touches[0];
				const now = Date.now();
				if (
					isDoubleTap(lastTouchTapRef.current, {
						time: now,
						x: t.clientX,
						y: t.clientY,
					})
				) {
					if (scaleRef.current !== 1 || panRef.current.x !== 0 || panRef.current.y !== 0) {
						resetTransform();
						cancelPending();
						lastTouchTapRef.current = null;
						return;
					}
				}
				lastTouchTapRef.current = { time: now, x: t.clientX, y: t.clientY };
				cancelPending();
				pendingStartRef.current = getCanvasCoords(t.clientX, t.clientY);
				pendingClientRef.current = { x: t.clientX, y: t.clientY };
				pendingTimerRef.current = setTimeout(flushPending, 90);
			}
		};

		const onTouchMove = (e: TouchEvent) => {
			e.preventDefault();
			if (e.touches.length >= 2 && isMultiTouchRef.current) {
				const a = e.touches[0];
				const b = e.touches[1];
				const s = getTouchStats(a, b);

				if (initialPinchDistRef.current > 0 && pinchFocalRef.current) {
					const ns = Math.min(
						Math.max(
							MIN_SCALE,
							(startScaleRef.current * s.dist) / initialPinchDistRef.current,
						),
						MAX_SCALE,
					);
					const focal = pinchFocalRef.current;

					panRef.current = {
						x: s.center.x - focal.x * ns - focal.baseLeft,
						y: s.center.y - focal.y * ns - focal.baseTop,
					};
					scaleRef.current = ns;
					applyTransform();
					reportScale();
				}
			} else if (e.touches.length === 1 && !isMultiTouchRef.current) {
				const t = e.touches[0];
				if (pendingStartRef.current && pendingClientRef.current) {
					if (
						Math.hypot(
							t.clientX - pendingClientRef.current.x,
							t.clientY - pendingClientRef.current.y,
						) < 6
					) {
						return;
					}
					flushPending();
				}
				pointerMove(getCanvasCoords(t.clientX, t.clientY));
			}
		};

		const onTouchEnd = (e: TouchEvent) => {
			if (e.touches.length < 2) {
				isMultiTouchRef.current = false;
				pinchFocalRef.current = null;
			}
			if (e.touches.length === 0) {
				flushPending();
				pointerUp();
				if (cursorPosRef.current) {
					cursorPosRef.current = null;
					render();
				}
				setTimeout(() => {
					ignoreMouseDownRef.current = false;
				}, 400);
			}
		};

		// Pointer events for robust middle-click drag across browsers
		const onPointerDown = (e: PointerEvent) => {
			const isMiddleClick = e.button === 1 || e.buttons === 4;
			const isSpaceClick =
				isSpacePressedRef.current && (e.button === 0 || (e.buttons & 1) !== 0);
			if (isMiddleClick || isSpaceClick) {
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
			}
		};

		const onPointerMove = (e: PointerEvent) => {
			if (isPanningRef.current) {
				panRef.current = {
					x: panStartRef.current.panX + (e.clientX - panStartRef.current.clientX),
					y: panStartRef.current.panY + (e.clientY - panStartRef.current.clientY),
				};
				applyTransform();
			}
		};

		const onPointerUp = (e: PointerEvent) => {
			if (isPanningRef.current) {
				isPanningRef.current = false;
				container.style.cursor = isSpacePressedRef.current ? 'grab' : '';
				try {
					container.releasePointerCapture(e.pointerId);
				} catch {
					// Ignore
				}
			}
		};

		const onMouseDown = (e: MouseEvent) => {
			const isMiddleClick = e.button === 1 || (e.buttons & 4) !== 0;
			const isSpaceClick =
				isSpacePressedRef.current && (e.button === 0 || (e.buttons & 1) !== 0);
			if (isMiddleClick || isSpaceClick) {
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
				return;
			}
			if (ignoreMouseDownRef.current) return;
			if (e.button !== 0) return;
			if (e.target instanceof Element && e.target.closest('#placeholder button')) return;
			if (!hasCanvas) createBlank();
			pointerDown(getCanvasCoords(e.clientX, e.clientY));
		};

		const onMouseMove = (e: MouseEvent) => {
			if (isPanningRef.current) {
				panRef.current = {
					x: panStartRef.current.panX + (e.clientX - panStartRef.current.clientX),
					y: panStartRef.current.panY + (e.clientY - panStartRef.current.clientY),
				};
				applyTransform();
				return;
			}
			if (ignoreMouseDownRef.current) return;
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
		};

		const onMouseUp = (e: MouseEvent) => {
			if (isPanningRef.current) {
				const isMiddleOrSpace = e.button === 1 || (e.buttons & 4) === 0 || e.button === 0;
				if (isMiddleOrSpace) {
					isPanningRef.current = false;
					container.style.cursor = isSpacePressedRef.current ? 'grab' : '';
					return;
				}
			}
			if (!ignoreMouseDownRef.current && e.button === 0) {
				pointerUp();
			}
		};

		const onPointerUpGlobal = () => {
			if (isPanningRef.current) {
				isPanningRef.current = false;
				container.style.cursor = isSpacePressedRef.current ? 'grab' : '';
			}
		};

		const onWindowBlur = () => {
			isSpacePressedRef.current = false;
			if (isPanningRef.current) {
				isPanningRef.current = false;
			}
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

			//! Pinch-to-zoom на тачпаді або Ctrl+Wheel масштабує полотно відносно курсора
			if (e.ctrlKey) {
				const zoom = computeZoomAtPoint({
					currentScale: scaleRef.current,
					currentPan: panRef.current,
					cursorClient: { x: e.clientX, y: e.clientY },
					canvasBoundingRect: canvas.getBoundingClientRect(),
					deltaY: e.deltaY,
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
				//! Двопальцевий скрол на тачпаді / звичайне коліщатко без Ctrl панорамує полотно
				panRef.current = {
					x: panRef.current.x - e.deltaX,
					y: panRef.current.y - e.deltaY,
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
		container.addEventListener('pointercancel', onPointerUp);
		container.addEventListener('touchstart', onTouchStart, { passive: false });
		container.addEventListener('touchmove', onTouchMove, { passive: false });
		container.addEventListener('touchend', onTouchEnd);
		container.addEventListener('mousedown', onMouseDown);
		window.addEventListener('mousemove', onMouseMove);
		window.addEventListener('mouseup', onMouseUp);
		window.addEventListener('pointerup', onPointerUpGlobal);
		window.addEventListener('blur', onWindowBlur);
		window.addEventListener('keydown', onKeyDown);
		window.addEventListener('keyup', onKeyUp);
		container.addEventListener('mouseleave', onMouseLeave);
		container.addEventListener('wheel', onWheel, { passive: false });
		container.addEventListener('auxclick', onAuxClick);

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
			container.removeEventListener('pointerdown', onPointerDown);
			container.removeEventListener('pointermove', onPointerMove);
			container.removeEventListener('pointerup', onPointerUp);
			container.removeEventListener('pointercancel', onPointerUp);
			container.removeEventListener('touchstart', onTouchStart);
			container.removeEventListener('touchmove', onTouchMove);
			container.removeEventListener('touchend', onTouchEnd);
			container.removeEventListener('mousedown', onMouseDown);
			window.removeEventListener('mousemove', onMouseMove);
			window.removeEventListener('mouseup', onMouseUp);
			window.removeEventListener('pointerup', onPointerUpGlobal);
			window.removeEventListener('blur', onWindowBlur);
			container.removeEventListener('mouseleave', onMouseLeave);
			container.removeEventListener('wheel', onWheel);
			container.removeEventListener('auxclick', onAuxClick);
		};
	}, [
		applyTransform,
		createBlank,
		currentMode,
		getCanvasCoords,
		hasCanvas,
		pointerDown,
		pointerMove,
		pointerUp,
		render,
		reportScale,
	]);

	return (
		<Box component="main" id="canvas-container" ref={containerRef}>
			<Box id="placeholder" className={clsx(hasCanvas && 'hidden')}>
				<Box className={classes.logoBox}>
					<BrandLogo size="xl" showBadge={true} showText={true} />
				</Box>
				<h2>Нотний редактор</h2>
				<p>Створіть чистий білий аркуш або відкрийте фото чи партитуру для розмітки</p>
				<button
					id="btn-create-blank"
					type="button"
					className="btn-primary"
					onClick={createBlank}
				>
					<FilePlus className="icon" />
					<span>Новий білий аркуш</span>
				</button>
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
