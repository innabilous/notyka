import { DRAG_SLOP } from '@/constants/editor.constants';
import {
	clampArrowHead,
	ShapePreset,
	snapRightAngle,
	snapToSquare,
} from '@/helpers/geometry.helpers';
import { createId } from '@/helpers/id.helpers';
import { getClosestRulerY } from '@/helpers/ruler.helpers';
import { extractStampsFromLayers, LayerState } from '@/helpers/stroke-layers.helpers';
import { getStampCategory } from '@/helpers/stamp.helpers';
import {
	calculateStampBox,
	clampStampPosition,
	getStampItemHorizontalSnap,
	isPointInStamp,
} from '@/services/canvas-renderer.service';
import {
	FrameCorner,
	getFrameAnchor,
	getFrameCorner,
	getScreenTopLeftCorner,
	oppositeCorner,
	getItemBounds,
	getItemHandles,
	HandleView,
	hitItemHandle,
	ItemHandleKind,
	resizesFromCorner,
} from '@/services/item-handles.service';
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

export type CornerResizePosition = FrameCorner;

/** A touch on a placed stamp in the stamp tool: a tap places a stamp, a long press edits it */
export interface PendingPress {
	pt: Point;
	stampId: string;
}

/** How long a finger must rest on a stamp to pick it for editing */
export const LONG_PRESS_MS = 450;
export type ResizeSide = 'left' | 'right';

