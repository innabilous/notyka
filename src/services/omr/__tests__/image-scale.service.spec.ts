import { describe, expect, it } from 'vitest';
import {
	TARGET_SPACING,
	normalizeFactorFor,
	resizeImageData,
	scaleRecognition,
	upscaleImageData,
} from '@/services/omr/image-scale.service';
import { RecognizedSheetResult } from '@/services/omr/omr.types';

describe('normalizeFactorFor', () => {
	it('keeps a sheet that is already close to the target spacing', () => {
		expect(normalizeFactorFor(TARGET_SPACING)).toBe(1);
		expect(normalizeFactorFor(TARGET_SPACING * 1.05)).toBe(1);
	});

	it('enlarges a small scan and shrinks a huge one to the target spacing', () => {
		expect(normalizeFactorFor(6)).toBeCloseTo(TARGET_SPACING / 6);
		expect(normalizeFactorFor(TARGET_SPACING * 2.5)).toBeCloseTo(0.5); // 0.4, limited to the minimum
		// A normal sheet a little above the target is left alone: shrinking it lost notes
		expect(normalizeFactorFor(TARGET_SPACING * 1.5)).toBe(1);
	});

	it('limits the factor and ignores a missing spacing', () => {
		expect(normalizeFactorFor(1)).toBe(3);
		expect(normalizeFactorFor(100)).toBe(0.5);
		expect(normalizeFactorFor(0)).toBe(1);
		expect(normalizeFactorFor(Number.NaN)).toBe(1);
	});
});

describe('resizeImageData', () => {
	it('resizes to any size and keeps flat areas flat', () => {
		const data = new Uint8ClampedArray(4 * 4 * 4).fill(120);
		const out = resizeImageData({ data, width: 4, height: 4 }, 7, 5);
		expect(out.width).toBe(7);
		expect(out.height).toBe(5);
		expect(out.data.every((value) => value === 120)).toBe(true);
	});

	it('returns the same image when the size does not change', () => {
		const image = { data: new Uint8ClampedArray(16), width: 2, height: 2 };
		expect(resizeImageData(image, 2, 2)).toBe(image);
	});
});

describe('upscaleImageData', () => {
	it('returns the same image for a factor of 1', () => {
		const image = { data: new Uint8ClampedArray(16), width: 2, height: 2 };
		expect(upscaleImageData(image, 1)).toBe(image);
	});

	it('multiplies the size and keeps flat areas flat', () => {
		const data = new Uint8ClampedArray(2 * 2 * 4).fill(200);
		const out = upscaleImageData({ data, width: 2, height: 2 }, 3);
		expect(out.width).toBe(6);
		expect(out.height).toBe(6);
		expect(out.data.every((value) => value === 200)).toBe(true);
	});

	it('keeps a dark pixel dark at its own place', () => {
		// 3 x 1 image: white, black, white
		const data = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255]);
		const out = upscaleImageData({ data, width: 3, height: 1 }, 3);
		const centre = (0 * out.width + 4) * 4;
		expect(out.data[centre]).toBe(0);
		expect(out.data[0]).toBe(255);
	});
});

describe('scaleRecognition', () => {
	const result: RecognizedSheetResult = {
		staves: [
			{
				linesY: [30, 42, 54, 66, 78],
				lineSpacing: 12,
				lineThickness: 3,
				xStart: 60,
				xEnd: 900,
				topY: 30,
				bottomY: 78,
			},
		],
		notes: [
			{
				id: 'n',
				x: 300,
				y: 78,
				stampX: 300,
				stampY: 120,
				noteName: 'Мі',
				staffStep: 0,
				clef: 'treble',
				staffIndex: 0,
				suggestedSize: 9,
			},
		],
		rulers: [{ id: 'r', y: 120 }],
	};

	it('brings every coordinate back to the original image', () => {
		const back = scaleRecognition(result, 3);
		expect(back.staves[0]).toMatchObject({
			linesY: [10, 14, 18, 22, 26],
			lineSpacing: 4,
			xStart: 20,
			bottomY: 26,
		});
		expect(back.notes[0]).toMatchObject({
			x: 100,
			y: 26,
			stampX: 100,
			stampY: 40,
			suggestedSize: 3,
		});
		expect(back.rulers?.[0]?.y).toBe(40);
	});

	it('keeps the names and steps', () => {
		expect(scaleRecognition(result, 2).notes[0]).toMatchObject({ noteName: 'Мі', staffStep: 0 });
	});

	it('returns the result as is for a factor of 1', () => {
		expect(scaleRecognition(result, 1)).toBe(result);
	});
});
