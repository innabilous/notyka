import { describe, expect, it, vi } from 'vitest';
import {
	calculateStampBox,
	clampStampPosition,
	getDeleteCoords,
	getHandleCoords,
	getMultiSelectionBounds,
	getResizeHandleCoords,
	getStampBoundingPoints,
	getStampBoxOffsets,
	getStampItemHorizontalSnap,
	getStampLines,
	isPointInDelete,
	isPointInHandle,
	isPointInResizeHandle,
	isPointInRotateHandle,
	isPointInStamp,
	isPointInStampBounds,
	isPointInStampCenter,
	isStampInSelection,
	getCanvasThemeColors,
	invalidateCanvasThemeCache,
	drawTrashButton,
	drawSmartGuide,
	drawRulers,
	drawAreaSelectionOverlay,
	drawMultiSelectionBox,
	drawStamp,
	CanvasDrawingContext,
	TrashButtonContext,
} from '@/services/canvas-renderer.service';
import { Point, RulerItem, SnapGuide, StampItem, StampMeasureContext } from '@/types/editor.types';

const U = 1;
const CHAR_WIDTH = 10;

function createCtx(canvasW = 1000, canvasH = 1000): StampMeasureContext {
	return {
		font: '',
		textAlign: 'start',
		textBaseline: 'alphabetic',
		canvas: { width: canvasW, height: canvasH },
		save: () => undefined,
		restore: () => undefined,
		// Fixed glyph width keeps all expectations independent from a real font
		measureText: (text: string) => ({ width: text.length * CHAR_WIDTH }),
	};
}

function createMockDrawingCtx(canvasW = 1000, canvasH = 1000): CanvasDrawingContext {
	return {
		font: '',
		textAlign: 'start',
		textBaseline: 'alphabetic',
		canvas: { width: canvasW, height: canvasH },
		fillStyle: '#000000',
		strokeStyle: '#000000',
		lineWidth: 1,
		lineCap: 'round',
		lineJoin: 'round',
		save: vi.fn(),
		restore: vi.fn(),
		translate: vi.fn(),
		scale: vi.fn(),
		rotate: vi.fn(),
		beginPath: vi.fn(),
		closePath: vi.fn(),
		moveTo: vi.fn(),
		lineTo: vi.fn(),
		stroke: vi.fn(),
		fill: vi.fn(),
		rect: vi.fn(),
		fillRect: vi.fn(),
		roundRect: vi.fn(),
		arc: vi.fn(),
		ellipse: vi.fn(),
		fillText: vi.fn(),
		strokeText: vi.fn(),
		strokeRect: vi.fn(),
		setLineDash: vi.fn(),
		measureText: (text: string) => ({ width: text.length * CHAR_WIDTH }),
	};
}

function textStamp(overrides: Partial<StampItem> = {}): StampItem {
	return {
		id: 'text',
		x: 500,
		y: 500,
		size: 10,
		text: 'AB',
		mainColor: '#000000',
		strokeColor: 'transparent',
		...overrides,
	};
}

function shapeStamp(overrides: Partial<StampItem> = {}): StampItem {
	return {
		id: 'shape',
		x: 500,
		y: 500,
		size: 2,
		text: 'rect',
		category: 'shapes',
		shapeType: 'rect',
		width: 60,
		height: 40,
		mainColor: 'transparent',
		strokeColor: '#ef4444',
		...overrides,
	};
}

function arrowStamp(overrides: Partial<StampItem> = {}): StampItem {
	return shapeStamp({
		id: 'arrow',
		shapeType: 'arrow',
		x: 100,
		y: 100,
		endX: 200,
		endY: 100,
		width: undefined,
		height: undefined,
		...overrides,
	});
}

describe('getStampLines', () => {
	it('returns a single line for short text', () => {
		expect(getStampLines(textStamp(), U, createCtx())).toEqual(['AB']);
	});

	it('splits on explicit line breaks', () => {
		expect(getStampLines(textStamp({ text: 'A\nBB' }), U, createCtx())).toEqual(['A', 'BB']);
	});

	it('wraps long text by words according to canvas width', () => {
		const lines = getStampLines(textStamp({ text: 'aaaa bbbb cccc' }), U, createCtx(100, 100));
		expect(lines).toEqual(['aaaa bbbb', 'cccc']);
	});

	it('keeps a single long word on one line', () => {
		const lines = getStampLines(
			textStamp({ text: 'aaaaaaaaaaaaaaaaaaaa' }),
			U,
			createCtx(100, 100),
		);
		expect(lines).toEqual(['aaaaaaaaaaaaaaaaaaaa']);
	});
});

