import { describe, expect, it } from 'vitest';
import {
	deserializeHistory,
	isSameHistoryState,
	serializeHistory,
} from '@/helpers/project-history.helpers';
import { ProjectHistorySchema } from '@/schemas/project.schema';
import { HistoryItem, StampItem, StrokeItem } from '@/types/editor.types';
import { ProjectHistory } from '@/types/storage.types';

function stroke(id: string, seq: number, kind: StrokeItem['kind'] = 'pencil'): StrokeItem {
	return { id, kind, color: '#ef4444', width: 4, points: [0, 0, seq, seq], seq };
}

function stamp(id: string, x = 10): StampItem {
	return {
		id,
		x,
		y: 20,
		size: 8,
		text: 'До',
		mainColor: '#000000',
		strokeColor: 'transparent',
	};
}

function step(
	strokes: readonly StrokeItem[],
	erasers: readonly StrokeItem[] = [],
	extra: HistoryItem['layers'] = [],
): HistoryItem {
	return {
		rulers: [],
		erasers,
		layers: [{ type: 'stroke', id: 'base', strokes }, ...extra],
	};
}

function layerStrokes(item: HistoryItem, index = 0): readonly StrokeItem[] {
	const layer = item.layers[index];
	if (layer.type !== 'stroke') throw new Error('expected a stroke layer');
	return layer.strokes;
}

describe('serializeHistory', () => {
	it('writes every shared stroke into the pool once', () => {
		const a = stroke('a', 0);
		const b = stroke('b', 1);
		const c = stroke('c', 2);
		const items = [step([]), step([a]), step([a, b]), step([a, b, c])];

		const saved = serializeHistory(items, 3);

		expect(saved.strokes).toEqual([a, b, c]);
		expect(saved.entries.map((e) => e.layers[0])).toEqual([
			{ type: 'stroke', id: 'base', strokes: [] },
			{ type: 'stroke', id: 'base', strokes: [0] },
			{ type: 'stroke', id: 'base', strokes: [0, 1] },
			{ type: 'stroke', id: 'base', strokes: [0, 1, 2] },
		]);
		expect(saved.step).toBe(3);
	});

	it('stores erasers in the same pool', () => {
		const a = stroke('a', 0);
		const e = stroke('e', 1, 'eraser');
		const saved = serializeHistory([step([a]), step([a], [e])], 1);
		expect(saved.strokes).toEqual([a, e]);
		expect(saved.entries[1].erasers).toEqual([1]);
	});

	it('keeps the current step, which may be in the middle after undo', () => {
		const a = stroke('a', 0);
		const saved = serializeHistory([step([]), step([a]), step([a, stroke('b', 1)])], 1);
		expect(saved.entries).toHaveLength(3);
		expect(saved.step).toBe(1);
	});

	it('keeps only the newest steps within the limit and keeps the cursor on the same entry', () => {
		const all = Array.from({ length: 9 }, (_, k) => stroke(`s${k}`, k));
		const items = Array.from({ length: 10 }, (_, i) => step(all.slice(0, i)));

		const atEnd = serializeHistory(items, 9, 4);
		expect(atEnd.entries).toHaveLength(4);
		expect(atEnd.step).toBe(3);
		expect(atEnd.entries[3].layers[0]).toMatchObject({
			strokes: Array.from({ length: 9 }, (_, i) => i),
		});

		// The cursor is old: the window must still contain it
		const early = serializeHistory(items, 2, 4);
		expect(early.entries).toHaveLength(4);
		expect(early.entries[early.step].layers[0]).toMatchObject({ strokes: [0, 1] });
	});

	it('drops strokes that only older, discarded steps used', () => {
		const old = stroke('old', 0);
		const kept = stroke('kept', 1);
		const saved = serializeHistory([step([old]), step([kept]), step([kept])], 2, 2);
		expect(saved.strokes).toEqual([kept]);
	});

	it('clones stamps and rulers so later edits do not change the saved history', () => {
		const live = stamp('st');
		const item: HistoryItem = {
			rulers: [{ id: 'r1', y: 5 }],
			erasers: [],
			layers: [{ type: 'stamp', id: 'st', stamp: live }],
		};

		const saved = serializeHistory([item], 0);
		live.x = 999;
		item.rulers[0].y = 999;

		const savedLayer = saved.entries[0].layers[0];
		expect(savedLayer.type === 'stamp' && savedLayer.stamp.x).toBe(10);
		expect(saved.entries[0].rulers[0].y).toBe(5);
	});

	it('handles an empty history without throwing', () => {
		const saved = serializeHistory([], 0);
		expect(saved).toEqual({ strokes: [], entries: [], step: 0 });
	});
});

