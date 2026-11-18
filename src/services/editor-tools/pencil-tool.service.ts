import { SMOOTH } from '@/constants/editor.constants';
import { Point, RulerItem, StrokeDraft, StrokeItem } from '@/types/editor.types';
import { lerpPoint, midPoint, roundPoints } from '@/helpers/stroke.helpers';
import { getClosestRulerY } from '@/helpers/ruler.helpers';
import { createId } from '@/helpers/id.helpers';
import {
	commitPencilStroke,
	createStrokeLayerState,
	LayerState,
} from '@/helpers/stroke-layers.helpers';

export interface PencilCanvasContext {
	save(): void;
	restore(): void;
	beginPath(): void;
	stroke(): void;
	fill(): void;
	moveTo(x: number, y: number): void;
	lineTo(x: number, y: number): void;
	arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
	quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
	lineCap: CanvasLineCap;
	lineJoin: CanvasLineJoin;
	fillStyle: string | CanvasGradient | CanvasPattern;
	strokeStyle: string | CanvasGradient | CanvasPattern;
	lineWidth: number;
	globalCompositeOperation?: GlobalCompositeOperation;
}

export interface PencilCanvasElement {
	width: number;
	height: number;
	getContext(contextId: '2d'): PencilCanvasContext | null;
}

export interface PencilToolContext<TCanvas extends PencilCanvasElement = HTMLCanvasElement> {
	layers: LayerState<TCanvas>[];
	activeStrokeCanvas: TCanvas | null;
	baseCanvas: TCanvas | null;
	canvas: TCanvas | null;
	erasers: readonly StrokeItem[];
	rulers: RulerItem[];
	rulersSnap: boolean;
	color: string;
	size: number;
	U: number;
	strokeSeq: number;
	strokeDraft: StrokeDraft | null;
	lastCoords: Point | null;
	smoothPos: Point | null;
	lastMid: Point | null;
	isDrawing: boolean;
	saveHistory: () => void;
	scheduleRender: () => void;
	createLayerCanvas: (width: number, height: number) => TCanvas;
}

export function drawPencilSegment(
	canvas: PencilCanvasElement | null,
	fx: number,
	fy: number,
	tx: number,
	ty: number,
	color: string,
	width: number,
): void {
	if (!canvas) return;
	const ctx = canvas.getContext('2d');
	if (!ctx) return;

	ctx.save();
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';
	const isDot = fx === tx && fy === ty;
	ctx.beginPath();
	if (isDot) {
		ctx.fillStyle = color;
		ctx.arc(tx, ty, width / 2, 0, Math.PI * 2);
		ctx.fill();
	} else {
		ctx.strokeStyle = color;
		ctx.lineWidth = width;
		ctx.moveTo(fx, fy);
		ctx.lineTo(tx, ty);
		ctx.stroke();
	}
	ctx.restore();
}

export function drawPencilQuadSegment(
	canvas: PencilCanvasElement | null,
	a: Point,
	ctrl: Point,
	b: Point,
	color: string,
	width: number,
): void {
	if (!canvas) return;
	const ctx = canvas.getContext('2d');
	if (!ctx) return;

	ctx.save();
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';
	ctx.strokeStyle = color;
	ctx.lineWidth = width;
	ctx.beginPath();
	ctx.moveTo(a.x, a.y);
	ctx.quadraticCurveTo(ctrl.x, ctrl.y, b.x, b.y);
	ctx.stroke();
	ctx.restore();
}

