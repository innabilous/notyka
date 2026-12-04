import { describe, expect, it } from 'vitest';
import {
	buildShapePreset,
	clampArrowHead,
	clampGroupDelta,
	computePointsAABB,
	doAABBsOverlap,
	doSegmentsIntersect,
	getShapeRotateHandleCoords,
	isAABBInside,
	isPointInCornerResizeHandle,
	isPointInPolygon,
	shouldAddLassoPoint,
	snapRightAngle,
	snapToSquare,
} from '@/helpers/geometry.helpers';
import { StampItem } from '@/types/editor.types';

function rectStamp(overrides: Partial<StampItem> = {}): StampItem {
	return {
		id: 'rect1',
		x: 500,
		y: 500,
		size: 20,
		width: 60,
		height: 40,
		category: 'shapes',
		shapeType: 'rect',
		text: '',
		mainColor: '#000',
		strokeColor: '#fff',
		...overrides,
	};
}

describe('doSegmentsIntersect', () => {
	it('detects crossing segments', () => {
		expect(
			doSegmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 }),
		).toBe(true);
	});

	it('rejects parallel segments', () => {
		expect(
			doSegmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 5 }, { x: 10, y: 5 }),
		).toBe(false);
	});

	it('rejects segments whose lines cross outside of both segments', () => {
		expect(
			doSegmentsIntersect({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 10 }, { x: 10, y: 0 }),
		).toBe(false);
	});

	it('treats overlapping collinear segments as not intersecting', () => {
		expect(
			doSegmentsIntersect({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }, { x: 15, y: 0 }),
		).toBe(false);
	});
});

describe('isPointInPolygon', () => {
	const square = [
		{ x: 0, y: 0 },
		{ x: 20, y: 0 },
		{ x: 20, y: 20 },
		{ x: 0, y: 20 },
	];

	it('checks point containment in a convex polygon', () => {
		expect(isPointInPolygon({ x: 10, y: 10 }, square)).toBe(true);
		expect(isPointInPolygon({ x: 30, y: 30 }, square)).toBe(false);
	});

	it('handles concave polygons', () => {
		// L-shape: the top right quarter is cut out
		const lShape = [
			{ x: 0, y: 0 },
			{ x: 10, y: 0 },
			{ x: 10, y: 10 },
			{ x: 20, y: 10 },
			{ x: 20, y: 20 },
			{ x: 0, y: 20 },
		];
		expect(isPointInPolygon({ x: 5, y: 5 }, lShape)).toBe(true);
		expect(isPointInPolygon({ x: 15, y: 5 }, lShape)).toBe(false);
		expect(isPointInPolygon({ x: 15, y: 15 }, lShape)).toBe(true);
	});

	it('returns false for degenerate polygons', () => {
		expect(isPointInPolygon({ x: 1, y: 1 }, [])).toBe(false);
		expect(
			isPointInPolygon({ x: 1, y: 1 }, [
				{ x: 0, y: 0 },
				{ x: 2, y: 2 },
			]),
		).toBe(false);
	});
});

describe('clampArrowHead', () => {
	it('keeps the head inside the canvas when pointing beyond the right edge', () => {
		expect(clampArrowHead({ x: 500, y: 500 }, { x: 2000, y: 500 }, 4, 1000, 1000)).toEqual({
			x: 998,
			y: 500,
		});
	});

	it('keeps the head inside the canvas when pointing beyond the left and top edges', () => {
		expect(clampArrowHead({ x: 500, y: 500 }, { x: -100, y: 500 }, 4, 1000, 1000)).toEqual({
			x: 2,
			y: 500,
		});
		expect(clampArrowHead({ x: 500, y: 500 }, { x: 500, y: -50 }, 4, 1000, 1000)).toEqual({
			x: 500,
			y: 2,
		});
	});

	it('clamps diagonal arrows into the corner', () => {
		const head = clampArrowHead({ x: 50, y: 50 }, { x: 2000, y: 2000 }, 4, 1000, 1000);
		expect(head.x).toBeCloseTo(998);
		expect(head.y).toBeCloseTo(998);
	});

	it('does not move a head that is already inside', () => {
		expect(clampArrowHead({ x: 100, y: 100 }, { x: 300, y: 200 }, 4, 1000, 1000)).toEqual({
			x: 300,
			y: 200,
		});
	});

	it('returns the clamped target for a zero-length arrow', () => {
		expect(clampArrowHead({ x: 100, y: 100 }, { x: 100, y: 100 }, 4, 1000, 1000)).toEqual({
			x: 100,
			y: 100,
		});
	});
});