describe('calculateStampBox', () => {
	it('adds padding around a text stamp without outline', () => {
		const box = calculateStampBox(textStamp(), U, createCtx());
		expect(box.x).toBeCloseTo(485.6);
		expect(box.y).toBeCloseTo(485.6);
		expect(box.w).toBeCloseTo(28.8);
		expect(box.h).toBeCloseTo(28.8);
	});

	it('grows the box by the outline width when stroke is visible', () => {
		const box = calculateStampBox(textStamp({ strokeColor: '#ffffff' }), U, createCtx());
		expect(box.x).toBeCloseTo(484.6);
		expect(box.w).toBeCloseTo(30.8);
	});

	it('accounts for every line of a multiline stamp', () => {
		const box = calculateStampBox(textStamp({ text: 'A\nBBBB' }), U, createCtx());
		expect(box.w).toBeCloseTo(48.8);
		expect(box.h).toBeCloseTo(53.8);
	});

	it('uses width and height of a rectangle shape plus padding', () => {
		const box = calculateStampBox(shapeStamp(), U, createCtx());
		expect(box).toEqual({ x: 462, y: 472, w: 76, h: 56 });
	});

	it('uses radii of a circle shape', () => {
		const sized = calculateStampBox(shapeStamp({ shapeType: 'circle' }), U, createCtx());
		expect(sized).toEqual({ x: 462, y: 472, w: 76, h: 56 });

		const bySize = calculateStampBox(
			shapeStamp({ shapeType: 'circle', width: undefined, height: undefined, size: 10 }),
			U,
			createCtx(),
		);
		expect(bySize).toEqual({ x: 482, y: 482, w: 36, h: 36 });
	});

	it('spans both ends of an arrow', () => {
		const box = calculateStampBox(arrowStamp({ endY: 150 }), U, createCtx());
		expect(box).toEqual({ x: 92, y: 92, w: 116, h: 66 });
	});

	it('scales a freehand drawing by its size relative to the initial size', () => {
		const drawing = textStamp({
			isDrawing: true,
			text: '',
			rawBounds: { width: 100, height: 50 },
			size: 24,
			initialSize: 24,
			strokeWidth: 4,
		});
		const base = calculateStampBox(drawing, U, createCtx());
		expect(base).toEqual({ x: 438, y: 463, w: 124, h: 74 });

		const doubled = calculateStampBox({ ...drawing, size: 48 }, U, createCtx());
		expect(doubled.w).toBeCloseTo(100 * 2 + 4 + 20);
	});
});

describe('getStampBoxOffsets', () => {
	it('is symmetric around the center of a text stamp', () => {
		const offsets = getStampBoxOffsets(textStamp(), U, createCtx());
		expect(offsets.left).toBeCloseTo(14.4);
		expect(offsets.right).toBeCloseTo(14.4);
		expect(offsets.top).toBeCloseTo(14.4);
		expect(offsets.bottom).toBeCloseTo(14.4);
	});
});

describe('clampStampPosition', () => {
	it('keeps a text stamp inside the canvas with side and vertical margins', () => {
		const ctx = createCtx();
		const min = clampStampPosition(-100, -100, textStamp(), U, ctx);
		expect(min.x).toBeCloseTo(21.4);
		expect(min.y).toBeCloseTo(16.4);

		const max = clampStampPosition(5000, 5000, textStamp(), U, ctx);
		expect(max.x).toBeCloseTo(978.6);
		expect(max.y).toBeCloseTo(983.6);
	});

	it('does not move a stamp that is already inside', () => {
		expect(clampStampPosition(300, 400, textStamp(), U, createCtx())).toEqual({ x: 300, y: 400 });
	});

	it('centers a stamp that is larger than the canvas', () => {
		expect(clampStampPosition(0, 0, textStamp(), U, createCtx(20, 20))).toEqual({ x: 10, y: 10 });
	});

	it('keeps a rectangle shape fully visible including stroke', () => {
		const ctx = createCtx();
		expect(clampStampPosition(-5, -5, shapeStamp(), U, ctx)).toEqual({ x: 31, y: 21 });
		expect(clampStampPosition(5000, 5000, shapeStamp(), U, ctx)).toEqual({ x: 969, y: 979 });
	});

	it('uses the rotated projection for a rotated shape', () => {
		const pos = clampStampPosition(-5, -5, shapeStamp({ rotation: Math.PI / 2 }), U, createCtx());
		expect(pos.x).toBeCloseTo(21);
		expect(pos.y).toBeCloseTo(31);
	});

	it('keeps an arrow and its head inside the canvas', () => {
		const ctx = createCtx();
		const min = clampStampPosition(-100, -100, arrowStamp(), U, ctx);
		expect(min.x).toBeCloseTo(1);
		expect(min.y).toBeCloseTo(7);

		const max = clampStampPosition(5000, 5000, arrowStamp(), U, ctx);
		expect(max.x).toBeCloseTo(899);
		expect(max.y).toBeCloseTo(993);
	});
});

