import { describe, expect, it } from 'vitest';
import {
	computePinchFocal,
	computePinchTransform,
	computeTwoPointerStats,
	isPanGesturePointer,
} from '../gesture-controller.helpers';

describe('gesture-controller.helpers', () => {
	it('calculates distance and midpoint between two pointers', () => {
		const stats = computeTwoPointerStats(
			{ clientX: 10, clientY: 20 },
			{ clientX: 40, clientY: 60 },
		);
		expect(stats.dist).toBe(50);
		expect(stats.center).toEqual({ x: 25, y: 40 });
	});

	it('computes pinch focal point in canvas space', () => {
		const focal = computePinchFocal({ x: 100, y: 200 }, { left: 50, top: 100 }, 2, {
			x: 10,
			y: 20,
		});
		expect(focal.focalX).toBe(25);
		expect(focal.focalY).toBe(50);
		expect(focal.baseLeft).toBe(40);
		expect(focal.baseTop).toBe(80);
	});

	it('computes scale and pan during pinch zoom within boundaries', () => {
		const focal = {
			focalX: 25,
			focalY: 50,
			baseLeft: 40,
			baseTop: 80,
		};

		const result = computePinchTransform({
			initialDist: 100,
			currentDist: 200,
			startScale: 1,
			center: { x: 100, y: 200 },
			focal,
			minScale: 0.5,
			maxScale: 3,
		});

		expect(result.scale).toBe(2);
		expect(result.pan.x).toBe(100 - 25 * 2 - 40); // 10
		expect(result.pan.y).toBe(200 - 50 * 2 - 80); // 20
	});

	it('clamps scale to minScale and maxScale', () => {
		const focal = { focalX: 10, focalY: 10, baseLeft: 0, baseTop: 0 };
		const zoomedOut = computePinchTransform({
			initialDist: 100,
			currentDist: 10,
			startScale: 1,
			center: { x: 50, y: 50 },
			focal,
			minScale: 0.5,
			maxScale: 3,
		});
		expect(zoomedOut.scale).toBe(0.5);

		const zoomedIn = computePinchTransform({
			initialDist: 100,
			currentDist: 500,
			startScale: 1,
			center: { x: 50, y: 50 },
			focal,
			minScale: 0.5,
			maxScale: 3,
		});
		expect(zoomedIn.scale).toBe(3);
	});

	it('identifies pan gesture from middle-click or space-click', () => {
		expect(isPanGesturePointer({ button: 1, buttons: 4, isSpacePressed: false })).toBe(true);
		expect(isPanGesturePointer({ button: 0, buttons: 1, isSpacePressed: true })).toBe(true);
		expect(isPanGesturePointer({ button: 0, buttons: 1, isSpacePressed: false })).toBe(false);
	});
});
