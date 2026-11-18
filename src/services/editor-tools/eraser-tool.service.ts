import {
	Point,
	RulerItem,
	StampMeasureContext,
	StrokeDraft,
	StrokeItem,
} from '@/types/editor.types';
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
): LayerState<TCanvas>[] {
	if (!measureCtx) return layers;
	return layers.filter((l) => {
		if (isStampLayer(l)) {
			//! Стираємо штамп гумкою лише за прямим попаданням у центральне ядро (UX-7)
			return !isPointInStampCenter(pt, l.stamp, U, measureCtx);
		}
		return true;
	});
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

	eraseStrokeLayers(ctx.layers, finalPt.x, finalPt.y, finalPt.x, finalPt.y, width);
	ctx.layers = filterStampsHitByEraser(ctx.layers, finalPt, ctx.U, ctx.measureCtx);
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

	if (ctx.lastCoords) {
		eraseStrokeLayers(
			ctx.layers,
			ctx.lastCoords.x,
			ctx.lastCoords.y,
			finalPt.x,
			finalPt.y,
			width,
		);
	}
	ctx.layers = filterStampsHitByEraser(ctx.layers, finalPt, ctx.U, ctx.measureCtx);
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
		ctx.erasers = commitEraserStroke(ctx.layers, ctx.erasers, stroke);
		ctx.saveHistory();
		ctx.scheduleRender();
	}
}