describe('getHandleCoords', () => {
	it('places the move handle below the stamp by default', () => {
		const handle = getHandleCoords(textStamp(), U, createCtx());
		expect(handle.isFlipped).toBe(false);
		expect(handle.x).toBe(500);
		expect(handle.y).toBeCloseTo(538.4);
		expect(handle.radius).toBe(14);
	});

	it('flips above the stamp when there is no space below', () => {
		const handle = getHandleCoords(textStamp({ y: 980 }), U, createCtx());
		expect(handle.isFlipped).toBe(true);
		expect(handle.y).toBeCloseTo(941.6);
	});

	it('keeps the handle inside the canvas horizontally', () => {
		const handle = getHandleCoords(textStamp({ x: 2 }), U, createCtx());
		expect(handle.x).toBe(18);
	});
});

describe('getDeleteCoords', () => {
	it('puts the delete button above a text stamp when there is room', () => {
		const d = getDeleteCoords(textStamp(), U, createCtx());
		expect(d.x).toBe(500);
		expect(d.y).toBeCloseTo(470.6);
		expect(d.radius).toBe(9);
	});

	it('moves the delete button next to the handle near the top edge', () => {
		const d = getDeleteCoords(textStamp({ y: 20 }), U, createCtx());
		expect(d.x).toBe(526);
		expect(d.y).toBeCloseTo(58.4);
	});

	it('puts the delete button above a shape and below it near the top edge', () => {
		expect(getDeleteCoords(shapeStamp(), U, createCtx()).y).toBe(467);
		expect(getDeleteCoords(shapeStamp({ y: 20 }), U, createCtx()).y).toBe(53);
	});

	it('anchors the delete button to the middle of an arrow', () => {
		const d = getDeleteCoords(arrowStamp({ y: 300, endY: 300 }), U, createCtx());
		expect(d.x).toBe(150);
		expect(d.y).toBe(287);
	});
});

describe('resize handles', () => {
	it('exposes left and right handles on the sides of a text stamp', () => {
		const handles = getResizeHandleCoords(textStamp(), U, createCtx());
		expect(handles.left.x).toBeCloseTo(485.6);
		expect(handles.right.x).toBeCloseTo(514.4);
		expect(handles.left.y).toBeCloseTo(500);
		expect(handles.left.radius).toBe(6);
	});

	it('exposes arrow endpoints as handles', () => {
		const handles = getResizeHandleCoords(arrowStamp(), U, createCtx());
		expect(handles.left).toMatchObject({ x: 100, y: 100 });
		expect(handles.right).toMatchObject({ x: 200, y: 100 });
	});

	it('hit-tests the left and right edges of a text stamp', () => {
		const ctx = createCtx();
		expect(isPointInResizeHandle({ x: 486, y: 500 }, textStamp(), U, ctx)).toBe('left');
		expect(isPointInResizeHandle({ x: 514, y: 500 }, textStamp(), U, ctx)).toBe('right');
		expect(isPointInResizeHandle({ x: 500, y: 500 }, textStamp(), U, ctx)).toBeNull();
	});

	it('hit-tests arrow endpoints', () => {
		const ctx = createCtx();
		expect(isPointInResizeHandle({ x: 102, y: 101 }, arrowStamp(), U, ctx)).toBe('left');
		expect(isPointInResizeHandle({ x: 198, y: 99 }, arrowStamp(), U, ctx)).toBe('right');
		expect(isPointInResizeHandle({ x: 150, y: 100 }, arrowStamp(), U, ctx)).toBeNull();
	});
});

describe('isPointInRotateHandle', () => {
	it('is available only for rectangle and circle shapes', () => {
		const ctx = createCtx();
		expect(isPointInRotateHandle({ x: 546, y: 464 }, shapeStamp(), U, ctx)).toBe(true);
		expect(isPointInRotateHandle({ x: 500, y: 500 }, shapeStamp(), U, ctx)).toBe(false);
		expect(isPointInRotateHandle({ x: 546, y: 464 }, arrowStamp(), U, ctx)).toBe(false);
		expect(isPointInRotateHandle({ x: 546, y: 464 }, textStamp(), U, ctx)).toBe(false);
	});
});

