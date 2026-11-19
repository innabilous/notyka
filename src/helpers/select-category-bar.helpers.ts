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

export function getSelectCategoryOptions(
	availableCategories: readonly StampCategory[] = [],
): SelectCategoryOption[] {
	const availableSet = new Set(availableCategories);
	return SELECT_FILTER_CATEGORIES.map((c) => ({
		label: c.label,
		value: c.id,
		disabled: c.id !== 'all' && !availableSet.has(c.id),
	}));
}
