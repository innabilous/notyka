import { describe, expect, it, vi } from 'vitest';
import {
	MultiDragOffsetItem,
	onSelectCancel,
	onSelectEmptyDown,
	onSelectMove,
	onSelectUp,
	SelectToolContext,
	startGroupHandle,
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
		groupOp: null,
		canvasWidth: 2000,
		canvasHeight: 2000,
		onSelectedCountChange: vi.fn(),
		onSelectStamp: vi.fn(),
		commitActiveStamp: vi.fn(),
		saveHistory: vi.fn(),
		scheduleRender: vi.fn(),
		...overrides,
	};
}

describe('select-tool.service', () => {
	describe('group handles (184)', () => {
		const groupCtx = (items: StampItem[]) =>
			createTestContext({ stamps: items, selectedStampIds: new Set(items.map((i) => i.id)) });

		it('does nothing for fewer than 2 selected items', () => {
			const s1 = createStamp('s1', 100, 100);
			const ctx = groupCtx([s1]);
			expect(startGroupHandle('move', { x: 100, y: 150 }, ctx)).toBe(false);
			expect(ctx.isDraggingMulti).toBe(false);
		});

		it('moves the group from its move handle', () => {
			const s1 = createStamp('s1', 100, 100);
			const s2 = createStamp('s2', 200, 200);
			const ctx = groupCtx([s1, s2]);
			expect(startGroupHandle('move', { x: 150, y: 260 }, ctx)).toBe(true);
			expect(ctx.isDraggingMulti).toBe(true);
			expect(ctx.multiDragOffsets).toHaveLength(2);
		});

		it('scales the group from its top-left corner, sizes included', () => {
			const s1 = createStamp('s1', 100, 100);
			const s2 = createStamp('s2', 200, 200);
			const ctx = groupCtx([s1, s2]);
			startGroupHandle('resize', { x: 220, y: 220 }, ctx);
			const op = ctx.groupOp;
			if (!op) throw new Error('no group op');
			const { pivot } = op;
			// Twice as far from the pivot: twice as big
			onSelectMove({ x: pivot.x + (220 - pivot.x) * 2, y: pivot.y + (220 - pivot.y) * 2 }, ctx);
			expect(s1.size).toBeCloseTo(40);
			expect(s2.x).toBeCloseTo(pivot.x + (200 - pivot.x) * 2);
			onSelectUp(ctx);
			expect(ctx.groupOp).toBeNull();
			expect(ctx.saveHistory).toHaveBeenCalled();
		});

		it('keeps sizes whole while scaling the group', () => {
			const s1 = createStamp('s1', 100, 100);
			const ctx = groupCtx([s1, createStamp('s2', 200, 200)]);
			startGroupHandle('resize', { x: 220, y: 220 }, ctx);
			const op = ctx.groupOp;
			if (!op) throw new Error('no group op');
			// 1.137 times as far: 20 * 1.137 = 22.74, rounded to 23
			const r = 1.137;
			onSelectMove(
				{ x: op.pivot.x + (220 - op.pivot.x) * r, y: op.pivot.y + (220 - op.pivot.y) * r },
				ctx,
			);
			expect(s1.size).toBe(23);
		});

		it('turns the group around its centre and snaps to a right angle', () => {
			const s1: StampItem = { ...createStamp('s1', 100, 100), category: 'text' };
			const s2: StampItem = { ...createStamp('s2', 200, 100), category: 'text' };
			const ctx = groupCtx([s1, s2]);
			startGroupHandle('rotate', { x: 150, y: 200 }, ctx);
			const op = ctx.groupOp;
			if (!op) throw new Error('no group op');
			// A quarter turn minus 3°: lands exactly on 90°
			const r = Math.hypot(150 - op.pivot.x, 200 - op.pivot.y);
			const a = Math.atan2(200 - op.pivot.y, 150 - op.pivot.x) + (87 * Math.PI) / 180;
			onSelectMove({ x: op.pivot.x + Math.cos(a) * r, y: op.pivot.y + Math.sin(a) * r }, ctx);
			expect(s1.rotation).toBeCloseTo(Math.PI / 2);
			// A point (x, y) turns to (px - (y - py), py + (x - px)) around the pivot
			expect(s1.x).toBeCloseTo(op.pivot.x - (100 - op.pivot.y));
			expect(s1.y).toBeCloseTo(op.pivot.y + (100 - op.pivot.x));
			expect(s2.y).toBeCloseTo(op.pivot.y + (200 - op.pivot.x));
		});

		it('puts the group back when the gesture is cancelled', () => {
			const s1 = createStamp('s1', 100, 100);
			const s2 = createStamp('s2', 200, 200);
			const ctx = groupCtx([s1, s2]);
			startGroupHandle('resize', { x: 220, y: 220 }, ctx);
			onSelectMove({ x: 400, y: 400 }, ctx);
			onSelectCancel(ctx);
			expect({ x: s2.x, y: s2.y, size: s2.size }).toEqual({ x: 200, y: 200, size: 20 });
		});
	});

	describe('onSelectEmptyDown', () => {
		it('always starts an area selection, a tap is resolved on release', () => {
			const ctx = createTestContext();
			onSelectEmptyDown({ x: 50, y: 50 }, ctx);

			expect(ctx.isAreaSelecting).toBe(true);
			expect(ctx.areaSelectPoints).toEqual([{ x: 50, y: 50 }]);
			expect(ctx.dragStartPt).toEqual({ x: 50, y: 50 });
			expect(ctx.dragMoved).toBe(false);
		});

		it('clears the selection with a tap on empty space', () => {
			const ctx = createTestContext({ selectedStampIds: new Set(['s1']) });
			onSelectEmptyDown({ x: 50, y: 50 }, ctx);
			onSelectUp(ctx);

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

		it('selects the item under a tap', () => {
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
