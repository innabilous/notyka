import { describe, expect, it } from 'vitest';
import { StrokeRenderContext, drawStroke, replayStrokes } from '@/services/stroke-renderer.service';
import { StrokeItem } from '@/types/editor.types';

interface PaintRecord {
	method: 'stroke' | 'fill';
	composite: GlobalCompositeOperation;
	color: string;
	width: number;
	cap: CanvasLineCap;
	join: CanvasLineJoin;
	path: string[];
}

// Records what is painted together with the context state at that moment
function createRecordingContext(): {
	ctx: StrokeRenderContext;
	log: string[];
	paints: PaintRecord[];
} {
	const log: string[] = [];
	const paints: PaintRecord[] = [];
	let path: string[] = [];
	const stateStack: Array<Pick<StrokeRenderContext, 'globalCompositeOperation'>> = [];

	const ctx: StrokeRenderContext = {
		lineCap: 'butt',
		lineJoin: 'miter',
		lineWidth: 1,
		strokeStyle: '#000000',
		fillStyle: '#000000',
		globalCompositeOperation: 'source-over',
		save() {
			stateStack.push({ globalCompositeOperation: this.globalCompositeOperation });
			log.push('save');
		},
		restore() {
			const state = stateStack.pop();
			if (state) this.globalCompositeOperation = state.globalCompositeOperation;
			log.push('restore');
		},
		beginPath() {
			path = [];
			log.push('beginPath');
		},
		moveTo(x, y) {
			path.push(`M${x},${y}`);
		},
		lineTo(x, y) {
			path.push(`L${x},${y}`);
		},
		quadraticCurveTo(cx, cy, x, y) {
			path.push(`Q${cx},${cy},${x},${y}`);
		},
		arc(x, y, radius) {
			path.push(`A${x},${y},${radius}`);
		},
		stroke() {
			paints.push({
				method: 'stroke',
				composite: this.globalCompositeOperation,
				color: String(this.strokeStyle),
				width: this.lineWidth,
				cap: this.lineCap,
				join: this.lineJoin,
				path: [...path],
			});
		},
		fill() {
			paints.push({
				method: 'fill',
				composite: this.globalCompositeOperation,
				color: String(this.fillStyle),
				width: this.lineWidth,
				cap: this.lineCap,
				join: this.lineJoin,
				path: [...path],
			});
		},
		clearRect(x, y, w, h) {
			log.push(`clearRect ${x},${y},${w},${h}`);
		},
	};
	return { ctx, log, paints };
}

function stroke(overrides: Partial<StrokeItem> = {}): StrokeItem {
	return {
		id: 's',
		kind: 'pencil',
		color: '#ef4444',
		width: 6,
		points: [0, 0, 10, 0],
		seq: 0,
		...overrides,
	};
}

describe('drawStroke', () => {
	it('draws a pencil stroke as a single colored path with round caps', () => {
		const { ctx, paints } = createRecordingContext();
		drawStroke(ctx, stroke({ points: [0, 0, 10, 0, 10, 10, 12, 12] }));

		expect(paints).toHaveLength(1);
		expect(paints[0]).toMatchObject({
			method: 'stroke',
			composite: 'source-over',
			color: '#ef4444',
			width: 6,
			cap: 'round',
			join: 'round',
		});
		expect(paints[0].path).toEqual(['M0,0', 'Q0,0,5,0', 'Q10,0,10,5', 'Q10,10,12,12']);
	});

	it('draws a tap as a filled dot with half the line width as radius', () => {
		const { ctx, paints } = createRecordingContext();
		drawStroke(ctx, stroke({ points: [4, 5, 4, 5], width: 8 }));

		expect(paints).toEqual([
			expect.objectContaining({
				method: 'fill',
				color: '#ef4444',
				composite: 'source-over',
				path: ['A4,5,4'],
			}),
		]);
	});

	it('erases with destination-out', () => {
		const { ctx, paints } = createRecordingContext();
		drawStroke(ctx, stroke({ kind: 'eraser', points: [0, 0, 5, 5], width: 12 }));

		expect(paints[0]).toMatchObject({
			method: 'stroke',
			composite: 'destination-out',
			width: 12,
		});
		expect(paints[0].path).toEqual(['M0,0', 'L5,5']);
	});

	it('erases a tap as a destination-out dot', () => {
		const { ctx, paints } = createRecordingContext();
		drawStroke(ctx, stroke({ kind: 'eraser', points: [3, 3], width: 10 }));
		expect(paints[0]).toMatchObject({ method: 'fill', composite: 'destination-out' });
	});

	it('restores the context state after drawing', () => {
		const { ctx } = createRecordingContext();
		drawStroke(ctx, stroke({ kind: 'eraser', points: [0, 0, 5, 5] }));
		expect(ctx.globalCompositeOperation).toBe('source-over');
	});

	it('draws nothing for a stroke without points', () => {
		const { ctx, paints, log } = createRecordingContext();
		drawStroke(ctx, stroke({ points: [] }));
		expect(paints).toHaveLength(0);
		expect(log).toEqual([]);
	});
});

