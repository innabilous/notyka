import {
	CanvasLayerItem,
	Point,
	RulerItem,
	StampItem,
	StampMeasureContext,
} from '@/types/editor.types';
import {
	findRulerNearPoint,
	isPointInRulerDelete,
	isStampAttachedToRuler,
} from '@/helpers/ruler.helpers';
import { clampStampPosition } from '@/services/canvas-renderer.service';
import { createId } from '@/helpers/id.helpers';

export interface RulerToolContext {
	rulers: RulerItem[];
	activeRulerId: string | null;
	isDragging: boolean;
	dragMoved: boolean;
	dragOffset: Point;
	draggedStampIds: string[];
	rulersVisible: boolean;
	rulersLockEqualDistance: boolean;
	rulersAttachContent: boolean;
	layers: CanvasLayerItem[];
	activeStamp: StampItem | null;
	canvasHeight: number;
	U: number;
	ctx: StampMeasureContext | null;
	getStamps: () => StampItem[];
	saveHistory: () => void;
	scheduleRender: () => void;
	onEnableRulers?: () => void;
	onNotify?: (msg: string) => void;
	onRulersCountChange?: (count: number) => void;
}

//! Модуль інструмента Ruler (Task 086 / A-3)
export function onRulerDown(pt: Point, ctx: RulerToolContext): void {
	if (!ctx.rulersVisible) {
		ctx.onEnableRulers?.();
		ctx.onNotify?.('Відображення лінійок увімкнено');
	}

	// 0. Trash button click on active ruler
	if (ctx.activeRulerId) {
		const activeRuler = ctx.rulers.find((r) => r.id === ctx.activeRulerId);
		if (activeRuler && isPointInRulerDelete(pt, activeRuler, ctx.U)) {
			ctx.rulers = ctx.rulers.filter((r) => r.id !== activeRuler.id);
			ctx.activeRulerId = null;
			ctx.isDragging = false;
			ctx.saveHistory();
			ctx.scheduleRender();
			ctx.onRulersCountChange?.(ctx.rulers.length);
			return;
		}
	}

	// 1. Click near existing ruler to activate and drag it
	const nearRuler = findRulerNearPoint(pt, ctx.rulers, ctx.U);
	if (nearRuler) {
		ctx.activeRulerId = nearRuler.id;
		ctx.isDragging = true;
		ctx.dragMoved = false;
		ctx.dragOffset = { x: 0, y: pt.y - nearRuler.y };
		if (ctx.rulersAttachContent) {
			if (ctx.rulersLockEqualDistance) {
				ctx.draggedStampIds = ctx
					.getStamps()
					.filter((s) =>
						ctx.rulers.some((r) => isStampAttachedToRuler(s, r, ctx.rulers, ctx.U)),
					)
					.map((s) => s.id);
			} else {
				ctx.draggedStampIds = ctx
					.getStamps()
					.filter((s) => isStampAttachedToRuler(s, nearRuler, ctx.rulers, ctx.U))
					.map((s) => s.id);
			}
		} else {
			ctx.draggedStampIds = [];
		}
		ctx.scheduleRender();
		return;
	}

	// 2. Click empty canvas -> create new ruler
	const newRuler: RulerItem = {
		id: createId('ruler'),
		y: pt.y,
	};
	ctx.rulers.push(newRuler);
	ctx.activeRulerId = newRuler.id;
	ctx.isDragging = true;
	ctx.dragMoved = false;
	ctx.dragOffset = { x: 0, y: 0 };
	ctx.draggedStampIds = [];

	if (ctx.rulersLockEqualDistance && ctx.rulers.length >= 3) {
		const sorted = [...ctx.rulers].sort((a, b) => a.y - b.y);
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

	ctx.onRulersCountChange?.(ctx.rulers.length);
	ctx.saveHistory();
	ctx.scheduleRender();
}

export function onRulerMove(pt: Point, ctx: RulerToolContext): void {
	if (!ctx.isDragging || !ctx.activeRulerId) return;

	const ruler = ctx.rulers.find((r) => r.id === ctx.activeRulerId);
	if (!ruler) return;

	const prevY = ruler.y;
	const newY = Math.max(0, Math.min(ctx.canvasHeight, pt.y - ctx.dragOffset.y));
	const dy = newY - prevY;
	if (dy === 0) return;

	ctx.dragMoved = true;

	if (ctx.rulersLockEqualDistance && ctx.rulers.length >= 3) {
		const sorted = [...ctx.rulers].sort((a, b) => a.y - b.y);
		const isTop = ruler.id === sorted[0].id;
		const isBottom = ruler.id === sorted[sorted.length - 1].id;

		if (isTop || isBottom) {
			ruler.y = newY;
			const currentSorted = [...ctx.rulers].sort((a, b) => a.y - b.y);
			const topY = currentSorted[0].y;
			const bottomY = currentSorted[currentSorted.length - 1].y;
			const totalDist = bottomY - topY;
			const step = totalDist / (currentSorted.length - 1);

			currentSorted.forEach((r, idx) => {
				if (idx === 0 || idx === currentSorted.length - 1) return;
				const targetY = Math.round(topY + idx * step);
				const deltaY = targetY - r.y;
				if (ctx.rulersAttachContent && deltaY !== 0) {
					ctx.layers.forEach((l) => {
						if (
							l.type === 'stamp' &&
							isStampAttachedToRuler(l.stamp, r, currentSorted, ctx.U)
						) {
							l.stamp.y += deltaY;
						}
					});
					if (
						ctx.activeStamp &&
						isStampAttachedToRuler(ctx.activeStamp, r, currentSorted, ctx.U)
					) {
						ctx.activeStamp.y += deltaY;
					}
				}
				r.y = targetY;
			});
		} else {
			ctx.rulers.forEach((r) => {
				if (r.id === ruler.id) {
					r.y = newY;
				} else {
					r.y = Math.max(0, Math.min(ctx.canvasHeight, r.y + dy));
				}
			});
			if (ctx.rulersAttachContent && ctx.draggedStampIds.length > 0) {
				for (const l of ctx.layers) {
					if (l.type === 'stamp' && ctx.draggedStampIds.includes(l.stamp.id)) {
						const st = l.stamp;
						st.y += dy;
						if (ctx.ctx) {
							const clamped = clampStampPosition(st.x, st.y, st, ctx.U, ctx.ctx);
							st.x = clamped.x;
							st.y = clamped.y;
						}
					}
				}
				if (ctx.activeStamp && ctx.draggedStampIds.includes(ctx.activeStamp.id)) {
					ctx.activeStamp.y += dy;
					if (ctx.ctx) {
						const clamped = clampStampPosition(
							ctx.activeStamp.x,
							ctx.activeStamp.y,
							ctx.activeStamp,
							ctx.U,
							ctx.ctx,
						);
						ctx.activeStamp.x = clamped.x;
						ctx.activeStamp.y = clamped.y;
					}
				}
			}
		}
	} else {
		ruler.y = newY;
		if (ctx.rulersAttachContent && ctx.draggedStampIds.length > 0) {
			for (const l of ctx.layers) {
				if (l.type === 'stamp' && ctx.draggedStampIds.includes(l.stamp.id)) {
					const st = l.stamp;
					st.y += dy;
					if (ctx.ctx) {
						const clamped = clampStampPosition(st.x, st.y, st, ctx.U, ctx.ctx);
						st.x = clamped.x;
						st.y = clamped.y;
					}
				}
			}
			if (ctx.activeStamp && ctx.draggedStampIds.includes(ctx.activeStamp.id)) {
				ctx.activeStamp.y += dy;
				if (ctx.ctx) {
					const clamped = clampStampPosition(
						ctx.activeStamp.x,
						ctx.activeStamp.y,
						ctx.activeStamp,
						ctx.U,
						ctx.ctx,
					);
					ctx.activeStamp.x = clamped.x;
					ctx.activeStamp.y = clamped.y;
				}
			}
		}
	}

	ctx.scheduleRender();
}

export function onRulerUp(ctx: RulerToolContext): void {
	if (!ctx.isDragging) return;

	ctx.isDragging = false;
	ctx.draggedStampIds = [];
	if (ctx.dragMoved) {
		ctx.saveHistory();
	}
}
