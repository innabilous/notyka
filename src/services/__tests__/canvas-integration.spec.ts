import { describe, expect, it } from 'vitest';
import { MAX_HISTORY } from '@/constants/editor.constants';
import {
	buildProjectLayers,
	commitEraserStroke,
	commitPencilStroke,
	createStrokeLayerState,
	isStrokeLayer,
	LayerState,
	rebuildLayers,
} from '@/helpers/stroke-layers.helpers';
import {
	deserializeHistory,
	isSameHistoryState,
	serializeHistory,
} from '@/helpers/project-history.helpers';
import { HistoryStack } from '@/services/history-stack.service';
import { replayStrokes, StrokeRenderContext } from '@/services/stroke-renderer.service';
import { HistoryItem, RulerItem, StampItem, StrokeItem, StrokeKind } from '@/types/editor.types';
import { ProjectItem } from '@/types/storage.types';

interface PaintLogEntry {
	method: string;
	composite: GlobalCompositeOperation;
	strokeStyle: string;
	lineWidth: number;
	path: string[];
}

function createMockRecordingCanvas(id: string, width = 800, height = 600) {
	const paints: PaintLogEntry[] = [];
	let currentPath: string[] = [];
	const stateStack: Array<Pick<StrokeRenderContext, 'globalCompositeOperation'>> = [];

	const ctx: StrokeRenderContext = {
		lineCap: 'round',
		lineJoin: 'round',
		lineWidth: 2,
		strokeStyle: '#000000',
		fillStyle: '#000000',
		globalCompositeOperation: 'source-over',
		save() {
			stateStack.push({ globalCompositeOperation: this.globalCompositeOperation });
		},
		restore() {
			const saved = stateStack.pop();
			if (saved) this.globalCompositeOperation = saved.globalCompositeOperation;
		},
		beginPath() {
			currentPath = [];
		},
		moveTo(x, y) {
			currentPath.push(`M(${Math.round(x)},${Math.round(y)})`);
		},
		lineTo(x, y) {
			currentPath.push(`L(${Math.round(x)},${Math.round(y)})`);
		},
		quadraticCurveTo(cx, cy, x, y) {
			currentPath.push(
				`Q(${Math.round(cx)},${Math.round(cy)}->${Math.round(x)},${Math.round(y)})`,
			);
		},
		arc(x, y, radius) {
			currentPath.push(`A(${Math.round(x)},${Math.round(y)},r=${Math.round(radius)})`);
		},
		stroke() {
			paints.push({
				method: 'stroke',
				composite: this.globalCompositeOperation,
				strokeStyle: String(this.strokeStyle),
				lineWidth: this.lineWidth,
				path: [...currentPath],
			});
		},
		fill() {
			paints.push({
				method: 'fill',
				composite: this.globalCompositeOperation,
				strokeStyle: String(this.fillStyle),
				lineWidth: this.lineWidth,
				path: [...currentPath],
			});
		},
		clearRect() {
			paints.push({
				method: 'clearRect',
				composite: this.globalCompositeOperation,
				strokeStyle: '',
				lineWidth: 0,
				path: [],
			});
		},
	};

	return {
		id,
		width,
		height,
		ctx,
		paints,
		getContext: () => ctx,
	};
}

type MockCanvasInstance = ReturnType<typeof createMockRecordingCanvas>;

function createTestStroke(
	id: string,
	color: string,
	width: number,
	points: number[],
	seq: number,
	kind: StrokeKind = 'pencil',
): StrokeItem {
	return {
		id,
		color,
		width,
		points,
		seq,
		kind,
	};
}

function createTestStamp(id: string, x: number, y: number, text: string): StampItem {
	return {
		id,
		x,
		y,
		size: 24,
		category: 'notes',
		text,
		mainColor: '#123456',
		strokeColor: '#654321',
	};
}