describe('hit testing', () => {
	const ctx = createCtx();

	it('detects points inside a text stamp box', () => {
		expect(isPointInStamp({ x: 500, y: 500 }, textStamp(), U, ctx)).toBe(true);
		expect(isPointInStamp({ x: 530, y: 500 }, textStamp(), U, ctx)).toBe(false);
	});

	it('requires points to hit the inner core in isPointInStampCenter', () => {
		const stamp = textStamp();
		// Center of text box is hit
		expect(isPointInStampCenter({ x: 500, y: 500 }, stamp, U, ctx)).toBe(true);
		// Outer border of the text box is inside isPointInStamp, but NOT in isPointInStampCenter
		const bx = calculateStampBox(stamp, U, ctx);
		expect(isPointInStamp({ x: bx.x + 1, y: bx.y + 1 }, stamp, U, ctx)).toBe(true);
		expect(isPointInStampCenter({ x: bx.x + 1, y: bx.y + 1 }, stamp, U, ctx)).toBe(false);

		// Shape center vs edge
		const rect = shapeStamp();
		expect(isPointInStampCenter({ x: 500, y: 500 }, rect, U, ctx)).toBe(true);
		expect(isPointInStamp({ x: 535, y: 500 }, rect, U, ctx)).toBe(true);
		expect(isPointInStampCenter({ x: 535, y: 500 }, rect, U, ctx)).toBe(false);
	});

	it('detects points inside a rectangle including hit padding', () => {
		expect(isPointInStamp({ x: 541, y: 500 }, shapeStamp(), U, ctx)).toBe(true);
		expect(isPointInStamp({ x: 543, y: 500 }, shapeStamp(), U, ctx)).toBe(false);
	});

	it('detects points inside an ellipse including hit padding', () => {
		const circle = shapeStamp({ shapeType: 'circle' });
		expect(isPointInStamp({ x: 530, y: 500 }, circle, U, ctx)).toBe(true);
		expect(isPointInStamp({ x: 545, y: 500 }, circle, U, ctx)).toBe(false);
	});

	it('detects points close to an arrow line', () => {
		expect(isPointInStamp({ x: 150, y: 110 }, arrowStamp(), U, ctx)).toBe(true);
		expect(isPointInStamp({ x: 150, y: 120 }, arrowStamp(), U, ctx)).toBe(false);
	});

	it('respects shape rotation', () => {
		const rotated = shapeStamp({ rotation: Math.PI / 2 });
		// After a quarter turn the 60x40 rectangle is 40 wide and 60 tall
		expect(isPointInStamp({ x: 500, y: 540 }, rotated, U, ctx)).toBe(true);
		expect(isPointInStamp({ x: 545, y: 500 }, rotated, U, ctx)).toBe(false);
	});

	it('uses a slightly larger area for bounds hit testing', () => {
		expect(isPointInStampBounds({ x: 480, y: 500 }, textStamp(), U, ctx)).toBe(true);
		expect(isPointInStampBounds({ x: 470, y: 500 }, textStamp(), U, ctx)).toBe(false);
	});

	it('hit-tests the move handle but never for shapes', () => {
		expect(isPointInHandle({ x: 500, y: 538 }, textStamp(), U, ctx)).toBe(true);
		expect(isPointInHandle({ x: 500, y: 500 }, textStamp(), U, ctx)).toBe(false);
		expect(isPointInHandle({ x: 500, y: 538 }, shapeStamp(), U, ctx)).toBe(false);
	});

	it('hit-tests the delete button', () => {
		expect(isPointInDelete({ x: 500, y: 471 }, textStamp(), U, ctx)).toBe(true);
		expect(isPointInDelete({ x: 500, y: 500 }, textStamp(), U, ctx)).toBe(false);
	});
});

describe('getStampBoundingPoints', () => {
	const ctx = createCtx();

	it('returns box corners and center for text', () => {
		const points = getStampBoundingPoints(textStamp(), U, ctx);
		expect(points).toHaveLength(5);
		expect(points[4]).toEqual({ x: 500, y: 500 });
		expect(points[0].x).toBeCloseTo(485.6);
		expect(points[2].y).toBeCloseTo(514.4);
	});

	it('returns rotated corners including stroke width for rectangles', () => {
		const points = getStampBoundingPoints(shapeStamp(), U, ctx);
		expect(points[0]).toEqual({ x: 469, y: 479 });
		expect(points[2]).toEqual({ x: 531, y: 521 });
	});

	it('returns both ends, wings and middle for arrows', () => {
		const points = getStampBoundingPoints(arrowStamp(), U, ctx);
		expect(points).toHaveLength(5);
		expect(points[0]).toEqual({ x: 100, y: 100 });
		expect(points[1]).toEqual({ x: 200, y: 100 });
		expect(points[4]).toEqual({ x: 150, y: 100 });
	});
});

