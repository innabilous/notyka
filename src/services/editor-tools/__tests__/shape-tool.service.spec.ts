import { describe, expect, it, vi } from 'vitest';
import {
	onShapeCancel,
	onShapeDown,
	onShapeMove,
	onShapeUp,
	ShapeToolContext,
} from '../shape-tool.service';
import { PencilCanvasElement } from '../pencil-tool.service';
import { StampMeasureContext } from '@/types/editor.types';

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
	overrides: Partial<ShapeToolContext<PencilCanvasElement>> = {},
): ShapeToolContext<PencilCanvasElement> {
	return {
		layers: [],
		rulers: [],
		rulersSnap: false,
		selectedShape: 'rect',
		currentSize: 10,
		mainColor: '#ff0000',
		strokeColor: '#00ff00',
		U: 1,
		canvasWidth: 1000,
		canvasHeight: 1000,
		measureCtx: createMockMeasureContext(),
		lastShapePresets: {
			rect: null,
			circle: null,
			arrow: null,
		},
		activeStamp: null,
		activeOrig: '',
		isCreatingShape: false,
		shapeStartPt: null,
		dragMoved: false,
		saveHistory: vi.fn(),
		scheduleRender: vi.fn(),
		render: vi.fn(),
		onSelectStamp: vi.fn(),
		...overrides,
	};
}

describe('shape-tool.service', () => {
	describe('onShapeDown', () => {
		it('creates a new shape stamp and adds it to layers', () => {
			const ctx = createMockToolContext({ selectedShape: 'rect' });

			onShapeDown({ x: 100, y: 150 }, ctx);

			expect(ctx.isCreatingShape).toBe(true);
			expect(ctx.shapeStartPt).toEqual({ x: 100, y: 150 });
			expect(ctx.activeStamp).not.toBeNull();
			expect(ctx.activeStamp?.shapeType).toBe('rect');
			expect(ctx.layers).toHaveLength(1);
			expect(ctx.scheduleRender).toHaveBeenCalled();
		});

		it('snaps start point Y to near ruler when rulersSnap is true', () => {
			const ctx = createMockToolContext({
				rulers: [{ id: 'r1', y: 200 }],
				rulersSnap: true,
			});

			onShapeDown({ x: 50, y: 205 }, ctx);

			expect(ctx.shapeStartPt?.y).toBe(200);
			expect(ctx.activeStamp?.y).toBe(200);
		});
	});

	describe('onShapeMove', () => {
		it('updates shape bounding dimensions while dragging', () => {
			const ctx = createMockToolContext({ selectedShape: 'rect' });
			onShapeDown({ x: 100, y: 100 }, ctx);

			onShapeMove({ x: 200, y: 200 }, ctx);

			expect(ctx.dragMoved).toBe(true);
			expect(ctx.activeStamp?.x).toBe(150);
			expect(ctx.activeStamp?.y).toBe(150);
			expect(ctx.activeStamp?.width).toBe(100);
			expect(ctx.activeStamp?.height).toBe(100);
			expect(ctx.scheduleRender).toHaveBeenCalledTimes(2);
		});

		it('updates end coordinates when dragging arrow', () => {
			const ctx = createMockToolContext({ selectedShape: 'arrow' });
			onShapeDown({ x: 50, y: 50 }, ctx);

			onShapeMove({ x: 120, y: 130 }, ctx);

			expect(ctx.activeStamp?.endX).toBe(120);
			expect(ctx.activeStamp?.endY).toBe(130);
		});
	});

	describe('onShapeUp', () => {
		it('applies default dimensions when clicking without dragging (tiny click)', () => {
			const ctx = createMockToolContext({ selectedShape: 'rect' });
			onShapeDown({ x: 100, y: 100 }, ctx);

			onShapeUp(ctx);

			expect(ctx.isCreatingShape).toBe(false);
			expect(ctx.activeStamp?.width).toBeGreaterThan(10);
			expect(ctx.activeStamp?.height).toBeGreaterThan(10);
			expect(ctx.saveHistory).toHaveBeenCalled();
			expect(ctx.render).toHaveBeenCalled();
			expect(ctx.onSelectStamp).toHaveBeenCalledWith(ctx.activeStamp);
		});
	});

	describe('onShapeCancel', () => {
		it('removes created shape layer and resets creation state', () => {
			const ctx = createMockToolContext({ selectedShape: 'circle' });
			onShapeDown({ x: 80, y: 80 }, ctx);

			expect(ctx.layers).toHaveLength(1);

			onShapeCancel(ctx);

			expect(ctx.isCreatingShape).toBe(false);
			expect(ctx.shapeStartPt).toBeNull();
			expect(ctx.activeStamp).toBeNull();
			expect(ctx.layers).toHaveLength(0);
		});
	});
});