describe('getShapeRotateHandleCoords', () => {
	it('places the rotate handle at the top right corner when it fits', () => {
		const handle = getShapeRotateHandleCoords(rectStamp(), 1, 1000, 1000);
		expect(handle.x).toBeCloseTo(546);
		expect(handle.y).toBeCloseTo(464);
		expect(handle.stemFrom.x).toBeCloseTo(530);
		expect(handle.stemFrom.y).toBeCloseTo(480);
		expect(handle.radius).toBe(8.5);
	});

	it('flips to the bottom left corner near the top right edge of the canvas', () => {
		const handle = getShapeRotateHandleCoords(rectStamp({ x: 960, y: 30 }), 1, 1000, 1000);
		expect(handle.x).toBeCloseTo(914);
		expect(handle.y).toBeCloseTo(66);
		expect(handle.stemFrom.x).toBeCloseTo(930);
		expect(handle.stemFrom.y).toBeCloseTo(50);
	});

	it('follows shape rotation', () => {
		const handle = getShapeRotateHandleCoords(rectStamp({ rotation: Math.PI }), 1, 1000, 1000);
		// A half turn moves the top right corner to the bottom left
		expect(handle.x).toBeCloseTo(454);
		expect(handle.y).toBeCloseTo(536);
	});
});

describe('isPointInCornerResizeHandle', () => {
	it('detects every corner of a rectangle', () => {
		const stamp = rectStamp();
		expect(isPointInCornerResizeHandle({ x: 470, y: 480 }, stamp, 1)).toBe('tl');
		expect(isPointInCornerResizeHandle({ x: 530, y: 480 }, stamp, 1)).toBe('tr');
		expect(isPointInCornerResizeHandle({ x: 530, y: 520 }, stamp, 1)).toBe('br');
		expect(isPointInCornerResizeHandle({ x: 470, y: 520 }, stamp, 1)).toBe('bl');
	});

	it('returns null away from corners', () => {
		expect(isPointInCornerResizeHandle({ x: 500, y: 500 }, rectStamp(), 1)).toBeNull();
	});

	it('follows shape rotation', () => {
		// Quarter turn: top left corner (-30, -20) moves to (+20, -30) relative to center
		expect(
			isPointInCornerResizeHandle({ x: 520, y: 470 }, rectStamp({ rotation: Math.PI / 2 }), 1),
		).toBe('tl');
	});

	it('is not available for arrows and non-shape stamps', () => {
		expect(
			isPointInCornerResizeHandle({ x: 470, y: 480 }, rectStamp({ shapeType: 'arrow' }), 1),
		).toBeNull();
		expect(
			isPointInCornerResizeHandle({ x: 470, y: 480 }, rectStamp({ category: 'notes' }), 1),
		).toBeNull();
	});
});

describe('clampGroupDelta', () => {
	it('returns raw delta when no items', () => {
		expect(clampGroupDelta(50, -30, [])).toEqual({ dx: 50, dy: -30 });
	});

	it('clamps to common bounds of all items', () => {
		const items = [
			{ minDx: -10, maxDx: 100, minDy: -5, maxDy: 50 },
			{ minDx: -20, maxDx: 40, minDy: -15, maxDy: 30 },
		];
		// group minDx is -10, group maxDx is 40
		// group minDy is -5, group maxDy is 30
		expect(clampGroupDelta(20, 10, items)).toEqual({ dx: 20, dy: 10 });
		expect(clampGroupDelta(100, 100, items)).toEqual({ dx: 40, dy: 30 });
		expect(clampGroupDelta(-50, -50, items)).toEqual({ dx: -10, dy: -5 });
	});
});

describe('buildShapePreset', () => {
	it('builds preset from rect stamp', () => {
		const stamp = rectStamp({
			width: 120,
			height: 80,
			strokeWidth: 4,
			mainColor: '#fff',
			strokeColor: '#000',
		});
		const preset = buildShapePreset(stamp, 2);

		expect(preset.shapeType).toBe('rect');
		expect(preset.width).toBe(120);
		expect(preset.height).toBe(80);
		expect(preset.strokeWidth).toBe(4);
		expect(preset.mainColor).toBe('#fff');
		expect(preset.strokeColor).toBe('#000');
	});

	it('computes dx/dy for arrow stamp', () => {
		const stamp = rectStamp({
			shapeType: 'arrow',
			x: 100,
			y: 100,
			endX: 180,
			endY: 150,
		});
		const preset = buildShapePreset(stamp, 2);

		expect(preset.shapeType).toBe('arrow');
		expect(preset.dx).toBe(80);
		expect(preset.dy).toBe(50);
	});
});

