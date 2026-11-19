import { describe, expect, it } from 'vitest';
import {
	filterVisibleCategories,
	getCategoryAriaLabel,
	isCompactCategoryActive,
} from '@/helpers/compact-category-bar.helpers';

describe('compact-category-bar.helpers', () => {
	it('checks active state correctly', () => {
		expect(isCompactCategoryActive('notes', 'notes')).toBe(true);
		expect(isCompactCategoryActive('notes', 'chords')).toBe(false);
	});

	it('formats aria labels for active, inactive and disabled states', () => {
		expect(getCategoryAriaLabel('Ноти', false, false)).toBe('Ноти');
		expect(getCategoryAriaLabel('Ноти', true, false)).toBe('Ноти (активно)');
		expect(getCategoryAriaLabel('Ноти', false, true)).toBe('Ноти (недоступно)');
		expect(getCategoryAriaLabel('Ноти', true, true)).toBe('Ноти (недоступно)');
	});

	it('filters categories according to visibility map', () => {
		const items = [
			{ id: 'notes', label: 'Ноти' },
			{ id: 'chords', label: 'Акорди' },
			{ id: 'count', label: 'Рахунок' },
		];

		const visibleMap = {
			notes: true,
			chords: false,
			count: true,
		};

		const result = filterVisibleCategories(items, visibleMap);
		expect(result).toHaveLength(2);
		expect(result.map((r) => r.id)).toEqual(['notes', 'count']);
	});

	it('falls back to all items if map filters out everything or is undefined', () => {
		const items = [{ id: 'notes', label: 'Ноти' }];
		expect(filterVisibleCategories(items, undefined)).toEqual(items);
		expect(filterVisibleCategories(items, { notes: false })).toEqual(items);
	});
});
