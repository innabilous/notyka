import { describe, expect, it } from 'vitest';
import { SELECT_FILTER_CATEGORIES } from '@/constants/stamps.constants';
import { getSelectCategoryOptions } from '@/helpers/select-category-bar.helpers';

describe('select-category-bar.helpers', () => {
	it('keeps "all" category enabled and disables absent categories when list is empty', () => {
		const options = getSelectCategoryOptions([]);

		expect(options).toHaveLength(SELECT_FILTER_CATEGORIES.length);
		const allOption = options.find((opt) => opt.value === 'all');
		expect(allOption?.disabled).toBe(false);

		const otherOptions = options.filter((opt) => opt.value !== 'all');
		expect(otherOptions.every((opt) => opt.disabled)).toBe(true);
	});

	it('enables available categories while disabling missing ones', () => {
		const options = getSelectCategoryOptions(['notes', 'shapes']);

		const notes = options.find((opt) => opt.value === 'notes');
		const shapes = options.find((opt) => opt.value === 'shapes');
		const chords = options.find((opt) => opt.value === 'chords');
		const all = options.find((opt) => opt.value === 'all');

		expect(all?.disabled).toBe(false);
		expect(notes?.disabled).toBe(false);
		expect(shapes?.disabled).toBe(false);
		expect(chords?.disabled).toBe(true);
	});
});

describe('getSelectCategoryOptions with hidden categories', () => {
	it('leaves out categories hidden in the settings, but never "all"', () => {
		const options = getSelectCategoryOptions(['notes', 'chords'], { chords: false, notes: true });
		const values = options.map((opt) => opt.value);

		expect(values).toContain('all');
		expect(values).toContain('notes');
		expect(values).not.toContain('chords');
	});

	it('keeps every category when nothing is hidden', () => {
		expect(getSelectCategoryOptions(['notes'], {})).toHaveLength(SELECT_FILTER_CATEGORIES.length);
	});
});
