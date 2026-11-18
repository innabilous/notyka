import { describe, expect, it } from 'vitest';
import { applyCropAspectRatio, resizeCropRect } from '@/helpers/crop.helpers';

describe('applyCropAspectRatio', () => {
	const fullCrop = { x: 0, y: 0, w: 1, h: 1 };

	it('keeps free aspect ratio unchanged', () => {
		expect(applyCropAspectRatio('free', fullCrop, 1000, 1000, 0)).toEqual(fullCrop);
	});

	it('computes 1:1 aspect ratio centered in a landscape image', () => {
		expect(applyCropAspectRatio('1:1', fullCrop, 2000, 1000, 0)).toEqual({
			x: 0.25,
			y: 0,
			w: 0.5,
			h: 1,
		});
	});

	it('keeps 16:9 crop unchanged for a 16:9 image', () => {
		const result = applyCropAspectRatio('16:9', fullCrop, 1600, 900, 0);
		expect(result.w).toBe(1);
		expect(result.h).toBe(1);
	});

	it('shrinks height for a wider ratio (4:3 on a square)', () => {
		expect(applyCropAspectRatio('4:3', fullCrop, 1000, 1000, 0)).toEqual({
			x: 0,
			y: 0.125,
			w: 1,
			h: 0.75,
		});
	});

	it('shrinks width for a taller ratio (3:4 on a square)', () => {
		expect(applyCropAspectRatio('3:4', fullCrop, 1000, 1000, 0)).toEqual({
			x: 0.125,
			y: 0,
			w: 0.75,
			h: 1,
		});
	});

	it('swaps image axes when rotated by 90 degrees', () => {
		// 2000x1000 rotated becomes 1000x2000, so a square crop cuts the height instead of the width
		expect(applyCropAspectRatio('1:1', fullCrop, 2000, 1000, 90)).toEqual({
			x: 0,
			y: 0.25,
			w: 1,
			h: 0.5,
		});
		expect(applyCropAspectRatio('1:1', fullCrop, 2000, 1000, 180)).toEqual(
			applyCropAspectRatio('1:1', fullCrop, 2000, 1000, 0),
		);
	});

	it('keeps the crop centered around a previously reduced rectangle', () => {
		const result = applyCropAspectRatio('16:9', { x: 0.5, y: 0, w: 0.5, h: 1 }, 1000, 1000, 0);
		expect(result.x).toBe(0.5);
		expect(result.w).toBe(0.5);
		expect(result.h).toBeCloseTo(0.28125);
		expect(result.y).toBeCloseTo(0.359375);
		expect(result.x + result.w).toBeLessThanOrEqual(1);
		expect(result.y + result.h).toBeLessThanOrEqual(1);
	});

	it('never shrinks the crop below 10% of the image', () => {
		const result = applyCropAspectRatio(
			'1:1',
			{ x: 0.4, y: 0.4, w: 0.05, h: 0.05 },
			1000,
			1000,
			0,
		);
		expect(result.w).toBe(0.1);
		expect(result.h).toBe(0.1);
		expect(result.x).toBeCloseTo(0.375);
		expect(result.y).toBeCloseTo(0.375);
	});

	it('keeps the crop inside the image near the edges', () => {
		const result = applyCropAspectRatio(
			'1:1',
			{ x: 0.98, y: 0.98, w: 0.02, h: 0.02 },
			1000,
			1000,
			0,
		);
		expect(result.x + result.w).toBeLessThanOrEqual(1);
		expect(result.y + result.h).toBeLessThanOrEqual(1);
		expect(result.x).toBeCloseTo(0.9);
		expect(result.y).toBeCloseTo(0.9);
	});
});