describe('isStampInSelection', () => {
	const ctx = createCtx();
	const stamp = textStamp();
	const rect = (a: Point, b: Point): Point[] => [a, b];

	it('rejects selections with fewer than two points', () => {
		expect(isStampInSelection(stamp, 'rect', 'inside', [{ x: 0, y: 0 }], U, ctx)).toBe(false);
	});

	it('selects a stamp fully covered by a rectangle in inside mode', () => {
		const sel = rect({ x: 480, y: 480 }, { x: 520, y: 520 });
		expect(isStampInSelection(stamp, 'rect', 'inside', sel, U, ctx)).toBe(true);
	});

	it('does not select a partially covered stamp in inside mode but does in intersect mode', () => {
		const sel = rect({ x: 490, y: 490 }, { x: 520, y: 520 });
		expect(isStampInSelection(stamp, 'rect', 'inside', sel, U, ctx)).toBe(false);
		expect(isStampInSelection(stamp, 'rect', 'intersect', sel, U, ctx)).toBe(true);
	});

	it('selects in intersect mode when the rectangle sits inside the stamp box', () => {
		const sel = rect({ x: 505, y: 505 }, { x: 510, y: 510 });
		expect(isStampInSelection(stamp, 'rect', 'intersect', sel, U, ctx)).toBe(true);
	});

	it('selects in intersect mode when only edges cross', () => {
		const wide = textStamp({ text: 'ABCDEFGHIJ' });
		// Thin horizontal strip crossing the whole box without containing any stamp point
		const sel = rect({ x: 300, y: 510 }, { x: 700, y: 512 });
		expect(isStampInSelection(wide, 'rect', 'inside', sel, U, ctx)).toBe(false);
		expect(isStampInSelection(wide, 'rect', 'intersect', sel, U, ctx)).toBe(true);
	});

	it('ignores far away rectangles', () => {
		const sel = rect({ x: 0, y: 0 }, { x: 50, y: 50 });
		expect(isStampInSelection(stamp, 'rect', 'inside', sel, U, ctx)).toBe(false);
		expect(isStampInSelection(stamp, 'rect', 'intersect', sel, U, ctx)).toBe(false);
	});

	it('supports lasso selection in both modes', () => {
		const around: Point[] = [
			{ x: 470, y: 470 },
			{ x: 530, y: 470 },
			{ x: 530, y: 530 },
			{ x: 470, y: 530 },
		];
		expect(isStampInSelection(stamp, 'lasso', 'inside', around, U, ctx)).toBe(true);

		const partial: Point[] = [
			{ x: 490, y: 490 },
			{ x: 540, y: 490 },
			{ x: 540, y: 540 },
			{ x: 490, y: 540 },
		];
		expect(isStampInSelection(stamp, 'lasso', 'inside', partial, U, ctx)).toBe(false);
		expect(isStampInSelection(stamp, 'lasso', 'intersect', partial, U, ctx)).toBe(true);
	});

	it('rejects a lasso with fewer than three points', () => {
		const two = [
			{ x: 470, y: 470 },
			{ x: 530, y: 530 },
		];
		expect(isStampInSelection(stamp, 'lasso', 'inside', two, U, ctx)).toBe(false);
	});
});

describe('getMultiSelectionBounds', () => {
	const ctx = createCtx();

	it('requires at least two stamps', () => {
		expect(getMultiSelectionBounds([textStamp()], U, ctx)).toBeNull();
		expect(getMultiSelectionBounds([], U, ctx)).toBeNull();
	});

	it('wraps all stamps with padding', () => {
		const bounds = getMultiSelectionBounds(
			[textStamp({ id: 'a', x: 100, y: 100 }), textStamp({ id: 'b', x: 300, y: 300 })],
			U,
			ctx,
		);
		expect(bounds?.minX).toBeCloseTo(79.6);
		expect(bounds?.minY).toBeCloseTo(79.6);
		expect(bounds?.maxX).toBeCloseTo(320.4);
		expect(bounds?.maxY).toBeCloseTo(320.4);
	});
});

