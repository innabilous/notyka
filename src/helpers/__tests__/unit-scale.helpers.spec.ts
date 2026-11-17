import { describe, expect, it } from 'vitest';
import { REFERENCE_SHORT_SIDE } from '@/constants/editor.constants';
import {
	computeUnitScale,
	getCanvasPixelsPerCssPixel,
	getUnitCssSize,
	resolveProjectUnitScale,
} from '@/helpers/unit-scale.helpers';

describe('unit-scale.helpers', () => {
	describe('computeUnitScale', () => {
		it('uses the short canvas side relative to the reference side', () => {
			expect(computeUnitScale(REFERENCE_SHORT_SIDE, 1000)).toBe(1);
			expect(computeUnitScale(1240, 1754)).toBeCloseTo(1240 / REFERENCE_SHORT_SIDE);
		});

		it('gives the same scale for portrait and landscape of the same canvas', () => {
			expect(computeUnitScale(2000, 1500)).toBe(computeUnitScale(1500, 2000));
		});

		it('falls back to 1 for degenerate sizes', () => {
			expect(computeUnitScale(0, 100)).toBe(1);
			expect(computeUnitScale(-5, 100)).toBe(1);
			expect(computeUnitScale(Number.NaN, 100)).toBe(1);
		});
	});

	describe('resolveProjectUnitScale', () => {
		it('prefers the stored unitScale', () => {
			expect(resolveProjectUnitScale({ unitScale: 2.5, width: 1000, height: 1400, cssW: 500 })).toBe(
				2.5,
			);
		});

		it('restores legacy scale from width and cssW when unitScale is missing', () => {
			expect(resolveProjectUnitScale({ width: 1240, height: 1754, cssW: 340 })).toBeCloseTo(
				1240 / 340,
			);
		});

		it('ignores invalid stored unitScale', () => {
			expect(resolveProjectUnitScale({ unitScale: 0, width: 1000, height: 1400, cssW: 500 })).toBe(2);
		});

		it('falls back to canvas based scale when css width is unusable', () => {
			expect(resolveProjectUnitScale({ width: 720, height: 1000, cssW: 0 })).toBe(
				computeUnitScale(720, 1000),
			);
		});
	});

	describe('display ratios', () => {
		it('computes canvas pixels per css pixel', () => {
			expect(getCanvasPixelsPerCssPixel(1240, 310)).toBe(4);
			expect(getCanvasPixelsPerCssPixel(1240, 0)).toBe(1);
		});

		it('computes css size of one unit independent of the viewport', () => {
			// Same canvas shown at two different css widths keeps the same unit scale
			const unit = computeUnitScale(1240, 1754);
			expect(getUnitCssSize(unit, 1240 / 620)).toBeCloseTo(2 * getUnitCssSize(unit, 1240 / 310));
			expect(getUnitCssSize(unit, 0)).toBe(1);
		});
	});
});
