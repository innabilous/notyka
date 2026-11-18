import { describe, expect, it, vi } from 'vitest';
import {
	eraseStrokeLayers,
	EraserToolContext,
	filterStampsHitByEraser,
	onEraserDown,
	onEraserMove,
	onEraserUp,
} from '../eraser-tool.service';
import { PencilCanvasContext, PencilCanvasElement } from '../pencil-tool.service';
import { isStrokeLayer, StampLayerState, StrokeLayerState } from '@/helpers/stroke-layers.helpers';
import { StampItem, StampMeasureContext, StrokeItem } from '@/types/editor.types';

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
		globalCompositeOperation: 'source-over',
	};
}

function createMockCanvas(ctx = createMockContext2D()): PencilCanvasElement {
	return {
		width: 800,
		height: 600,
		getContext: () => ctx,
	};
}

function createMockMeasureContext(): StampMeasureContext {
	return {
		font: '16px sans-serif',
		textAlign: 'center',
		textBaseline: 'middle',
		save: vi.fn(),
		restore: vi.fn(),
		measureText: vi.fn().mockReturnValue({ width: 30 }),
	};
}

function createMockToolContext(
	overrides: Partial<EraserToolContext<PencilCanvasElement>> = {},
): EraserToolContext<PencilCanvasElement> {
	return {
		layers: [],
		erasers: [],
		rulers: [],
		rulersSnap: false,
		size: 10,
		U: 1,
		strokeSeq: 0,
		strokeDraft: null,
		lastCoords: null,
		cursorPos: null,
		isDrawing: false,
		measureCtx: createMockMeasureContext(),
		saveHistory: vi.fn(),
		scheduleRender: vi.fn(),
		...overrides,
	};
}

