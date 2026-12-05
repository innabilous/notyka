import {
	clampGroupDelta,
	MultiDragBoundsItem,
	shouldAddLassoPoint,
	snapRightAngle,
} from '@/helpers/geometry.helpers';
import { getStampCategory } from '@/helpers/stamp.helpers';
import {
	clampStampPosition,
	isOutlineInSelection,
	isPointInStamp,
} from '@/services/canvas-renderer.service';
import { getGroupBounds, getItemOutline } from '@/services/item-handles.service';
import {
	isShapeStamp,
	Point,
	SelectFilterCategory,
	SelectionMode,
	SelectionShape,
	StampItem,
	StampMeasureContext,
} from '@/types/editor.types';

export interface MultiDragOffsetItem extends MultiDragBoundsItem {
	id: string;
	x: number;
	y: number;
	endX?: number;
	endY?: number;
}

/** A resize or turn of a selected group, started from its handle */
export interface GroupOp {
	kind: 'resize' | 'rotate';
	/** Where the finger grabbed the handle */
	start: Point;
	/** Fixed point: the group's top-left corner for resize, its centre for a turn */
	pivot: Point;
	/** The items as they were at the grab; every move is computed from these */
	originals: StampItem[];
}

export interface SelectToolContext {
	selectionShape?: SelectionShape;
	selectionMode?: SelectionMode;
	selectFilterCategory?: SelectFilterCategory;
	u: number;
	measureCtx: StampMeasureContext | null;
	stamps: StampItem[];
	selectedStampIds: Set<string>;
	isAreaSelecting: boolean;
	areaSelectPoints: Point[];
	dragStartPt: Point | null;
	dragMoved: boolean;
	isDraggingMulti: boolean;
	multiDragStartPt: Point | null;
	multiDragOffsets: MultiDragOffsetItem[];
	activeStamp: StampItem | null;
	activeOrig: string;
	groupOp: GroupOp | null;
	canvasWidth: number;
	canvasHeight: number;
	onSelectedCountChange?: (count: number) => void;
	onSelectStamp: (stamp: StampItem) => void;
	commitActiveStamp: (save?: boolean) => void;
	saveHistory: () => void;
	scheduleRender: () => void;
}

function selectedStamps(ctx: SelectToolContext): StampItem[] {
	return ctx.stamps.filter((s) => ctx.selectedStampIds.has(s.id));
}

/**
 * Starts an operation from a handle of the selected group: move, resize or turn.
 * The group is never dragged by its body, the same as one item (181)
 */
