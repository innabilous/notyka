import { describe, expect, it } from 'vitest';
import { StrokeRecorder } from '@/helpers/stroke-recorder.helpers';
import { getStrokeShape } from '@/helpers/stroke.helpers';

describe('StrokeRecorder (Task 102)', () => {
	it('records a dot when finished without pointer move', () => {
		const recorder = new StrokeRecorder({
			id: 'p_1',
			kind: 'pencil',
			color: '#ef4444',
			width: 4,
			seq: 0,
			startPoint: { x: 10, y: 20 },
		});

		const { stroke, finalSegment } = recorder.finish();
		expect(stroke.points).toEqual([10, 20]);
		expect(finalSegment).toEqual({ type: 'dot', to: { x: 10, y: 20 } });

		const shape = getStrokeShape(stroke);
		expect(shape).toEqual({ type: 'dot', x: 10, y: 20 });
	});

	it('records smoothed quadratic segments on pencil movement and matches replay shape', () => {
		const recorder = new StrokeRecorder({
			id: 'p_2',
			kind: 'pencil',
			color: '#ef4444',
			width: 4,
			seq: 1,
			startPoint: { x: 0, y: 0 },
		});

		const segments = [
			recorder.addPoint({ x: 10, y: 10 }),
			recorder.addPoint({ x: 20, y: 0 }),
			recorder.addPoint({ x: 30, y: 10 }),
		];

		expect(segments).toHaveLength(3);
		segments.forEach((seg) => {
			expect(seg.type).toBe('quad');
			expect(seg.from).toBeDefined();
			expect(seg.ctrl).toBeDefined();
			expect(seg.to).toBeDefined();
		});

		const { stroke } = recorder.finish({ x: 30, y: 10 });
		const shape = getStrokeShape(stroke);
		expect(shape?.type).toBe('path');
		if (shape?.type === 'path') {
			expect(shape.commands[0].op).toBe('M');
			expect(shape.commands.length).toBeGreaterThan(1);
			expect(shape.commands.some((c) => c.op === 'Q')).toBe(true);
		}
	});

	it('records linear segments for eraser strokes', () => {
		const recorder = new StrokeRecorder({
			id: 'e_1',
			kind: 'eraser',
			color: 'rgba(0,0,0,1)',
			width: 36, // e.g. size 24 * 1.5
			seq: 2,
			startPoint: { x: 0, y: 0 },
		});

		const seg = recorder.addPoint({ x: 10, y: 15 });
		expect(seg).toEqual({
			type: 'line',
			from: { x: 0, y: 0 },
			to: { x: 10, y: 15 },
		});

		const { stroke } = recorder.finish();
		expect(stroke.kind).toBe('eraser');
		expect(stroke.width).toBe(36);
		expect(stroke.points).toEqual([0, 0, 10, 15]);

		const shape = getStrokeShape(stroke);
		expect(shape?.type).toBe('path');
	});
});