describe('deserializeHistory', () => {
	it('restores what was saved', () => {
		const a = stroke('a', 0);
		const e = stroke('e', 1, 'eraser');
		const items = [
			step([]),
			step([a], [], [{ type: 'stamp', id: 'st', stamp: stamp('st') }]),
			step([a], [e]),
		];
		const restored = deserializeHistory(serializeHistory(items, 2));

		expect(restored?.step).toBe(2);
		expect(restored?.items).toEqual(items);
	});

	it('makes unchanged layers and erasers share one array again', () => {
		const a = stroke('a', 0);
		const b = stroke('b', 1);
		const e = stroke('e', 2, 'eraser');
		const items = [step([a]), step([a, b]), step([a, b], [e])];
		const restored = deserializeHistory(serializeHistory(items, 2));
		if (!restored) throw new Error('expected a history');

		expect(layerStrokes(restored.items[2])).toBe(layerStrokes(restored.items[1]));
		expect(layerStrokes(restored.items[1])).not.toBe(layerStrokes(restored.items[0]));
		expect(restored.items[0].erasers).toBe(restored.items[1].erasers);
	});

	it('shares stroke objects between steps', () => {
		const a = stroke('a', 0);
		const restored = deserializeHistory(
			serializeHistory([step([a]), step([a, stroke('b', 1)])], 1),
		);
		if (!restored) throw new Error('expected a history');
		expect(layerStrokes(restored.items[1])[0]).toBe(layerStrokes(restored.items[0])[0]);
	});

	it('survives a JSON round trip and the schema', () => {
		const items = [step([]), step([stroke('a', 0)])];
		const json = JSON.parse(JSON.stringify(serializeHistory(items, 1)));
		const parsed = ProjectHistorySchema.parse(json);
		expect(deserializeHistory(parsed)?.items).toEqual(items);
	});

	it('returns null for a dangling stroke reference', () => {
		const saved: ProjectHistory = {
			strokes: [stroke('a', 0)],
			entries: [
				{ rulers: [], erasers: [], layers: [{ type: 'stroke', id: 'base', strokes: [0, 5] }] },
			],
			step: 0,
		};
		expect(deserializeHistory(saved)).toBeNull();
	});

	it('returns null for a dangling eraser reference', () => {
		const saved: ProjectHistory = {
			strokes: [],
			entries: [{ rulers: [], erasers: [3], layers: [] }],
			step: 0,
		};
		expect(deserializeHistory(saved)).toBeNull();
	});

	it('returns null for no entries or a step out of range', () => {
		expect(deserializeHistory({ strokes: [], entries: [], step: 0 })).toBeNull();
		const entry = { rulers: [], erasers: [], layers: [] };
		expect(deserializeHistory({ strokes: [], entries: [entry], step: 1 })).toBeNull();
		expect(deserializeHistory({ strokes: [], entries: [entry], step: -1 })).toBeNull();
	});
});

describe('ProjectHistorySchema', () => {
	const entry = { rulers: [], erasers: [], layers: [] };

	it('accepts a valid history', () => {
		expect(
			ProjectHistorySchema.safeParse({ strokes: [], entries: [entry], step: 0 }).success,
		).toBe(true);
	});

	it('rejects an empty entry list and a step past the end', () => {
		expect(ProjectHistorySchema.safeParse({ strokes: [], entries: [], step: 0 }).success).toBe(
			false,
		);
		expect(
			ProjectHistorySchema.safeParse({ strokes: [], entries: [entry], step: 1 }).success,
		).toBe(false);
	});

	it('rejects negative or fractional references and corrupted pooled strokes', () => {
		const withRef = (ref: number) => ({
			strokes: [],
			entries: [{ ...entry, erasers: [ref] }],
			step: 0,
		});
		expect(ProjectHistorySchema.safeParse(withRef(-1)).success).toBe(false);
		expect(ProjectHistorySchema.safeParse(withRef(0.5)).success).toBe(false);
		expect(
			ProjectHistorySchema.safeParse({
				strokes: [{ ...stroke('a', 0), points: [0, 0, 1] }],
				entries: [entry],
				step: 0,
			}).success,
		).toBe(false);
	});
});

describe('isSameHistoryState', () => {
	const a = stroke('a', 0);
	const b = stroke('b', 1);

	it('treats equal strokes, stamps and rulers as the same state', () => {
		const first = step([a, b], [], [{ type: 'stamp', id: 'st', stamp: stamp('st') }]);
		const second = step(
			[{ ...a }, { ...b }],
			[],
			[{ type: 'stamp', id: 'st', stamp: stamp('st') }],
		);
		expect(isSameHistoryState(first, second)).toBe(true);
	});

	it('detects a different stroke list, eraser list, stamp, ruler or layer order', () => {
		const base = step([a], [], [{ type: 'stamp', id: 'st', stamp: stamp('st') }]);
		expect(isSameHistoryState(base, step([a, b], [], base.layers.slice(1)))).toBe(false);
		expect(isSameHistoryState(base, { ...base, erasers: [stroke('e', 5, 'eraser')] })).toBe(
			false,
		);
		expect(
			isSameHistoryState(
				base,
				step([a], [], [{ type: 'stamp', id: 'st', stamp: stamp('st', 11) }]),
			),
		).toBe(false);
		expect(isSameHistoryState(base, { ...base, rulers: [{ id: 'r', y: 1 }] })).toBe(false);
		expect(isSameHistoryState(base, { ...base, layers: [...base.layers].reverse() })).toBe(false);
	});
});
