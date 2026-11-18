import { describe, expect, it, vi } from 'vitest';
import {
	drawPencilQuadSegment,
	drawPencilSegment,
	onPencilDown,
	onPencilMove,
	onPencilUp,
	PencilCanvasContext,
	PencilCanvasElement,
	PencilToolContext,
} from '../pencil-tool.service';
import { isStrokeLayer, StrokeLayerState } from '@/helpers/stroke-layers.helpers';

function createMockContext2D(): PencilCanvasContext {
	return {
		save: vi.fn(),
		restore: vi.fn(),
		beginPath: vi.fn(),
		stroke: vi.fn(),
		fill: vi.fn(),
		moveTo: vi.fn(),
		lineTo: vi.fn(),
		arc: vi.fn(),
		quadraticCurveTo: vi.fn(),
		lineCap: 'round',
		lineJoin: 'round',
		fillStyle: '#000000',
		strokeStyle: '#000000',
		lineWidth: 1,
	};
}

function createMockCanvas(ctx = createMockContext2D()): PencilCanvasElement {
	return {
		width: 800,
		height: 600,
		getContext: () => ctx,
	};
}

function createMockToolContext(
	overrides: Partial<PencilToolContext<PencilCanvasElement>> = {},
): PencilToolContext<PencilCanvasElement> {
	const canvas = createMockCanvas();

	return {
		layers: [],
		activeStrokeCanvas: null,
		baseCanvas: canvas,
		canvas,
		erasers: [],
		rulers: [],
		rulersSnap: false,
		color: '#ff0000',
		size: 10,
		U: 1,
		strokeSeq: 0,
		strokeDraft: null,
		lastCoords: null,
		smoothPos: null,
		lastMid: null,
		isDrawing: false,
		saveHistory: vi.fn(),
		scheduleRender: vi.fn(),
		createLayerCanvas: () => createMockCanvas(),
		...overrides,
	};
}

describe('pencil-tool.service', () => {
	describe('drawPencilSegment', () => {
		it('draws a circle dot when start and end coordinates match', () => {
			const ctx = createMockContext2D();
			const canvas = createMockCanvas(ctx);

			drawPencilSegment(canvas, 10, 10, 10, 10, '#00ff00', 5);

			expect(ctx.arc).toHaveBeenCalledWith(10, 10, 2.5, 0, Math.PI * 2);
			expect(ctx.fill).toHaveBeenCalled();
		});

		it('draws a line segment when start and end coordinates differ', () => {
			const ctx = createMockContext2D();
			const canvas = createMockCanvas(ctx);

			drawPencilSegment(canvas, 0, 0, 20, 30, '#0000ff', 4);

			expect(ctx.lineTo).toHaveBeenCalledWith(20, 30);
			expect(ctx.stroke).toHaveBeenCalled();
		});
	});

	describe('drawPencilQuadSegment', () => {
		it('draws a quadratic curve to target midpoint', () => {
			const ctx = createMockContext2D();
			const canvas = createMockCanvas(ctx);

			drawPencilQuadSegment(
				canvas,
				{ x: 0, y: 0 },
				{ x: 10, y: 15 },
				{ x: 20, y: 30 },
				'#ff0000',
				2,
			);

			expect(ctx.quadraticCurveTo).toHaveBeenCalledWith(10, 15, 20, 30);
		});
	});

	describe('onPencilDown', () => {
		it('creates a new stroke layer when layers array is empty', () => {
			const ctx = createMockToolContext();

			onPencilDown({ x: 50, y: 60 }, ctx);

			expect(ctx.layers).toHaveLength(1);
			const firstLayer = ctx.layers[0];
			expect(firstLayer?.type).toBe('stroke');
			if (firstLayer && isStrokeLayer(firstLayer)) {
				expect(ctx.activeStrokeCanvas).toBe(firstLayer.canvas);
			}
			expect(ctx.isDrawing).toBe(true);
			expect(ctx.strokeDraft).not.toBeNull();
			expect(ctx.strokeDraft?.points).toEqual([50, 60]);
			expect(ctx.scheduleRender).toHaveBeenCalled();
		});

		it('reuses existing top stroke layer if available', () => {
			const existingCanvas = createMockCanvas();
			const existingLayer: StrokeLayerState<PencilCanvasElement> = {
				type: 'stroke',
				id: 'existing-stroke',
				canvas: existingCanvas,
				strokes: [],
				rendered: { strokes: [], erasers: [] },
			};
			const ctx = createMockToolContext({
				layers: [existingLayer],
			});

			onPencilDown({ x: 10, y: 20 }, ctx);

			expect(ctx.layers).toHaveLength(1);
			expect(ctx.activeStrokeCanvas).toBe(existingCanvas);
		});

		it('snaps Y coordinate to near ruler when rulersSnap is true', () => {
			const ctx = createMockToolContext({
				rulers: [{ id: 'r1', y: 100 }],
				rulersSnap: true,
				U: 1,
			});

			onPencilDown({ x: 40, y: 105 }, ctx);

			expect(ctx.lastCoords).toEqual({ x: 40, y: 100 });
			expect(ctx.strokeDraft?.points).toEqual([40, 100]);
		});
	});

	describe('onPencilMove', () => {
		it('ignores movement when isDrawing is false', () => {
			const ctx = createMockToolContext({ isDrawing: false });

			onPencilMove({ x: 100, y: 100 }, ctx);

			expect(ctx.scheduleRender).not.toHaveBeenCalled();
			expect(ctx.strokeDraft).toBeNull();
		});

		it('smoothes stroke and draws quad segment when drawing', () => {
			const ctx = createMockToolContext();
			onPencilDown({ x: 10, y: 10 }, ctx);

			onPencilMove({ x: 30, y: 40 }, ctx);

			expect(ctx.strokeDraft?.points.length).toBeGreaterThan(2);
			expect(ctx.scheduleRender).toHaveBeenCalledTimes(2);
		});
	});

	describe('onPencilUp', () => {
		it('finalizes stroke draft, commits stroke to layer, and saves history', () => {
			const ctx = createMockToolContext();
			onPencilDown({ x: 10, y: 10 }, ctx);
			onPencilMove({ x: 30, y: 40 }, ctx);

			onPencilUp(ctx);

			expect(ctx.isDrawing).toBe(false);
			expect(ctx.strokeDraft).toBeNull();
			expect(ctx.lastCoords).toBeNull();
			expect(ctx.saveHistory).toHaveBeenCalled();

			const strokeLayer = ctx.layers[0];
			expect(strokeLayer?.type).toBe('stroke');
			if (strokeLayer && isStrokeLayer(strokeLayer)) {
				expect(strokeLayer.strokes).toHaveLength(1);
				expect(strokeLayer.strokes[0]?.kind).toBe('pencil');
			}
		});
	});
});
