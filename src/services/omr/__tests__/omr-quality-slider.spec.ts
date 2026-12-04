import { describe, expect, it } from 'vitest';
import { loadSheetOnce, qualityCases, scoreSheet } from './omr-ground-truth';

// At the ends of the sensitivity slider ink merges (0.75) or breaks (0.25), most of all on the
// low-resolution «Щедрик»; the recognition must still stay usable there.
describe('OMR quality at the ends of the sensitivity slider', () => {
	it.each(qualityCases([0.25, 0.75]))(
		'keeps F1 of $name above 85% ($scale, sensitivity $sensitivity)',
		({ sheet, scale, sensitivity }) => {
			const { total } = scoreSheet(sheet, loadSheetOnce(sheet, scale), sensitivity);
			const precision = total.correct / Math.max(1, total.correct + total.wrong + total.extra);
			const recall = total.correct / Math.max(1, total.correct + total.wrong + total.missing);
			expect((2 * precision * recall) / Math.max(1e-9, precision + recall)).toBeGreaterThan(
				0.85,
			);
		},
	);
});