describe('getStampItemHorizontalSnap', () => {
	const ctx = createCtx();
	const rulers: RulerItem[] = [
		{ id: 'r1', y: 100 },
		{ id: 'r2', y: 200 },
	];
	const target = textStamp({ id: 'target', x: 300, y: 200 });

	it('does nothing with fewer than two rulers', () => {
		const active = textStamp({ id: 'active', x: 303, y: 100 });
		const result = getStampItemHorizontalSnap(303, 100, active, [target], [rulers[0]], U, ctx);
		expect(result).toEqual({ snappedX: 303, guide: null });
	});

	it('does nothing when the stamp is not near any ruler', () => {
		const active = textStamp({ id: 'active', x: 303, y: 150 });
		const result = getStampItemHorizontalSnap(303, 150, active, [target], rulers, U, ctx);
		expect(result.guide).toBeNull();
		expect(result.snappedX).toBe(303);
	});

	it('does nothing when no stamp sits on another ruler', () => {
		const active = textStamp({ id: 'active', x: 303, y: 100 });
		const result = getStampItemHorizontalSnap(303, 100, active, [], rulers, U, ctx);
		expect(result).toEqual({ snappedX: 303, guide: null });
	});

	it('snaps the center to a stamp on another ruler and returns a guide', () => {
		const active = textStamp({ id: 'active', x: 303, y: 100 });
		const result = getStampItemHorizontalSnap(303, 100, active, [target], rulers, U, ctx);
		expect(result.snappedX).toBe(300);
		expect(result.guide).toEqual({ x: 300, y1: 88, y2: 212 });
	});

	it('snaps the left edge when it is closer than the center', () => {
		const active = textStamp({ id: 'active', x: 305, y: 100, size: 20 });
		const result = getStampItemHorizontalSnap(305, 100, active, [target], rulers, U, ctx);
		expect(result.snappedX).toBeCloseTo(304.4);
		expect(result.guide?.x).toBeCloseTo(285.6);
	});

	it('ignores stamps farther than the snap threshold', () => {
		const active = textStamp({ id: 'active', x: 330, y: 100 });
		const result = getStampItemHorizontalSnap(330, 100, active, [target], rulers, U, ctx);
		expect(result).toEqual({ snappedX: 330, guide: null });
	});

	it('does not snap a stamp to itself', () => {
		const self = textStamp({ id: 'same', x: 300, y: 200 });
		const result = getStampItemHorizontalSnap(303, 100, self, [self], rulers, U, ctx);
		expect(result.guide).toBeNull();
	});
});

describe('getCanvasThemeColors and invalidateCanvasThemeCache', () => {
	it('caches computed theme colors and updates when invalidated', () => {
		invalidateCanvasThemeCache();
		const initial = getCanvasThemeColors();
		expect(initial).toBeDefined();
		expect(initial.primary).toBeDefined();

		// Second call returns cached reference
		const second = getCanvasThemeColors();
		expect(second).toBe(initial);

		// Invalidation clears cache
		invalidateCanvasThemeCache();
		const afterInvalidate = getCanvasThemeColors();
		expect(afterInvalidate).toEqual(initial);
	});
});

describe('drawTrashButton', () => {
	it('draws a circular delete button with red fill and white border', () => {
		const arcCalls: Array<{ x: number; y: number; r: number }> = [];
		const mockCtx: TrashButtonContext = {
			beginPath: vi.fn(),
			arc: vi.fn((x: number, y: number, r: number) => {
				arcCalls.push({ x, y, r });
			}),
			fill: vi.fn(),
			stroke: vi.fn(),
			save: vi.fn(),
			restore: vi.fn(),
			translate: vi.fn(),
			scale: vi.fn(),
			fillStyle: '',
			strokeStyle: '',
			lineWidth: 0,
			lineCap: 'round',
			lineJoin: 'round',
		};

		drawTrashButton(mockCtx, { x: 150, y: 250 }, 2);

		expect(mockCtx.beginPath).toHaveBeenCalled();
		expect(arcCalls).toHaveLength(1);
		expect(arcCalls[0]).toEqual({ x: 150, y: 250, r: 17 });
		expect(mockCtx.fillStyle).toBe('#ef4444');
		expect(mockCtx.strokeStyle).toBe('#ffffff');
		expect(mockCtx.lineWidth).toBe(3);
		expect(mockCtx.fill).toHaveBeenCalled();
		expect(mockCtx.stroke).toHaveBeenCalled();
	});
});