describe('T-17: Canvas Integration (serializeProject -> loadProject -> undo/redo)', () => {
	it('serializes and loads project with identical stroke/stamp data and rendering output', () => {
		// 1. Setup initial canvas with base layer
		const canvasA = createMockRecordingCanvas('base-canvas-a');
		const baseLayerA = createStrokeLayerState('base', canvasA, [], []);
		const activeLayersA: LayerState<MockCanvasInstance>[] = [baseLayerA];
		let erasersA: readonly StrokeItem[] = [];

		// 2. Draw pencil stroke
		const stroke1 = createTestStroke('stroke-1', '#ff0000', 4, [10, 10, 50, 50, 100, 50], 1);
		commitPencilStroke(activeLayersA, canvasA, erasersA, stroke1);

		// 3. Add stamp layer
		const stamp1 = createTestStamp('stamp-1', 120, 200, 'Note 1');
		activeLayersA.push({
			type: 'stamp',
			id: stamp1.id,
			stamp: stamp1,
		});

		// 4. Draw second pencil stroke on a new stroke layer above stamp
		const canvasA2 = createMockRecordingCanvas('layer-2-canvas-a');
		const extraLayerA = createStrokeLayerState('layer-2', canvasA2, [], erasersA);
		activeLayersA.push(extraLayerA);

		const stroke2 = createTestStroke('stroke-2', '#0000ff', 6, [200, 100, 250, 150], 2);
		commitPencilStroke(activeLayersA, canvasA2, erasersA, stroke2);

		// 5. Apply eraser cutting across both layers
		const eraserStroke = createTestStroke(
			'eraser-1',
			'#000000',
			20,
			[0, 0, 300, 300],
			3,
			'eraser',
		);
		erasersA = commitEraserStroke(activeLayersA, erasersA, eraserStroke);

		// 6. Rulers and history setup
		const rulers: RulerItem[] = [{ id: 'ruler-1', y: 150 }];
		const historyStack = new HistoryStack<HistoryItem>(MAX_HISTORY);
		historyStack.push({
			rulers,
			erasers: [...erasersA],
			layers: buildProjectLayers(activeLayersA, null),
		});

		// 7. Serialize project (matching serializeProject in canvas-stage)
		const serializedProject: ProjectItem = {
			id: 'proj-integration-1',
			title: 'Integration Test Sheet',
			updatedAt: 1700000000,
			thumbnail: 'data:image/jpeg;base64,mock',
			hasImage: false,
			bgDataUrl: null,
			layers: buildProjectLayers(activeLayersA, null),
			erasers: [...erasersA],
			history: serializeHistory(historyStack.items, historyStack.step),
			rulers: structuredClone(rulers),
			width: 800,
			height: 600,
			cssW: 800,
			cssH: 600,
			unitScale: 1,
			sourceScale: 1,
		};

		// 8. Load project into fresh canvas instance (matching loadProject in canvas-stage)
		const canvasB = createMockRecordingCanvas('base-canvas-b');
		const restoredHistory = deserializeHistory(serializedProject.history);
		expect(restoredHistory).not.toBeNull();

		if (restoredHistory) {
			const savedStep = restoredHistory.items[restoredHistory.step];
			const isCurrent = isSameHistoryState(savedStep, {
				rulers: serializedProject.rulers,
				erasers: serializedProject.erasers,
				layers: serializedProject.layers,
			});
			expect(isCurrent).toBe(true);

			const restoredLayers = rebuildLayers({
				sourceLayers: savedStep.layers,
				erasers: savedStep.erasers,
				previousLayers: [],
				createCanvas: (id) => createMockRecordingCanvas(id),
				baseCanvas: canvasB,
				replay: (c, strokes, erasers) => {
					replayStrokes(c.getContext(), c.width, c.height, strokes, erasers);
				},
			});

			// Verify layer count and structure
			expect(restoredLayers).toHaveLength(3);
			expect(restoredLayers[0].type).toBe('stroke');
			expect(restoredLayers[1].type).toBe('stamp');
			expect(restoredLayers[2].type).toBe('stroke');

			const restoredStampLayer = restoredLayers[1];
			if (restoredStampLayer.type === 'stamp') {
				expect(restoredStampLayer.stamp).toEqual(stamp1);
			}

			// 9. Replay render comparisons: verify identical paint commands
			// Replay Layer 0 on A vs B
			const aBase = activeLayersA[0];
			const bBase = restoredLayers[0];
			if (isStrokeLayer(aBase) && isStrokeLayer(bBase)) {
				replayStrokes(canvasA.ctx, canvasA.width, canvasA.height, aBase.strokes, erasersA);
				// canvasB already replayed during rebuildLayers
				expect(canvasB.paints).toEqual(canvasA.paints);
			}
		}
	});

	it('properly restores stroke visibility on undo after eraser, and reapplies eraser on redo', () => {
		const canvas = createMockRecordingCanvas('undo-redo-canvas');
		const baseLayer = createStrokeLayerState('base', canvas, [], []);
		const layers: LayerState<MockCanvasInstance>[] = [baseLayer];
		let erasers: readonly StrokeItem[] = [];
		const history = new HistoryStack<HistoryItem>(MAX_HISTORY);

		// Initial empty sheet state
		history.push({
			rulers: [],
			erasers: [],
			layers: buildProjectLayers(layers, null),
		});

		// 1. Draw pencil stroke
		const stroke1 = createTestStroke('stroke-1', '#222222', 5, [50, 50, 150, 150], 1);
		commitPencilStroke(layers, canvas, erasers, stroke1);
		history.push({
			rulers: [],
			erasers: [...erasers],
			layers: buildProjectLayers(layers, null),
		});

		expect(history.canUndo).toBe(true);
		expect(history.canRedo).toBe(false);

		// Render state after pencil: verify 1 stroke paint with source-over
		canvas.paints.length = 0;
		replayStrokes(canvas.ctx, canvas.width, canvas.height, baseLayer.strokes, erasers);
		expect(canvas.paints.some((p) => p.composite === 'source-over')).toBe(true);
		expect(canvas.paints.some((p) => p.composite === 'destination-out')).toBe(false);

		// 2. Draw eraser stroke cutting through stroke-1
		const eraser1 = createTestStroke('eraser-1', '#000000', 15, [40, 40, 160, 160], 2, 'eraser');
		erasers = commitEraserStroke(layers, erasers, eraser1);
		history.push({
			rulers: [],
			erasers: [...erasers],
			layers: buildProjectLayers(layers, null),
		});

		// Render state after eraser: verify eraser paint with destination-out
		canvas.paints.length = 0;
		replayStrokes(canvas.ctx, canvas.width, canvas.height, baseLayer.strokes, erasers);
		expect(canvas.paints.some((p) => p.composite === 'destination-out')).toBe(true);

		// 3. Perform UNDO: should revert eraser
		const undoState = history.undo();
		expect(undoState).toBeDefined();
		if (undoState) {
			const restoredLayers = rebuildLayers({
				sourceLayers: undoState.layers,
				erasers: undoState.erasers,
				previousLayers: layers,
				createCanvas: (id) => createMockRecordingCanvas(id),
				baseCanvas: canvas,
				replay: (c, strokes, erasersList) => {
					replayStrokes(c.getContext(), c.width, c.height, strokes, erasersList);
				},
			});

			canvas.paints.length = 0;
			const restoredBase = restoredLayers[0];
			if (isStrokeLayer(restoredBase)) {
				replayStrokes(
					canvas.ctx,
					canvas.width,
					canvas.height,
					restoredBase.strokes,
					undoState.erasers,
				);
			}

			// In undone state, no destination-out operations exist
			expect(canvas.paints.some((p) => p.composite === 'destination-out')).toBe(false);
			expect(canvas.paints.some((p) => p.composite === 'source-over')).toBe(true);
		}

		// 4. Perform REDO: should reapply eraser
		const redoState = history.redo();
		expect(redoState).toBeDefined();
		if (redoState) {
			const restoredLayers = rebuildLayers({
				sourceLayers: redoState.layers,
				erasers: redoState.erasers,
				previousLayers: layers,
				createCanvas: (id) => createMockRecordingCanvas(id),
				baseCanvas: canvas,
				replay: (c, strokes, erasersList) => {
					replayStrokes(c.getContext(), c.width, c.height, strokes, erasersList);
				},
			});

			canvas.paints.length = 0;
			const restoredBase = restoredLayers[0];
			if (isStrokeLayer(restoredBase)) {
				replayStrokes(
					canvas.ctx,
					canvas.width,
					canvas.height,
					restoredBase.strokes,
					redoState.erasers,
				);
			}

			// In redone state, destination-out operation is restored
			expect(canvas.paints.some((p) => p.composite === 'destination-out')).toBe(true);
		}

		// 5. Test history branch truncation: undo, then draw new stroke
		history.undo();
		expect(history.canRedo).toBe(true);

		const stroke2 = createTestStroke('stroke-2', '#33aa33', 8, [300, 300, 400, 400], 3);
		commitPencilStroke(layers, canvas, [], stroke2);
		history.push({
			rulers: [],
			erasers: [],
			layers: buildProjectLayers(layers, null),
		});

		// Redo branch is dropped after new action
		expect(history.canRedo).toBe(false);
		expect(history.canUndo).toBe(true);
	});
});
