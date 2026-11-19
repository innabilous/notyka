/**
 * Pure helpers for the compact icon-first category bar.
 */

export function isCompactCategoryActive(current: string, target: string): boolean {
	return current === target;
}

export function getCategoryAriaLabel(label: string, isActive: boolean, disabled?: boolean): string {
	if (disabled) return `${label} (недоступно)`;
	if (isActive) return `${label} (активно)`;
	return label;
}

export function filterVisibleCategories<T extends { id: string }>(
	items: readonly T[],
	visibleMap?: Readonly<Record<string, boolean>>,
): T[] {
	if (!visibleMap) return [...items];
	const filtered = items.filter((item) => visibleMap[item.id] ?? true);
	return filtered.length > 0 ? filtered : [...items];
}
