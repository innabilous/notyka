import { describe, expect, it, vi } from 'vitest';
import {
	MultiDragOffsetItem,
	onSelectCancel,
	onSelectEmptyDown,
	onSelectMove,
	onSelectUp,
	SelectToolContext,
	tryStartMultiDrag,
} from '@/services/editor-tools/select-tool.service';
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

function createTestContext(overrides: Partial<SelectToolContext> = {}): SelectToolContext {
	return {
		areaSelectEnabled: true,
		selectionShape: 'rect',
		selectionMode: 'inside',
		selectFilterCategory: 'all',
		u: 1,
		measureCtx: createMockMeasureContext(),
		stamps: [],
		selectedStampIds: new Set<string>(),
		isAreaSelecting: false,
		areaSelectPoints: [],
		dragStartPt: null,
		dragMoved: false,
		isDraggingMulti: false,
		multiDragStartPt: null,
		multiDragOffsets: [],
		activeStamp: null,
		activeOrig: '',
		onSelectedCountChange: vi.fn(),
		onSelectStamp: vi.fn(),
		commitActiveStamp: vi.fn(),
		saveHistory: vi.fn(),
		scheduleRender: vi.fn(),
		...overrides,
	};
}

describe('select-tool.service', () => {
	describe('tryStartMultiDrag', () => {
		it('returns false if selectedStampIds has fewer than 2 stamps', () => {
			const s1 = createStamp('s1', 100, 100);
			const ctx = createTestContext({
				stamps: [s1],
				selectedStampIds: new Set(['s1']),
			});

			const started = tryStartMultiDrag({ x: 100, y: 100 }, ctx);
			expect(started).toBe(false);
			expect(ctx.isDraggingMulti).toBe(false);
		});

		it('starts multi-drag when clicking inside the bounding box of multiple selected stamps', () => {
			const s1 = createStamp('s1', 100, 100);
			const s2 = createStamp('s2', 200, 200);
			const ctx = createTestContext({
				stamps: [s1, s2],
				selectedStampIds: new Set(['s1', 's2']),
			});

			const started = tryStartMultiDrag({ x: 150, y: 150 }, ctx);
			expect(started).toBe(true);
			expect(ctx.isDraggingMulti).toBe(true);
			expect(ctx.multiDragStartPt).toEqual({ x: 150, y: 150 });
			expect(ctx.multiDragOffsets).toHaveLength(2);
		});

		it('returns false when clicking outside the multi-selection bounding box', () => {
			const s1 = createStamp('s1', 100, 100);
			const s2 = createStamp('s2', 120, 120);
			const ctx = createTestContext({
				stamps: [s1, s2],
				selectedStampIds: new Set(['s1', 's2']),
			});

			const started = tryStartMultiDrag({ x: 9999, y: 9999 }, ctx);
			expect(started).toBe(false);
			expect(ctx.isDraggingMulti).toBe(false);
		});
	});

	describe('onSelectEmptyDown', () => {
		it('initiates area selection when areaSelectEnabled is true', () => {
			const ctx = createTestContext({ areaSelectEnabled: true });
			onSelectEmptyDown({ x: 50, y: 50 }, ctx);

			expect(ctx.isAreaSelecting).toBe(true);
			expect(ctx.areaSelectPoints).toEqual([{ x: 50, y: 50 }]);
			expect(ctx.dragStartPt).toEqual({ x: 50, y: 50 });
			expect(ctx.dragMoved).toBe(false);
		});

		it('clears selection when areaSelectEnabled is false', () => {
			const ctx = createTestContext({
				areaSelectEnabled: false,
				selectedStampIds: new Set(['s1']),
			});
			onSelectEmptyDown({ x: 50, y: 50 }, ctx);

			expect(ctx.isAreaSelecting).toBe(false);
			expect(ctx.selectedStampIds.size).toBe(0);
			expect(ctx.onSelectedCountChange).toHaveBeenCalledWith(0);
			expect(ctx.commitActiveStamp).toHaveBeenCalledWith(false);
		});
	});

	describe('onSelectMove', () => {
		it('returns false when neither area selecting nor multi-dragging', () => {
			const ctx = createTestContext();
			const consumed = onSelectMove({ x: 10, y: 10 }, ctx);

			expect(consumed).toBe(false);
		});

		it('updates marquee rectangle points during area selection', () => {
			const ctx = createTestContext({
				isAreaSelecting: true,
				selectionShape: 'rect',
				areaSelectPoints: [{ x: 10, y: 10 }],
			});

			const consumed = onSelectMove({ x: 80, y: 80 }, ctx);
			expect(consumed).toBe(true);
			expect(ctx.dragMoved).toBe(true);
			expect(ctx.areaSelectPoints).toEqual([
				{ x: 10, y: 10 },
				{ x: 80, y: 80 },
			]);
			expect(ctx.scheduleRender).toHaveBeenCalled();
		});

		it('appends lasso points when distance threshold is reached', () => {
			const ctx = createTestContext({
				isAreaSelecting: true,
				selectionShape: 'lasso',
				areaSelectPoints: [{ x: 10, y: 10 }],
			});

			onSelectMove({ x: 11, y: 11 }, ctx); // Distance < 4
			expect(ctx.areaSelectPoints).toHaveLength(1);

			onSelectMove({ x: 20, y: 20 }, ctx); // Distance > 4
			expect(ctx.areaSelectPoints).toHaveLength(2);
			expect(ctx.areaSelectPoints[1]).toEqual({ x: 20, y: 20 });
		});

		it('shifts stamps during multi-drag', () => {
			const s1 = createStamp('s1', 100, 100);
			const s2 = createStamp('s2', 200, 200);
			const offsets: MultiDragOffsetItem[] = [
				{ id: 's1', x: 100, y: 100, minDx: -100, maxDx: 500, minDy: -100, maxDy: 500 },
				{ id: 's2', x: 200, y: 200, minDx: -200, maxDx: 500, minDy: -200, maxDy: 500 },
			];
			const ctx = createTestContext({
				isDraggingMulti: true,
				multiDragStartPt: { x: 50, y: 50 },
				multiDragOffsets: offsets,
				stamps: [s1, s2],
			});

			const consumed = onSelectMove({ x: 70, y: 60 }, ctx);
			expect(consumed).toBe(true);
			expect(ctx.dragMoved).toBe(true);
			expect(s1.x).toBe(120);
			expect(s1.y).toBe(110);
			expect(s2.x).toBe(220);
			expect(s2.y).toBe(210);
			expect(ctx.scheduleRender).toHaveBeenCalled();
		});
	});

	describe('onSelectUp', () => {
		it('returns false when neither area selecting nor multi-dragging', () => {
			const ctx = createTestContext();
			const consumed = onSelectUp(ctx);
			expect(consumed).toBe(false);
		});

		it('clears selection on simple short click in area select mode', () => {
			const ctx = createTestContext({
				isAreaSelecting: true,
				areaSelectPoints: [
					{ x: 10, y: 10 },
					{ x: 11, y: 11 },
				],
				selectedStampIds: new Set(['s1']),
			});

			const consumed = onSelectUp(ctx);
			expect(consumed).toBe(true);
			expect(ctx.isAreaSelecting).toBe(false);
			expect(ctx.selectedStampIds.size).toBe(0);
			expect(ctx.onSelectedCountChange).toHaveBeenCalledWith(0);
			expect(ctx.scheduleRender).toHaveBeenCalled();
		});

		it('selects matched stamps when marquee drag encloses them', () => {
			const s1 = createStamp('s1', 50, 50);
			const ctx = createTestContext({
				isAreaSelecting: true,
				areaSelectPoints: [
					{ x: 0, y: 0 },
					{ x: 100, y: 100 },
				],
				stamps: [s1],
			});

			const consumed = onSelectUp(ctx);
			expect(consumed).toBe(true);
			expect(ctx.isAreaSelecting).toBe(false);
			expect(ctx.selectedStampIds.has('s1')).toBe(true);
			expect(ctx.onSelectedCountChange).toHaveBeenCalledWith(1);
			expect(ctx.onSelectStamp).toHaveBeenCalledWith(s1);
			expect(ctx.activeStamp).toBe(s1);
			expect(ctx.scheduleRender).toHaveBeenCalled();
		});

		it('saves history and resets multi-drag if stamps moved', () => {
			const ctx = createTestContext({
				isDraggingMulti: true,
				dragMoved: true,
				multiDragStartPt: { x: 10, y: 10 },
			});

			const consumed = onSelectUp(ctx);
			expect(consumed).toBe(true);
			expect(ctx.isDraggingMulti).toBe(false);
			expect(ctx.multiDragStartPt).toBeNull();
			expect(ctx.saveHistory).toHaveBeenCalled();
			expect(ctx.scheduleRender).toHaveBeenCalled();
		});
	});

	describe('onSelectCancel', () => {
		it('resets area selection and multi-drag without crashing', () => {
			const ctx = createTestContext({
				isAreaSelecting: true,
				areaSelectPoints: [{ x: 1, y: 1 }],
				isDraggingMulti: true,
				dragMoved: true,
			});

			onSelectCancel(ctx);
			expect(ctx.isAreaSelecting).toBe(false);
			expect(ctx.areaSelectPoints).toEqual([]);
			expect(ctx.isDraggingMulti).toBe(false);
			expect(ctx.saveHistory).toHaveBeenCalled();
		});
	});

	describe('area selection (183)', () => {
		const marquee = (
			ctx: SelectToolContext,
			from: { x: number; y: number },
			to: { x: number; y: number },
		) => {
			onSelectEmptyDown(from, ctx);
			onSelectMove(to, ctx);
			onSelectUp(ctx);
		};

		it('catches an item fully inside a tight marquee', () => {
			const s1 = createStamp('s1', 100, 100);
			const ctx = createTestContext({ stamps: [s1] });
			marquee(ctx, { x: 90, y: 84 }, { x: 110, y: 110 });
			expect([...ctx.selectedStampIds]).toEqual(['s1']);
			expect(ctx.activeStamp).toBe(s1);
		});

		it('catches a turned item by its turned frame', () => {
			const s1: StampItem = { ...createStamp('s1', 100, 100, 'AAAA'), rotation: Math.PI / 2 };
			const ctx = createTestContext({ stamps: [s1] });
			// Upright the text is 40px wide; turned it is tall and narrow
			marquee(ctx, { x: 88, y: 75 }, { x: 115, y: 125 });
			expect([...ctx.selectedStampIds]).toEqual(['s1']);
		});

		it('catches with intersect when the marquee only touches the item', () => {
			const s1 = createStamp('s1', 100, 100);
			const ctx = createTestContext({ stamps: [s1], selectionMode: 'intersect' });
			marquee(ctx, { x: 60, y: 60 }, { x: 98, y: 95 });
			expect([...ctx.selectedStampIds]).toEqual(['s1']);
		});

		it('catches two items with a lasso around them', () => {
			const s1 = createStamp('s1', 100, 100);
			const s2 = createStamp('s2', 160, 100);
			const ctx = createTestContext({ stamps: [s1, s2], selectionShape: 'lasso' });
			onSelectEmptyDown({ x: 80, y: 70 }, ctx);
			for (const pt of [
				{ x: 130, y: 65 },
				{ x: 185, y: 70 },
				{ x: 190, y: 130 },
				{ x: 130, y: 135 },
				{ x: 75, y: 130 },
				{ x: 78, y: 75 },
			]) {
				onSelectMove(pt, ctx);
			}
			onSelectUp(ctx);
			expect(new Set(ctx.selectedStampIds)).toEqual(new Set(['s1', 's2']));
			expect(ctx.activeStamp).toBeNull();
		});

		it('selects the item under a tap when area selection is on', () => {
			const s1 = createStamp('s1', 100, 100);
			const ctx = createTestContext({ stamps: [s1] });
			onSelectEmptyDown({ x: 100, y: 98 }, ctx);
			onSelectUp(ctx);
			expect([...ctx.selectedStampIds]).toEqual(['s1']);
			expect(ctx.activeStamp).toBe(s1);
		});

		it('forgets the old active item when a group or nothing is selected', () => {
			const old = createStamp('old', 400, 400);
			const ctx = createTestContext({ stamps: [old], activeStamp: old });
			onSelectEmptyDown({ x: 10, y: 10 }, ctx);
			onSelectUp(ctx);
			// The caller copies activeStamp back; a stale one would come back to life
			expect(ctx.activeStamp).toBeNull();
		});
	});
});
