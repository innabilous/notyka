import { describe, expect, it } from 'vitest';
import { findNextAutoCountStep } from '@/helpers/auto-count.helpers';

describe('findNextAutoCountStep', () => {
	const pattern = ['1', '', '2', ' ', '3'];

	it('returns the start index when that step is filled', () => {
		expect(findNextAutoCountStep(pattern, 0)).toBe(0);
		expect(findNextAutoCountStep(pattern, 2)).toBe(2);
	});

	it('skips empty and blank steps', () => {
		expect(findNextAutoCountStep(pattern, 1)).toBe(2);
		expect(findNextAutoCountStep(pattern, 3)).toBe(4);
	});

	it('wraps around the end of the pattern', () => {
		expect(findNextAutoCountStep(['', '', 'x'], 3)).toBe(2);
		expect(findNextAutoCountStep(['a', '', ''], 1)).toBe(0);
	});

	it('returns -1 for an empty or fully blank pattern', () => {
		expect(findNextAutoCountStep([], 0)).toBe(-1);
		expect(findNextAutoCountStep(['', '  ', ''], 0)).toBe(-1);
	});
});