describe('drawSmartGuide', () => {
	it('draws dashed guideline and terminal dots at endpoint coordinates', () => {
		const ctx = createMockDrawingCtx();
		const guide: SnapGuide = { x: 300, y1: 100, y2: 500 };

		drawSmartGuide(ctx, guide, 2);

		expect(ctx.save).toHaveBeenCalled();
		expect(ctx.setLineDash).toHaveBeenCalledWith([8, 6]);
		expect(ctx.moveTo).toHaveBeenCalledWith(300, 100);
		expect(ctx.lineTo).toHaveBeenCalledWith(300, 500);
		expect(ctx.stroke).toHaveBeenCalled();
		expect(ctx.arc).toHaveBeenCalledWith(300, 100, 5, 0, Math.PI * 2);
		expect(ctx.arc).toHaveBeenCalledWith(300, 500, 5, 0, Math.PI * 2);
		expect(ctx.fill).toHaveBeenCalled();
		expect(ctx.restore).toHaveBeenCalled();
	});
});

describe('drawRulers', () => {
	it('returns immediately when rulers list is empty', () => {
		const ctx = createMockDrawingCtx();
		drawRulers([], null, false, ctx, 1, 800, false);
		expect(ctx.save).not.toHaveBeenCalled();
	});

	it('draws inactive rulers with dashed stroke', () => {
		const ctx = createMockDrawingCtx();
		const rulers: RulerItem[] = [
			{ id: 'r1', y: 150 },
			{ id: 'r2', y: 300 },
		];

		drawRulers(rulers, null, false, ctx, 1, 800, false);

		expect(ctx.save).toHaveBeenCalledTimes(2);
		expect(ctx.moveTo).toHaveBeenCalledWith(0, 150);
		expect(ctx.lineTo).toHaveBeenCalledWith(800, 150);
		expect(ctx.moveTo).toHaveBeenCalledWith(0, 300);
		expect(ctx.lineTo).toHaveBeenCalledWith(800, 300);
		expect(ctx.stroke).toHaveBeenCalledTimes(2);
		expect(ctx.restore).toHaveBeenCalledTimes(2);
	});

	it('draws active ruler in ruler mode with active border style', () => {
		const ctx = createMockDrawingCtx();
		const rulers: RulerItem[] = [{ id: 'r1', y: 200 }];

		drawRulers(rulers, 'r1', true, ctx, 1, 1000, false);

		expect(ctx.setLineDash).toHaveBeenCalledWith([6, 4]);
		expect(ctx.stroke).toHaveBeenCalled();
	});

	it('renders distance indicators when showDistance is enabled', () => {
		const ctx = createMockDrawingCtx();
		const rulers: RulerItem[] = [
			{ id: 'r1', y: 100 },
			{ id: 'r2', y: 250 },
		];

		drawRulers(rulers, null, false, ctx, 1, 1000, true);

		expect(ctx.fillText).toHaveBeenCalled();
	});
});

describe('drawAreaSelectionOverlay', () => {
	it('returns early when points count is less than 2', () => {
		const ctx = createMockDrawingCtx();
		drawAreaSelectionOverlay(ctx, 'rect', [{ x: 10, y: 10 }], 1);
		expect(ctx.save).not.toHaveBeenCalled();
	});

	it('draws rectangular selection overlay for rect shape', () => {
		const ctx = createMockDrawingCtx();
		const points: Point[] = [
			{ x: 50, y: 50 },
			{ x: 200, y: 150 },
		];

		drawAreaSelectionOverlay(ctx, 'rect', points, 1);

		expect(ctx.save).toHaveBeenCalled();
		expect(ctx.fillRect).toHaveBeenCalledWith(50, 50, 150, 100);
		expect(ctx.strokeRect).toHaveBeenCalledWith(50, 50, 150, 100);
		expect(ctx.restore).toHaveBeenCalled();
	});

	it('draws polygon path for lasso/freehand selection', () => {
		const ctx = createMockDrawingCtx();
		const points: Point[] = [
			{ x: 10, y: 10 },
			{ x: 50, y: 20 },
			{ x: 40, y: 80 },
		];

		drawAreaSelectionOverlay(ctx, 'lasso', points, 1);

		expect(ctx.save).toHaveBeenCalled();
		expect(ctx.beginPath).toHaveBeenCalled();
		expect(ctx.moveTo).toHaveBeenCalledWith(10, 10);
		expect(ctx.lineTo).toHaveBeenCalledWith(50, 20);
		expect(ctx.lineTo).toHaveBeenCalledWith(40, 80);
		expect(ctx.closePath).toHaveBeenCalled();
		expect(ctx.fill).toHaveBeenCalled();
		expect(ctx.stroke).toHaveBeenCalled();
		expect(ctx.restore).toHaveBeenCalled();
	});
});

