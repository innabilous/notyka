import { describe, expect, it, vi } from 'vitest';
import { getFrameAnchor, getItemHandles } from '@/services/item-handles.service';
import {
	getHandleView,
	onStampCancel,
	onStampDown,
	onStampMove,
	onStampUp,
	StampToolContext,
} from '@/services/editor-tools/stamp-tool.service';
import { LayerState } from '@/helpers/stroke-layers.helpers';
import { StampItem, StampMeasureContext } from '@/types/editor.types';

function createMockMeasureContext(): StampMeasureContext {
	return {
		font: '16px sans-serif',
		measureText: (text: string) => ({
			width: text.length * 10,
			actualBoundingBoxAscent: 10,
			actualBoundingBoxDescent: 4,
		}),
		save: vi.fn(),
		restore: vi.fn(),
		textAlign: 'start',
		textBaseline: 'alphabetic',
	};
}

function createStamp(id: string, x: number, y: number, text = 'A'): StampItem {
	return {
		id,
		x,
		y,
		size: 20,
		category: 'custom',
		text,
		mainColor: '#000000',
		strokeColor: '#000000',
	};
}

function createTestContext(overrides: Partial<StampToolContext> = {}): StampToolContext {
	return {
		currentMode: 'stamp',
		stampCategory: 'custom',
		selectedShape: 'rect',
		selectFilterCategory: 'all',
		deleteBtnOn: true,
		resizeHandlesOn: true,
		rulersSnap: false,
		rulersSnapItems: false,
		drawDuplicateMode: false,
		activeStampText: 'A',
		stampBadgeMode: false,
		isAutoCountMode: false,
		currentSize: 20,
		mainColor: '#000000',
		strokeColor: '#000000',
		u: 1,
		scale: 1,
		pixelsPerCssPixel: 1,
		canvasWidth: 1000,
		canvasHeight: 1000,
		measureCtx: createMockMeasureContext(),
		layers: [],
		rulers: [],
		activeStamp: null,
		activeOrig: '',
		dragStartPt: null,
		dragOffset: { x: 0, y: 0 },
		dragMoved: false,
		isDraggingStamp: false,
		isDraggingHandle: false,
		isDraggingResize: null,
		isDraggingRotate: false,
		isDraggingCorner: null,
		rotateStartAngle: 0,
		rotateInitialAngle: 0,
		resizeStartSize: 20,
		resizeStartDist: 50,
		resizeStartWidth: 40,
		resizeStartHeight: 30,
		activeSnapGuide: null,
		isDrawingStamp: false,
		currentDrawingPath: [],
		accumulatedDrawingPaths: [],
		selectedStampIds: new Set<string>(),
		lastShapePresets: { rect: null, circle: null, arrow: null },
		commitActiveStamp: vi.fn(),
		deleteActiveStamp: vi.fn(),
		onSelectStamp: vi.fn(),
		onSelectedCountChange: vi.fn(),
		onAdvanceAutoCount: vi.fn(),
		onChangeSize: vi.fn(),
		onDrawingPendingChange: vi.fn(),
		saveHistory: vi.fn(),
		render: vi.fn(),
		scheduleRender: vi.fn(),
		...overrides,
	};
}

