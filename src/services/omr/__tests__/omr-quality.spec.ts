import { describe, expect, it } from 'vitest';
import { loadSheetOnce, qualityCases, scoreSheet } from './omr-ground-truth';

// Quality gate of the recognizer on the fixture sheets (`OMR_EVAL=1` in omr-eval.spec.ts prints the full
// report): around the default sensitivity every note of every sheet is read right, at the file size and on
// the app canvas. The ends of the slider are checked in omr-quality-slider.spec.ts (a separate file runs
// in parallel).
describe('OMR quality around the default sensitivity', () => {
	it.each(qualityCases([0.35, 0.5, 0.65]))(
		'reads every note of $name ($scale, sensitivity $sensitivity)',
		({ sheet, scale, sensitivity }) => {
			const { total, expected, clefsOk, details } = scoreSheet(
				sheet,
				loadSheetOnce(sheet, scale),
				sensitivity,
			);
			expect(details).toEqual([]);
			expect(total).toEqual({ correct: expected, wrong: 0, missing: 0, extra: 0 });
			expect(clefsOk).toBe(true);
		},
	);
});
