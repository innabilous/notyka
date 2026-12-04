import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	buildProjectLayers,
	commitEraserStroke,
	commitPencilStroke,
	createStrokeLayerState,
	isLayerRendered,
	LayerState,
	snapshotLayers,
} from '@/helpers/stroke-layers.helpers';
import { getNextStrokeSeq } from '@/helpers/stroke.helpers';
import { ProjectItemSchema } from '@/schemas/project.schema';
import { HistoryStack } from '@/services/history-stack.service';
import { loadProject, saveProject } from '@/services/storage.service';
import { replayStrokes, StrokeRenderContext } from '@/services/stroke-renderer.service';
import { HistoryItem, StrokeItem } from '@/types/editor.types';
import { ProjectItem } from '@/types/storage.types';

type FakeCanvas = { name: string };

function pencil(id: string, seq: number, points: number[]): StrokeItem {
	return { id, kind: 'pencil', color: '#ef4444', width: 4, points, seq };
}

function eraser(id: string, seq: number, points: number[]): StrokeItem {
	return { id, kind: 'eraser', color: '#000000', width: 12, points, seq };
}

// Logs every drawing call; two replays are visually identical when their logs are equal
function createLoggingContext(): { ctx: StrokeRenderContext; log: string[] } {
	const log: string[] = [];
	const ctx: StrokeRenderContext = {
		lineCap: 'butt',
		lineJoin: 'miter',
		lineWidth: 1,
		strokeStyle: '#000000',
		fillStyle: '#000000',
		globalCompositeOperation: 'source-over',
		save: () => log.push('save'),
		restore: () => log.push('restore'),
		beginPath: () => log.push('beginPath'),
		moveTo: (x, y) => log.push(`M${x},${y}`),
		lineTo: (x, y) => log.push(`L${x},${y}`),
		quadraticCurveTo: (cx, cy, x, y) => log.push(`Q${cx},${cy},${x},${y}`),
		arc: (x, y, r) => log.push(`A${x},${y},${r}`),
		stroke() {
			log.push(`stroke ${this.strokeStyle} ${this.lineWidth} ${this.globalCompositeOperation}`);
		},
		fill() {
			log.push(`fill ${this.fillStyle} ${this.globalCompositeOperation}`);
		},
		clearRect: (x, y, w, h) => log.push(`clear${x},${y},${w},${h}`),
	};
	return { ctx, log };
}

function replayLog(strokes: readonly StrokeItem[], erasers: readonly StrokeItem[]): string[] {
	const { ctx, log } = createLoggingContext();
	replayStrokes(ctx, 100, 100, strokes, erasers);
	return log;
}

function makeProject(layers: ProjectItem['layers'], erasers: StrokeItem[]): ProjectItem {
	return {
		id: 'p1',
		title: 'Song',
		updatedAt: 1,
		thumbnail: '',
		hasImage: false,
		bgDataUrl: null,
		layers,
		erasers,
		history: {
			strokes: [],
			entries: [
				{ rulers: [], erasers: [], layers: [{ type: 'stroke', id: 'base', strokes: [] }] },
			],
			step: 0,
		},
		rulers: [],
		width: 100,
		height: 100,
		cssW: 100,
		cssH: 100,
		unitScale: 1,
		sourceScale: 1,
	};
}

describe('saved project round trip', () => {
	const strokes = [
		pencil('a', 0, [1.5, 2.5, 10, 12, 20, 22, 30, 31]),
		pencil('b', 1, [5, 5, 5, 5]),
	];
	const erasers = [eraser('e', 2, [8, 8, 15, 15])];

	it('survives JSON and schema validation without changing how it is drawn', () => {
		const layers = buildProjectLayers<FakeCanvas>(
			[createStrokeLayerState('base', { name: 'base' }, strokes, erasers)],
			null,
		);
		const stored = JSON.parse(JSON.stringify(makeProject(layers, erasers)));

		const parsed = ProjectItemSchema.parse(stored);
		const layer = parsed.layers[0];

		expect(layer.type).toBe('stroke');
		if (layer.type !== 'stroke') return;
		expect(replayLog(layer.strokes, parsed.erasers)).toEqual(replayLog(strokes, erasers));
	});

	describe('with IndexedDB', () => {
		beforeEach(() => {
			vi.stubGlobal('window', globalThis);
			vi.stubGlobal('indexedDB', new IDBFactory());
		});

		afterEach(() => {
			vi.unstubAllGlobals();
		});

		it('stores strokes, erasers and stamps in z-order', async () => {
			const project = makeProject(
				[
					{ type: 'stroke', id: 'base', strokes },
					{
						type: 'stamp',
						id: 'st',
						stamp: {
							id: 'st',
							x: 1,
							y: 2,
							size: 8,
							text: 'До',
							mainColor: '#000000',
							strokeColor: 'transparent',
						},
					},
					{ type: 'stroke', id: 'top', strokes: [pencil('c', 3, [0, 0, 9, 9])] },
				],
				erasers,
			);

			await saveProject(project);
			const loaded = await loadProject(project.id);

			expect(loaded).toEqual(project);
			expect(loaded?.layers.map((l) => `${l.type}:${l.id}`)).toEqual([
				'stroke:base',
				'stamp:st',
				'stroke:top',
			]);
		});
	});

	it('continues the stroke sequence after the last saved stroke', () => {
		expect(getNextStrokeSeq(erasers, strokes)).toBe(3);
		expect(getNextStrokeSeq([], [])).toBe(0);
	});
});

