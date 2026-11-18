import { Point, StrokeItem } from '@/types/editor.types';

export type PathCommand =
	| { op: 'M' | 'L'; x: number; y: number }
	| { op: 'Q'; cx: number; cy: number; x: number; y: number };

export type StrokeShape =
	{ type: 'dot'; x: number; y: number } | { type: 'path'; commands: PathCommand[] };

/** Rounds a coordinate to 0.1 px, which is invisible but keeps saved projects compact */
export function roundCoordinate(value: number): number {
	return Math.round(value * 10) / 10;
}

export function roundPoints(points: readonly number[]): number[] {
	return points.map(roundCoordinate);
}

export function lerpPoint(from: Point, to: Point, factor: number): Point {
	return {
		x: from.x + (to.x - from.x) * factor,
		y: from.y + (to.y - from.y) * factor,
	};
}

export function midPoint(a: Point, b: Point): Point {
	return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function pointAt(points: readonly number[], index: number): Point {
	return { x: points[index * 2], y: points[index * 2 + 1] };
}

function countPoints(points: readonly number[]): number {
	return Math.floor(points.length / 2);
}

function areAllPointsEqual(points: readonly number[]): boolean {
	const count = countPoints(points);
	for (let i = 1; i < count; i++) {
		if (points[i * 2] !== points[0] || points[i * 2 + 1] !== points[1]) return false;
	}
	return true;
}

/**
 * Converts recorded points into drawable geometry.
 *
 * Pencil points are `[S0, S1, ..., Sm, E]`: the smoothed pointer positions followed by the final
 * raw position. Each curve starts at the previous midpoint and uses the previous smoothed position
 * as its control point, exactly like the live drawing does, so a replay looks identical.
 *
 * Eraser points are a plain polyline of pointer positions.
 *
 * Returns null for a stroke without points.
 */
export function getStrokeShape(stroke: Pick<StrokeItem, 'kind' | 'points'>): StrokeShape | null {
	const { points } = stroke;
	const count = countPoints(points);
	if (count === 0) return null;

	if (areAllPointsEqual(points)) {
		return { type: 'dot', x: points[0], y: points[1] };
	}

	const start = pointAt(points, 0);
	const commands: PathCommand[] = [{ op: 'M', x: start.x, y: start.y }];

	if (stroke.kind === 'eraser') {
		for (let i = 1; i < count; i++) {
			const p = pointAt(points, i);
			commands.push({ op: 'L', x: p.x, y: p.y });
		}
		return { type: 'path', commands };
	}

	// Pencil: points 0..count-2 are smoothed positions, the last one is the raw end point
	const lastSmoothed = count - 2;
	for (let k = 1; k <= lastSmoothed; k++) {
		const control = pointAt(points, k - 1);
		const mid = midPoint(control, pointAt(points, k));
		commands.push({ op: 'Q', cx: control.x, cy: control.y, x: mid.x, y: mid.y });
	}
	const finalControl = pointAt(points, lastSmoothed);
	const end = pointAt(points, count - 1);
	commands.push({ op: 'Q', cx: finalControl.x, cy: finalControl.y, x: end.x, y: end.y });
	return { type: 'path', commands };
}

/**
 * Orders pencil strokes of one layer together with the eraser strokes that affect them.
 * Both lists must be sorted by `seq`. An eraser only changes what was drawn before it,
 * and erasers older than the first pencil stroke cannot affect the layer, so they are skipped.
 */
export function mergeStrokeSequence(
	pencils: readonly StrokeItem[],
	erasers: readonly StrokeItem[],
): StrokeItem[] {
	if (pencils.length === 0) return [];

	const firstSeq = pencils[0].seq;
	const result: StrokeItem[] = [];
	let p = 0;
	let e = 0;
	while (e < erasers.length && erasers[e].seq < firstSeq) e++;

	while (p < pencils.length || e < erasers.length) {
		const takePencil =
			e >= erasers.length || (p < pencils.length && pencils[p].seq < erasers[e].seq);
		if (takePencil) {
			result.push(pencils[p++]);
		} else {
			result.push(erasers[e++]);
		}
	}
	return result;
}

/** Next free sequence number after all given strokes */
export function getNextStrokeSeq(...lists: readonly (readonly StrokeItem[])[]): number {
	let max = -1;
	for (const list of lists) {
		for (const stroke of list) {
			if (stroke.seq > max) max = stroke.seq;
		}
	}
	return max + 1;
}