export function startGroupHandle(
	kind: 'move' | 'resize' | 'rotate',
	pt: Point,
	ctx: SelectToolContext,
): boolean {
	const measureCtx = ctx.measureCtx;
	const group = selectedStamps(ctx);
	if (group.length < 2 || !measureCtx) return false;
	ctx.dragMoved = false;

	if (kind === 'move') {
		ctx.isDraggingMulti = true;
		ctx.multiDragStartPt = pt;
		ctx.multiDragOffsets = group.map((s) => {
			const posMin = clampStampPosition(-1e9, -1e9, s, ctx.u, measureCtx);
			const posMax = clampStampPosition(1e9, 1e9, s, ctx.u, measureCtx);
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
		return true;
	}

	const b = getGroupBounds(group, ctx.u, measureCtx);
	if (!b) return false;
	const pivot =
		kind === 'resize'
			? { x: b.minX, y: b.minY }
			: { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
	ctx.groupOp = { kind, start: pt, pivot, originals: group.map((s) => ({ ...s })) };
	return true;
}

function forEachOriginal(
	ctx: SelectToolContext,
	op: GroupOp,
	fn: (item: StampItem, orig: StampItem) => void,
): void {
	for (const orig of op.originals) {
		const item = ctx.stamps.find((s) => s.id === orig.id);
		if (item) fn(item, orig);
	}
}

/** A whole size in the panel's range, the same steps the size buttons use */
function scaleSize(size: number, r: number): number {
	return Math.max(1, Math.min(100, Math.round(size * r)));
}

/** Scales the group from its top-left corner: positions and sizes, line widths stay */
function scaleGroup(ctx: SelectToolContext, op: GroupOp, r: number): void {
	const { pivot } = op;
	forEachOriginal(ctx, op, (item, o) => {
		item.x = pivot.x + (o.x - pivot.x) * r;
		item.y = pivot.y + (o.y - pivot.y) * r;
		if (o.endX !== undefined) item.endX = pivot.x + (o.endX - pivot.x) * r;
		if (o.endY !== undefined) item.endY = pivot.y + (o.endY - pivot.y) * r;
		if (isShapeStamp(o)) {
			//! Розміри цілі: інакше панель показувала дріб на кшталт 2.80629902711482
			if (o.width !== undefined) item.width = Math.max(4, Math.round(o.width * r));
			if (o.height !== undefined) item.height = Math.max(4, Math.round(o.height * r));
			if (o.width === undefined && o.shapeType !== 'arrow') item.size = scaleSize(o.size, r);
		} else {
			item.size = scaleSize(o.size, r);
		}
	});
}

/** Turns the group around its centre; every item turns with it */
function rotateGroup(ctx: SelectToolContext, op: GroupOp, delta: number): void {
	const { pivot } = op;
	const cos = Math.cos(delta);
	const sin = Math.sin(delta);
	const turn = (x: number, y: number) => ({
		x: pivot.x + (x - pivot.x) * cos - (y - pivot.y) * sin,
		y: pivot.y + (x - pivot.x) * sin + (y - pivot.y) * cos,
	});
	forEachOriginal(ctx, op, (item, o) => {
		const p = turn(o.x, o.y);
		item.x = p.x;
		item.y = p.y;
		if (o.endX !== undefined && o.endY !== undefined) {
			const e = turn(o.endX, o.endY);
			item.endX = e.x;
			item.endY = e.y;
		}
		const angle = (o.rotation || 0) + delta;
		item.rotation = Math.atan2(Math.sin(angle), Math.cos(angle));
	});
}

function applyGroupOp(pt: Point, ctx: SelectToolContext, op: GroupOp): void {
	if (op.kind === 'rotate') {
		const a0 = Math.atan2(op.start.y - op.pivot.y, op.start.x - op.pivot.x);
		const a1 = Math.atan2(pt.y - op.pivot.y, pt.x - op.pivot.x);
		//! Як і для одного елемента: прилипання до 0/90/180/270°
		rotateGroup(ctx, op, snapRightAngle(a1 - a0));
		return;
	}

	const startDist = Math.max(1, Math.hypot(op.start.x - op.pivot.x, op.start.y - op.pivot.y));
	const wanted = Math.max(0.2, Math.hypot(pt.x - op.pivot.x, pt.y - op.pivot.y) / startDist);
	const measureCtx = ctx.measureCtx;
	const fits = () => {
		if (!measureCtx) return true;
		const b = getGroupBounds(selectedStamps(ctx), ctx.u, measureCtx);
		return (
			!b ||
			(b.minX >= 0 && b.minY >= 0 && b.maxX <= ctx.canvasWidth && b.maxY <= ctx.canvasHeight)
		);
	};
	scaleGroup(ctx, op, wanted);
	if (fits()) return;
	// The largest scale towards the finger that still fits the canvas
	let low = Math.min(1, wanted);
	let high = wanted;
	for (let i = 0; i < 14; i++) {
		const mid = (low + high) / 2;
		scaleGroup(ctx, op, mid);
		if (fits()) low = mid;
		else high = mid;
	}
	scaleGroup(ctx, op, low);
}

/**
 * Handles pointer down on empty canvas in select mode.
 */
export function onSelectEmptyDown(pt: Point, ctx: SelectToolContext): void {
	//! Перемикач «Обведення» прибрано: дотик завжди може стати ласо чи рамкою. Простий дотик
	//! виділяє елемент під пальцем або знімає виділення — це вирішує onSelectUp
	ctx.isAreaSelecting = true;
	ctx.areaSelectPoints = [pt];
	ctx.dragStartPt = pt;
	ctx.dragMoved = false;
}

/**
 * Commits the active item and forgets it here too: the caller copies the context back, and a
 * stale `activeStamp` would bring the old item back as active
 */
function dropActive(ctx: SelectToolContext): void {
	ctx.commitActiveStamp(false);
	ctx.activeStamp = null;
	ctx.activeOrig = '';
}

function activateSingle(stamp: StampItem, ctx: SelectToolContext): void {
	dropActive(ctx);
	ctx.activeStamp = stamp;
	ctx.activeOrig = JSON.stringify(stamp);
	ctx.onSelectStamp(stamp);
}

/** The topmost item under the pointer that passes the filter */
function findStampAt(
	pt: Point,
	stamps: StampItem[],
	U: number,
	measureCtx: StampMeasureContext,
	accept: (stamp: StampItem) => boolean,
): StampItem | null {
	for (let i = stamps.length - 1; i >= 0; i--) {
		const st = stamps[i];
		if (accept(st) && isPointInStamp(pt, st, U, measureCtx)) return st;
	}
	return null;
}

/**
 * Handles pointer move for area selection or multi-stamp dragging.
 * Returns true if the event was consumed by select tool operations.
 */
export function onSelectMove(pt: Point, ctx: SelectToolContext): boolean {
	// Area selection (marquee rectangle or lasso)
	if (ctx.isAreaSelecting) {
		ctx.dragMoved = true;
		const shape = ctx.selectionShape || 'lasso';
		if (shape === 'lasso') {
			const last = ctx.areaSelectPoints[ctx.areaSelectPoints.length - 1];
			//! Проріджуємо накопичення точок ласо за мінімальною евклідовою відстанню
			if (shouldAddLassoPoint(last, pt, 4)) {
				ctx.areaSelectPoints.push(pt);
			}
		} else {
			const start = ctx.areaSelectPoints[0] || pt;
			ctx.areaSelectPoints = [start, pt];
		}
		ctx.scheduleRender();
		return true;
	}

	// Resize or turn the selected group from its handle
	if (ctx.groupOp) {
		ctx.dragMoved = true;
		applyGroupOp(pt, ctx, ctx.groupOp);
		ctx.scheduleRender();
		return true;
	}

	// Move multi-selected stamps together as a rigid block
	if (ctx.isDraggingMulti) {
		ctx.dragMoved = true;
		const start = ctx.multiDragStartPt;
		if (start) {
			const rawDx = pt.x - start.x;
			const rawDy = pt.y - start.y;

			const { dx: clampedDx, dy: clampedDy } = clampGroupDelta(
				rawDx,
				rawDy,
				ctx.multiDragOffsets,
			);

			ctx.multiDragOffsets.forEach(({ id, x, y, endX, endY }) => {
				const st = ctx.stamps.find((s) => s.id === id);
				if (!st) return;
				st.x = x + clampedDx;
				st.y = y + clampedDy;
				if (st.shapeType === 'arrow' && endX !== undefined && endY !== undefined) {
					st.endX = endX + clampedDx;
					st.endY = endY + clampedDy;
				}
			});
			ctx.scheduleRender();
		}
		return true;
	}

	return false;
}

/**
 * Handles pointer up for area selection or multi-stamp dragging.
 * Returns true if an active select operation was concluded.
 */
export function onSelectUp(ctx: SelectToolContext): boolean {
	// Finish area selection
	if (ctx.isAreaSelecting) {
		ctx.isAreaSelecting = false;
		const pts = [...ctx.areaSelectPoints];
		ctx.areaSelectPoints = [];

		const shape = ctx.selectionShape || 'lasso';
		const mode = ctx.selectionMode || 'inside';
		let isDrag = false;
		if (pts.length >= 2) {
			const start = pts[0];
			const end = pts[pts.length - 1];
			if (
				Math.hypot(end.x - start.x, end.y - start.y) >= 6 * ctx.u ||
				(shape === 'lasso' && pts.length > 5)
			) {
				isDrag = true;
			}
		}

		const passesFilter = (st: StampItem) =>
			ctx.selectFilterCategory === 'all' ||
			ctx.selectFilterCategory === undefined ||
			getStampCategory(st) === ctx.selectFilterCategory;
		//! Дотик без перетягування виділяє елемент під пальцем
		const tapped =
			!isDrag && ctx.measureCtx && pts.length > 0
				? findStampAt(pts[0], ctx.stamps, ctx.u, ctx.measureCtx, passesFilter)
				: null;

		if (isDrag && ctx.measureCtx) {
			const measureCtx = ctx.measureCtx;
			const matchedIds: string[] = [];
			ctx.stamps.forEach((st) => {
				if (!passesFilter(st)) return;
				//! Перевіряємо ту саму щільну рамку, що бачить користувач (з поворотом), а не
				//! стару широку: «повністю» не спрацьовувало навіть для обведеної ноти
				const outline = getItemOutline(st, ctx.u, measureCtx);
				if (isOutlineInSelection(outline, shape, mode, pts)) {
					matchedIds.push(st.id);
				}
			});

			ctx.selectedStampIds = new Set(matchedIds);
			ctx.onSelectedCountChange?.(matchedIds.length);

			const single =
				matchedIds.length === 1 ? ctx.stamps.find((s) => s.id === matchedIds[0]) : undefined;
			if (single) {
				activateSingle(single, ctx);
			} else {
				dropActive(ctx);
			}
		} else if (tapped) {
			ctx.selectedStampIds = new Set([tapped.id]);
			ctx.onSelectedCountChange?.(1);
			activateSingle(tapped, ctx);
		} else {
			//! Простий клік без перетягування скидає виділення
			ctx.selectedStampIds.clear();
			ctx.onSelectedCountChange?.(0);
			dropActive(ctx);
		}

		ctx.dragMoved = false;
		ctx.scheduleRender();
		return true;
	}

	// Finish a group resize or turn
	if (ctx.groupOp) {
		ctx.groupOp = null;
		if (ctx.dragMoved) {
			ctx.dragMoved = false;
			ctx.saveHistory();
		}
		ctx.scheduleRender();
		return true;
	}

	// Finish multi-selection group drag
	if (ctx.isDraggingMulti) {
		ctx.isDraggingMulti = false;
		ctx.multiDragStartPt = null;
		ctx.multiDragOffsets = [];
		if (ctx.dragMoved) {
			ctx.dragMoved = false;
			ctx.saveHistory();
		}
		ctx.scheduleRender();
		return true;
	}

	return false;
}

/**
 * Resets any active select tool interaction (called during gesture interruptions or cancel).
 */
export function onSelectCancel(ctx: SelectToolContext): void {
	if (ctx.groupOp) {
		const op = ctx.groupOp;
		ctx.groupOp = null;
		// Put the group back as it was at the grab
		forEachOriginal(ctx, op, (item, o) => Object.assign(item, o));
	}
	if (ctx.isAreaSelecting) {
		ctx.isAreaSelecting = false;
		ctx.areaSelectPoints = [];
	}
	if (ctx.isDraggingMulti) {
		ctx.isDraggingMulti = false;
		ctx.multiDragStartPt = null;
		ctx.multiDragOffsets = [];
		if (ctx.dragMoved) {
			ctx.saveHistory();
		}
	}
}
