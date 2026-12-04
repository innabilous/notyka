import {
	clampGroupDelta,
	MultiDragBoundsItem,
	shouldAddLassoPoint,
} from '@/helpers/geometry.helpers';
import { getStampCategory } from '@/helpers/stamp.helpers';
import {
	clampStampPosition,
	getMultiSelectionBounds,
	isOutlineInSelection,
	isPointInStamp,
} from '@/services/canvas-renderer.service';
import { getItemOutline } from '@/services/item-handles.service';
import {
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

export interface SelectToolContext {
	areaSelectEnabled?: boolean;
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
	onSelectedCountChange?: (count: number) => void;
	onSelectStamp: (stamp: StampItem) => void;
	commitActiveStamp: (save?: boolean) => void;
	saveHistory: () => void;
	scheduleRender: () => void;
}

/**
 * Attempts to start dragging an already multi-selected group of stamps.
 * Returns true if pointer down occurred inside the group's bounding box.
 */
export function tryStartMultiDrag(pt: Point, ctx: SelectToolContext): boolean {
	if (ctx.selectedStampIds.size <= 1 || !ctx.measureCtx) {
		return false;
	}

	const measureCtx = ctx.measureCtx;
	const selectedStamps = ctx.stamps.filter((s) => ctx.selectedStampIds.has(s.id));
	const bounds = getMultiSelectionBounds(selectedStamps, ctx.u, measureCtx);
	if (!bounds) {
		return false;
	}

	const isInMultiBox =
		pt.x >= bounds.minX && pt.x <= bounds.maxX && pt.y >= bounds.minY && pt.y <= bounds.maxY;

	if (!isInMultiBox) {
		return false;
	}

	ctx.isDraggingMulti = true;
	ctx.multiDragStartPt = pt;
	ctx.multiDragOffsets = selectedStamps.map((s) => {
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
	ctx.dragMoved = false;
	return true;
}

/**
 * Handles pointer down on empty canvas in select mode.
 */
export function onSelectEmptyDown(pt: Point, ctx: SelectToolContext): void {
	if (ctx.areaSelectEnabled) {
		ctx.isAreaSelecting = true;
		ctx.areaSelectPoints = [pt];
		ctx.dragStartPt = pt;
		ctx.dragMoved = false;
		return;
	}

	//! Очищення вибору при кліку у вільне місце без увімкненого виділення області
	ctx.selectedStampIds.clear();
	ctx.onSelectedCountChange?.(0);
	dropActive(ctx);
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
		//! Дотик без перетягування з увімкненим обведенням: виділяє елемент під пальцем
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
