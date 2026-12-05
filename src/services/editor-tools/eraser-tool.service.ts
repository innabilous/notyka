import {
	EraserMode,
	Point,
	RulerItem,
	StampMeasureContext,
	StrokeDraft,
	StampItem,
	StrokeItem,
} from '@/types/editor.types';
import {
	EraserTarget,
	erasesPencil,
	erasesStamp,
	isPointOnStroke,
} from '@/helpers/eraser-target.helpers';
import { roundPoints } from '@/helpers/stroke.helpers';
import { getClosestRulerY } from '@/helpers/ruler.helpers';
import { createId } from '@/helpers/id.helpers';
import { isPointInStampCenter } from '@/services/canvas-renderer.service';
import {
	commitEraserStroke,
	isStampLayer,
	isStrokeLayer,
	LayerState,
} from '@/helpers/stroke-layers.helpers';
import { PencilCanvasElement } from './pencil-tool.service';

export interface EraserToolContext<TCanvas extends PencilCanvasElement = HTMLCanvasElement> {
	layers: LayerState<TCanvas>[];
	erasers: readonly StrokeItem[];
	rulers: RulerItem[];
	rulersSnap: boolean;
	size: number;
	U: number;
	strokeSeq: number;
	strokeDraft: StrokeDraft | null;
	lastCoords: Point | null;
	cursorPos: Point | null;
	isDrawing: boolean;
	measureCtx: StampMeasureContext | null;
	/** What the eraser wipes (195) */
	mode: EraserMode;
	/** The first item touched in this gesture; decides what the other modes wipe */
	target: EraserTarget | null;
	saveHistory: () => void;
	scheduleRender: () => void;
}

export function eraseStrokeLayers<TCanvas extends PencilCanvasElement>(
	layers: readonly LayerState<TCanvas>[],
	fx: number,
	fy: number,
	tx: number,
	ty: number,
	width: number,
): void {
	const isDot = fx === tx && fy === ty;
	for (const layer of layers) {
		if (isStrokeLayer(layer)) {
			const ctx = layer.canvas.getContext('2d');
			if (ctx) {
				ctx.save();
				ctx.lineCap = 'round';
				ctx.lineJoin = 'round';
				ctx.globalCompositeOperation = 'destination-out';
				ctx.beginPath();
				if (isDot) {
					ctx.arc(tx, ty, width / 2, 0, Math.PI * 2);
					ctx.fill();
				} else {
					ctx.lineWidth = width;
					ctx.moveTo(fx, fy);
					ctx.lineTo(tx, ty);
					ctx.stroke();
				}
				ctx.restore();
			}
		}
	}
}

export function filterStampsHitByEraser<TCanvas extends PencilCanvasElement>(
	layers: LayerState<TCanvas>[],
	pt: Point,
	U: number,
	measureCtx: StampMeasureContext | null,
	canErase: (stamp: StampItem) => boolean = () => true,
): LayerState<TCanvas>[] {
	if (!measureCtx) return layers;
	return layers.filter((l) => {
		if (isStampLayer(l)) {
			if (!canErase(l.stamp)) return true;
			//! Стираємо штамп гумкою лише за прямим попаданням у центральне ядро (UX-7)
			return !isPointInStampCenter(pt, l.stamp, U, measureCtx);
		}
		return true;
	});
}

/** Locks the first item under the eraser, topmost first: it decides what this gesture wipes */
function lockTarget<TCanvas extends PencilCanvasElement>(
	ctx: EraserToolContext<TCanvas>,
	pt: Point,
	width: number,
): void {
	if (ctx.mode === 'all' || ctx.target) return;
	for (let i = ctx.layers.length - 1; i >= 0; i--) {
		const layer = ctx.layers[i];
		if (isStampLayer(layer)) {
			if (ctx.measureCtx && isPointInStampCenter(pt, layer.stamp, ctx.U, ctx.measureCtx)) {
				ctx.target = { kind: 'stamp', stamp: layer.stamp };
				return;
			}
		} else if (layer.strokes.some((stroke) => isPointOnStroke(pt, stroke, width))) {
			ctx.target = { kind: 'pencil' };
			return;
		}
	}
}

/** Wipes what the mode allows at `pt`: pencil lines along the segment from `from`, and stamps */
function eraseAt<TCanvas extends PencilCanvasElement>(
	ctx: EraserToolContext<TCanvas>,
	from: Point,
	pt: Point,
	width: number,
): void {
	//! Перший зачеплений елемент визначає, що стирати далі (195)
	lockTarget(ctx, pt, width);
	if (erasesPencil(ctx.mode, ctx.target)) {
		eraseStrokeLayers(ctx.layers, from.x, from.y, pt.x, pt.y, width);
	}
	const { mode, target } = ctx;
	ctx.layers = filterStampsHitByEraser(ctx.layers, pt, ctx.U, ctx.measureCtx, (stamp) =>
		erasesStamp(stamp, mode, target),
	);
}

export function onEraserDown<TCanvas extends PencilCanvasElement>(
	pt: Point,
	ctx: EraserToolContext<TCanvas>,
): void {
	const snapY = ctx.rulersSnap ? getClosestRulerY(pt.y, ctx.rulers, 14 * ctx.U) : null;
	const finalPt = snapY !== null ? { x: pt.x, y: snapY } : pt;

	ctx.isDrawing = true;
	ctx.lastCoords = finalPt;
	ctx.cursorPos = finalPt;

	const width = ctx.size * 1.5 * ctx.U;
	ctx.strokeDraft = {
		id: createId('stroke'),
		kind: 'eraser',
		color: '',
		width,
		seq: ctx.strokeSeq++,
		points: [finalPt.x, finalPt.y],
	};

	ctx.target = null;
	eraseAt(ctx, finalPt, finalPt, width);
	ctx.scheduleRender();
}

export function onEraserMove<TCanvas extends PencilCanvasElement>(
	pt: Point,
	ctx: EraserToolContext<TCanvas>,
): void {
	const snapY = ctx.rulersSnap ? getClosestRulerY(pt.y, ctx.rulers, 14 * ctx.U) : null;
	const finalPt = snapY !== null ? { x: pt.x, y: snapY } : pt;
	ctx.cursorPos = finalPt;

	if (!ctx.isDrawing) return;

	ctx.strokeDraft?.points.push(finalPt.x, finalPt.y);
	const width = ctx.size * 1.5 * ctx.U;

	eraseAt(ctx, ctx.lastCoords ?? finalPt, finalPt, width);
	ctx.lastCoords = finalPt;
	ctx.scheduleRender();
}

export function onEraserUp<TCanvas extends PencilCanvasElement>(
	ctx: EraserToolContext<TCanvas>,
): void {
	if (!ctx.isDrawing) return;

	ctx.isDrawing = false;
	ctx.lastCoords = null;

	if (ctx.strokeDraft) {
		const stroke: StrokeItem = {
			...ctx.strokeDraft,
			points: roundPoints(ctx.strokeDraft.points),
		};
		ctx.strokeDraft = null;
		//! Слід гумки зберігаємо лише тоді, коли вона стирала лінії олівця
		if (erasesPencil(ctx.mode, ctx.target)) {
			ctx.erasers = commitEraserStroke(ctx.layers, ctx.erasers, stroke);
		}
		ctx.target = null;
		ctx.saveHistory();
		ctx.scheduleRender();
	}
}
