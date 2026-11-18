import { describe, expect, it } from 'vitest';
import {
	buildProjectLayers,
	commitEraserStroke,
	commitPencilStroke,
	createStrokeLayerState,
	extractStampsFromLayers,
	isLayerRendered,
	LayerState,
	rebuildLayers,
	snapshotLayers,
	StrokeLayerState,
} from '@/helpers/stroke-layers.helpers';
import { StampItem, StrokeItem } from '@/types/editor.types';

// Any object works as a canvas stand-in: the helpers only compare canvases by identity
type FakeCanvas = { name: string };

const canvas = (name: string): FakeCanvas => ({ name });

const stroke = (id: string, kind: StrokeItem['kind'] = 'pencil', seq = 0): StrokeItem => ({
	id,
	kind,
	color: '#ef4444',
	width: 4,
	points: [0, 0, 5, 5],
	seq,
});

const stamp = (id: string): StampItem => ({
	id,
	x: 10,
	y: 20,
	size: 8,
	text: 'До',
	mainColor: '#ef4444',
	strokeColor: 'transparent',
});

function strokeLayer(
	id: string,
	c: FakeCanvas,
	strokes: StrokeItem[] = [],
	erasers: StrokeItem[] = [],
): StrokeLayerState<FakeCanvas> {
	return createStrokeLayerState(id, c, strokes, erasers);
}

describe('createStrokeLayerState', () => {
	it('marks the initial strokes and erasers as already rendered', () => {
		const strokes = [stroke('a')];
		const erasers = [stroke('e', 'eraser', 1)];
		const layer = createStrokeLayerState('base', canvas('base'), strokes, erasers);
		expect(layer.rendered.strokes).toBe(strokes);
		expect(layer.rendered.erasers).toBe(erasers);
	});

	it('defaults to an empty layer', () => {
		const layer = createStrokeLayerState('base', canvas('base'));
		expect(layer.strokes).toEqual([]);
		expect(layer.rendered).toEqual({ strokes: [], erasers: [] });
	});
});

describe('isLayerRendered', () => {
	it('is true only for the identical strokes and erasers arrays', () => {
		const strokes = [stroke('a')];
		const erasers: StrokeItem[] = [];
		const rendered = { strokes, erasers };
		expect(isLayerRendered(rendered, strokes, erasers)).toBe(true);
		expect(isLayerRendered(rendered, [...strokes], erasers)).toBe(false);
		expect(isLayerRendered(rendered, strokes, [...erasers])).toBe(false);
	});

	it('is false when the layer has not been rendered at all', () => {
		expect(isLayerRendered(undefined, [], [])).toBe(false);
	});
});

describe('commitPencilStroke', () => {
	it('appends the stroke to the layer that owns the active canvas', () => {
		const baseCanvas = canvas('base');
		const topCanvas = canvas('top');
		const base = strokeLayer('base', baseCanvas);
		const top = strokeLayer('top', topCanvas);
		const erasers: StrokeItem[] = [];
		const s = stroke('s1');

		expect(commitPencilStroke([base, top], topCanvas, erasers, s)).toBe(true);

		expect(top.strokes).toEqual([s]);
		expect(base.strokes).toEqual([]);
		expect(top.rendered).toEqual({ strokes: top.strokes, erasers });
	});

	it('never mutates the previous strokes array, so history entries keep their copy', () => {
		const baseCanvas = canvas('base');
		const first = stroke('s1');
		const layer = strokeLayer('base', baseCanvas, [first]);
		const before = layer.strokes;

		commitPencilStroke([layer], baseCanvas, [], stroke('s2', 'pencil', 1));

		expect(before).toEqual([first]);
		expect(layer.strokes).not.toBe(before);
		expect(layer.strokes).toHaveLength(2);
	});

	it('moves the rendered marker forward so a restore can skip the replay', () => {
		const baseCanvas = canvas('base');
		const erasers = [stroke('e', 'eraser', 0)];
		const layer = strokeLayer('base', baseCanvas, [], erasers);

		commitPencilStroke([layer], baseCanvas, erasers, stroke('s1', 'pencil', 1));

		expect(isLayerRendered(layer.rendered, layer.strokes, erasers)).toBe(true);
	});

	it('reports false and changes nothing when no layer owns the canvas', () => {
		const layer = strokeLayer('base', canvas('base'));
		const result = commitPencilStroke([layer], canvas('other'), [], stroke('s1'));
		expect(result).toBe(false);
		expect(layer.strokes).toEqual([]);
	});

	it('ignores stamp layers and a missing active canvas', () => {
		const layers: LayerState<FakeCanvas>[] = [{ type: 'stamp', id: 'st', stamp: stamp('st') }];
		expect(commitPencilStroke(layers, null, [], stroke('s1'))).toBe(false);
	});
});