describe('drawMultiSelectionBox', () => {
	it('returns null when less than 2 stamps provided', () => {
		const ctx = createMockDrawingCtx();
		const stamp = textStamp({ id: 's1' });

		const result = drawMultiSelectionBox(ctx, [stamp], 1);
		expect(result).toBeNull();
		expect(ctx.save).not.toHaveBeenCalled();
	});

	it('draws individual stamp bounding boxes and outer multi-selection frame', () => {
		const ctx = createMockDrawingCtx();
		const s1 = textStamp({ id: 's1', x: 100, y: 100, text: 'A' });
		const s2 = textStamp({ id: 's2', x: 300, y: 200, text: 'B' });

		const result = drawMultiSelectionBox(ctx, [s1, s2], 1);

		expect(result).not.toBeNull();
		expect(result?.minX).toBeLessThan(result?.maxX ?? 0);
		expect(ctx.save).toHaveBeenCalled();
		expect(ctx.stroke).toHaveBeenCalled();
		expect(ctx.strokeRect).toHaveBeenCalled();
		expect(ctx.arc).toHaveBeenCalled();
	});
});

describe('drawStamp', () => {
	it('draws text stamp lines and text fill', () => {
		const ctx = createMockDrawingCtx();
		const stamp = textStamp({ text: 'Hello', mainColor: '#123456', strokeColor: 'transparent' });

		drawStamp(stamp, false, ctx, 1);

		expect(ctx.save).toHaveBeenCalled();
		expect(ctx.fillStyle).toBe('#123456');
		expect(ctx.fillText).toHaveBeenCalledWith('Hello', 500, 500);
		expect(ctx.restore).toHaveBeenCalled();
	});

	it('draws active selection box, rotate handle, resize handles and delete button', () => {
		const ctx = createMockDrawingCtx();
		const stamp = textStamp({ text: 'Active' });

		drawStamp(stamp, true, ctx, 1, true, true);

		expect(ctx.strokeRect).toHaveBeenCalled();
		expect(ctx.arc).toHaveBeenCalled();
		expect(ctx.restore).toHaveBeenCalled();
	});

	it('draws rectangular shape stamp', () => {
		const ctx = createMockDrawingCtx();
		const shapeStamp: StampItem = {
			id: 'shape-rect',
			category: 'shapes',
			shapeType: 'rect',
			text: '',
			x: 200,
			y: 200,
			size: 20,
			width: 100,
			height: 60,
			mainColor: '#ff0000',
			strokeColor: '#00ff00',
		};

		drawStamp(shapeStamp, false, ctx, 1);

		expect(ctx.save).toHaveBeenCalled();
		expect(ctx.translate).toHaveBeenCalledWith(200, 200);
		expect(ctx.fill).toHaveBeenCalled();
		expect(ctx.stroke).toHaveBeenCalled();
		expect(ctx.restore).toHaveBeenCalled();
	});

	it('draws arrow shape stamp', () => {
		const ctx = createMockDrawingCtx();
		const arrowStamp: StampItem = {
			id: 'arrow-1',
			category: 'shapes',
			shapeType: 'arrow',
			text: '',
			x: 100,
			y: 100,
			endX: 300,
			endY: 100,
			size: 15,
			mainColor: '#ef4444',
			strokeColor: 'transparent',
		};

		drawStamp(arrowStamp, false, ctx, 1);

		expect(ctx.save).toHaveBeenCalled();
		expect(ctx.beginPath).toHaveBeenCalled();
		expect(ctx.stroke).toHaveBeenCalled();
		expect(ctx.fill).toHaveBeenCalled();
		expect(ctx.restore).toHaveBeenCalled();
	});

	it('draws custom drawing stamp with paths', () => {
		const ctx = createMockDrawingCtx();
		const drawStampItem: StampItem = {
			id: 'draw-1',
			category: 'draw',
			isDrawing: true,
			text: '',
			x: 150,
			y: 150,
			size: 24,
			mainColor: '#3b82f6',
			strokeColor: 'transparent',
			paths: [
				{
					points: [
						{ x: 0, y: 0 },
						{ x: 10, y: 10 },
						{ x: 20, y: 0 },
					],
				},
			],
		};

		drawStamp(drawStampItem, false, ctx, 1);

		expect(ctx.save).toHaveBeenCalled();
		expect(ctx.translate).toHaveBeenCalledWith(150, 150);
		expect(ctx.moveTo).toHaveBeenCalledWith(0, 0);
		expect(ctx.lineTo).toHaveBeenCalledWith(10, 10);
		expect(ctx.lineTo).toHaveBeenCalledWith(20, 0);
		expect(ctx.stroke).toHaveBeenCalled();
		expect(ctx.restore).toHaveBeenCalled();
	});
});