describe('eraser-tool.service', () => {
	describe('eraseStrokeLayers', () => {
		it('applies destination-out composite operation and clears arc for dot', () => {
			const ctx = createMockContext2D();
			const canvas = createMockCanvas(ctx);
			const layer: StrokeLayerState<PencilCanvasElement> = {
				type: 'stroke',
				id: 's1',
				canvas,
				strokes: [],
				rendered: { strokes: [], erasers: [] },
			};

			eraseStrokeLayers([layer], 20, 30, 20, 30, 15);

			expect(ctx.globalCompositeOperation).toBe('destination-out');
			expect(ctx.arc).toHaveBeenCalledWith(20, 30, 7.5, 0, Math.PI * 2);
			expect(ctx.fill).toHaveBeenCalled();
		});

		it('applies destination-out line stroke between coordinates', () => {
			const ctx = createMockContext2D();
			const canvas = createMockCanvas(ctx);
			const layer: StrokeLayerState<PencilCanvasElement> = {
				type: 'stroke',
				id: 's1',
				canvas,
				strokes: [],
				rendered: { strokes: [], erasers: [] },
			};

			eraseStrokeLayers([layer], 10, 10, 50, 60, 12);

			expect(ctx.globalCompositeOperation).toBe('destination-out');
			expect(ctx.moveTo).toHaveBeenCalledWith(10, 10);
			expect(ctx.lineTo).toHaveBeenCalledWith(50, 60);
			expect(ctx.stroke).toHaveBeenCalled();
		});
	});

	describe('filterStampsHitByEraser', () => {
		it('filters out stamp if eraser point is inside its center', () => {
			const stamp: StampItem = {
				id: 'st-1',
				x: 100,
				y: 100,
				size: 30,
				text: 'A',
				mainColor: '#000000',
				strokeColor: '',
			};
			const stampLayer: StampLayerState = {
				type: 'stamp',
				id: 'layer-st-1',
				stamp,
			};
			const layers = [stampLayer];
			const measureCtx = createMockMeasureContext();

			const remaining = filterStampsHitByEraser(layers, { x: 100, y: 100 }, 1, measureCtx);
			expect(remaining).toHaveLength(0);
		});

		it('keeps stamp if eraser point is outside its center', () => {
			const stamp: StampItem = {
				id: 'st-1',
				x: 100,
				y: 100,
				size: 30,
				text: 'A',
				mainColor: '#000000',
				strokeColor: '',
			};
			const stampLayer: StampLayerState = {
				type: 'stamp',
				id: 'layer-st-1',
				stamp,
			};
			const layers = [stampLayer];
			const measureCtx = createMockMeasureContext();

			const remaining = filterStampsHitByEraser(layers, { x: 500, y: 500 }, 1, measureCtx);
			expect(remaining).toHaveLength(1);
		});
	});

	describe('onEraserDown', () => {
		it('initializes drawing state and stroke draft', () => {
			const ctx = createMockToolContext();

			onEraserDown({ x: 50, y: 50 }, ctx);

			expect(ctx.isDrawing).toBe(true);
			expect(ctx.cursorPos).toEqual({ x: 50, y: 50 });
			expect(ctx.strokeDraft?.kind).toBe('eraser');
			expect(ctx.strokeDraft?.points).toEqual([50, 50]);
			expect(ctx.scheduleRender).toHaveBeenCalled();
		});

		it('snaps Y coordinate if near ruler', () => {
			const ctx = createMockToolContext({
				rulers: [{ id: 'r1', y: 80 }],
				rulersSnap: true,
			});

			onEraserDown({ x: 30, y: 84 }, ctx);

			expect(ctx.lastCoords).toEqual({ x: 30, y: 80 });
			expect(ctx.strokeDraft?.points).toEqual([30, 80]);
		});
	});

	describe('onEraserMove', () => {
		it('updates cursorPos without drafting when not drawing', () => {
			const ctx = createMockToolContext({ isDrawing: false });

			onEraserMove({ x: 100, y: 150 }, ctx);

			expect(ctx.cursorPos).toEqual({ x: 100, y: 150 });
			expect(ctx.strokeDraft).toBeNull();
		});

		it('appends points and updates lastCoords when drawing', () => {
			const ctx = createMockToolContext();
			onEraserDown({ x: 20, y: 20 }, ctx);

			onEraserMove({ x: 40, y: 60 }, ctx);

			expect(ctx.strokeDraft?.points).toEqual([20, 20, 40, 60]);
			expect(ctx.lastCoords).toEqual({ x: 40, y: 60 });
			expect(ctx.scheduleRender).toHaveBeenCalledTimes(2);
		});
	});

	describe('onEraserUp', () => {
		it('commits eraser stroke and saves history', () => {
			const canvas = createMockCanvas();
			const existingStroke: StrokeItem = {
				id: 'stroke-1',
				kind: 'pencil',
				color: '#ff0000',
				width: 5,
				points: [0, 0, 10, 10],
				seq: 1,
			};
			const strokeLayer: StrokeLayerState<PencilCanvasElement> = {
				type: 'stroke',
				id: 's1',
				canvas,
				strokes: [existingStroke],
				rendered: { strokes: [existingStroke], erasers: [] },
			};
			const ctx = createMockToolContext({
				layers: [strokeLayer],
			});

			onEraserDown({ x: 10, y: 10 }, ctx);
			onEraserMove({ x: 20, y: 20 }, ctx);
			onEraserUp(ctx);

			expect(ctx.isDrawing).toBe(false);
			expect(ctx.strokeDraft).toBeNull();
			expect(ctx.lastCoords).toBeNull();
			expect(ctx.erasers).toHaveLength(1);
			expect(ctx.erasers[0]?.kind).toBe('eraser');
			expect(ctx.saveHistory).toHaveBeenCalled();

			const firstLayer = ctx.layers[0];
			if (firstLayer && isStrokeLayer(firstLayer)) {
				expect(firstLayer.rendered.erasers).toHaveLength(1);
			}
		});
	});
});