export interface StampToolContext<TCanvas = HTMLCanvasElement> {
	currentMode: ToolMode;
	stampCategory?: StampCategory;
	selectedShape?: ShapeType;
	selectFilterCategory?: SelectFilterCategory;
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
	/** Stamp tool: handles of the active stamp are shown only on request (189) */
	handlesShown: boolean;
	pendingPress: PendingPress | null;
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
 * Whether the active item shows its handles. In the stamp tool a placed note shows only its frame,
 * so the handles do not cover the place for the next one; shapes and drawings keep them
 */
export function shouldShowItemHandles(
	item: StampItem,
	ctx: Pick<StampToolContext, 'currentMode' | 'handlesShown'>,
): boolean {
	return (
		ctx.currentMode !== 'stamp' ||
		ctx.handlesShown ||
		isShapeStamp(item) ||
		Boolean(item.isDrawing)
	);
}

/** Long press finished on a placed stamp: it becomes the active one, with handles */
export function activatePressedStamp(ctx: StampToolContext): boolean {
	const press = ctx.pendingPress;
	ctx.pendingPress = null;
	if (!press) return false;
	const layer = ctx.layers.find((l) => l.type === 'stamp' && l.id === press.stampId);
	if (!layer || layer.type !== 'stamp') return false;
	ctx.commitActiveStamp(false);
	ctx.activeStamp = layer.stamp;
	ctx.activeOrig = JSON.stringify(layer.stamp);
	ctx.handlesShown = true;
	ctx.onSelectStamp(layer.stamp);
	ctx.render();
	return true;
}

export function getHandleView(ctx: StampToolContext): HandleView {
	return {
		canvasPxPerScreenPx: ctx.scale > 0 ? ctx.pixelsPerCssPixel / ctx.scale : 1,
		canvasWidth: ctx.canvasWidth,
		canvasHeight: ctx.canvasHeight,
	};
}

function startHandleDrag(
	kind: ItemHandleKind,
	pt: Point,
	active: StampItem,
	ctx: StampToolContext,
): void {
	if (kind === 'move') {
		ctx.isDraggingHandle = true;
		ctx.dragOffset = { x: pt.x - active.x, y: pt.y - active.y };
		return;
	}
	if (kind === 'rotate') {
		ctx.isDraggingRotate = true;
		ctx.rotateStartAngle = Math.atan2(pt.y - active.y, pt.x - active.x);
		ctx.rotateInitialAngle = active.rotation || 0;
		return;
	}
	if (kind === 'arrow-start' || kind === 'arrow-end') {
		ctx.isDraggingResize = kind === 'arrow-start' ? 'left' : 'right';
		// The handle sits beyond the tip; keep that gap while dragging so the end does not jump
		const end =
			kind === 'arrow-start'
				? { x: active.x, y: active.y }
				: { x: active.endX ?? active.x, y: active.endY ?? active.y };
		ctx.dragOffset = { x: pt.x - end.x, y: pt.y - end.y };
		return;
	}
	// Items scale evenly, keeping their form. Music symbols scale around the centre (a note stays
	// on its staff line); text, drawings and shapes keep their top-left corner in place. The ratio
	// is measured from the grab point, so nothing jumps
	const measureCtx = ctx.measureCtx;
	const origin =
		resizesFromCorner(active) && measureCtx
			? getFrameAnchor(active, ctx.u, measureCtx)
			: { x: active.x, y: active.y };
	ctx.dragOffset = origin;
	ctx.resizeStartSize = active.size;
	ctx.resizeStartDist = Math.max(10 * ctx.u, Math.hypot(pt.x - origin.x, pt.y - origin.y));
	ctx.resizeStartWidth = active.width || active.size * 2;
	ctx.resizeStartHeight =
		active.height || (active.shapeType === 'circle' ? active.size * 2 : active.size * 1.5);
	if (isShapeStamp(active)) {
		//! Фігура масштабується пропорційно, без зміни форми і без зміни товщини лінії
		//! Тягнемо кут, протилежний до того, що на екрані зліва зверху (з урахуванням повороту)
		ctx.isDraggingCorner = measureCtx
			? oppositeCorner(getScreenTopLeftCorner(active, ctx.u, measureCtx))
			: 'br';
		return;
	}
	ctx.isDraggingResize = 'right';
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

	// 1. Handles of the active item (move, resize, rotate, arrow ends)
	//! Усі ручки тепер з одного джерела (item-handles.service): однакові для всіх типів,
	//! розміри в CSS px
	if (active && shouldShowItemHandles(active, ctx)) {
		const handle = hitItemHandle(
			pt,
			getItemHandles(active, ctx.u, measureCtx, getHandleView(ctx)),
		);
		if (handle) {
			if (handle.kind === 'delete') {
				ctx.deleteActiveStamp();
				//! Після видалення canvas-stage копіює стан назад: без цього видалений штамп
				//! знову ставав активним і «воскресав»
				ctx.activeStamp = null;
				ctx.activeOrig = '';
				ctx.selectedStampIds.clear();
			} else {
				startHandleDrag(handle.kind, pt, active, ctx);
			}
			return true;
		}
	}

	//! Дотик по тілу елемента ніколи не виділяє й не тягне його тут: у штампі він ставить новий
	//! штамп, у «Вибір» дотик виділяє після відпускання (select-tool), а тягнуть лише ручкою

	// In select mode, clicking empty space was handled prior to onStampDown or returns false
	if (ctx.currentMode === 'select') {
		return false;
	}

	//! Дотик по штампу в рамці показує або ховає його ручки, а не ставить новий поверх (189).
	//! Дотик по іншому штампу чекає: коротко — новий штамп, довго — редагувати цей
	if (ctx.stampCategory !== 'draw' && ctx.stampCategory !== 'shapes') {
		if (active && !isShapeStamp(active) && isPointInStamp(pt, active, ctx.u, measureCtx)) {
			ctx.handlesShown = !ctx.handlesShown;
			ctx.render();
			return true;
		}
		const stamps = extractStampsFromLayers(ctx.layers);
		for (let i = stamps.length - 1; i >= 0; i--) {
			const st = stamps[i];
			if (st !== active && !st.isDrawing && isPointInStamp(pt, st, ctx.u, measureCtx)) {
				ctx.pendingPress = { pt, stampId: st.id };
				return true;
			}
		}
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

		//! commitActiveStamp завершує і малюнок, що ще збирається, тож кожна лінія ставала окремим
		//! малюнком. Завершуємо лише справжній активний штамп
		if (ctx.activeStamp) {
			ctx.commitActiveStamp(false);
		}
		ctx.isDrawingStamp = true;
		ctx.currentDrawingPath = [pt];
		ctx.scheduleRender();
		return true;
	}

	// 5. Create new stamp at clicked position
	return placeNewStamp(pt, ctx, measureCtx);
}

/** Places a new stamp of the current kind at `pt`; it stays in its frame, handles hidden */
function placeNewStamp(pt: Point, ctx: StampToolContext, measureCtx: StampMeasureContext): boolean {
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
	ctx.handlesShown = false;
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
	// A finger that slides off a placed stamp places a new one there and drags it, as on empty space
	const press = ctx.pendingPress;
	if (press && ctx.measureCtx) {
		const moved =
			(Math.hypot(pt.x - press.pt.x, pt.y - press.pt.y) * ctx.scale) / ctx.pixelsPerCssPixel;
		if (moved < DRAG_SLOP) return true;
		ctx.pendingPress = null;
		ctx.dragStartPt = press.pt;
		placeNewStamp(press.pt, ctx, ctx.measureCtx);
	}

	const active = ctx.activeStamp;
	if (!active || !ctx.measureCtx) return false;

	const measureCtx = ctx.measureCtx;

	// 0. Rotate shape around its center
	if (ctx.isDraggingRotate) {
		ctx.dragMoved = true;
		const currentAngle = Math.atan2(pt.y - active.y, pt.x - active.x);
		const delta = currentAngle - ctx.rotateStartAngle;
		//! Прилипання до 0/90/180/270° на будь-якому оберті (раніше лише в межах одного кола)
		const snapped = snapRightAngle(ctx.rotateInitialAngle + delta);
		// Within one turn (-180°..180°], so the stored angle does not grow with every lap
		active.rotation = Math.atan2(Math.sin(snapped), Math.cos(snapped));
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

	// 0.1. Resize a shape: width and height apart, from the anchored top-left corner, line width
	// unchanged. A nearly square size snaps to a square (a circle for an ellipse)
	if (ctx.isDraggingCorner) {
		ctx.dragMoved = true;
		const U = ctx.u;
		const anchor = ctx.dragOffset;
		const startW = ctx.resizeStartWidth;
		const startH = ctx.resizeStartHeight;
		// The finger's move in the shape's own (rotated) axes, so a turned shape grows along its sides
		const rot = active.rotation || 0;
		const grab = ctx.dragStartPt ?? pt;
		const mx = pt.x - grab.x;
		const my = pt.y - grab.y;
		const localDx = (mx * Math.cos(rot) + my * Math.sin(rot)) / U;
		const localDy = (-mx * Math.sin(rot) + my * Math.cos(rot)) / U;
		// The dragged corner of the shape's own frame decides which way each side grows
		const dragged = ctx.isDraggingCorner;
		const anchorCorner = oppositeCorner(dragged);
		const sx = dragged === 'tr' || dragged === 'br' ? 1 : -1;
		const sy = dragged === 'bl' || dragged === 'br' ? 1 : -1;
		const target = snapToSquare(
			Math.max(6, startW + sx * localDx),
			Math.max(6, startH + sy * localDy),
		);

		//! r = 0 — початковий розмір, r = 1 — розмір під пальцем
		const applyRatio = (r: number) => {
			active.width = Math.round(startW + (target.width - startW) * r);
			active.height = Math.round(startH + (target.height - startH) * r);
			//! Лівий верхній кут рамки лишається на місці
			const moved = getFrameCorner(active, U, measureCtx, anchorCorner);
			active.x += anchor.x - moved.x;
			active.y += anchor.y - moved.y;
		};
		const fitsCanvas = () => {
			const b = getItemBounds(active, U, measureCtx);
			return (
				b.minX >= 0 && b.minY >= 0 && b.maxX <= ctx.canvasWidth && b.maxY <= ctx.canvasHeight
			);
		};

		let r = 1;
		applyRatio(r);
		if (!fitsCanvas()) {
			// The largest size towards the finger that still fits the canvas
			let low = 0;
			let high = r;
			for (let i = 0; i < 14; i++) {
				r = (low + high) / 2;
				applyRatio(r);
				if (fitsCanvas()) low = r;
				else high = r;
			}
			applyRatio(low);
		}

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

			// The handle sits beyond the tip: follow the pointer minus the grab offset
			const target = { x: pt.x - ctx.dragOffset.x, y: pt.y - ctx.dragOffset.y };
			if (ctx.isDraggingResize === 'left') {
				const head = { x: active.endX ?? active.x, y: active.endY ?? active.y };
				const clampedTailX = Math.max(halfLw, Math.min(canvasW - halfLw, target.x));
				const clampedTailY = Math.max(halfLw, Math.min(canvasH - halfLw, target.y));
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
					target,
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

		const fromCorner = resizesFromCorner(active);
		const origin = fromCorner ? ctx.dragOffset : { x: active.x, y: active.y };
		const currentDist = Math.hypot(pt.x - origin.x, pt.y - origin.y);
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

			//! Було newCalculatedSize: розмір ігнорував обмеження полотна (finalSize)
			active.size = finalSize;
			if (fromCorner) {
				const moved = getFrameAnchor(active, ctx.u, measureCtx);
				active.x += ctx.dragOffset.x - moved.x;
				active.y += ctx.dragOffset.y - moved.y;
			}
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
			ctx.onChangeSize?.(finalSize);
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

		ctx.dragOffset = { x: pt.x - active.x, y: pt.y - active.y };
	}

	// 1. Move handle or body drag: the item follows the pointer by the same delta
	if (ctx.isDraggingHandle || ctx.isDraggingStamp) {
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
	// A short tap on a placed stamp still places a new stamp there
	const press = ctx.pendingPress;
	if (press && ctx.measureCtx) {
		ctx.pendingPress = null;
		placeNewStamp(press.pt, ctx, ctx.measureCtx);
	}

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
	ctx.pendingPress = null;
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
