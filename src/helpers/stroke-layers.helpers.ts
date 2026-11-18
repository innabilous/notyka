import { CanvasLayerItem, StampItem, StrokeItem } from '@/types/editor.types';

/** What a stroke layer canvas currently shows; lets history restore skip an identical replay */
export interface RenderedStrokes {
	strokes: readonly StrokeItem[];
	erasers: readonly StrokeItem[];
}

/** The canvas is only a raster cache: `strokes` (plus the sheet erasers) is the source of truth */
export interface StrokeLayerState<TCanvas> {
	type: 'stroke';
	id: string;
	canvas: TCanvas;
	strokes: readonly StrokeItem[];
	rendered: RenderedStrokes;
}

export interface StampLayerState {
	type: 'stamp';
	id: string;
	stamp: StampItem;
}

export type LayerState<TCanvas> = StrokeLayerState<TCanvas> | StampLayerState;

export function isStrokeLayer<TCanvas>(
	layer: LayerState<TCanvas>,
): layer is StrokeLayerState<TCanvas> {
	return layer.type === 'stroke';
}

export function isStampLayer<TCanvas>(layer: LayerState<TCanvas>): layer is StampLayerState {
	return layer.type === 'stamp';
}

export function createStrokeLayerState<TCanvas>(
	id: string,
	canvas: TCanvas,
	strokes: readonly StrokeItem[] = [],
	erasers: readonly StrokeItem[] = [],
): StrokeLayerState<TCanvas> {
	return { type: 'stroke', id, canvas, strokes, rendered: { strokes, erasers } };
}

/**
 * True when the canvas already shows exactly these strokes and erasers.
 * Arrays are immutable and shared between history entries, so comparing identity is enough.
 */
export function isLayerRendered(
	rendered: RenderedStrokes | undefined,
	strokes: readonly StrokeItem[],
	erasers: readonly StrokeItem[],
): boolean {
	return rendered !== undefined && rendered.strokes === strokes && rendered.erasers === erasers;
}

/**
 * Turns a just-drawn eraser stroke into data.
 *
 * The eraser was already applied to every layer canvas while drawing, so the layers' `rendered`
 * markers are moved forward. An eraser drawn on an empty sheet cannot change any pixel and is not
 * kept. Returns the (possibly unchanged) erasers array; layers are updated in place.
 */
export function commitEraserStroke<TCanvas>(
	layers: readonly LayerState<TCanvas>[],
	erasers: readonly StrokeItem[],
	stroke: StrokeItem,
): readonly StrokeItem[] {
	const strokeLayers = layers.filter(isStrokeLayer);
	if (strokeLayers.every((layer) => layer.strokes.length === 0)) return erasers;

	const nextErasers = [...erasers, stroke];
	for (const layer of strokeLayers) {
		layer.rendered = { strokes: layer.strokes, erasers: nextErasers };
	}
	return nextErasers;
}

/**
 * Appends a just-drawn pencil stroke to the layer that owns `activeCanvas`.
 * The strokes array is replaced, never mutated, so history entries keep their own copy.
 * Returns false when no layer owns the canvas.
 */
export function commitPencilStroke<TCanvas>(
	layers: readonly LayerState<TCanvas>[],
	activeCanvas: TCanvas | null,
	erasers: readonly StrokeItem[],
	stroke: StrokeItem,
): boolean {
	const layer = layers
		.filter(isStrokeLayer)
		.find((candidate) => candidate.canvas === activeCanvas);
	if (!layer) return false;

	const strokes = [...layer.strokes, stroke];
	layer.strokes = strokes;
	layer.rendered = { strokes, erasers };
	return true;
}

function cloneStamp(stamp: StampItem): StampItem {
	return structuredClone(stamp);
}

/**
 * Plain data copy of the layers for a history entry or a saved project.
 * Stroke arrays are shared by reference (they are immutable); stamps are cloned because they are
 * edited in place.
 */
export function snapshotLayers<TCanvas>(layers: readonly LayerState<TCanvas>[]): CanvasLayerItem[] {
	return layers.map((layer) =>
		layer.type === 'stroke'
			? { type: 'stroke', id: layer.id, strokes: layer.strokes }
			: { type: 'stamp', id: layer.id, stamp: cloneStamp(layer.stamp) },
	);
}

/**
 * Layers for a saved project: a snapshot plus the stamp that is being edited right now,
 * unless it is already one of the layers (it must never be saved twice).
 */
export function buildProjectLayers<TCanvas>(
	layers: readonly LayerState<TCanvas>[],
	activeStamp: StampItem | null,
): CanvasLayerItem[] {
	const result = snapshotLayers(layers);
	if (
		activeStamp &&
		!layers.some((layer) => layer.type === 'stamp' && layer.id === activeStamp.id)
	) {
		result.push({ type: 'stamp', id: activeStamp.id, stamp: cloneStamp(activeStamp) });
	}
	return result;
}

/** Extracts all StampItem objects from canvas layers (Task 089) */
export function extractStampsFromLayers(layers: readonly CanvasLayerItem[]): StampItem[] {
	const stamps: StampItem[] = [];
	for (const layer of layers) {
		if (layer.type === 'stamp') {
			stamps.push(layer.stamp);
		}
	}
	return stamps;
}

export interface RebuildLayersOptions<TCanvas> {
	sourceLayers: readonly CanvasLayerItem[];
	erasers: readonly StrokeItem[];
	previousLayers: readonly LayerState<TCanvas>[];
	createCanvas: (id: string) => TCanvas;
	baseCanvas: TCanvas;
	replay: (
		canvas: TCanvas,
		strokes: readonly StrokeItem[],
		erasers: readonly StrokeItem[],
	) => void;
}

/**
 * Reconstructs runtime layer states from serialized layers and erasers (Task 103).
 * Guarantees 'base' layer exists, preserves z-order, reuses existing canvas instances,
 * and replays only layers whose rendered state differs.
 */
export function rebuildLayers<TCanvas>({
	sourceLayers,
	erasers,
	previousLayers,
	createCanvas,
	baseCanvas,
	replay,
}: RebuildLayersOptions<TCanvas>): LayerState<TCanvas>[] {
	const previousStrokeLayers = new Map<string, StrokeLayerState<TCanvas>>();
	for (const layer of previousLayers) {
		if (layer.type === 'stroke') {
			previousStrokeLayers.set(layer.id, layer);
		}
	}

	const restoredLayers: LayerState<TCanvas>[] = [];
	for (const l of sourceLayers) {
		if (l.type === 'stamp') {
			restoredLayers.push({
				type: 'stamp',
				id: l.id,
				stamp: structuredClone(l.stamp),
			});
			continue;
		}

		const previous = previousStrokeLayers.get(l.id);
		const canvas = l.id === 'base' ? baseCanvas : (previous?.canvas ?? createCanvas(l.id));
		if (!isLayerRendered(previous?.rendered, l.strokes, erasers)) {
			replay(canvas, l.strokes, erasers);
		}
		restoredLayers.push(createStrokeLayerState(l.id, canvas, l.strokes, erasers));
	}

	if (!restoredLayers.some((l) => l.type === 'stroke' && l.id === 'base')) {
		restoredLayers.unshift(createStrokeLayerState('base', baseCanvas, [], erasers));
	}

	return restoredLayers;
}