describe('stamp-tool.service', () => {
	describe('onStampDown', () => {
		it('creates a new stamp when clicking empty canvas in stamp mode', () => {
			const ctx = createTestContext({
				activeStampText: 'Hello',
			});

			const handled = onStampDown({ x: 200, y: 200 }, ctx);
			expect(handled).toBe(true);
			expect(ctx.layers).toHaveLength(1);
			expect(ctx.activeStamp).not.toBeNull();
			expect(ctx.activeStamp?.text).toBe('Hello');
			expect(ctx.isDraggingStamp).toBe(true);
			expect(ctx.saveHistory).toHaveBeenCalled();
			expect(ctx.render).toHaveBeenCalled();
		});

		it('places a new stamp over an existing one in stamp mode', () => {
			const s1 = createStamp('s1', 100, 100);
			const ctx = createTestContext({
				layers: [{ type: 'stamp', id: 's1', stamp: s1 }],
				activeStampText: 'B',
			});

			const handled = onStampDown({ x: 100, y: 100 }, ctx);
			expect(handled).toBe(true);
			expect(ctx.layers).toHaveLength(2);
			expect(ctx.activeStamp?.text).toBe('B');
			expect(ctx.selectedStampIds.size).toBe(0);
			expect(ctx.onSelectStamp).not.toHaveBeenCalled();
			expect({ x: s1.x, y: s1.y }).toEqual({ x: 100, y: 100 });
		});

		it('places a new stamp instead of dragging the active one by its body in stamp mode', () => {
			const s1 = createStamp('s1', 100, 100);
			const ctx = createTestContext({
				layers: [{ type: 'stamp', id: 's1', stamp: s1 }],
				activeStamp: s1,
			});

			onStampDown({ x: 100, y: 100 }, ctx);
			expect(ctx.commitActiveStamp).toHaveBeenCalledWith(false);
			expect(ctx.layers).toHaveLength(2);
			expect(ctx.activeStamp).not.toBe(s1);
		});

		it('selects existing stamp from layer stack when clicked in select mode', () => {
			const s1 = createStamp('s1', 100, 100);
			const layer: LayerState<unknown> = { type: 'stamp', id: 's1', stamp: s1 };
			const ctx = createTestContext({
				currentMode: 'select',
				layers: [layer],
				activeStamp: null,
			});

			const handled = onStampDown({ x: 100, y: 100 }, ctx);
			expect(handled).toBe(true);
			expect(ctx.activeStamp).toBe(s1);
			expect(ctx.selectedStampIds.has('s1')).toBe(true);
			expect(ctx.onSelectStamp).toHaveBeenCalledWith(s1);
			expect(ctx.isDraggingStamp).toBe(false);
		});

		it('does not move an item dragged by its body in select mode', () => {
			const s1 = createStamp('s1', 100, 100);
			const ctx = createTestContext({
				currentMode: 'select',
				layers: [{ type: 'stamp', id: 's1', stamp: s1 }],
				activeStamp: s1,
			});

			onStampDown({ x: 100, y: 100 }, ctx);
			onStampMove({ x: 160, y: 140 }, ctx);
			expect({ x: s1.x, y: s1.y }).toEqual({ x: 100, y: 100 });
		});

		it('returns false when stamp text is empty and no active stamp is clicked', () => {
			const ctx = createTestContext({
				activeStampText: '',
				activeStamp: null,
			});

			const handled = onStampDown({ x: 50, y: 50 }, ctx);
			expect(handled).toBe(false);
			expect(ctx.layers).toHaveLength(0);
		});
	});

	describe('handles of the active item', () => {
		const handleAt = (ctx: StampToolContext, kind: string) => {
			const { measureCtx, activeStamp } = ctx;
			if (!measureCtx || !activeStamp) throw new Error('no active item');
			const h = getItemHandles(activeStamp, ctx.u, measureCtx, getHandleView(ctx), {
				resize: true,
			}).find((x) => x.kind === kind);
			if (!h) throw new Error(`no ${kind} handle`);
			return { x: h.x, y: h.y };
		};

		it('scales a stamp around its centre, so a note stays on its line', () => {
			const s1: StampItem = { ...createStamp('s1', 300, 300), category: 'notes' };
			const ctx = createTestContext({
				layers: [{ type: 'stamp', id: 's1', stamp: s1 }],
				activeStamp: s1,
			});
			const start = handleAt(ctx, 'resize');

			expect(onStampDown(start, ctx)).toBe(true);
			expect(ctx.isDraggingResize).toBe('right');
			onStampMove({ x: 300 + (start.x - 300) * 2, y: 300 + (start.y - 300) * 2 }, ctx);
			expect(s1.size).toBe(40);
			expect({ x: s1.x, y: s1.y }).toEqual({ x: 300, y: 300 });
		});

		it('does not jump a shape when its resize handle is grabbed outside the corner', () => {
			const shape: StampItem = {
				...createStamp('r', 300, 300),
				category: 'shapes',
				shapeType: 'rect',
				width: 100,
				height: 60,
			};
			const ctx = createTestContext({
				layers: [{ type: 'stamp', id: 'r', stamp: shape }],
				activeStamp: shape,
			});
			const start = handleAt(ctx, 'resize');

			onStampDown(start, ctx);
			expect(ctx.isDraggingCorner).toBe('br');
			onStampMove(start, ctx);
			expect({ w: shape.width, h: shape.height }).toEqual({ w: 100, h: 60 });
		});

		it('deletes the active item with a tap on the delete handle', () => {
			const s1 = createStamp('s1', 300, 300);
			const ctx = createTestContext({
				layers: [{ type: 'stamp', id: 's1', stamp: s1 }],
				activeStamp: s1,
			});
			expect(onStampDown(handleAt(ctx, 'delete'), ctx)).toBe(true);
			expect(ctx.deleteActiveStamp).toHaveBeenCalled();
			// The caller copies the context back: the deleted item must not stay active
			expect(ctx.activeStamp).toBeNull();
		});

		const rectShape = (): StampItem => ({
			...createStamp('r', 300, 300),
			category: 'shapes',
			shapeType: 'rect',
			width: 100,
			height: 60,
		});

		it('changes width and height of a shape apart, keeping its top-left corner', () => {
			const shape = rectShape();
			const ctx = createTestContext({
				layers: [{ type: 'stamp', id: 'r', stamp: shape }],
				activeStamp: shape,
			});
			const { measureCtx } = ctx;
			if (!measureCtx) throw new Error('no measure ctx');
			const anchor = getFrameAnchor(shape, 1, measureCtx);
			const start = handleAt(ctx, 'resize');
			onStampDown(start, ctx);
			onStampMove({ x: start.x + 50, y: start.y - 20 }, ctx);
			expect({ w: shape.width, h: shape.height }).toEqual({ w: 150, h: 40 });
			const after = getFrameAnchor(shape, 1, measureCtx);
			expect(after.x).toBeCloseTo(anchor.x, 5);
			expect(after.y).toBeCloseTo(anchor.y, 5);
		});

		it('keeps the on-screen top-left corner of a turned shape while resizing', () => {
			const shape: StampItem = { ...rectShape(), rotation: Math.PI };
			const ctx = createTestContext({
				layers: [{ type: 'stamp', id: 'r', stamp: shape }],
				activeStamp: shape,
			});
			const { measureCtx } = ctx;
			if (!measureCtx) throw new Error('no measure ctx');
			const anchor = getFrameAnchor(shape, 1, measureCtx);
			const start = handleAt(ctx, 'resize');
			onStampDown(start, ctx);
			onStampMove({ x: start.x + 50, y: start.y - 20 }, ctx);
			// Right on screen is still wider, up on screen is still lower
			expect({ w: shape.width, h: shape.height }).toEqual({ w: 150, h: 40 });
			const after = getFrameAnchor(shape, 1, measureCtx);
			expect(after.x).toBeCloseTo(anchor.x, 5);
			expect(after.y).toBeCloseTo(anchor.y, 5);
			expect(anchor.x).toBeLessThan(300);
			expect(anchor.y).toBeLessThan(300);
		});

		it('snaps a nearly square shape to a square while resizing', () => {
			const shape = rectShape();
			const ctx = createTestContext({
				layers: [{ type: 'stamp', id: 'r', stamp: shape }],
				activeStamp: shape,
			});
			const start = handleAt(ctx, 'resize');
			onStampDown(start, ctx);
			onStampMove({ x: start.x, y: start.y + 37 }, ctx);
			expect({ w: shape.width, h: shape.height }).toEqual({ w: 100, h: 100 });
		});

		it('snaps rotation to right angles', () => {
			const shape = rectShape();
			const ctx = createTestContext({
				layers: [{ type: 'stamp', id: 'r', stamp: shape }],
				activeStamp: shape,
			});
			const start = handleAt(ctx, 'rotate');
			onStampDown(start, ctx);
			// Turn the finger by 87° around the pivot: the shape lands on exactly 90°
			const a0 = Math.atan2(start.y - 300, start.x - 300) + (87 * Math.PI) / 180;
			const r = Math.hypot(start.x - 300, start.y - 300);
			onStampMove({ x: 300 + Math.cos(a0) * r, y: 300 + Math.sin(a0) * r }, ctx);
			expect(shape.rotation).toBeCloseTo(Math.PI / 2);
		});

		it('scales text from its top-left corner', () => {
			const text = createStamp('t', 300, 300, 'Allegro');
			const ctx = createTestContext({
				layers: [{ type: 'stamp', id: 't', stamp: text }],
				activeStamp: text,
			});
			const { measureCtx } = ctx;
			if (!measureCtx) throw new Error('no measure ctx');
			const anchor = getFrameAnchor(text, 1, measureCtx);
			const start = handleAt(ctx, 'resize');
			onStampDown(start, ctx);
			onStampMove(
				{ x: anchor.x + (start.x - anchor.x) * 2, y: anchor.y + (start.y - anchor.y) * 2 },
				ctx,
			);
			expect(text.size).toBeGreaterThan(20);
			const after = getFrameAnchor(text, 1, measureCtx);
			expect(after.x).toBeCloseTo(anchor.x, 0);
			expect(after.y).toBeCloseTo(anchor.y, 0);
		});

		it('keeps adding strokes to one drawing while it is pending', () => {
			const ctx = createTestContext({ stampCategory: 'draw', activeStamp: null });
			onStampDown({ x: 100, y: 100 }, ctx);
			onStampUp(ctx);
			onStampDown({ x: 200, y: 200 }, ctx);
			expect(ctx.commitActiveStamp).not.toHaveBeenCalled();
			expect(ctx.accumulatedDrawingPaths).toHaveLength(1);
		});

		it('moves the item by the move handle by the pointer delta', () => {
			const s1 = createStamp('s1', 300, 300);
			const ctx = createTestContext({
				layers: [{ type: 'stamp', id: 's1', stamp: s1 }],
				activeStamp: s1,
			});
			const start = handleAt(ctx, 'move');

			onStampDown(start, ctx);
			expect(ctx.isDraggingHandle).toBe(true);
			onStampMove({ x: start.x + 20, y: start.y }, ctx);
			onStampMove({ x: start.x + 60, y: start.y + 10 }, ctx);
			expect(s1.x).toBeGreaterThan(300);
			expect(s1.y).toBeGreaterThan(300);
		});
	});

	describe('onStampMove', () => {
		it('returns false if activeStamp is null', () => {
			const ctx = createTestContext({ activeStamp: null });
			const handled = onStampMove({ x: 10, y: 10 }, ctx);
			expect(handled).toBe(false);
		});

		it('moves active stamp position when dragging stamp', () => {
			const s1 = createStamp('s1', 100, 100);
			const layer: LayerState<unknown> = { type: 'stamp', id: 's1', stamp: s1 };
			const ctx = createTestContext({
				activeStamp: s1,
				layers: [layer],
				isDraggingStamp: true,
				dragMoved: true,
				dragOffset: { x: 0, y: 0 },
			});

			const handled = onStampMove({ x: 150, y: 160 }, ctx);
			expect(handled).toBe(true);
			expect(s1.x).toBe(150);
			expect(s1.y).toBe(160);
			expect(ctx.render).toHaveBeenCalled();
		});

		it('rotates active shape when isDraggingRotate is true', () => {
			const s1: StampItem = {
				...createStamp('s1', 100, 100),
				shapeType: 'rect',
				rotation: 0,
			};
			const layer: LayerState<unknown> = { type: 'stamp', id: 's1', stamp: s1 };
			const ctx = createTestContext({
				activeStamp: s1,
				layers: [layer],
				isDraggingRotate: true,
				rotateStartAngle: 0,
				rotateInitialAngle: 0,
			});

			const handled = onStampMove({ x: 100, y: 200 }, ctx); // Angle PI/2
			expect(handled).toBe(true);
			expect(s1.rotation).toBeCloseTo(Math.PI / 2);
			expect(ctx.render).toHaveBeenCalled();
		});
	});

	describe('onStampUp', () => {
		it('resets drag flags and saves history if moved', () => {
			const ctx = createTestContext({
				isDraggingStamp: true,
				dragMoved: true,
			});

			onStampUp(ctx);
			expect(ctx.isDraggingStamp).toBe(false);
			expect(ctx.saveHistory).toHaveBeenCalled();
		});
	});

	describe('onStampCancel', () => {
		it('resets dragging and drawing states', () => {
			const ctx = createTestContext({
				isDraggingStamp: true,
				isDrawingStamp: true,
				currentDrawingPath: [{ x: 1, y: 1 }],
				dragMoved: true,
			});

			onStampCancel(ctx);
			expect(ctx.isDraggingStamp).toBe(false);
			expect(ctx.isDrawingStamp).toBe(false);
			expect(ctx.currentDrawingPath).toEqual([]);
			expect(ctx.saveHistory).toHaveBeenCalled();
		});
	});
});
