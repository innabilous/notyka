import { describe, expect, it } from 'vitest';
import { groupChords, labelLineCount, layoutChordLabels } from '@/helpers/omr-layout.helpers';

const head = (x: number, y: number, staffStep: number) => ({ x, y, staffStep });

describe('groupChords', () => {
	it('keeps separate notes in separate groups, left to right', () => {
		const groups = groupChords([head(200, 50, 2), head(100, 60, 0)], 8);
		expect(groups.map((group) => group.map((h) => h.x))).toEqual([[100], [200]]);
	});

	it('puts heads one above another into one chord, the highest note first', () => {
		const low = head(100, 60, 0);
		const high = head(101, 48, 4);
		const middle = head(99, 54, 2);
		expect(groupChords([low, high, middle], 8)).toEqual([[high, middle, low]]);
	});

	it('does not join notes further apart than the tolerance', () => {
		expect(groupChords([head(100, 60, 0), head(110, 48, 4)], 8)).toHaveLength(2);
	});

	it('handles an empty staff', () => {
		expect(groupChords([], 8)).toEqual([]);
	});
});

describe('layoutChordLabels', () => {
	const chord = [head(100, 48, 4), head(100, 60, 0)];
	const single = [head(160, 54, 2)];

	it('writes a chord in a column on the staff lines, the highest note on the first line', () => {
		const placements = layoutChordLabels([chord, single], {
			placement: 'below-staff',
			firstLineY: 200,
			lineGap: 30,
			noteGap: 25,
		});
		expect(placements.map((p) => [p.head.staffStep, p.y, p.row])).toEqual([
			[4, 200, 0],
			[0, 230, 1],
			[2, 200, 0],
		]);
	});

	it('starts the column under the lowest head when placed below the notes', () => {
		const placements = layoutChordLabels([chord], {
			placement: 'below-note',
			firstLineY: 200,
			lineGap: 30,
			noteGap: 25,
		});
		expect(placements.map((p) => p.y)).toEqual([85, 115]);
	});

	it('lines the column up under the chord', () => {
		const placements = layoutChordLabels([[head(98, 48, 4), head(102, 60, 0)]], {
			placement: 'below-staff',
			firstLineY: 0,
			lineGap: 10,
			noteGap: 10,
		});
		expect(placements.every((p) => p.x === 100)).toBe(true);
	});
});

describe('labelLineCount', () => {
	it('is the size of the biggest chord', () => {
		expect(labelLineCount([[1], [1, 2, 3], [1, 2]])).toBe(3);
		expect(labelLineCount([])).toBe(0);
	});
});
