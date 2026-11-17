import { getStrokeShape, mergeStrokeSequence } from '@/helpers/stroke.helpers';
import { StrokeItem } from '@/types/editor.types';

/**
 * Minimal 2D context needed to draw strokes.
 * `CanvasRenderingContext2D` satisfies it, and tests can pass a recording mock.
 */
export interface StrokeRenderContext {
	lineCap: CanvasLineCap;
	lineJoin: CanvasLineJoin;
	lineWidth: number;
	strokeStyle: CanvasRenderingContext2D['strokeStyle'];
	fillStyle: CanvasRenderingContext2D['fillStyle'];
	globalCompositeOperation: GlobalCompositeOperation;
	save(): void;
	restore(): void;
	beginPath(): void;
	moveTo(x: number, y: number): void;
	lineTo(x: number, y: number): void;
	quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
	arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
	stroke(): void;
	fill(): void;
	clearRect(x: number, y: number, width: number, height: number): void;
}

/** Draws one stroke. A stroke is a single path, so it costs one `stroke()` call however long it is */
export function drawStroke(ctx: StrokeRenderContext, stroke: StrokeItem): void {
	const shape = getStrokeShape(stroke);
	if (!shape) return;

	const isEraser = stroke.kind === 'eraser';
	const paint = isEraser ? '#000000' : stroke.color;

	ctx.save();
	ctx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';

	ctx.beginPath();
	if (shape.type === 'dot') {
		ctx.fillStyle = paint;
		ctx.arc(shape.x, shape.y, stroke.width / 2, 0, Math.PI * 2);
		ctx.fill();
	} else {
		ctx.strokeStyle = paint;
		ctx.lineWidth = stroke.width;
		for (const command of shape.commands) {
			if (command.op === 'Q') {
				ctx.quadraticCurveTo(command.cx, command.cy, command.x, command.y);
			} else if (command.op === 'L') {
				ctx.lineTo(command.x, command.y);
			} else {
				ctx.moveTo(command.x, command.y);
			}
		}
		ctx.stroke();
	}
	ctx.restore();
}

/**
 * Rebuilds a stroke layer from its data: clears the canvas, then replays the layer's pencil
 * strokes together with the erasers made after them, in the order they were drawn.
 */
export function replayStrokes(
	ctx: StrokeRenderContext,
	canvasWidth: number,
	canvasHeight: number,
	pencils: readonly StrokeItem[],
	erasers: readonly StrokeItem[],
): void {
	ctx.clearRect(0, 0, canvasWidth, canvasHeight);
	for (const stroke of mergeStrokeSequence(pencils, erasers)) {
		drawStroke(ctx, stroke);
	}
}