export function onPencilDown<TCanvas extends PencilCanvasElement>(
	pt: Point,
	ctx: PencilToolContext<TCanvas>,
): void {
	// A pencil stroke needs a stroke layer above any previously placed stamps
	const lastLayer = ctx.layers[ctx.layers.length - 1];
	if (lastLayer && lastLayer.type === 'stroke') {
		ctx.activeStrokeCanvas = lastLayer.canvas;
	} else {
		const canvas = ctx.canvas;
		const newCanvas = ctx.createLayerCanvas(canvas?.width ?? 0, canvas?.height ?? 0);
		ctx.layers.push(createStrokeLayerState(createId('stroke'), newCanvas, [], ctx.erasers));
		ctx.activeStrokeCanvas = newCanvas;
	}

	const snapY = ctx.rulersSnap ? getClosestRulerY(pt.y, ctx.rulers, 14 * ctx.U) : null;
	const finalPt = snapY !== null ? { x: pt.x, y: snapY } : pt;

	ctx.isDrawing = true;
	ctx.lastCoords = finalPt;
	ctx.smoothPos = { ...finalPt };
	ctx.lastMid = { ...finalPt };

	ctx.strokeDraft = {
		id: createId('stroke'),
		kind: 'pencil',
		color: ctx.color,
		width: ctx.size * ctx.U,
		seq: ctx.strokeSeq++,
		points: [finalPt.x, finalPt.y],
	};

	const targetCanvas = ctx.activeStrokeCanvas || ctx.baseCanvas;
	drawPencilSegment(
		targetCanvas,
		finalPt.x,
		finalPt.y,
		finalPt.x,
		finalPt.y,
		ctx.color,
		ctx.size * ctx.U,
	);
	ctx.scheduleRender();
}

export function onPencilMove<TCanvas extends PencilCanvasElement>(
	pt: Point,
	ctx: PencilToolContext<TCanvas>,
): void {
	if (!ctx.isDrawing) return;

	const snapY = ctx.rulersSnap ? getClosestRulerY(pt.y, ctx.rulers, 14 * ctx.U) : null;
	const finalPt = snapY !== null ? { x: pt.x, y: snapY } : pt;
	const targetCanvas = ctx.activeStrokeCanvas || ctx.baseCanvas;
	const width = ctx.size * ctx.U;

	if (ctx.smoothPos && ctx.lastMid) {
		const prev = ctx.smoothPos;
		const newSmooth = lerpPoint(prev, finalPt, SMOOTH);
		ctx.smoothPos = newSmooth;
		ctx.strokeDraft?.points.push(newSmooth.x, newSmooth.y);

		const mid = midPoint(prev, newSmooth);
		drawPencilQuadSegment(targetCanvas, ctx.lastMid, prev, mid, ctx.color, width);
		ctx.lastMid = mid;
		ctx.lastCoords = finalPt;
		ctx.scheduleRender();
	} else if (ctx.lastCoords) {
		drawPencilSegment(
			targetCanvas,
			ctx.lastCoords.x,
			ctx.lastCoords.y,
			finalPt.x,
			finalPt.y,
			ctx.color,
			width,
		);
		ctx.strokeDraft?.points.push(finalPt.x, finalPt.y);
		ctx.lastCoords = finalPt;
		ctx.scheduleRender();
	}
}

export function onPencilUp<TCanvas extends PencilCanvasElement>(
	ctx: PencilToolContext<TCanvas>,
): void {
	if (!ctx.isDrawing) return;

	const targetCanvas = ctx.activeStrokeCanvas || ctx.baseCanvas;
	const width = ctx.size * ctx.U;

	if (ctx.smoothPos && ctx.lastCoords && ctx.lastMid) {
		drawPencilQuadSegment(
			targetCanvas,
			ctx.lastMid,
			ctx.smoothPos,
			ctx.lastCoords,
			ctx.color,
			width,
		);
		ctx.strokeDraft?.points.push(ctx.lastCoords.x, ctx.lastCoords.y);
	}

	ctx.isDrawing = false;
	ctx.lastCoords = null;
	ctx.smoothPos = null;
	ctx.lastMid = null;

	if (ctx.strokeDraft) {
		const stroke: StrokeItem = {
			...ctx.strokeDraft,
			points: roundPoints(ctx.strokeDraft.points),
		};
		ctx.strokeDraft = null;
		commitPencilStroke(ctx.layers, ctx.activeStrokeCanvas, ctx.erasers, stroke);
		ctx.saveHistory();
		ctx.scheduleRender();
	}
}
