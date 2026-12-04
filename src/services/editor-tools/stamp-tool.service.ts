import { DRAG_SLOP } from '@/constants/editor.constants';
import {
	buildShapePreset,
	clampArrowHead,
	isPointInCornerResizeHandle,
	ShapePreset,
} from '@/helpers/geometry.helpers';
import { createId } from '@/helpers/id.helpers';
import { getClosestRulerY } from '@/helpers/ruler.helpers';
import { extractStampsFromLayers, LayerState } from '@/helpers/stroke-layers.helpers';
import { getStampCategory } from '@/helpers/stamp.helpers';
import {
	calculateStampBox,
	clampStampPosition,
	getHandleCoords,
	getStampItemHorizontalSnap,
	isPointInDelete,
	isPointInHandle,
	isPointInResizeHandle,
	isPointInRotateHandle,
	isPointInStamp,
	isPointInStampBounds,
} from '@/services/canvas-renderer.service';
import {
	Point,
	RulerItem,
	SelectFilterCategory,
	ShapeType,
	SnapGuide,
	StampCategory,
	StampItem,
	StampMeasureContext,
	ToolMode,
	isShapeStamp,
} from '@/types/editor.types';

export type CornerResizePosition = 'tl' | 'tr' | 'br' | 'bl';
export type ResizeSide = 'left' | 'right';

export interface StampToolContext<TCanvas = HTMLCanvasElement> {
	currentMode: ToolMode;
	stampCategory?: StampCategory;
	selectedShape?: ShapeType;
	selectFilterCategory?: SelectFilterCategory;
	deleteBtnOn?: boolean;
	resizeHandlesOn?: boolean;
	rulersSnap?: boolean;
	rulersSnapItems?: boolean;
	drawDuplicateMode?: boolean;
	activeStampText?: string;
	stampBadgeMode?: boolean;
	isAutoCountMode?: boolean;
	currentAutoCountIndex?: number;
	currentAutoCountSeqId?: string;
	currentSize: number;
	mainColor: string;
	strokeColor: string;
	u: number;
	scale: number;
	pixelsPerCssPixel: number;
	canvasWidth: number;
	canvasHeight: number;
	measureCtx: StampMeasureContext | null;
	layers: LayerState<TCanvas>[];
	rulers: RulerItem[];
	// State
	activeStamp: StampItem | null;
	activeOrig: string;
	dragStartPt: Point | null;
	dragOffset: Point;
	dragMoved: boolean;
	isDraggingStamp: boolean;
	isDraggingHandle: boolean;
	isDraggingResize: ResizeSide | null;
	isDraggingRotate: boolean;
	isDraggingCorner: CornerResizePosition | null;
	rotateStartAngle: number;
	rotateInitialAngle: number;
	resizeStartSize: number;
	resizeStartDist: number;
	resizeStartWidth: number;
	resizeStartHeight: number;
	activeSnapGuide: SnapGuide | null;
	isDrawingStamp: boolean;
	currentDrawingPath: Point[];
	accumulatedDrawingPaths: Point[][];
	selectedStampIds: Set<string>;
	lastShapePresets: Record<ShapeType, ShapePreset | null>;
	// Callbacks
	commitActiveStamp: (save?: boolean) => void;
	deleteActiveStamp: () => void;
	onSelectStamp: (stamp: StampItem) => void;
	onSelectedCountChange?: (count: number) => void;
	onAdvanceAutoCount?: () => void;
	onChangeSize?: (size: number) => void;
	onDrawingPendingChange?: (pending: boolean) => void;
	saveHistory: () => void;
	render: () => void;
	scheduleRender: () => void;
}

/**
 * Handles pointer down for stamp operations (active handles, existing stamp selection, drawing stamps, or new stamp creation).
 * Returns true if handled.
 */