describe('computePointsAABB', () => {
	it('returns null for empty array', () => {
		expect(computePointsAABB([])).toBeNull();
	});

	it('computes correct min/max bounds', () => {
		const points = [
			{ x: 10, y: 25 },
			{ x: -5, y: 40 },
			{ x: 30, y: 0 },
			{ x: 15, y: -10 },
		];
		expect(computePointsAABB(points)).toEqual({
			minX: -5,
			maxX: 30,
			minY: -10,
			maxY: 40,
		});
	});
});

describe('doAABBsOverlap', () => {
	const boxA = { minX: 0, maxX: 10, minY: 0, maxY: 10 };

	it('detects overlapping boxes', () => {
		const boxB = { minX: 5, maxX: 15, minY: 5, maxY: 15 };
		expect(doAABBsOverlap(boxA, boxB)).toBe(true);
	});

	it('detects adjacent touching boxes as overlapping', () => {
		const boxB = { minX: 10, maxX: 20, minY: 0, maxY: 10 };
		expect(doAABBsOverlap(boxA, boxB)).toBe(true);
	});

	it('rejects separated boxes', () => {
		const boxB = { minX: 11, maxX: 20, minY: 0, maxY: 10 };
		expect(doAABBsOverlap(boxA, boxB)).toBe(false);
	});
});

describe('isAABBInside', () => {
	const outer = { minX: 0, maxX: 100, minY: 0, maxY: 100 };

	it('accepts strictly inner box', () => {
		const inner = { minX: 10, maxX: 90, minY: 10, maxY: 90 };
		expect(isAABBInside(inner, outer)).toBe(true);
	});

	it('accepts identical box', () => {
		expect(isAABBInside(outer, outer)).toBe(true);
	});

	it('rejects box that overflows horizontally or vertically', () => {
		expect(isAABBInside({ minX: -1, maxX: 50, minY: 10, maxY: 50 }, outer)).toBe(false);
		expect(isAABBInside({ minX: 10, maxX: 101, minY: 10, maxY: 50 }, outer)).toBe(false);
		expect(isAABBInside({ minX: 10, maxX: 50, minY: -5, maxY: 50 }, outer)).toBe(false);
		expect(isAABBInside({ minX: 10, maxX: 50, minY: 10, maxY: 105 }, outer)).toBe(false);
	});
});

describe('shouldAddLassoPoint', () => {
	it('always allows the first point', () => {
		expect(shouldAddLassoPoint(undefined, { x: 5, y: 5 })).toBe(true);
	});

	it('skips point below minDistance threshold', () => {
		const last = { x: 10, y: 10 };
		expect(shouldAddLassoPoint(last, { x: 12, y: 11 }, 4)).toBe(false);
	});

	it('accepts point at or exceeding minDistance threshold', () => {
		const last = { x: 10, y: 10 };
		expect(shouldAddLassoPoint(last, { x: 14, y: 10 }, 4)).toBe(true);
		expect(shouldAddLassoPoint(last, { x: 13, y: 13 }, 4)).toBe(true);
	});
});

describe('snapToSquare', () => {
	it('makes a nearly square size exact', () => {
		expect(snapToSquare(100, 95)).toEqual({ width: 100, height: 100 });
		expect(snapToSquare(96, 100)).toEqual({ width: 100, height: 100 });
	});

	it('keeps a clearly oblong size', () => {
		expect(snapToSquare(100, 60)).toEqual({ width: 100, height: 60 });
	});
});

describe('snapRightAngle', () => {
	it('snaps near right angles on any turn', () => {
		expect(snapRightAngle(Math.PI / 2 + 0.05)).toBeCloseTo(Math.PI / 2);
		expect(snapRightAngle(2 * Math.PI + Math.PI - 0.08)).toBeCloseTo(3 * Math.PI);
		expect(snapRightAngle(-0.1)).toBeCloseTo(0);
	});

	it('keeps an angle far from a right angle', () => {
		expect(snapRightAngle(Math.PI / 4)).toBeCloseTo(Math.PI / 4);
	});
});