describe('commitEraserStroke', () => {
	it('adds the eraser and moves every stroke layer marker forward', () => {
		const a = strokeLayer('a', canvas('a'), [stroke('s1')]);
		const b = strokeLayer('b', canvas('b'), [stroke('s2', 'pencil', 1)]);
		const eraser = stroke('e', 'eraser', 2);

		const erasers = commitEraserStroke([a, b], [], eraser);

		expect(erasers).toEqual([eraser]);
		expect(isLayerRendered(a.rendered, a.strokes, erasers)).toBe(true);
		expect(isLayerRendered(b.rendered, b.strokes, erasers)).toBe(true);
	});

	it('keeps earlier erasers and does not mutate the previous array', () => {
		const layer = strokeLayer('a', canvas('a'), [stroke('s1')]);
		const previous = [stroke('e1', 'eraser', 1)];
		const erasers = commitEraserStroke([layer], previous, stroke('e2', 'eraser', 2));
		expect(previous).toHaveLength(1);
		expect(erasers.map((e) => e.id)).toEqual(['e1', 'e2']);
	});

	it('drops an eraser drawn on a sheet without any stroke', () => {
		const previous: StrokeItem[] = [];
		const layer = strokeLayer('a', canvas('a'), [], previous);
		const erasers = commitEraserStroke([layer], previous, stroke('e', 'eraser', 0));
		expect(erasers).toBe(previous);
		expect(isLayerRendered(layer.rendered, layer.strokes, previous)).toBe(true);
	});

	it('counts strokes of any layer when deciding whether the eraser can change pixels', () => {
		const empty = strokeLayer('a', canvas('a'));
		const drawn = strokeLayer('b', canvas('b'), [stroke('s1')]);
		const erasers = commitEraserStroke([empty, drawn], [], stroke('e', 'eraser', 1));
		expect(erasers).toHaveLength(1);
	});
});

describe('snapshotLayers', () => {
	it('shares stroke arrays by reference and keeps the layer order', () => {
		const strokes = [stroke('s1')];
		const layers: LayerState<FakeCanvas>[] = [
			strokeLayer('base', canvas('base'), strokes),
			{ type: 'stamp', id: 'st', stamp: stamp('st') },
		];
		const snapshot = snapshotLayers(layers);

		expect(snapshot.map((l) => `${l.type}:${l.id}`)).toEqual(['stroke:base', 'stamp:st']);
		const first = snapshot[0];
		expect(first.type === 'stroke' && first.strokes).toBe(strokes);
	});

	it('clones stamps, so later edits do not leak into the snapshot', () => {
		const live = stamp('st');
		const snapshot = snapshotLayers<FakeCanvas>([{ type: 'stamp', id: 'st', stamp: live }]);

		live.x = 999;

		const item = snapshot[0];
		expect(item.type === 'stamp' && item.stamp.x).toBe(10);
		expect(item.type === 'stamp' && item.stamp).not.toBe(live);
	});

	it('does not expose the canvas or the rendered marker', () => {
		const snapshot = snapshotLayers([strokeLayer('base', canvas('base'))]);
		expect(Object.keys(snapshot[0]).sort()).toEqual(['id', 'strokes', 'type']);
	});

	it('keeps an old snapshot unchanged after new strokes were committed', () => {
		const baseCanvas = canvas('base');
		const layer = strokeLayer('base', baseCanvas, [stroke('s1')]);
		const snapshot = snapshotLayers([layer]);

		commitPencilStroke([layer], baseCanvas, [], stroke('s2', 'pencil', 1));

		const item = snapshot[0];
		expect(item.type === 'stroke' && item.strokes).toHaveLength(1);
	});
});