export function onStampDown(pt: Point, ctx: StampToolContext): boolean {
	ctx.dragStartPt = pt;
	ctx.dragMoved = false;

	const measureCtx = ctx.measureCtx;
	if (!measureCtx) return false;

	// Deselect active stamp in 'stamp' mode if it belongs to a different category or shape type
	if (ctx.currentMode === 'stamp' && ctx.activeStamp) {
		if (
			getStampCategory(ctx.activeStamp) !== ctx.stampCategory ||
			(ctx.stampCategory === 'shapes' &&
				(ctx.activeStamp.shapeType || 'rect') !== ctx.selectedShape)
		) {
			ctx.commitActiveStamp(false);
		}
	}

	// Deselect active stamp in 'select' mode if it does not match active filter
	if (
		ctx.currentMode === 'select' &&
		ctx.selectFilterCategory !== 'all' &&
		ctx.selectFilterCategory !== undefined &&
		ctx.activeStamp &&
		getStampCategory(ctx.activeStamp) !== ctx.selectFilterCategory
	) {
		ctx.commitActiveStamp(false);
	}

	const active = ctx.activeStamp;

	// 0. Trash button click on active stamp
	if (active && ctx.deleteBtnOn && isPointInDelete(pt, active, ctx.u, measureCtx)) {
		ctx.deleteActiveStamp();
		return true;
	}

	// 0.05. Rotate handle click on active shape
	if (active && isPointInRotateHandle(pt, active, ctx.u, measureCtx)) {
		ctx.isDraggingRotate = true;
		ctx.rotateStartAngle = Math.atan2(pt.y - active.y, pt.x - active.x);
		ctx.rotateInitialAngle = active.rotation || 0;
		return true;
	}

	// 0.08. Corner resize handle click on active shape (rect / circle)
	if (active && ctx.resizeHandlesOn && isShapeStamp(active) && active.shapeType !== 'arrow') {
		const corner = isPointInCornerResizeHandle(pt, active, ctx.u);
		if (corner) {
			ctx.isDraggingCorner = corner;
			ctx.dragStartPt = pt;
			return true;
		}
	}

	// 0.1. Resize handle click on active stamp (left or right)
	if (active && ctx.resizeHandlesOn) {
		const resizeSide = isPointInResizeHandle(pt, active, ctx.u, measureCtx);
		if (resizeSide) {
			ctx.isDraggingResize = resizeSide;
			ctx.resizeStartSize = active.size;
			ctx.resizeStartDist = Math.max(10 * ctx.u, Math.abs(pt.x - active.x));
			ctx.resizeStartWidth = active.width || active.size * 2;
			ctx.resizeStartHeight = active.height || active.size * 1.5;
			return true;
		}
	}

	// 1. Handle drag on active stamp
	if (active && isPointInHandle(pt, active, ctx.u, measureCtx)) {
		ctx.isDraggingHandle = true;
		const h = getHandleCoords(active, ctx.u, measureCtx);
		ctx.dragOffset = { x: pt.x - h.x, y: pt.y - h.y };
		return true;
	}

	//! Режим штампа лише ставить: дотик по тілу будь-якого штампа ставить новий, а не виділяє
	//! чи тягне. Щойно поставлений штамп тягнеться, поки палець не відпущено (isDraggingStamp
	//! вмикає крок 5), після цього — лише ручкою переміщення
	const canPickExisting = ctx.currentMode !== 'stamp';

	// 2. Drag active stamp by body or bounding box
	if (
		canPickExisting &&
		active &&
		(isPointInStamp(pt, active, ctx.u, measureCtx) ||
			isPointInStampBounds(pt, active, ctx.u, measureCtx))
	) {
		ctx.isDraggingStamp = true;
		ctx.dragOffset = { x: pt.x - active.x, y: pt.y - active.y };
		return true;
	}

	// 3. Selection of existing stamps from top to bottom
	for (let i = ctx.layers.length - 1; canPickExisting && i >= 0; i--) {
		const l = ctx.layers[i];
		if (l.type === 'stamp') {
			if (isPointInStamp(pt, l.stamp, ctx.u, measureCtx)) {
				if (
					ctx.currentMode === 'select' &&
					ctx.selectFilterCategory !== 'all' &&
					ctx.selectFilterCategory !== undefined &&
					getStampCategory(l.stamp) !== ctx.selectFilterCategory
				) {
					continue;
				}

				ctx.commitActiveStamp(false);
				const selected = l.stamp;
				ctx.selectedStampIds = new Set([selected.id]);
				ctx.onSelectedCountChange?.(1);

				if (isShapeStamp(selected)) {
					const shapeT = selected.shapeType || 'rect';
					ctx.lastShapePresets[shapeT] = buildShapePreset(selected, ctx.currentSize);
				}
				ctx.activeStamp = selected;
				ctx.activeOrig = JSON.stringify(selected);

				ctx.onSelectStamp(selected);
				ctx.isDraggingStamp = true;
				ctx.dragOffset = { x: pt.x - selected.x, y: pt.y - selected.y };
				ctx.render();
				return true;
			}
		}
	}

	// In select mode, clicking empty space was handled prior to onStampDown or returns false
	if (ctx.currentMode === 'select') {
		return false;
	}

	// 4. Freehand drawing stamp category
	if (ctx.stampCategory === 'draw') {
		if (ctx.drawDuplicateMode && active && active.isDrawing) {
			ctx.commitActiveStamp(false);
			const snapY = ctx.rulersSnap ? getClosestRulerY(pt.y, ctx.rulers, 16 * ctx.u) : null;
			const finalY = snapY !== null ? snapY : pt.y;

			const clonedPaths = active.paths
				? active.paths.map((p) => ({
						points: p.points.map((pth) => ({ ...pth })),
					}))
				: undefined;

			let finalX = pt.x;
			if (ctx.rulersSnapItems) {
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
					extractStampsFromLayers(ctx.layers),
					ctx.rulers,
					ctx.u,
					measureCtx,
				);
				finalX = snappedX;
				ctx.activeSnapGuide = guide;
			} else {
				ctx.activeSnapGuide = null;
			}

			const cloned: StampItem = {
				...active,
				id: createId('draw'),
				x: finalX,
				y: finalY,
				paths: clonedPaths,
				rawBounds: active.rawBounds ? { ...active.rawBounds } : undefined,
			};

			const clamped = clampStampPosition(cloned.x, cloned.y, cloned, ctx.u, measureCtx);
			cloned.x = clamped.x;
			cloned.y = clamped.y;

			ctx.layers.push({
				type: 'stamp',
				id: cloned.id,
				stamp: cloned,
			});

			ctx.activeStamp = cloned;
			ctx.activeOrig = JSON.stringify(cloned);
			ctx.isDraggingStamp = true;
			ctx.dragOffset = { x: 0, y: 0 };

			ctx.saveHistory();
			ctx.render();
			ctx.onSelectStamp(cloned);
			return true;
		}

		ctx.commitActiveStamp(false);
		ctx.isDrawingStamp = true;
		ctx.currentDrawingPath = [pt];
		ctx.scheduleRender();
		return true;
	}

	// 5. Create new stamp at clicked position
	ctx.commitActiveStamp(false);
	const stampText = ctx.activeStampText ?? '';
	if (!stampText.trim()) {
		return false;
	}

	const snapY = ctx.rulersSnap ? getClosestRulerY(pt.y, ctx.rulers, 16 * ctx.u) : null;
	const finalY = snapY !== null ? snapY : pt.y;

	let finalX = pt.x;
	if (ctx.rulersSnapItems) {
		const tempNewStamp: StampItem = {
			id: 'temp_new_snap',
			x: pt.x,
			y: finalY,
			size: ctx.currentSize,
			category: ctx.stampCategory || 'custom',
			text: stampText,
			mainColor: ctx.mainColor,
			strokeColor: ctx.strokeColor,
			badgeMode: ctx.stampBadgeMode,
		};
		const { snappedX, guide } = getStampItemHorizontalSnap(
			pt.x,
			finalY,
			tempNewStamp,
			extractStampsFromLayers(ctx.layers),
			ctx.rulers,
			ctx.u,
			measureCtx,
		);
		finalX = snappedX;
		ctx.activeSnapGuide = guide;
	} else {
		ctx.activeSnapGuide = null;
	}

	const isAuto = Boolean(ctx.isAutoCountMode && ctx.stampCategory === 'count');

	const newStamp: StampItem = {
		id: createId('stamp'),
		x: finalX,
		y: finalY,
		size: ctx.currentSize,
		category: ctx.stampCategory || 'custom',
		text: stampText,
		mainColor: ctx.mainColor,
		strokeColor: ctx.strokeColor,
		badgeMode: ctx.stampBadgeMode,
		isAutoCount: isAuto,
		autoCountIndex: isAuto ? ctx.currentAutoCountIndex : undefined,
		autoCountSeqId: isAuto ? ctx.currentAutoCountSeqId : undefined,
	};

	const clamped = clampStampPosition(newStamp.x, newStamp.y, newStamp, ctx.u, measureCtx);
	newStamp.x = clamped.x;
	newStamp.y = clamped.y;
	ctx.activeStamp = newStamp;
	ctx.activeOrig = JSON.stringify(newStamp);
	ctx.layers.push({
		type: 'stamp',
		id: newStamp.id,
		stamp: newStamp,
	});
	ctx.isDraggingStamp = true;
	ctx.dragMoved = false;
	ctx.dragOffset = { x: 0, y: 0 };
	if (isAuto) {
		ctx.onAdvanceAutoCount?.();
	}
	ctx.saveHistory();
	ctx.render();
	return true;
}