describe('undo and redo over vector history', () => {
	// Mirrors what canvas-stage does: commit the stroke, then push a snapshot
	function createSession() {
		const base: FakeCanvas = { name: 'base' };
		const layers: LayerState<FakeCanvas>[] = [createStrokeLayerState('base', base)];
		let erasers: readonly StrokeItem[] = [];
		let seq = 0;

		const snapshot = (): HistoryItem => ({
			rulers: [],
			erasers,
			layers: snapshotLayers(layers),
		});
		const history = new HistoryStack<HistoryItem>(150);
		history.push(snapshot());

		return {
			history,
			layers,
			draw(points: number[]) {
				commitPencilStroke(layers, base, erasers, pencil(`s${seq}`, seq++, points));
				history.push(snapshot());
			},
			erase(points: number[]) {
				erasers = commitEraserStroke(layers, erasers, eraser(`e${seq}`, seq++, points));
				history.push(snapshot());
			},
			// Like restoreHistory in canvas-stage: the live layers take the strokes of the restored entry
			undo() {
				const item = history.undo();
				if (!item) return undefined;
				erasers = item.erasers;
				item.layers.forEach((restored, index) => {
					const live = layers[index];
					if (restored.type === 'stroke' && live?.type === 'stroke')
						live.strokes = restored.strokes;
				});
				return item;
			},
		};
	}

	function strokesOf(item: HistoryItem | undefined): readonly StrokeItem[] {
		const layer = item?.layers[0];
		return layer?.type === 'stroke' ? layer.strokes : [];
	}

	it('walks back through every drawn stroke and forward again', () => {
		const session = createSession();
		session.draw([0, 0, 1, 1]);
		session.draw([2, 2, 3, 3]);
		session.draw([4, 4, 5, 5]);

		expect(strokesOf(session.history.undo())).toHaveLength(2);
		expect(strokesOf(session.history.undo())).toHaveLength(1);
		expect(strokesOf(session.history.undo())).toHaveLength(0);
		expect(session.history.undo()).toBeUndefined();

		expect(strokesOf(session.history.redo())).toHaveLength(1);
		expect(strokesOf(session.history.redo())).toHaveLength(2);
		expect(strokesOf(session.history.redo())).toHaveLength(3);
		expect(session.history.redo()).toBeUndefined();
	});

	it('undoes an eraser without touching the strokes', () => {
		const session = createSession();
		session.draw([0, 0, 10, 10]);
		session.erase([5, 5, 6, 6]);

		const afterErase = session.history.items[session.history.step];
		expect(afterErase.erasers).toHaveLength(1);

		const undone = session.history.undo();
		expect(undone?.erasers).toHaveLength(0);
		expect(strokesOf(undone)).toHaveLength(1);
	});

	it('reuses the canvas on undo of a stamp-only step because strokes keep their identity', () => {
		const session = createSession();
		session.draw([0, 0, 10, 10]);
		const drawn = session.history.items[session.history.step];

		const layer = session.layers[0];
		if (layer.type !== 'stroke') throw new Error('expected a stroke layer');
		const drawnStrokes = strokesOf(drawn);

		// Same arrays as the live layer: a restore can skip replaying this layer
		expect(isLayerRendered(layer.rendered, drawnStrokes, drawn.erasers)).toBe(true);
	});

	it('shares unchanged stroke arrays between neighbouring history entries', () => {
		const session = createSession();
		session.draw([0, 0, 1, 1]);
		session.erase([0, 0, 1, 1]);

		const [, drawn, erased] = session.history.items;
		expect(strokesOf(erased)).toBe(strokesOf(drawn));
	});

	it('drops redo entries when a new stroke is drawn after undo', () => {
		const session = createSession();
		session.draw([0, 0, 1, 1]);
		session.draw([2, 2, 3, 3]);
		session.undo();

		session.draw([9, 9, 8, 8]);

		expect(session.history.canRedo).toBe(false);
		expect(strokesOf(session.history.items[session.history.step])).toHaveLength(2);
	});
});