describe('buildProjectLayers', () => {
	it('appends the stamp being edited when it is not a layer yet', () => {
		const layers = buildProjectLayers([strokeLayer('base', canvas('base'))], stamp('active'));
		expect(layers.map((l) => `${l.type}:${l.id}`)).toEqual(['stroke:base', 'stamp:active']);
	});

	it('does not save the active stamp twice when it is already a layer', () => {
		const layers = buildProjectLayers<FakeCanvas>(
			[strokeLayer('base', canvas('base')), { type: 'stamp', id: 'st', stamp: stamp('st') }],
			stamp('st'),
		);
		expect(layers.filter((l) => l.type === 'stamp')).toHaveLength(1);
	});

	it('works without an active stamp', () => {
		expect(buildProjectLayers([strokeLayer('base', canvas('base'))], null)).toHaveLength(1);
	});

	it('clones the active stamp', () => {
		const active = stamp('active');
		const layers = buildProjectLayers<FakeCanvas>([], active);
		active.x = 1;
		const item = layers[0];
		expect(item.type === 'stamp' && item.stamp.x).toBe(10);
	});
});

describe('extractStampsFromLayers', () => {
	it('extracts all stamp items in original layer order and ignores stroke layers', () => {
		const s1 = stamp('s1');
		const s2 = stamp('s2');
		const layers = [
			{ type: 'stroke' as const, id: 'base', strokes: [] },
			{ type: 'stamp' as const, id: 's1', stamp: s1 },
			{ type: 'stamp' as const, id: 's2', stamp: s2 },
		];
		expect(extractStampsFromLayers(layers)).toEqual([s1, s2]);
	});

	it('returns empty array when no stamp layers exist', () => {
		expect(extractStampsFromLayers([{ type: 'stroke', id: 'base', strokes: [] }])).toEqual([]);
	});
});

describe('rebuildLayers (Task 103)', () => {
	it('ensures base layer always exists even if not provided in sourceLayers', () => {
		const base = canvas('base');
		const result = rebuildLayers({
			sourceLayers: [{ type: 'stamp', id: 'st1', stamp: stamp('st1') }],
			erasers: [],
			previousLayers: [],
			createCanvas: (id) => canvas(id),
			baseCanvas: base,
			replay: () => {},
		});

		expect(result[0]).toEqual({
			type: 'stroke',
			id: 'base',
			canvas: base,
			strokes: [],
			rendered: { strokes: [], erasers: [] },
		});
		expect(result[1].type).toBe('stamp');
	});

	it('preserves z-order and reuses previous canvas instances', () => {
		const base = canvas('base');
		const extra = canvas('extra');
		const initialStrokes = [stroke('s1')];
		const sharedErasers: StrokeItem[] = [];
		const previousLayers = [
			createStrokeLayerState('base', base, [], sharedErasers),
			createStrokeLayerState('extra', extra, initialStrokes, sharedErasers),
		];

		const replayed: string[] = [];
		const result = rebuildLayers({
			sourceLayers: [
				{ type: 'stroke', id: 'base', strokes: [] },
				{ type: 'stamp', id: 'st1', stamp: stamp('st1') },
				{ type: 'stroke', id: 'extra', strokes: initialStrokes },
			],
			erasers: sharedErasers,
			previousLayers,
			createCanvas: (id) => canvas(`new_${id}`),
			baseCanvas: base,
			replay: (c) => replayed.push(c.name),
		});

		expect(result).toHaveLength(3);
		expect(result[0].type === 'stroke' && result[0].canvas).toBe(base);
		expect(result[1].type).toBe('stamp');
		expect(result[2].type === 'stroke' && result[2].canvas).toBe(extra);
		// extra already had matching rendered strokes, so replay should not be called for it
		expect(replayed).not.includes('extra');
	});

	it('replays strokes when layer strokes or erasers change', () => {
		const base = canvas('base');
		const oldStrokes = [stroke('s1')];
		const newStrokes = [stroke('s1'), stroke('s2')];
		const previousLayers = [createStrokeLayerState('base', base, oldStrokes, [])];

		let replayCalled = false;
		rebuildLayers({
			sourceLayers: [{ type: 'stroke', id: 'base', strokes: newStrokes }],
			erasers: [],
			previousLayers,
			createCanvas: (id) => canvas(id),
			baseCanvas: base,
			replay: () => {
				replayCalled = true;
			},
		});

		expect(replayCalled).toBe(true);
	});
});
