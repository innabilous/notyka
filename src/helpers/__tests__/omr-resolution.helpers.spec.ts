import { describe, expect, it } from 'vitest';
import {
	OMR_MIN_LINE_SPACING,
	effectiveLineSpacing,
	isLowResolutionSheet,
} from '@/helpers/omr-resolution.helpers';

const staves = (...spacings: number[]) => spacings.map((lineSpacing) => ({ lineSpacing }));

describe('effectiveLineSpacing', () => {
	it('is null without staves', () => {
		expect(effectiveLineSpacing([], 1)).toBeNull();
	});

	it('takes the median staff, so one odd staff does not decide', () => {
		expect(effectiveLineSpacing(staves(9.5, 3, 9.3), 1)).toBe(9.3);
	});

	it('divides by the enlargement of a small photo: it added pixels, not detail', () => {
		// «Щедрик»: 5.3 px between the lines, enlarged 1.77 times for the canvas
		expect(effectiveLineSpacing(staves(9.4), 1.77)).toBeCloseTo(5.3, 1);
	});

	it('keeps the canvas spacing of a big photo the canvas shrank', () => {
		expect(effectiveLineSpacing(staves(10), 0.5)).toBe(10);
	});

	it('ignores a broken source scale', () => {
		expect(effectiveLineSpacing(staves(10), 0)).toBe(10);
		expect(effectiveLineSpacing(staves(10), Number.NaN)).toBe(10);
	});
});

describe('isLowResolutionSheet', () => {
	it('flags fewer pixels between the lines than the recognition needs', () => {
		expect(isLowResolutionSheet(5.3)).toBe(true);
		expect(isLowResolutionSheet(OMR_MIN_LINE_SPACING)).toBe(false);
		expect(isLowResolutionSheet(11.3)).toBe(false);
	});

	it('says nothing when no staff was found', () => {
		expect(isLowResolutionSheet(null)).toBe(false);
	});
});
