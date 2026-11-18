import { describe, expect, it, vi } from 'vitest';
import {
	RulerToolContext,
	onRulerDown,
	onRulerMove,
	onRulerUp,
} from '@/services/editor-tools/ruler-tool.service';
import { RulerItem, StampMeasureContext } from '@/types/editor.types';

function createMockCtx(overrides: Partial<RulerToolContext> = {}): RulerToolContext {
	const mockMeasureCtx: StampMeasureContext = {
		font: '',
		textAlign: 'start',
		textBaseline: 'alphabetic',
		canvas: { width: 1000, height: 1000 },
		save: vi.fn(),
		restore: vi.fn(),
		measureText: () => ({ width: 20 }),
	};

	return {
		rulers: [],
		activeRulerId: null,
		isDragging: false,
		dragMoved: false,
		dragOffset: { x: 0, y: 0 },
		draggedStampIds: [],
		rulersVisible: true,
		rulersLockEqualDistance: false,
		rulersAttachContent: false,
		layers: [],
		activeStamp: null,
		canvasHeight: 1000,
		U: 1,
		ctx: mockMeasureCtx,
		getStamps: () => [],
		saveHistory: vi.fn(),
		scheduleRender: vi.fn(),
		onEnableRulers: vi.fn(),
		onNotify: vi.fn(),
		onRulersCountChange: vi.fn(),
		...overrides,
	};
}

describe('ruler-tool.service', () => {
	describe('onRulerDown', () => {
		it('auto-enables rulers and notifies user if rulers were hidden', () => {
			const ctx = createMockCtx({ rulersVisible: false });
			onRulerDown({ x: 100, y: 200 }, ctx);

			expect(ctx.onEnableRulers).toHaveBeenCalled();
			expect(ctx.onNotify).toHaveBeenCalledWith('Відображення лінійок увімкнено');
		});

		it('creates new ruler on empty canvas and saves history', () => {
			const ctx = createMockCtx();
			onRulerDown({ x: 100, y: 250 }, ctx);

			expect(ctx.rulers).toHaveLength(1);
			expect(ctx.rulers[0]?.y).toBe(250);
			expect(ctx.activeRulerId).toBe(ctx.rulers[0]?.id);
			expect(ctx.isDragging).toBe(true);
			expect(ctx.saveHistory).toHaveBeenCalled();
			expect(ctx.scheduleRender).toHaveBeenCalled();
			expect(ctx.onRulersCountChange).toHaveBeenCalledWith(1);
		});

		it('activates and starts dragging existing ruler when clicked near it', () => {
			const ruler: RulerItem = { id: 'r1', y: 300 };
			const ctx = createMockCtx({ rulers: [ruler] });

			onRulerDown({ x: 50, y: 302 }, ctx);

			expect(ctx.activeRulerId).toBe('r1');
			expect(ctx.isDragging).toBe(true);
			expect(ctx.dragOffset).toEqual({ x: 0, y: 2 });
			expect(ctx.scheduleRender).toHaveBeenCalled();
		});

		it('redistributes rulers evenly when lock equal distance is active and 3+ rulers exist', () => {
			const ctx = createMockCtx({
				rulers: [
					{ id: 'r1', y: 100 },
					{ id: 'r2', y: 150 },
				],
				rulersLockEqualDistance: true,
			});

			onRulerDown({ x: 100, y: 500 }, ctx);

			expect(ctx.rulers).toHaveLength(3);
			const sorted = [...ctx.rulers].sort((a, b) => a.y - b.y);
			expect(sorted[0]?.y).toBe(100);
			expect(sorted[1]?.y).toBe(300);
			expect(sorted[2]?.y).toBe(500);
		});
	});

	describe('onRulerMove', () => {
		it('does nothing when not dragging', () => {
			const ctx = createMockCtx({ isDragging: false });
			onRulerMove({ x: 100, y: 200 }, ctx);

			expect(ctx.scheduleRender).not.toHaveBeenCalled();
		});

		it('updates ruler position and marks dragMoved as true', () => {
			const ruler: RulerItem = { id: 'r1', y: 100 };
			const ctx = createMockCtx({
				rulers: [ruler],
				activeRulerId: 'r1',
				isDragging: true,
				dragOffset: { x: 0, y: 0 },
			});

			onRulerMove({ x: 100, y: 180 }, ctx);

			expect(ruler.y).toBe(180);
			expect(ctx.dragMoved).toBe(true);
			expect(ctx.scheduleRender).toHaveBeenCalled();
		});

		it('clamps ruler position to canvas bounds [0, canvasHeight]', () => {
			const ruler: RulerItem = { id: 'r1', y: 100 };
			const ctx = createMockCtx({
				rulers: [ruler],
				activeRulerId: 'r1',
				isDragging: true,
				canvasHeight: 500,
			});

			onRulerMove({ x: 100, y: 600 }, ctx);
			expect(ruler.y).toBe(500);

			onRulerMove({ x: 100, y: -50 }, ctx);
			expect(ruler.y).toBe(0);
		});

		it('translates all rulers together when dragging inner ruler with equal distance lock', () => {
			const r1: RulerItem = { id: 'r1', y: 100 };
			const r2: RulerItem = { id: 'r2', y: 200 };
			const r3: RulerItem = { id: 'r3', y: 300 };

			const ctx = createMockCtx({
				rulers: [r1, r2, r3],
				activeRulerId: 'r2',
				isDragging: true,
				rulersLockEqualDistance: true,
			});

			onRulerMove({ x: 100, y: 250 }, ctx);

			expect(r2.y).toBe(250);
			expect(r1.y).toBe(150);
			expect(r3.y).toBe(350);
		});
	});

	describe('onRulerUp', () => {
		it('saves history only if ruler was moved', () => {
			const ctx = createMockCtx({
				isDragging: true,
				dragMoved: true,
			});

			onRulerUp(ctx);

			expect(ctx.isDragging).toBe(false);
			expect(ctx.saveHistory).toHaveBeenCalled();
		});

		it('does not save history if ruler was just clicked without movement', () => {
			const ctx = createMockCtx({
				isDragging: true,
				dragMoved: false,
			});

			onRulerUp(ctx);

			expect(ctx.isDragging).toBe(false);
			expect(ctx.saveHistory).not.toHaveBeenCalled();
		});
	});
});
