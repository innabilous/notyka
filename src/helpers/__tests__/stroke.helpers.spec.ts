import { describe, expect, it } from 'vitest';
import {
	getNextStrokeSeq,
	getStrokeShape,
	lerpPoint,
	mergeStrokeSequence,
	midPoint,
	roundCoordinate,
	roundPoints,
} from '@/helpers/stroke.helpers';
import { StrokeItem } from '@/types/editor.types';

function stroke(overrides: Partial<StrokeItem> = {}): StrokeItem {
	return {
		id: 's',
		kind: 'pencil',
		color: '#ef4444',
		width: 4,
		points: [0, 0, 10, 10],
		seq: 0,
		...overrides,
	};
}

describe('rounding', () => {
	it('rounds coordinates to one decimal', () => {
		expect(roundCoordinate(1.23456)).toBe(1.2);
		expect(roundCoordinate(1.25)).toBe(1.3);
		expect(roundCoordinate(-0.04)).toBe(-0);
		expect(roundCoordinate(100)).toBe(100);
	});

	it('rounds every value of a point list', () => {
		expect(roundPoints([1.04, 2.06, 3.333])).toEqual([1, 2.1, 3.3]);
	});
});

describe('point math', () => {
	it('interpolates between points', () => {
		expect(lerpPoint({ x: 0, y: 0 }, { x: 10, y: 20 }, 0.35)).toEqual({ x: 3.5, y: 7 });
		expect(lerpPoint({ x: 4, y: 4 }, { x: 8, y: 8 }, 0)).toEqual({ x: 4, y: 4 });
		expect(lerpPoint({ x: 4, y: 4 }, { x: 8, y: 8 }, 1)).toEqual({ x: 8, y: 8 });
	});

	it('computes the midpoint', () => {
		expect(midPoint({ x: 0, y: 0 }, { x: 10, y: 4 })).toEqual({ x: 5, y: 2 });
	});
});

describe('getStrokeShape', () => {
	it('returns null for a stroke without points', () => {
		expect(getStrokeShape(stroke({ points: [] }))).toBeNull();
		expect(getStrokeShape(stroke({ points: [5] }))).toBeNull();
	});

	it('treats a single point as a dot', () => {
		expect(getStrokeShape(stroke({ points: [7, 9] }))).toEqual({ type: 'dot', x: 7, y: 9 });
		expect(getStrokeShape(stroke({ kind: 'eraser', points: [7, 9] }))).toEqual({
			type: 'dot',
			x: 7,
			y: 9,
		});
	});

	it('treats a stroke that never left its start as a dot', () => {
		expect(getStrokeShape(stroke({ points: [3, 3, 3, 3, 3, 3] }))).toEqual({
			type: 'dot',
			x: 3,
			y: 3,
		});
	});

	it('builds a single curve for a pencil stroke without movement samples', () => {
		// S0 = (0, 0), end = (10, 10)
		expect(getStrokeShape(stroke({ points: [0, 0, 10, 10] }))).toEqual({
			type: 'path',
			commands: [
				{ op: 'M', x: 0, y: 0 },
				{ op: 'Q', cx: 0, cy: 0, x: 10, y: 10 },
			],
		});
	});

	it('builds curves through midpoints with the previous smoothed point as control', () => {
		// S0 = (0, 0), S1 = (10, 0), S2 = (10, 10), end = (12, 12)
		const shape = getStrokeShape(stroke({ points: [0, 0, 10, 0, 10, 10, 12, 12] }));
		expect(shape).toEqual({
			type: 'path',
			commands: [
				{ op: 'M', x: 0, y: 0 },
				{ op: 'Q', cx: 0, cy: 0, x: 5, y: 0 },
				{ op: 'Q', cx: 10, cy: 0, x: 10, y: 5 },
				{ op: 'Q', cx: 10, cy: 10, x: 12, y: 12 },
			],
		});
	});

	it('builds a polyline for the eraser', () => {
		expect(getStrokeShape(stroke({ kind: 'eraser', points: [0, 0, 5, 5, 10, 0] }))).toEqual({
			type: 'path',
			commands: [
				{ op: 'M', x: 0, y: 0 },
				{ op: 'L', x: 5, y: 5 },
				{ op: 'L', x: 10, y: 0 },
			],
		});
	});

	it('ignores a dangling coordinate at the end of the list', () => {
		const shape = getStrokeShape(stroke({ kind: 'eraser', points: [0, 0, 5, 5, 99] }));
		expect(shape).toEqual({
			type: 'path',
			commands: [
				{ op: 'M', x: 0, y: 0 },
				{ op: 'L', x: 5, y: 5 },
			],
		});
	});
});

describe('mergeStrokeSequence', () => {
	const pencil = (seq: number) => stroke({ id: `p${seq}`, seq });
	const eraser = (seq: number) => stroke({ id: `e${seq}`, kind: 'eraser', seq });
	const ids = (list: StrokeItem[]) => list.map((s) => s.id);

	it('returns nothing for a layer without pencil strokes', () => {
		expect(mergeStrokeSequence([], [eraser(1), eraser(2)])).toEqual([]);
	});

	it('returns the pencil strokes when there are no erasers', () => {
		expect(ids(mergeStrokeSequence([pencil(1), pencil(3)], []))).toEqual(['p1', 'p3']);
	});

	it('interleaves strokes by sequence number', () => {
		const result = mergeStrokeSequence([pencil(1), pencil(4), pencil(6)], [eraser(3), eraser(5)]);
		expect(ids(result)).toEqual(['p1', 'e3', 'p4', 'e5', 'p6']);
	});

	it('skips erasers made before the first pencil stroke of the layer', () => {
		const result = mergeStrokeSequence([pencil(5), pencil(7)], [eraser(1), eraser(2), eraser(6)]);
		expect(ids(result)).toEqual(['p5', 'e6', 'p7']);
	});

	it('keeps erasers that come after every pencil stroke', () => {
		expect(ids(mergeStrokeSequence([pencil(1)], [eraser(2), eraser(3)]))).toEqual([
			'p1',
			'e2',
			'e3',
		]);
	});

	it('does not mutate its inputs', () => {
		const pencils = [pencil(1), pencil(3)];
		const erasers = [eraser(2)];
		mergeStrokeSequence(pencils, erasers);
		expect(pencils).toHaveLength(2);
		expect(erasers).toHaveLength(1);
	});
});

describe('getNextStrokeSeq', () => {
	it('starts from zero without strokes', () => {
		expect(getNextStrokeSeq()).toBe(0);
		expect(getNextStrokeSeq([], [])).toBe(0);
	});

	it('continues after the highest sequence across all lists', () => {
		expect(getNextStrokeSeq([stroke({ seq: 3 })], [stroke({ seq: 9 }), stroke({ seq: 4 })])).toBe(
			10,
		);
	});
});