describe('resizeCropRect', () => {
	const initial = { x: 0.2, y: 0.2, w: 0.6, h: 0.6 };

	it('moves crop rect when mode is move', () => {
		const result = resizeCropRect({
			mode: 'move',
			startCrop: initial,
			dx: 0.1,
			dy: 0.1,
			aspectRatio: 'free',
			imgW: 1000,
			imgH: 1000,
			rotation: 0,
		});
		expect(result.x).toBeCloseTo(0.3);
		expect(result.y).toBeCloseTo(0.3);
		expect(result.w).toBe(0.6);
		expect(result.h).toBe(0.6);
	});

	it('resizes right edge (east) in free mode', () => {
		const result = resizeCropRect({
			mode: 'e',
			startCrop: initial,
			dx: 0.1,
			dy: 0,
			aspectRatio: 'free',
			imgW: 1000,
			imgH: 1000,
			rotation: 0,
		});
		expect(result.x).toBe(0.2);
		expect(result.w).toBeCloseTo(0.7);
		expect(result.h).toBe(0.6);
	});

	it('resizes left edge (west) in free mode', () => {
		const result = resizeCropRect({
			mode: 'w',
			startCrop: initial,
			dx: 0.1,
			dy: 0,
			aspectRatio: 'free',
			imgW: 1000,
			imgH: 1000,
			rotation: 0,
		});
		expect(result.x).toBeCloseTo(0.3);
		expect(result.w).toBeCloseTo(0.5);
	});

	it('resizes top edge (north) in free mode', () => {
		const result = resizeCropRect({
			mode: 'n',
			startCrop: initial,
			dx: 0,
			dy: 0.1,
			aspectRatio: 'free',
			imgW: 1000,
			imgH: 1000,
			rotation: 0,
		});
		expect(result.y).toBeCloseTo(0.3);
		expect(result.h).toBeCloseTo(0.5);
	});

	it('resizes bottom edge (south) in free mode', () => {
		const result = resizeCropRect({
			mode: 's',
			startCrop: initial,
			dx: 0,
			dy: 0.1,
			aspectRatio: 'free',
			imgW: 1000,
			imgH: 1000,
			rotation: 0,
		});
		expect(result.y).toBe(0.2);
		expect(result.h).toBeCloseTo(0.7);
	});

	it('maintains minimum size constraint (0.1)', () => {
		const result = resizeCropRect({
			mode: 'se',
			startCrop: initial,
			dx: -0.9,
			dy: -0.9,
			aspectRatio: 'free',
			imgW: 1000,
			imgH: 1000,
			rotation: 0,
		});
		expect(result.w).toBe(0.1);
		expect(result.h).toBe(0.1);
	});

	it('resizes with fixed 1:1 aspect ratio preserving aspect across corner drags', () => {
		const result = resizeCropRect({
			mode: 'se',
			startCrop: { x: 0.2, y: 0.2, w: 0.4, h: 0.4 },
			dx: 0.2,
			dy: 0.2,
			aspectRatio: '1:1',
			imgW: 1000,
			imgH: 1000,
			rotation: 0,
		});
		expect(result.w).toBeCloseTo(0.6);
		expect(result.h).toBeCloseTo(0.6);
	});

	it('resizes with fixed 1:1 aspect ratio via side handle (e)', () => {
		const result = resizeCropRect({
			mode: 'e',
			startCrop: { x: 0.2, y: 0.2, w: 0.4, h: 0.4 },
			dx: 0.2,
			dy: 0,
			aspectRatio: '1:1',
			imgW: 1000,
			imgH: 1000,
			rotation: 0,
		});
		expect(result.w).toBeCloseTo(0.6);
		expect(result.h).toBeCloseTo(0.6);
		expect(result.y).toBeCloseTo(0.1);
	});

	it('clamps move to viewport boundaries', () => {
		const result = resizeCropRect({
			mode: 'move',
			startCrop: initial,
			dx: 1.0,
			dy: 1.0,
			aspectRatio: 'free',
			imgW: 1000,
			imgH: 1000,
			rotation: 0,
		});
		expect(result.x).toBeCloseTo(0.4); // 1 - 0.6
		expect(result.y).toBeCloseTo(0.4);
		expect(result.w).toBe(0.6);
		expect(result.h).toBe(0.6);
	});
});
