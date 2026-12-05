/**
 * Helpers for SelectCategoryBar filter options.
 */

import { SELECT_FILTER_CATEGORIES } from '@/constants/stamps.constants';
import { SelectFilterCategory, StampCategory } from '@/types/editor.types';

export interface SelectCategoryOption {
	label: string;
	value: SelectFilterCategory;
	disabled: boolean;
}

/**
 * Filter options of the select tool. Categories hidden in the settings are left out, as in the stamp
 * panel; categories absent from the canvas stay visible but disabled
 */
export function getSelectCategoryOptions(
	availableCategories: readonly StampCategory[] = [],
	visibleCategories: Readonly<Partial<Record<StampCategory, boolean>>> = {},
): SelectCategoryOption[] {
	const availableSet = new Set(availableCategories);
	return SELECT_FILTER_CATEGORIES.filter(
		(c) => c.id === 'all' || visibleCategories[c.id] !== false,
	).map((c) => ({
		label: c.label,
		value: c.id,
		disabled: c.id !== 'all' && !availableSet.has(c.id),
	}));
}