describe('replayStrokes', () => {
	it('clears the canvas first, even when there is nothing to draw', () => {
		const { ctx, log, paints } = createRecordingContext();
		replayStrokes(ctx, 200, 100, [], []);
		expect(log).toEqual(['clearRect 0,0,200,100']);
		expect(paints).toHaveLength(0);
	});

	it('replays pencil strokes and erasers in chronological order', () => {
		const { ctx, paints } = createRecordingContext();
		const pencils = [
			stroke({ id: 'p1', seq: 1, points: [0, 0, 10, 0] }),
			stroke({ id: 'p2', seq: 4, points: [0, 5, 10, 5], color: '#3b82f6' }),
		];
		const erasers = [stroke({ id: 'e1', kind: 'eraser', seq: 3, points: [5, -5, 5, 5] })];

		replayStrokes(ctx, 100, 100, pencils, erasers);

		expect(paints.map((p) => p.composite)).toEqual([
			'source-over',
			'destination-out',
			'source-over',
		]);
		expect(paints[0].color).toBe('#ef4444');
		expect(paints[2].color).toBe('#3b82f6');
	});

	it('does not apply erasers made before the first pencil stroke', () => {
		const { ctx, paints } = createRecordingContext();
		const pencils = [stroke({ id: 'p1', seq: 5 })];
		const erasers = [stroke({ id: 'e1', kind: 'eraser', seq: 2, points: [0, 0, 9, 9] })];

		replayStrokes(ctx, 100, 100, pencils, erasers);

		expect(paints).toHaveLength(1);
		expect(paints[0].composite).toBe('source-over');
	});

	it('draws a long stroke with a single stroke call', () => {
		const { ctx, paints } = createRecordingContext();
		const points: number[] = [];
		for (let i = 0; i < 500; i++) points.push(i, i % 7);
		replayStrokes(ctx, 1000, 1000, [stroke({ points })], []);
		expect(paints).toHaveLength(1);
		expect(paints[0].path.length).toBe(500);
	});

	it('replays 2000 strokes x 60 points well within performance budget (Task 104)', () => {
		let callCount = 0;
		const fastCtx: StrokeRenderContext = {
			lineCap: 'round',
			lineJoin: 'round',
			lineWidth: 2,
			strokeStyle: '#000',
			fillStyle: '#000',
			globalCompositeOperation: 'source-over',
			save() {},
			restore() {},
			beginPath() {},
			moveTo() {},
			lineTo() {},
			quadraticCurveTo() {},
			arc() {},
			stroke() {
				callCount++;
			},
			fill() {},
			clearRect() {},
		};

		const strokes: StrokeItem[] = [];
		for (let i = 0; i < 2000; i++) {
			const points: number[] = [];
			for (let j = 0; j < 60; j++) points.push(j, j * 2);
			strokes.push(stroke({ id: `s_${i}`, seq: i * 2, points }));
		}
		const erasers = [stroke({ id: 'e1', kind: 'eraser', seq: 1500, points: [10, 10, 20, 20] })];

		const start = performance.now();
		replayStrokes(fastCtx, 1240, 1754, strokes, erasers);
		const duration = performance.now() - start;

		expect(callCount).toBe(2001);
		// Replaying 2000 strokes without DOM canvas should finish under 500ms
		expect(duration).toBeLessThan(500);
	});
});
