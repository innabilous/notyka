import { describe, expect, it } from 'vitest';
import {
	binarizeImageData,
	computeHorizontalProjection,
	detectStaffSystems,
} from '@/services/omr/staff-detector.service';

/**
 * Creates a blank synthetic image buffer (RGBA).
 */
function createSyntheticRgba(width: number, height: number): Uint8ClampedArray {
	const pixels = new Uint8ClampedArray(width * height * 4);
	// Fill with white background (255, 255, 255, 255)
	pixels.fill(255);
	return pixels;
}

/**
 * Draws a dark horizontal line on an RGBA buffer.
 */
function drawHorizontalLine(
	pixels: Uint8ClampedArray,
	width: number,
	y: number,
	xStart = 0,
	xEnd = width,
	thickness = 1,
): void {
	for (let ty = 0; ty < thickness; ty++) {
		const curY = y + ty;
		for (let x = xStart; x < xEnd; x++) {
			const idx = (curY * width + x) * 4;
			pixels[idx] = 0; // R
			pixels[idx + 1] = 0; // G
			pixels[idx + 2] = 0; // B
			pixels[idx + 3] = 255; // A
		}
	}
}

describe('staff-detector.service', () => {
	describe('binarizeImageData', () => {
		it('binarizes black ink on white background correctly', () => {
			const width = 20;
			const height = 20;
			const pixels = createSyntheticRgba(width, height);

			// Draw 1 black pixel at (5, 5)
			const idx = (5 * width + 5) * 4;
			pixels[idx] = 0;
			pixels[idx + 1] = 0;
			pixels[idx + 2] = 0;
			pixels[idx + 3] = 255;

			const binary = binarizeImageData(pixels, width, height);
			expect(binary[5 * width + 5]).toBe(1);
			expect(binary[0]).toBe(0);
		});
	});

	describe('computeHorizontalProjection', () => {
		it('calculates dark pixel density per row', () => {
			const width = 10;
			const height = 5;
			const binary = new Uint8Array(width * height);

			// Fill row 2 completely with 1s
			for (let x = 0; x < width; x++) {
				binary[2 * width + x] = 1;
			}

			const projection = computeHorizontalProjection(binary, width, height);
			expect(projection[2]).toBeCloseTo(1.0);
			expect(projection[0]).toBe(0);
			expect(projection[1]).toBe(0);
		});
	});

	describe('detectStaffSystems', () => {
		it('detects a single 5-line staff with uniform spacing', () => {
			const width = 200;
			const height = 150;
			const pixels = createSyntheticRgba(width, height);

			// Draw 5 lines at Y = [30, 42, 54, 66, 78] (spacing = 12px)
			const expectedY = [30, 42, 54, 66, 78];
			for (const y of expectedY) {
				drawHorizontalLine(pixels, width, y, 20, 180, 2);
			}

			const binary = binarizeImageData(pixels, width, height);
			const staves = detectStaffSystems(binary, width, height);

			expect(staves).toHaveLength(1);
			const staff = staves[0];
			expect(staff).toBeDefined();
			expect(staff?.lineSpacing).toBeCloseTo(12, 1);
			expect(Math.abs((staff?.linesY[0] ?? 0) - 30)).toBeLessThanOrEqual(1);
			expect(Math.abs((staff?.linesY[1] ?? 0) - 42)).toBeLessThanOrEqual(1);
			expect(Math.abs((staff?.linesY[2] ?? 0) - 54)).toBeLessThanOrEqual(1);
			expect(Math.abs((staff?.linesY[3] ?? 0) - 66)).toBeLessThanOrEqual(1);
			expect(Math.abs((staff?.linesY[4] ?? 0) - 78)).toBeLessThanOrEqual(1);
			expect(staff?.xStart).toBeLessThanOrEqual(25);
			expect(staff?.xEnd).toBeGreaterThanOrEqual(175);
		});

		it('detects two distinct staff systems on the same sheet', () => {
			const width = 200;
			const height = 250;
			const pixels = createSyntheticRgba(width, height);

			// Staff 1: Y = [30, 40, 50, 60, 70] (spacing = 10px)
			for (const y of [30, 40, 50, 60, 70]) {
				drawHorizontalLine(pixels, width, y, 10, 190, 1);
			}

			// Staff 2: Y = [140, 150, 160, 170, 180] (spacing = 10px)
			for (const y of [140, 150, 160, 170, 180]) {
				drawHorizontalLine(pixels, width, y, 10, 190, 1);
			}

			const binary = binarizeImageData(pixels, width, height);
			const staves = detectStaffSystems(binary, width, height);

			expect(staves).toHaveLength(2);
			expect(staves[0]?.topY).toBe(30);
			expect(staves[0]?.bottomY).toBe(70);
			expect(staves[1]?.topY).toBe(140);
			expect(staves[1]?.bottomY).toBe(180);
		});

		it('detects a 3-line beginner staff system', () => {
			const width = 200;
			const height = 150;
			const pixels = createSyntheticRgba(width, height);

			// Draw 3 lines at Y = [40, 50, 60] (spacing = 10px)
			for (const y of [40, 50, 60]) {
				drawHorizontalLine(pixels, width, y, 10, 190, 1);
			}

			const binary = binarizeImageData(pixels, width, height);
			const staves = detectStaffSystems(binary, width, height);

			expect(staves).toHaveLength(1);
			expect(staves[0]?.linesY).toHaveLength(3);
			expect(staves[0]?.topY).toBe(40);
			expect(staves[0]?.bottomY).toBe(60);
		});

		it('ignores isolated lines and non-uniform noise that do not form staff groups', () => {
			const width = 100;
			const height = 100;
			const pixels = createSyntheticRgba(width, height);

			// Draw only 2 lines
			drawHorizontalLine(pixels, width, 20, 10, 90, 1);
			drawHorizontalLine(pixels, width, 50, 10, 90, 1);

			const binary = binarizeImageData(pixels, width, height);
			const staves = detectStaffSystems(binary, width, height);

			expect(staves).toHaveLength(0);
		});
	});
});
