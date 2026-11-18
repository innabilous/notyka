import { describe, expect, it } from 'vitest';
import { computeSafeExportScale } from '../export-scale.helpers';

describe('computeSafeExportScale', () => {
	it('returns 1 when desired scale is <= 1 or invalid dimensions', () => {
		expect(computeSafeExportScale(1000, 1000, 1)).toBe(1);
		expect(computeSafeExportScale(1000, 1000, 0.5)).toBe(1);
		expect(computeSafeExportScale(0, 1000, 2)).toBe(1);
		expect(computeSafeExportScale(1000, -10, 2)).toBe(1);
	});

	it('returns desired scale when within limits', () => {
		// 800 * 2 = 1600 <= 2048, 600 * 2 = 1200 <= 2048, 1.92 MP <= 4.5 MP
		expect(computeSafeExportScale(800, 600, 2, 4.5e6, 2048)).toBe(2);
	});

	it('caps scale when exceeding max side', () => {
		// 1500 * 2 = 3000 > 2048; safe scale = 2048 / 1500 = 1.36
		const scale = computeSafeExportScale(1500, 1000, 2, 10e6, 2048);
		expect(scale).toBeCloseTo(1.36, 1);
		expect(1500 * scale).toBeLessThanOrEqual(2048);
	});

	it('caps scale when exceeding max pixels', () => {
		// 1000 * 1000 = 1 MP. Desired scale 3 -> 9 MP > 4.5 MP.
		// Safe scale = sqrt(4.5 MP / 1 MP) = ~2.12
		const scale = computeSafeExportScale(1000, 1000, 3, 4.5e6, 5000);
		expect(scale).toBeCloseTo(2.12, 1);
		expect(1000 * scale * (1000 * scale)).toBeLessThanOrEqual(4.5e6 + 100);
	});
});
