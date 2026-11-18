import { MAX_HISTORY } from '@/constants/editor.constants';
import { CanvasLayerItem, HistoryItem, StrokeItem } from '@/types/editor.types';
import { ProjectHistory } from '@/types/storage.types';

function cloneJson<T>(value: T): T {
	return JSON.parse(JSON.stringify(value));
}

/**
 * Converts the in-memory undo steps into a compact saveable form.
 *
 * Steps share stroke objects, so every distinct stroke is written once into a pool and steps only
 * reference it by index. Only the newest `limit` steps are kept, and the current step is always
 * among them.
 */
export function serializeHistory(
	items: readonly HistoryItem[],
	step: number,
	limit: number = MAX_HISTORY,
): ProjectHistory {
	const lastStep = Math.max(0, items.length - 1);
	const currentStep = Math.min(Math.max(0, step), lastStep);
	const start = Math.min(Math.max(0, items.length - limit), currentStep);
	const kept = items.slice(start, start + limit);

	const pool: StrokeItem[] = [];
	const indexOf = new Map<StrokeItem, number>();
	const refOf = (stroke: StrokeItem): number => {
		const known = indexOf.get(stroke);
		if (known !== undefined) return known;
		pool.push(stroke);
		indexOf.set(stroke, pool.length - 1);
		return pool.length - 1;
	};

	// Neighbouring steps usually share the very same array, so its references are computed once
	const refsOfArray = new WeakMap<readonly StrokeItem[], number[]>();
	const refsOf = (strokes: readonly StrokeItem[]): number[] => {
		const known = refsOfArray.get(strokes);
		if (known) return known;
		const refs = strokes.map(refOf);
		refsOfArray.set(strokes, refs);
		return refs;
	};

	const entries = kept.map((item) => ({
		rulers: cloneJson(item.rulers),
		erasers: [...refsOf(item.erasers)],
		layers: item.layers.map((layer) =>
			layer.type === 'stroke'
				? { type: 'stroke' as const, id: layer.id, strokes: [...refsOf(layer.strokes)] }
				: { type: 'stamp' as const, id: layer.id, stamp: cloneJson(layer.stamp) },
		),
	}));

	return { strokes: pool, entries, step: currentStep - start };
}

// Hands out one array for equal reference lists, so restored neighbouring steps share it again
function createSharingResolver(pool: readonly StrokeItem[]) {
	const last = new Map<string, { refs: readonly number[]; strokes: readonly StrokeItem[] }>();

	return (key: string, refs: readonly number[]): readonly StrokeItem[] | null => {
		const previous = last.get(key);
		if (
			previous &&
			previous.refs.length === refs.length &&
			previous.refs.every((ref, index) => ref === refs[index])
		) {
			return previous.strokes;
		}

		const strokes: StrokeItem[] = [];
		for (const ref of refs) {
			const stroke = pool[ref];
			if (!stroke) return null;
			strokes.push(stroke);
		}
		last.set(key, { refs, strokes });
		return strokes;
	};
}

/**
 * Restores undo steps from their saved form. Steps that did not change a layer (or the erasers)
 * share the same stroke array again, which lets undo skip repainting that layer.
 * Returns null when the data is inconsistent (a dangling stroke reference or a bad step).
 */
export function deserializeHistory(
	history: ProjectHistory,
): { items: HistoryItem[]; step: number } | null {
	if (history.entries.length === 0) return null;
	if (
		!Number.isInteger(history.step) ||
		history.step < 0 ||
		history.step >= history.entries.length
	) {
		return null;
	}

	const resolve = createSharingResolver(history.strokes);
	const items: HistoryItem[] = [];

	for (const entry of history.entries) {
		const erasers = resolve('erasers', entry.erasers);
		if (!erasers) return null;

		const layers: CanvasLayerItem[] = [];
		for (const layer of entry.layers) {
			if (layer.type === 'stamp') {
				layers.push({ type: 'stamp', id: layer.id, stamp: cloneJson(layer.stamp) });
				continue;
			}
			const strokes = resolve(`layer:${layer.id}`, layer.strokes);
			if (!strokes) return null;
			layers.push({ type: 'stroke', id: layer.id, strokes });
		}

		items.push({ rulers: cloneJson(entry.rulers), erasers, layers });
	}

	return { items, step: history.step };
}

function sameStrokes(a: readonly StrokeItem[], b: readonly StrokeItem[]): boolean {
	return (
		a === b ||
		(a.length === b.length && a.every((s, i) => s.id === b[i].id && s.seq === b[i].seq))
	);
}

/**
 * True when two history states describe the same sheet. Strokes are compared by id and sequence
 * (they are immutable), stamps and rulers by value.
 */
export function isSameHistoryState(a: HistoryItem, b: HistoryItem): boolean {
	if (!sameStrokes(a.erasers, b.erasers)) return false;
	if (JSON.stringify(a.rulers) !== JSON.stringify(b.rulers)) return false;
	if (a.layers.length !== b.layers.length) return false;

	return a.layers.every((layer, index) => {
		const other = b.layers[index];
		if (layer.type !== other.type || layer.id !== other.id) return false;
		if (layer.type === 'stroke' && other.type === 'stroke') {
			return sameStrokes(layer.strokes, other.strokes);
		}
		if (layer.type === 'stamp' && other.type === 'stamp') {
			return JSON.stringify(layer.stamp) === JSON.stringify(other.stamp);
		}
		return false;
	});
}