/**
 * Handles pointer move for active stamp dragging, rotating, and resizing.
 */
export function onStampMove(pt: Point, ctx: StampToolContext): boolean {
	const active = ctx.activeStamp;
	if (!active || !ctx.measureCtx) return false;

	const measureCtx = ctx.measureCtx;

	// 0. Rotate shape around its center
	if (ctx.isDraggingRotate) {
		ctx.dragMoved = true;
		const currentAngle = Math.atan2(pt.y - active.y, pt.x - active.x);
		const delta = currentAngle - ctx.rotateStartAngle;
		let angle = ctx.rotateInitialAngle + delta;
		// Magnetic snap to cardinal angles
		const snapAngles = [0, Math.PI / 2, Math.PI, -Math.PI / 2, -Math.PI, Math.PI * 2];
		for (const sa of snapAngles) {
			if (Math.abs(angle - sa) < (5 * Math.PI) / 180) {
				angle = sa;
				break;
			}
		}
		active.rotation = angle;
		const clamped = clampStampPosition(active.x, active.y, active, ctx.u, measureCtx);
		active.x = clamped.x;
		active.y = clamped.y;
		const layer = ctx.layers.find((l) => l.type === 'stamp' && l.id === active.id);
		if (layer && layer.type === 'stamp') {
			layer.stamp = active;
		}
		ctx.render();
		return true;
	}

	// 0.1. Resize shape via corner handles without altering stroke width
	if (ctx.isDraggingCorner) {
		ctx.dragMoved = true;
		const rot = active.rotation || 0;
		const cos = Math.cos(-rot);
		const sin = Math.sin(-rot);
		const dx = pt.x - active.x;
		const dy = pt.y - active.y;
		const lx = dx * cos - dy * sin;
		const ly = dx * sin + dy * cos;

		const U = ctx.u;
		const canvasW = ctx.canvasWidth;
		const canvasH = ctx.canvasHeight;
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

		const layer = ctx.layers.find((l) => l.type === 'stamp' && l.id === active.id);
		if (layer && layer.type === 'stamp') {
			layer.stamp = active;
		}
		ctx.render();
		return true;
	}

	// 0.2. Resize handle
	if (ctx.isDraggingResize) {
		if (active.shapeType === 'arrow') {
			ctx.dragMoved = true;
			const canvasW = ctx.canvasWidth;
			const canvasH = ctx.canvasHeight;
			const U = ctx.u;
			const lw = Math.max(1 * U, (active.strokeWidth || active.size || 2) * U);
			const halfLw = lw / 2;

			if (ctx.isDraggingResize === 'left') {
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
			const layer = ctx.layers.find((l) => l.type === 'stamp' && l.id === active.id);
			if (layer && layer.type === 'stamp') {
				layer.stamp = active;
			}
			ctx.render();
			return true;
		}

		const currentDist = Math.abs(pt.x - active.x);
		const startDist = ctx.resizeStartDist;
		const ratio = currentDist / startDist;
		const newCalculatedSize = Math.max(1, Math.min(100, Math.round(ctx.resizeStartSize * ratio)));

		let finalSize = newCalculatedSize;
		const canvasW = ctx.canvasWidth;
		const canvasH = ctx.canvasHeight;

		const doesFit = (s: number) => {
			const testStamp: StampItem = { ...active, size: s };
			const box = calculateStampBox(testStamp, ctx.u, measureCtx);
			return box.x >= 0 && box.x + box.w <= canvasW && box.y >= 0 && box.y + box.h <= canvasH;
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

		if (finalSize !== active.size) {
			ctx.dragMoved = true;
			const idx = ctx.layers.findIndex((l) => l.type === 'stamp' && l.id === active.id);
			if (idx !== -1 && idx !== ctx.layers.length - 1) {
				const [layer] = ctx.layers.splice(idx, 1);
				ctx.layers.push(layer);
			}

			active.size = newCalculatedSize;
			if (active.shapeType === 'rect') {
				active.width = Math.max(4, Math.round(ctx.resizeStartWidth * ratio));
				active.height = Math.max(4, Math.round(ctx.resizeStartHeight * ratio));
			} else if (active.shapeType === 'circle') {
				const s = Math.max(4, Math.round(ctx.resizeStartWidth * ratio));
				active.width = s;
				active.height = s;
			}
			const clamped = clampStampPosition(active.x, active.y, active, ctx.u, measureCtx);
			active.x = clamped.x;
			active.y = clamped.y;
			const layer = ctx.layers.find((l) => l.type === 'stamp' && l.id === active.id);
			if (layer && layer.type === 'stamp') {
				layer.stamp = active;
			}
			ctx.onChangeSize?.(newCalculatedSize);
			ctx.render();
		}
		return true;
	}

	// Drag threshold for body or handle drag
	if ((ctx.isDraggingHandle || ctx.isDraggingStamp) && !ctx.dragMoved) {
		const start = ctx.dragStartPt;
		if (
			start &&
			(Math.hypot(pt.x - start.x, pt.y - start.y) * ctx.scale) / ctx.pixelsPerCssPixel <
				DRAG_SLOP
		) {
			return true;
		}
		ctx.dragMoved = true;
		const idx = ctx.layers.findIndex((l) => l.type === 'stamp' && l.id === active.id);
		if (idx !== -1 && idx !== ctx.layers.length - 1) {
			const [layer] = ctx.layers.splice(idx, 1);
			ctx.layers.push(layer);
		}

		if (ctx.isDraggingHandle) {
			const h = getHandleCoords(active, ctx.u, measureCtx);
			ctx.dragOffset = { x: pt.x - h.x, y: pt.y - h.y };
		} else {
			ctx.dragOffset = { x: pt.x - active.x, y: pt.y - active.y };
		}
	}

	// 1. Handle drag
	if (ctx.isDraggingHandle) {
		const h = getHandleCoords(active, ctx.u, measureCtx);
		const dx = pt.x - ctx.dragOffset.x - h.x;
		const dy = pt.y - ctx.dragOffset.y - h.y;
		let targetX = active.x + dx;
		let targetY = active.y + dy;
		const snapY = ctx.rulersSnap ? getClosestRulerY(targetY, ctx.rulers, 16 * ctx.u) : null;
		if (snapY !== null) {
			targetY = snapY;
		}
		if (ctx.rulersSnapItems) {
			const { snappedX, guide } = getStampItemHorizontalSnap(
				targetX,
				targetY,
				active,
				extractStampsFromLayers(ctx.layers),
				ctx.rulers,
				ctx.u,
				measureCtx,
			);
			targetX = snappedX;
			ctx.activeSnapGuide = guide;
		} else {
			ctx.activeSnapGuide = null;
		}
		const clamped = clampStampPosition(targetX, targetY, active, ctx.u, measureCtx);
		const shiftX = clamped.x - active.x;
		const shiftY = clamped.y - active.y;
		active.x = clamped.x;
		active.y = clamped.y;
		if (active.shapeType === 'arrow' && active.endX !== undefined && active.endY !== undefined) {
			active.endX += shiftX;
			active.endY += shiftY;
		}
		const layer = ctx.layers.find((l) => l.type === 'stamp' && l.id === active.id);
		if (layer && layer.type === 'stamp') {
			layer.stamp = active;
		}
		ctx.render();
		return true;
	}

	// 2. Stamp body drag
	if (ctx.isDraggingStamp) {
		let targetX = pt.x - ctx.dragOffset.x;
		let targetY = pt.y - ctx.dragOffset.y;
		const snapY = ctx.rulersSnap ? getClosestRulerY(targetY, ctx.rulers, 16 * ctx.u) : null;
		if (snapY !== null) {
			targetY = snapY;
		}
		if (ctx.rulersSnapItems) {
			const { snappedX, guide } = getStampItemHorizontalSnap(
				targetX,
				targetY,
				active,
				extractStampsFromLayers(ctx.layers),
				ctx.rulers,
				ctx.u,
				measureCtx,
			);
			targetX = snappedX;
			ctx.activeSnapGuide = guide;
		} else {
			ctx.activeSnapGuide = null;
		}
		const clamped = clampStampPosition(targetX, targetY, active, ctx.u, measureCtx);
		const shiftX = clamped.x - active.x;
		const shiftY = clamped.y - active.y;
		active.x = clamped.x;
		active.y = clamped.y;
		if (active.shapeType === 'arrow' && active.endX !== undefined && active.endY !== undefined) {
			active.endX += shiftX;
			active.endY += shiftY;
		}
		const layer = ctx.layers.find((l) => l.type === 'stamp' && l.id === active.id);
		if (layer && layer.type === 'stamp') {
			layer.stamp = active;
		}
		ctx.render();
		return true;
	}

	return false;
}

/**
 * Handles pointer up for stamp dragging and drawing stamps.
 */
export function onStampUp(ctx: StampToolContext): void {
	if (ctx.isDrawingStamp) {
		ctx.isDrawingStamp = false;
		if (ctx.currentDrawingPath.length > 0) {
			ctx.accumulatedDrawingPaths.push([...ctx.currentDrawingPath]);
			ctx.currentDrawingPath = [];
		}
		ctx.scheduleRender();
	}

	if (ctx.isDraggingStamp) {
		ctx.isDraggingStamp = false;
		if (ctx.dragMoved) {
			ctx.saveHistory();
		}
	}
	ctx.isDraggingHandle = false;
	ctx.isDraggingResize = null;
	ctx.isDraggingRotate = false;
	ctx.isDraggingCorner = null;
	if (ctx.activeSnapGuide) {
		ctx.activeSnapGuide = null;
		ctx.render();
	}
}

/**
 * Cancels active stamp interactions (called on interruption or gesture).
 */
export function onStampCancel(ctx: StampToolContext): void {
	if (ctx.isDrawingStamp) {
		ctx.isDrawingStamp = false;
		ctx.currentDrawingPath = [];
	}
	if (ctx.isDraggingStamp) {
		ctx.isDraggingStamp = false;
		if (ctx.dragMoved) {
			ctx.saveHistory();
		}
	}
	ctx.isDraggingHandle = false;
	ctx.isDraggingResize = null;
	ctx.isDraggingRotate = false;
	ctx.isDraggingCorner = null;
	if (ctx.activeSnapGuide) {
		ctx.activeSnapGuide = null;
	}
}
